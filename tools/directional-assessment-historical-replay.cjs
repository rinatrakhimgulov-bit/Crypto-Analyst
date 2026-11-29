'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { analyze: analyzeShadow } = require('../src/analysis/shadow-decision-engine.js');
const { analyze: analyzeEvidence } = require('../src/analysis/causal-evidence-pipeline.js');
const { analyze: analyzeDirectional, POLICY_VERSION: DIRECTIONAL_POLICY_VERSION } =
  require('../src/analysis/directional-assessment-engine.js');
const {
  loadRows, runStructure, runZones, runSetups, runAnalyticalContext,
  FILES, STEP, LAG, QUALITY
} = require('./shadow_context_replay_base.cjs');

const WINDOW_BARS = 260;
const EVALUATION_WINDOW_DAYS = Object.freeze({ '1h': 120, '4h': 240, '1d': 365 });
const STRIDE_BARS = 21;
const HORIZONS = [5, 10, 20];
const REPORT_PATH = 'directional_assessment_historical_replay_report.json';
const PREDICTION_DIR = 'directional_assessment_predictions';
const PROVIDER = {
  provider_id: 'bybit-v5-rest-archive',
  venue: 'bybit',
  host: 'archive-replay',
  normalizer_version: 'bybit-rest-v1'
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\\n');
}

function canonicalSymbol(providerSymbol) {
  const value = String(providerSymbol || '').toUpperCase();
  const match = value.match(/^([A-Z0-9]+)(USDT|USDC)$/);
  return match ? match[1] + '/' + match[2] : value;
}

function rebindResult(result, symbol) {
  return result ? { ...result, symbol } : null;
}

function makeCanonicalB1(structure, providerSymbol, timeframe) {
  const source = structure.snapshot;
  const symbol = canonicalSymbol(providerSymbol);
  const asOf = source.analysis_as_of_ms;
  const rawCandles = source.candles_by_timeframe[timeframe];
  const snapshot = {
    ...source,
    canonical_symbol: symbol,
    provider_server_time_ms: asOf,
    received_at_ms: asOf,
    provider_metadata: {
      provider_id: PROVIDER.provider_id,
      venue: PROVIDER.venue,
      provider_symbol: providerSymbol,
      host: PROVIDER.host,
      time_source: 'provider'
    },
    candles_by_timeframe: {
      [timeframe]: rawCandles.map((candle, index) => ({
        ...candle,
        canonical_symbol: symbol,
        market_type: 'linear_perpetual',
        timeframe,
        provider_id: PROVIDER.provider_id,
        venue: PROVIDER.venue,
        provider_symbol: providerSymbol,
        provider_event_time_ms: asOf,
        received_at_ms: asOf,
        normalizer_version: PROVIDER.normalizer_version,
        source_reference: {
          endpoint: '/v5/market/kline',
          host: PROVIDER.host,
          raw_index: index
        },
        volume_quote: Number.isFinite(candle.volume_quote) ? candle.volume_quote : null
      }))
    },
    forming_candle_by_timeframe: { [timeframe]: null },
    unclassified_candles_by_timeframe: { [timeframe]: [] }
  };
  const qualityReport = {
    ...structure.quality,
    validator_version: '1.1.0',
    policy_version: QUALITY,
    snapshot_id: snapshot.snapshot_id,
    status: 'VALID',
    symbol,
    timeframe,
    analysis_as_of_ms: asOf,
    received_at_ms: asOf,
    valid_count: rawCandles.length,
    closed_count: rawCandles.length,
    forming_count: 0,
    unknown_finality_count: 0,
    insufficient_history: false,
    checked_at_ms: asOf
  };
  return { snapshot, qualityReport, symbol, asOf };
}

