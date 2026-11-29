'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { analyze: analyzeA } = require('../src/analysis/b2-causal-swing-engine.js');
const { analyze: analyzeB } = require('../src/analysis/b2b-swing-sequence-engine.js');
const { analyze: analyzeC } = require('../src/analysis/b2c-swing-structure-engine.js');
const { analyze: analyzeRegime } = require('../src/analysis/market-regime-engine.js');
const {
  loadRows, FILES, STEP_MS, EVALUATION_DAYS,
  ANALYSIS_WINDOW_CLOSED_BARS, classifyBaseline, summarizeStrategy
} = require('./basic-baseline-causal-replay-v2.cjs');

const LAG_MS = 500;
const QUALITY_POLICY = 'b1-quality-policy-2026-11-27-v1';
const REPORT_PATH = 'market_regime_same_snapshot_replay_report.json';
const PREDICTION_DIR = 'market_regime_same_snapshot_predictions';

const POLICY_A = {
  version: 'b2a-causal-swing-v1', b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0', b1_quality_policy_version: QUALITY_POLICY,
  left_strength: 2, right_strength: 2, finality_safety_lag_ms: LAG_MS,
  price_equality_policy: 'EXACT_PRICE_V1'
};
const POLICY_B = {
  version: 'b2b-swing-sequence-v3',
  same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
  b2a_engine_version: '2.0.0-b2a', b2a_policy_version: 'b2a-causal-swing-v1',
  b1_validator_version: '1.1.0', b1_quality_policy_version: QUALITY_POLICY,
  price_equality_policy: 'EXACT_PRICE_V1'
};
const POLICY_C = {
  version: 'b2c-state-v2', b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  b2b_same_candle_dual_pivot_policy: 'EXCLUDE_BOTH_FROM_SEQUENCE_V1',
  b2a_engine_version: '2.0.0-b2a', b2a_policy_version: 'b2a-causal-swing-v1',
  b1_contract_version: '1.1.0', b1_validator_version: '1.1.0',
  b1_quality_policy_version: QUALITY_POLICY, finality_safety_lag_ms: LAG_MS,
  price_equality_policy: 'EXACT_PRICE_V1', break_buffer_policy: 'ZERO_BUFFER_V1'
};
const REGIME_POLICY = {
  version: 'market-regime-policy-v1',
  ema_fast_period: 20, ema_mid_period: 50, ema_slow_period: 200,
  atr_period: 14, slope_lookback: 10, range_lookback: 20, impulse_lookback: 5,
  b1_contract_version: '1.1.0', b1_validator_version: '1.1.0',
  b1_quality_policy_version: QUALITY_POLICY,
  structure_engine_version: '2.1.0-b2c', structure_policy_version: 'b2c-state-v2',
  finality_safety_lag_ms: LAG_MS,
  trend_min_ema50_slope_atr: 0.20, trend_min_ema200_slope_atr: 0.08,
  trend_min_fast_mid_spread_atr: 0.05, trend_min_mid_slow_spread_atr: 0.10,
  range_max_width_atr: 5.0, range_max_ema50_slope_atr: 0.12,
  range_max_mid_slow_spread_atr: 0.60,
  impulse_min_move_atr: 2.5, impulse_min_range_expansion: 1.25
};
const LOCAL_RANGE_POLICY = {
  ...REGIME_POLICY,
  version: 'market-regime-policy-v2-local-consolidation',
  range_detection_mode: 'LOCAL_CONSOLIDATION_V2',
  range_max_ema50_slope_atr: 0.30,
  range_max_fast_mid_spread_atr: 0.50
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function decisionFromBias(bias) {
  if (bias === 'BULLISH') return 'LONG';
  if (bias === 'BEARISH') return 'SHORT';
  return 'WAIT';
}
function makeSnapshot(rows, symbol, timeframe, asOf, snapshotId) {
  const candles = rows.map(row => ({
    ...row, canonical_symbol: symbol, market_type: 'linear_perpetual',
    timeframe, closed_state: 'TIME_DERIVED'
  }));
  const snapshot = {
    contract_version: '1.1.0', snapshot_id: snapshotId,
    canonical_symbol: symbol, market_type: 'linear_perpetual',
    analysis_as_of_ms: asOf, provider_server_time_ms: asOf, received_at_ms: asOf,
    provider_metadata: {
      provider_id: 'bybit-v5-rest-archive', venue: 'bybit',
      provider_symbol: symbol, market_type: 'linear_perpetual',
      host: 'archive-replay', time_source: 'provider'
    },
    candles_by_timeframe: { [timeframe]: candles },
    forming_candle_by_timeframe: { [timeframe]: null },
    unclassified_candles_by_timeframe: { [timeframe]: [] }
  };
  const quality = {
    validator_version: '1.1.0', policy_version: QUALITY_POLICY,
    snapshot_id: snapshotId, status: 'VALID', reasons: [],
    symbol, timeframe, analysis_as_of_ms: asOf, received_at_ms: asOf,
    valid_count: candles.length, closed_count: candles.length,
    forming_count: 0, unknown_finality_count: 0,
    insufficient_history: false, checked_at_ms: asOf
  };
  return { snapshot, quality };
}
function evaluateAt(rows, index, symbol, timeframe) {
  const windowStart = Math.max(0, index + 1 - ANALYSIS_WINDOW_CLOSED_BARS);
  const windowRows = rows.slice(windowStart, index + 1);
  const candle = rows[index];
  const asOf = candle.close_time_ms + LAG_MS;
  const snapshotId = [symbol, timeframe, candle.open_time_ms].join(':');
  const { snapshot, quality } = makeSnapshot(windowRows, symbol, timeframe, asOf, snapshotId);

  const a = analyzeA({
    policy: POLICY_A, snapshot, quality_report: quality,
    timeframe, analysis_as_of_ms: asOf
  });
  assert(a.status === 'VALID', 'B2-A blocked at ' + snapshotId + ': ' + JSON.stringify(a.admission.reasons));
  const b = analyzeB({ policy: POLICY_B, b2a_result: a });
  assert(b.status === 'VALID', 'B2-B blocked at ' + snapshotId + ': ' + JSON.stringify(b.admission.reasons));
  const c = analyzeC({
    policy: POLICY_C, snapshot, quality_report: quality,
    b2a_result: a, b2b_result: b, analysis_as_of_ms: asOf, timeframe
  });
  assert(c.status === 'VALID', 'B2-C blocked at ' + snapshotId + ': ' + JSON.stringify(c.admission.reasons));
  const regime = analyzeRegime({
    policy: REGIME_POLICY, snapshot, quality_report: quality,
    structure_result: c, analysis_as_of_ms: asOf, timeframe
  });
  assert(regime.status === 'VALID', 'Market Regime blocked at ' + snapshotId + ': ' + JSON.stringify(regime.admission.reasons));
  assert(regime.snapshot_id === snapshotId && regime.analysis_as_of_ms === asOf,
    'MARKET_REGIME_SNAPSHOT_IDENTITY_MISMATCH:' + snapshotId);
  assert(regime.diagnostics.candle_count === windowRows.length,
    'MARKET_REGIME_CANDLE_COUNT_MISMATCH:' + snapshotId);
  const regimeV2 = analyzeRegime({
    policy: LOCAL_RANGE_POLICY, snapshot, quality_report: quality,
    structure_result: c, analysis_as_of_ms: asOf, timeframe
  });
  assert(regimeV2.status === 'VALID', 'Market Regime V2 blocked at ' + snapshotId + ': ' + JSON.stringify(regimeV2.admission.reasons));
  assert(regimeV2.snapshot_id === snapshotId && regimeV2.analysis_as_of_ms === asOf,
    'MARKET_REGIME_V2_SNAPSHOT_IDENTITY_MISMATCH:' + snapshotId);
  assert(regimeV2.diagnostics.candle_count === windowRows.length,
    'MARKET_REGIME_V2_CANDLE_COUNT_MISMATCH:' + snapshotId);

  const baseline = classifyBaseline(rows, index);
  const productionDecision = baseline.production_decision;
  const regimeDecision = decisionFromBias(regime.directional_bias);
  const confirmedDecision = productionDecision !== 'WAIT' && regimeDecision === productionDecision
    ? productionDecision : 'WAIT';
  const regimeOnlyDecision = productionDecision === 'WAIT' && regimeDecision !== 'WAIT'
    ? regimeDecision : 'WAIT';
  const baselineOnlyDecision = productionDecision !== 'WAIT' && regimeDecision === 'WAIT'
    ? productionDecision : 'WAIT';
  const conflictDecision = productionDecision !== 'WAIT' && regimeDecision !== 'WAIT' &&
    productionDecision !== regimeDecision ? regimeDecision : 'WAIT';
  const regimeV2Decision = decisionFromBias(regimeV2.directional_bias);
  const v2ConfirmedDecision = productionDecision !== 'WAIT' && regimeV2Decision === productionDecision
    ? productionDecision : 'WAIT';
  const v2RegimeOnlyDecision = productionDecision === 'WAIT' && regimeV2Decision !== 'WAIT'
    ? regimeV2Decision : 'WAIT';
  const v2BaselineOnlyDecision = productionDecision !== 'WAIT' && regimeV2Decision === 'WAIT'
    ? productionDecision : 'WAIT';
  const v2ConflictDecision = productionDecision !== 'WAIT' && regimeV2Decision !== 'WAIT' &&
    productionDecision !== regimeV2Decision ? regimeV2Decision : 'WAIT';
  return {
    index, candle_open_time_ms: candle.open_time_ms, analysis_as_of_ms: asOf,
    snapshot_id: snapshotId, analysis_window_closed_bars: windowRows.length,
    close: baseline.close, atr14: baseline.atr14,
    production_decision: productionDecision,
    production_reason: baseline.production_reason,
    regime_decision: regimeDecision,
    confirmed_decision: confirmedDecision,
    regime_only_decision: regimeOnlyDecision,
    baseline_only_decision: baselineOnlyDecision,
    conflict_decision: conflictDecision,
    regime_status: regime.status, regime_label: regime.regime,
    regime_bias: regime.directional_bias,
    regime_alignment: regime.evidence_alignment,
    regime_reasons: regime.reasons,
    regime_v2_decision: regimeV2Decision,
    v2_confirmed_decision: v2ConfirmedDecision,
    v2_regime_only_decision: v2RegimeOnlyDecision,
    v2_baseline_only_decision: v2BaselineOnlyDecision,
    v2_conflict_decision: v2ConflictDecision,
    regime_v2_status: regimeV2.status, regime_v2_label: regimeV2.regime,
    regime_v2_bias: regimeV2.directional_bias,
    regime_v2_alignment: regimeV2.evidence_alignment,
    structure_state: regime.structure_state
  };
}
function sameDecisionContext(a, b) {
  const keys = ['snapshot_id','analysis_as_of_ms','analysis_window_closed_bars','close','atr14',
    'production_decision','regime_decision','confirmed_decision','regime_only_decision',
    'baseline_only_decision','conflict_decision','regime_status','regime_label',
    'regime_bias','regime_alignment','regime_v2_decision','v2_confirmed_decision',
    'v2_regime_only_decision','v2_baseline_only_decision','v2_conflict_decision',
    'regime_v2_status','regime_v2_label','regime_v2_bias','regime_v2_alignment',
    'structure_state'];
  return keys.every(key => a[key] === b[key]);
}
function agreementMatrixFor(predictions, baselineKey, regimeKey) {
  const labels = ['LONG','SHORT','WAIT'];
  const matrix = {};
  for (const baseline of labels) {
    matrix[baseline] = {};
    for (const regime of labels) {
      matrix[baseline][regime] = predictions.filter(p =>
        p[baselineKey] === baseline && p[regimeKey] === regime).length;
    }
  }
  const bothDirectional = predictions.filter(p =>
    p[baselineKey] !== 'WAIT' && p[regimeKey] !== 'WAIT');
  const agreed = bothDirectional.filter(p => p[baselineKey] === p[regimeKey]).length;
  const conflicts = bothDirectional.length - agreed;
  return {
    matrix, both_directional: bothDirectional.length,
    directional_agreements: agreed, directional_conflicts: conflicts,
    directional_agreement_rate: bothDirectional.length
      ? Number((agreed / bothDirectional.length).toFixed(4)) : null
  };
}
function agreementMatrix(predictions) {
  return agreementMatrixFor(predictions, 'production_decision', 'regime_decision');
}
function countBy(predictions, key) {
  const counts = {};
  for (const p of predictions) counts[p[key]] = (counts[p[key]] || 0) + 1;
  return counts;
}
function prefixCheck(rows, index, symbol, timeframe) {
  const full = evaluateAt(rows, index, symbol, timeframe);
  const prefix = evaluateAt(rows.slice(0, index + 1), index, symbol, timeframe);
  if (!sameDecisionContext(full, prefix)) return false;
  if (index + 1 < rows.length) {
    const futureChanged = rows.slice();
    futureChanged[index + 1] = {
      ...futureChanged[index + 1],
      open: futureChanged[index + 1].open * 1.17,
      high: futureChanged[index + 1].high * 1.17,
      low: futureChanged[index + 1].low * 1.17,
      close: futureChanged[index + 1].close * 1.17
    };
    const afterFutureMutation = evaluateAt(futureChanged, index, symbol, timeframe);
    if (!sameDecisionContext(full, afterFutureMutation)) return false;
  }
  return true;
}
async function replaySeries(symbol, timeframe, file) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const evaluationStartMs = rows[rows.length - 1].close_time_ms - EVALUATION_DAYS[timeframe] * 86400000;
  const found = rows.findIndex(row => row.open_time_ms >= evaluationStartMs);
  const first = Math.max(199, found < 0 ? rows.length - 1 : found);
  const last = rows.length - 21;
  const predictions = [];
  for (let index = first; index <= last; index++) {
    predictions.push(evaluateAt(rows, index, symbol, timeframe));
  }
  assert(predictions.length > 0, 'NO_REGIME_PREDICTIONS:' + symbol + ':' + timeframe);
  const checkIndices = [0, Math.floor(predictions.length / 2), predictions.length - 1]
    .map(i => predictions[i].index);
  const prefixChecks = checkIndices.map(index => ({
    index, pass: prefixCheck(rows, index, symbol, timeframe)
  }));
  assert(prefixChecks.every(x => x.pass), 'REGIME_PREFIX_INVARIANCE_FAILED:' + symbol + ':' + timeframe);

  const predictionFile = path.join(PREDICTION_DIR, symbol + '_' + timeframe + '.json');
  fs.mkdirSync(PREDICTION_DIR, { recursive: true });
  const payload = {
    protocol: 'MARKET_REGIME_SAME_SNAPSHOT_PREDICTIONS_V2',
    symbol, timeframe, dataset_commit: '9ca04178df06ce649f00779a49e11094fe5b1c70',
    analysis_window_closed_bars: ANALYSIS_WINDOW_CLOSED_BARS,
    structure_engine_versions: {
      b2a: '2.0.0-b2a', b2b: '2.2.0-b2b', b2c: '2.1.0-b2c',
      market_regime: '1.0.0-market-regime'
    },
    policy_versions: {
      b2a: POLICY_A.version, b2b: POLICY_B.version,
      b2c: POLICY_C.version, market_regime: REGIME_POLICY.version,
      market_regime_local_range: LOCAL_RANGE_POLICY.version
    },
    predictions
  };
  const predictionBytes = JSON.stringify(payload, null, 2) + '\n';
  fs.writeFileSync(predictionFile, predictionBytes);

  const baselineMetrics = summarizeStrategy(predictions, rows, 'production_decision');
  const regimeMetrics = summarizeStrategy(predictions, rows, 'regime_decision');
  const conditionalMetrics = {
    confirmed: summarizeStrategy(predictions, rows, 'confirmed_decision'),
    regime_only: summarizeStrategy(predictions, rows, 'regime_only_decision'),
    baseline_only: summarizeStrategy(predictions, rows, 'baseline_only_decision')
  };
  const regimeV2Metrics = summarizeStrategy(predictions, rows, 'regime_v2_decision');
  const v2ConditionalMetrics = {
    confirmed: summarizeStrategy(predictions, rows, 'v2_confirmed_decision'),
    regime_only: summarizeStrategy(predictions, rows, 'v2_regime_only_decision'),
    baseline_only: summarizeStrategy(predictions, rows, 'v2_baseline_only_decision')
  };
  const v2GroupDistribution = {
    confirmed: predictions.filter(p => p.v2_confirmed_decision !== 'WAIT').length,
    regime_only: predictions.filter(p => p.v2_regime_only_decision !== 'WAIT').length,
    baseline_only: predictions.filter(p => p.v2_baseline_only_decision !== 'WAIT').length,
    conflict: predictions.filter(p => p.v2_conflict_decision !== 'WAIT').length,
    both_wait: predictions.filter(p => p.production_decision === 'WAIT' && p.regime_v2_decision === 'WAIT').length
  };
  const groupDistribution = {
    confirmed: predictions.filter(p => p.confirmed_decision !== 'WAIT').length,
    regime_only: predictions.filter(p => p.regime_only_decision !== 'WAIT').length,
    baseline_only: predictions.filter(p => p.baseline_only_decision !== 'WAIT').length,
    conflict: predictions.filter(p => p.conflict_decision !== 'WAIT').length,
    both_wait: predictions.filter(p => p.production_decision === 'WAIT' && p.regime_decision === 'WAIT').length
  };
  const distribution = {
    regimes: countBy(predictions, 'regime_label'),
    directional_bias: countBy(predictions, 'regime_bias'),
    structure_states: countBy(predictions, 'structure_state'),
    decisions: countBy(predictions, 'regime_decision')
  };
  const v2Distribution = {
    regimes: countBy(predictions, 'regime_v2_label'),
    directional_bias: countBy(predictions, 'regime_v2_bias'),
    decisions: countBy(predictions, 'regime_v2_decision')
  };
  return {
    symbol, timeframe,
    source: { venue: 'Bybit USDT-M perpetual historical archive',
      repository: 'mestoness/btc-eth-candles-history',
      commit: '9ca04178df06ce649f00779a49e11094fe5b1c70',
      file, integrity: loaded.integrity, csv_sha256: loaded.csv_sha256 },
    evaluation_window_days: EVALUATION_DAYS[timeframe],
    analysis_window_raw_bars: 400,
    analysis_window_closed_bars: ANALYSIS_WINDOW_CLOSED_BARS,
    prediction_count: predictions.length,
    prediction_seal: {
      prediction_file: predictionFile, prediction_count: predictions.length,
      predictions_sha256: sha256(predictionBytes), future_labels_joined: false
    },
    prefix_invariance_checks: prefixChecks,
    production_decision_distribution: countBy(predictions, 'production_decision'),
    regime_distribution: distribution,
    regime_v2_distribution: v2Distribution,
    agreement: agreementMatrix(predictions),
    agreement_v2: agreementMatrixFor(predictions, 'production_decision', 'regime_v2_decision'),
    group_distribution: groupDistribution,
    v2_group_distribution: v2GroupDistribution,
    baseline_metrics: baselineMetrics,
    regime_metrics: regimeMetrics,
    regime_v2_metrics: regimeV2Metrics,
    conditional_metrics: conditionalMetrics,
    v2_conditional_metrics: v2ConditionalMetrics
  };
}
async function main() {
  const report = {
    report_version: 'market-regime-same-snapshot-replay-v2',
    generated_at: new Date().toISOString(),
    scope: 'Research-only same-snapshot comparison of frozen production baseline with the B2A/B2B/B2C-backed Market Regime engine.',
    dataset: {
      repository: 'mestoness/btc-eth-candles-history',
      commit: '9ca04178df06ce649f00779a49e11094fe5b1c70',
      venue: 'Bybit USDT-M perpetual historical archive',
      symbols: ['BTCUSDT','ETHUSDT'], timeframes: ['1h','4h','1d']
    },
    methodology: {
      snapshot_scope: 'same symbol, timeframe, closed-candle cutoff, 399-candle rolling input window and B1 finality lag for both engines',
      production_baseline: 'frozen BasicAnalyticsEngine EMA20/EMA50/volume decision, reconstructed by the R2 replay helper',
      regime_pipeline: 'B2A causal pivots -> B2B swing sequence -> B2C structure state -> MarketRegimeEngine v1 legacy policy and v2 local-consolidation policy',
      policy_variants: {
        legacy: REGIME_POLICY.version,
        local_consolidation: LOCAL_RANGE_POLICY.version,
        local_range_mode: LOCAL_RANGE_POLICY.range_detection_mode,
        local_range_max_ema50_slope_atr: LOCAL_RANGE_POLICY.range_max_ema50_slope_atr,
        local_range_max_fast_mid_spread_atr: LOCAL_RANGE_POLICY.range_max_fast_mid_spread_atr
      },
      regime_to_decision_mapping: { BULLISH: 'LONG', BEARISH: 'SHORT', NEUTRAL: 'WAIT', NONE: 'WAIT' },
      finality_safety_lag_ms: LAG_MS,
      horizons_bars: [5,10,20],
      predictions_sealed_before_labels: true,
      prefix_invariance_checks_per_series: 3,
      limitations: [
        'Uses the 2020-2025 archive ending 2025-12-05; not a current 2026 regime holdout or independent blind holdout.',
        'B2A/B2B/B2C and Market Regime are evaluated as research modules; this replay does not claim that they are wired into the production decision path.',
        'Market Regime directional bias is mapped to LONG/SHORT/WAIT for comparison only; this does not authorize trades.',
        'No fees, spread, slippage, funding, latency, fills, leverage, sizing, liquidation, drawdown or expectancy are modeled.',
        'Close-return and MFE/MAE labels are descriptive, not executable trade simulation.'
      ]
    },
    series: {}
  };
  const seriesList = [];
  for (const symbol of Object.keys(FILES)) {
    report.series[symbol] = {};
    for (const timeframe of Object.keys(FILES[symbol])) {
      const item = await replaySeries(symbol, timeframe, FILES[symbol][timeframe]);
      seriesList.push(item);
      report.series[symbol][timeframe] = item;
    }
  }
  report.aggregate = {
    series_count: seriesList.length,
    prediction_count: seriesList.reduce((sum, item) => sum + item.prediction_count, 0),
    production_decisions: {},
    regime_decisions: {},
    regime_labels: {},
    regime_v2_decisions: {},
    regime_v2_labels: {},
    agreement_matrix: { LONG: { LONG: 0, SHORT: 0, WAIT: 0 },
      SHORT: { LONG: 0, SHORT: 0, WAIT: 0 }, WAIT: { LONG: 0, SHORT: 0, WAIT: 0 } },
    agreement_matrix_v2: { LONG: { LONG: 0, SHORT: 0, WAIT: 0 },
      SHORT: { LONG: 0, SHORT: 0, WAIT: 0 }, WAIT: { LONG: 0, SHORT: 0, WAIT: 0 } },
    conditional_snapshot_counts: { confirmed: 0, regime_only: 0, baseline_only: 0, conflict: 0, both_wait: 0 },
    v2_conditional_snapshot_counts: { confirmed: 0, regime_only: 0, baseline_only: 0, conflict: 0, both_wait: 0 }
  };
  for (const item of seriesList) {
    for (const [group, count] of Object.entries(item.group_distribution)) {
      report.aggregate.conditional_snapshot_counts[group] += count;
    }
    for (const [decision, count] of Object.entries(item.production_decision_distribution)) {
      report.aggregate.production_decisions[decision] = (report.aggregate.production_decisions[decision] || 0) + count;
    }
    for (const [decision, count] of Object.entries(item.regime_distribution.decisions)) {
      report.aggregate.regime_decisions[decision] = (report.aggregate.regime_decisions[decision] || 0) + count;
    }
    for (const [regime, count] of Object.entries(item.regime_distribution.regimes)) {
      report.aggregate.regime_labels[regime] = (report.aggregate.regime_labels[regime] || 0) + count;
    }
    for (const [decision, count] of Object.entries(item.regime_v2_distribution.decisions)) {
      report.aggregate.regime_v2_decisions[decision] = (report.aggregate.regime_v2_decisions[decision] || 0) + count;
    }
    for (const [regime, count] of Object.entries(item.regime_v2_distribution.regimes)) {
      report.aggregate.regime_v2_labels[regime] = (report.aggregate.regime_v2_labels[regime] || 0) + count;
    }
    for (const [baseline, row] of Object.entries(item.agreement.matrix)) {
      for (const [regime, count] of Object.entries(row)) {
        report.aggregate.agreement_matrix[baseline][regime] += count;
      }
    }
    for (const [baseline, row] of Object.entries(item.agreement_v2.matrix)) {
      for (const [regime, count] of Object.entries(row)) {
        report.aggregate.agreement_matrix_v2[baseline][regime] += count;
      }
    }
    for (const [group, count] of Object.entries(item.v2_group_distribution)) {
      report.aggregate.v2_conditional_snapshot_counts[group] += count;
    }
  }
  const bothDirectional = report.aggregate.agreement_matrix.LONG.LONG +
    report.aggregate.agreement_matrix.LONG.SHORT +
    report.aggregate.agreement_matrix.SHORT.LONG +
    report.aggregate.agreement_matrix.SHORT.SHORT;
  const agreed = report.aggregate.agreement_matrix.LONG.LONG +
    report.aggregate.agreement_matrix.SHORT.SHORT;
  report.aggregate.directional_agreement = {
    both_directional: bothDirectional, agreements: agreed,
    conflicts: bothDirectional - agreed,
    agreement_rate: bothDirectional ? Number((agreed / bothDirectional).toFixed(4)) : null
  };
  const v2Matrix = report.aggregate.agreement_matrix_v2;
  const bothDirectionalV2 = v2Matrix.LONG.LONG + v2Matrix.LONG.SHORT +
    v2Matrix.SHORT.LONG + v2Matrix.SHORT.SHORT;
  const agreedV2 = v2Matrix.LONG.LONG + v2Matrix.SHORT.SHORT;
  report.aggregate.directional_agreement_v2 = {
    both_directional: bothDirectionalV2, agreements: agreedV2,
    conflicts: bothDirectionalV2 - agreedV2,
    agreement_rate: bothDirectionalV2 ? Number((agreedV2 / bothDirectionalV2).toFixed(4)) : null
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('Market Regime same-snapshot replay written: ' + REPORT_PATH + '\n');
}
if (require.main === module) main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
module.exports = {
  makeSnapshot, evaluateAt, decisionFromBias, agreementMatrix, prefixCheck,
  POLICY_A, POLICY_B, POLICY_C, REGIME_POLICY, LOCAL_RANGE_POLICY
};