function buildPolicy() {
  return {
    version: DIRECTIONAL_POLICY_VERSION,
    b1_contract_version: '1.1.0',
    b1_validator_version: '1.1.0',
    b1_quality_policy_version: QUALITY,
    finality_safety_lag_ms: LAG,
    min_supporting_domains: 2,
    breakout_max_age_bars: 20,
    regime_engine_version: '1.0.0-market-regime',
    regime_policy_version: 'market-regime-policy-v1',
    impulse_engine_version: '1.0.0-market-impulse-event',
    impulse_policy_version: 'market-impulse-event-v1',
    breakout_quality_engine_version: '1.0.0-b2e-breakout-quality',
    breakout_quality_policy_version: 'b2e-breakout-quality-v1'
  };
}

function newBucket() {
  return { n: 0, positive: 0, returns_atr: [] };
}

function addOutcome(bucket, value) {
  if (!Number.isFinite(value)) return;
  bucket.n++;
  if (value > 0) bucket.positive++;
  bucket.returns_atr.push(value);
}

function median(values) {
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(6));
}

function summarizeBuckets(buckets) {
  const output = {};
  for (const [horizon, bucket] of Object.entries(buckets)) {
    output[horizon] = {
      n: bucket.n,
      median_directional_return_atr: median(bucket.returns_atr),
      positive_rate: bucket.n ? Number((bucket.positive / bucket.n).toFixed(4)) : null
    };
  }
  return output;
}

function createMetrics() {
  return {
    snapshots: 0,
    blocked: 0,
    biases: { UP: 0, DOWN: 0, NO_CLEAR_EDGE: 0 },
    coverage_calls: 0,
    r3: Object.fromEntries(HORIZONS.map(h => [h, newBucket()])),
    r3_matched: Object.fromEntries(HORIZONS.map(h => [h, newBucket()])),
    r3_regime_neutral: Object.fromEntries(HORIZONS.map(h => [h, newBucket()])),
    r3_regime_neutral_calls: 0,
    regime_direction_agreement_calls: 0,
    regime_direction_conflict_calls: 0,
    regime_only: Object.fromEntries(HORIZONS.map(h => [h, newBucket()])),
    regime_only_matched: Object.fromEntries(HORIZONS.map(h => [h, newBucket()])),
    regime_only_matched_calls: 0,
    regime_neutral_on_r3_calls: 0,
    by_bias: {
      UP: Object.fromEntries(HORIZONS.map(h => [h, newBucket()])),
      DOWN: Object.fromEntries(HORIZONS.map(h => [h, newBucket()]))
    },
    reasons: {}
  };
}

function finalizeMetrics(metrics) {
  const calls = metrics.biases.UP + metrics.biases.DOWN;
  const total = metrics.snapshots;
  const reasons = { ...metrics.reasons };
  return {
    snapshots: total,
    blocked: metrics.blocked,
    biases: metrics.biases,
    directional_coverage: total ? Number((calls / total).toFixed(4)) : null,
    r3_directional_outcomes: summarizeBuckets(metrics.r3),
    r3_matched_directional_outcomes: summarizeBuckets(metrics.r3_matched),
    r3_regime_neutral_outcomes: summarizeBuckets(metrics.r3_regime_neutral),
    r3_regime_neutral_calls: metrics.r3_regime_neutral_calls,
    regime_direction_agreement_calls: metrics.regime_direction_agreement_calls,
    regime_direction_conflict_calls: metrics.regime_direction_conflict_calls,
    regime_direction_agreement_rate: (metrics.regime_only_matched_calls)
      ? Number((metrics.regime_direction_agreement_calls / metrics.regime_only_matched_calls).toFixed(4)) : null,
    regime_only_baseline_outcomes: summarizeBuckets(metrics.regime_only),
    regime_only_matched_baseline_outcomes: summarizeBuckets(metrics.regime_only_matched),
    regime_only_matched_calls: metrics.regime_only_matched_calls,
    regime_neutral_on_r3_calls: metrics.regime_neutral_on_r3_calls,
    matched_baseline_call_coverage: (metrics.biases.UP + metrics.biases.DOWN)
      ? Number((metrics.regime_only_matched_calls / (metrics.biases.UP + metrics.biases.DOWN)).toFixed(4)) : null,
    outcomes_by_r3_bias: {
      UP: summarizeBuckets(metrics.by_bias.UP),
      DOWN: summarizeBuckets(metrics.by_bias.DOWN)
    },
    reasons
  };
}

function forwardReturn(direction, currentClose, futureClose, atr) {
  if (!['UP', 'DOWN'].includes(direction) ||
      ![currentClose, futureClose, atr].every(Number.isFinite) || atr <= 0) return null;
  const sign = direction === 'UP' ? 1 : -1;
  return Number((((futureClose - currentClose) / atr) * sign).toFixed(6));
}

async function replaySeries(providerSymbol, timeframe, file) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const evaluationStartMs = rows[rows.length - 1].close_time_ms - EVALUATION_WINDOW_DAYS[timeframe] * 86400000;
  const foundStartIndex = rows.findIndex(row => row.open_time_ms >= evaluationStartMs);
  const firstEvaluationIndex = Math.max(WINDOW_BARS - 1, foundStartIndex < 0 ? rows.length - 1 : foundStartIndex);
  const metrics = createMetrics();
  const blockedReasons = {};
  const predictions = [];
  for (let endIndex = firstEvaluationIndex; endIndex < rows.length - Math.max(...HORIZONS); endIndex += STRIDE_BARS) {
    const slice = rows.slice(endIndex - WINDOW_BARS + 1, endIndex + 1);
    const last = slice[slice.length - 1];
    const asOf = last.close_time_ms + LAG;
    const snapshotId = ['directional-replay', providerSymbol, timeframe, last.open_time_ms].join(':');

    const structure = runStructure(slice, providerSymbol, timeframe, asOf, snapshotId, 2,
      PROVIDER.provider_id, PROVIDER.venue);
    const zones = runZones(structure, providerSymbol, timeframe);
    const setupsSource = runSetups(structure, zones);
    const contextSource = runAnalyticalContext(structure, zones, 160);
    const b1 = makeCanonicalB1(structure, providerSymbol, timeframe);
    const { snapshot, qualityReport, symbol } = b1;

    const structureResult = rebindResult(structure.c, symbol);
    const zoneContext = rebindResult(contextSource.zoneContext, symbol);
    const breakoutQuality = rebindResult(contextSource.breakoutQuality, symbol);
    const regime = rebindResult(contextSource.regime, symbol);
    const impulse = rebindResult(contextSource.impulse, symbol);
    const setups = rebindResult(setupsSource, symbol);
    const shadowDecision = analyzeShadow({
      snapshot_id: snapshot.snapshot_id,
      symbol,
      timeframe,
      analysis_as_of_ms: asOf,
      setups,
      regime,
      impulse,
      breakout_quality: breakoutQuality,
      zone_context: zoneContext
    });
    assert(shadowDecision.status === 'VALID',
      'SHADOW_BLOCKED:' + snapshotId + ':' + JSON.stringify(shadowDecision.admission.reasons));

    const causalEvidence = analyzeEvidence({
      snapshot,
      quality_report: qualityReport,
      timeframe,
      analysis_as_of_ms: asOf,
      engine_results: {
        structure: structureResult,
        zones: zoneContext,
        breakout_quality: breakoutQuality,
        regime,
        impulse,
        setups,
        shadow_decision: shadowDecision,
        entry_readiness: null
      }
    });
    if (causalEvidence.status !== 'VALID') {
      metrics.blocked++;
      const code = causalEvidence.admission?.reasons?.[0]?.code || 'R2_BLOCKED';
      metrics.reasons[code] = (metrics.reasons[code] || 0) + 1;
      continue;
    }

    const result = analyzeDirectional({
      policy: buildPolicy(),
      snapshot,
      quality_report: qualityReport,
      timeframe,
      analysis_as_of_ms: asOf,
      regime,
      impulse,
      breakout_quality: breakoutQuality,
      causal_evidence: causalEvidence
    });
    assert(result.status === 'VALID',
      'R3_BLOCKED:' + snapshotId + ':' + JSON.stringify(result.admission?.reasons || []));
    const regimeBias = regime.directional_bias === 'BULLISH' ? 'UP'
      : regime.directional_bias === 'BEARISH' ? 'DOWN' : 'NO_CLEAR_EDGE';
    const atr = contextSource.zoneContext.atr;
    predictions.push({
      end_index: endIndex,
      close_time_ms: last.close_time_ms,
      analysis_as_of_ms: asOf,
      snapshot_id: snapshotId,
      bias: result.bias,
      regime_bias: regimeBias,
      atr,
      close: last.close,
      completeness: result.completeness,
      reasons: result.reasons,
      evidence_domains: result.evidence_domains
    });
  }

  fs.mkdirSync(PREDICTION_DIR, { recursive: true });
  const predictionFile = path.join(PREDICTION_DIR, providerSymbol + '_' + timeframe + '.json');
  const predictionPayload = {
    protocol: 'R3_DIRECTIONAL_ASSESSMENT_HISTORICAL_REPLAY_V2',
    symbol: providerSymbol,
    timeframe,
    engine_version: require('../src/analysis/directional-assessment-engine.js').ENGINE_VERSION,
    policy_version: DIRECTIONAL_POLICY_VERSION,
    sample_stride_bars: STRIDE_BARS,
    predictions
  };
  writeJson(predictionFile, predictionPayload);
  const predictionsHash = sha256(fs.readFileSync(predictionFile));
  const predictionSeal = {
    protocol: 'R3_DIRECTIONAL_ASSESSMENT_HISTORICAL_REPLAY_V2',
    symbol: providerSymbol,
    timeframe,
    prediction_file: predictionFile,
    prediction_count: predictions.length,
    predictions_sha256: predictionsHash,
    sealed_at: new Date().toISOString(),
    future_labels_joined: false
  };
  const sealFile = path.join(PREDICTION_DIR, providerSymbol + '_' + timeframe + '.seal.json');
  writeJson(sealFile, predictionSeal);

  for (const prediction of predictions) {
    metrics.snapshots++;
    metrics.biases[prediction.bias] = (metrics.biases[prediction.bias] || 0) + 1;
    if (prediction.bias === 'UP' || prediction.bias === 'DOWN') metrics.coverage_calls++;
    if (prediction.bias === 'UP' || prediction.bias === 'DOWN') {
      if (prediction.regime_bias === 'UP' || prediction.regime_bias === 'DOWN') {
        metrics.regime_only_matched_calls++;
        if (prediction.bias === prediction.regime_bias) metrics.regime_direction_agreement_calls++;
        else metrics.regime_direction_conflict_calls++;
      } else {
        metrics.regime_neutral_on_r3_calls++;
        metrics.r3_regime_neutral_calls++;
      }
    }
    for (const horizon of HORIZONS) {
      const future = rows[prediction.end_index + horizon];
      if (!future || !Number.isFinite(prediction.atr) || prediction.atr <= 0) continue;
      const r3Return = forwardReturn(prediction.bias, prediction.close, future.close, prediction.atr);
      const baselineReturn = forwardReturn(prediction.regime_bias, prediction.close, future.close, prediction.atr);
      if (r3Return !== null) {
        addOutcome(metrics.r3[horizon], r3Return);
        addOutcome(metrics.by_bias[prediction.bias][horizon], r3Return);
        if ((prediction.bias === 'UP' || prediction.bias === 'DOWN') &&
            (prediction.regime_bias === 'UP' || prediction.regime_bias === 'DOWN')) {
          addOutcome(metrics.r3_matched[horizon], r3Return);
        }
        if ((prediction.bias === 'UP' || prediction.bias === 'DOWN') && prediction.regime_bias === 'NO_CLEAR_EDGE') {
          addOutcome(metrics.r3_regime_neutral[horizon], r3Return);
        }
      }
      if (baselineReturn !== null) {
        addOutcome(metrics.regime_only[horizon], baselineReturn);
        if (prediction.bias === 'UP' || prediction.bias === 'DOWN') {
          addOutcome(metrics.regime_only_matched[horizon], baselineReturn);
        }
      }
    }
  }
  return {
    symbol: providerSymbol,
    canonical_symbol: canonicalSymbol(providerSymbol),
    timeframe,
    source: {
      repository: 'mestoness/btc-eth-candles-history',
      commit: '9ca04178df06ce649f00779a49e11094fe5b1c70',
      venue: 'Bybit USDT-M perpetual historical archive',
      rows: loaded.integrity.rows,
      start: loaded.integrity.start,
      end: loaded.integrity.end,
      evaluation_start: new Date(rows[firstEvaluationIndex].open_time_ms).toISOString(),
      evaluation_end: new Date(rows[rows.length - 1].close_time_ms).toISOString(),
      evaluation_window_days: EVALUATION_WINDOW_DAYS[timeframe],
      integrity: loaded.integrity
    },
    metrics: finalizeMetrics(metrics),
    prediction_seal: { ...predictionSeal, seal_file: sealFile },
    raw_outcomes: {
      r3: Object.fromEntries(HORIZONS.map(h => [h, metrics.r3[h].returns_atr])),
      r3_matched: Object.fromEntries(HORIZONS.map(h => [h, metrics.r3_matched[h].returns_atr])),
      r3_regime_neutral: Object.fromEntries(HORIZONS.map(h => [h, metrics.r3_regime_neutral[h].returns_atr])),
      regime_only: Object.fromEntries(HORIZONS.map(h => [h, metrics.regime_only[h].returns_atr])),
      regime_only_matched: Object.fromEntries(HORIZONS.map(h => [h, metrics.regime_only_matched[h].returns_atr]))
    }
  };
}

async function main() {
  const report = {
    report_version: 'r3-directional-assessment-historical-replay-v2',
    generated_at: new Date().toISOString(),
    engine_version: require('../src/analysis/directional-assessment-engine.js').ENGINE_VERSION,
    policy: buildPolicy(),
    methodology: {
      window_bars: WINDOW_BARS,
      evaluation_window_days_by_timeframe: EVALUATION_WINDOW_DAYS,
      sample_stride_bars: STRIDE_BARS,
      no_shared_horizon_windows: STRIDE_BARS > Math.max(...HORIZONS),
      predictions_sealed_before_labels: true,
      horizons_bars: HORIZONS,
      features_cutoff: 'Each decision uses only the rolling 260 closed-candle prefix ending at that decision candle.',
      outcome_labels: 'Future close returns after the cutoff, normalized by the pre-cutoff ATR. These are directional observations, not executable trade PnL.',
      baseline: 'Market Regime directional bias alone: full regime-only call coverage plus a matched subset where both R3 and regime issue a direction on the same timestamps.',
      r2: 'The actual R2 causal evidence pipeline is invoked for every snapshot. Historical B1 is reconstructed as a contract-shaped archive adapter; it is not a live B1 provider validation.',
      source: 'Pinned Bybit USDT-M historical archive from the repository/commit recorded in each series.',
      overlap: 'The archive overlaps prior PR #60/#62 research windows. This is descriptive replay, not an independent holdout.',
      independence: 'Forecast outcome windows do not overlap within a series because the stride exceeds the maximum horizon; market-regime dependence remains and episodes are not asserted to be statistically independent.',
      no_tuning: 'No policy thresholds are optimized or changed during this replay.'
    },
    series: {},
    prediction_seals: [],
    limitations: [
      'Historical archive is pinned to the Bybit USDT-M archive repository and ends 2025-12-05; it is not a live feed.',
      'B1 canonical snapshot and quality report are reconstructed from the archive with a contract-shaped adapter. The live B1 REST validator and provider timestamps are not replayed.',
      'R2 and R3 run at each cutoff; all future candles are used only for outcome labels.',
      'Forecast outcome windows do not overlap within a series, but market regimes and setup lifecycles can remain statistically dependent.',
      'Directional returns are not trade PnL; no fills, fees, funding, spread, slippage, leverage, sizing or drawdown are modeled.',
      'This replay overlaps prior research windows and is not a clean holdout. It cannot support promotion or calibration.'
    ]
  };
  for (const symbol of Object.keys(FILES)) {
    report.series[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      report.series[symbol][timeframe] = await replaySeries(symbol, timeframe, FILES[symbol][timeframe]);
    }
  }
  const all = Object.values(report.series).flatMap(byTf => Object.values(byTf));
  report.prediction_seals = all.map(series => series.prediction_seal);
  const aggregate = createMetrics();
  for (const series of all) {
    const m = series.metrics;
    aggregate.snapshots += m.snapshots;
    aggregate.blocked += m.blocked;
    aggregate.coverage_calls += (m.biases.UP || 0) + (m.biases.DOWN || 0);
    aggregate.regime_only_matched_calls += m.regime_only_matched_calls || 0;
    aggregate.regime_neutral_on_r3_calls += m.regime_neutral_on_r3_calls || 0;
    aggregate.r3_regime_neutral_calls += m.r3_regime_neutral_calls || 0;
    aggregate.regime_direction_agreement_calls += m.regime_direction_agreement_calls || 0;
    aggregate.regime_direction_conflict_calls += m.regime_direction_conflict_calls || 0;
    for (const key of Object.keys(aggregate.biases)) aggregate.biases[key] += m.biases[key] || 0;
    for (const [reason, count] of Object.entries(m.reasons)) {
      aggregate.reasons[reason] = (aggregate.reasons[reason] || 0) + count;
    }
    for (const horizon of HORIZONS) {
      for (const value of series.raw_outcomes.r3[horizon]) addOutcome(aggregate.r3[horizon], value);
      for (const value of series.raw_outcomes.r3_matched[horizon]) addOutcome(aggregate.r3_matched[horizon], value);
      for (const value of series.raw_outcomes.r3_regime_neutral[horizon]) addOutcome(aggregate.r3_regime_neutral[horizon], value);
      for (const value of series.raw_outcomes.regime_only[horizon]) addOutcome(aggregate.regime_only[horizon], value);
      for (const value of series.raw_outcomes.regime_only_matched[horizon]) addOutcome(aggregate.regime_only_matched[horizon], value);
    }
  }
  report.aggregate = {
    snapshots: aggregate.snapshots,
    blocked: aggregate.blocked,
    biases: aggregate.biases,
    directional_coverage: aggregate.snapshots
      ? Number((aggregate.coverage_calls / aggregate.snapshots).toFixed(4)) : null,
    r3_directional_outcomes: summarizeBuckets(aggregate.r3),
    r3_matched_directional_outcomes: summarizeBuckets(aggregate.r3_matched),
    r3_regime_neutral_outcomes: summarizeBuckets(aggregate.r3_regime_neutral),
    r3_regime_neutral_calls: aggregate.r3_regime_neutral_calls,
    regime_direction_agreement_calls: aggregate.regime_direction_agreement_calls,
    regime_direction_conflict_calls: aggregate.regime_direction_conflict_calls,
    regime_direction_agreement_rate: aggregate.regime_only_matched_calls
      ? Number((aggregate.regime_direction_agreement_calls / aggregate.regime_only_matched_calls).toFixed(4)) : null,
    regime_only_baseline_outcomes: summarizeBuckets(aggregate.regime_only),
    regime_only_matched_baseline_outcomes: summarizeBuckets(aggregate.regime_only_matched),
    regime_only_matched_calls: aggregate.regime_only_matched_calls,
    regime_neutral_on_r3_calls: aggregate.regime_neutral_on_r3_calls,
    matched_baseline_call_coverage: aggregate.coverage_calls
      ? Number((aggregate.regime_only_matched_calls / aggregate.coverage_calls).toFixed(4)) : null,
    reasons: aggregate.reasons,
    series_count: all.length
  };
  report.generated_at = new Date().toISOString();
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify({
    report_path: REPORT_PATH,
    aggregate: report.aggregate,
    series: all.map(s => ({ symbol: s.symbol, timeframe: s.timeframe, metrics: s.metrics }))
  }, null, 2) + '\n');
}

main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
