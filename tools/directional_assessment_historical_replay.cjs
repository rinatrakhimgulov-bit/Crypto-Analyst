'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  loadRows, runStructure, runZones, runAnalyticalContext, FILES, LAG, QUALITY
} = require('./shadow_context_replay_base.cjs');
const DirectionalAssessmentEngine = require('../src/analysis/directional-assessment-engine.js');

const DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const OUT_DIR = process.env.DIRECTIONAL_ASSESSMENT_REPLAY_DIR || 'directional_assessment_replay';
const HORIZONS = [5, 10, 20];
const STRIDE_BARS = 21;
const WARMUP_BARS = 260;
const CLASSES = ['UP', 'DOWN', 'NEUTRAL'];
const POLICY = Object.freeze({
  version: 'directional-assessment-v1',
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
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
function trueRange(current, previous) {
  return Math.max(
    current.high - current.low,
    Math.abs(current.high - previous.close),
    Math.abs(current.low - previous.close)
  );
}
function atr14At(rows, index) {
  const start = Math.max(1, index - 13);
  let total = 0, count = 0;
  for (let i = start; i <= index; i++) {
    total += trueRange(rows[i], rows[i - 1]);
    count++;
  }
  return count ? total / count : 0;
}
function labelAt(rows, index, horizon) {
  const atr = atr14At(rows, index);
  if (!(atr > 0) || !rows[index + horizon]) return null;
  const moveAtr = (rows[index + horizon].close - rows[index].close) / atr;
  if (moveAtr >= 0.5) return 'UP';
  if (moveAtr <= -0.5) return 'DOWN';
  return 'NEUTRAL';
}
function majorityAt(rows, index, horizon) {
  const counts = { UP: 0, DOWN: 0, NEUTRAL: 0 };
  const start = Math.max(14, index - 260);
  for (let j = start; j + horizon <= index; j++) {
    const label = labelAt(rows, j, horizon);
    if (label) counts[label]++;
  }
  return CLASSES.slice().sort((a, b) => counts[b] - counts[a] || CLASSES.indexOf(a) - CLASSES.indexOf(b))[0];
}
function ema200At(rows, index) {
  const alpha = 2 / 201;
  let ema = rows[0].close;
  for (let i = 1; i <= index; i++) ema = rows[i].close * alpha + ema * (1 - alpha);
  return rows[index].close >= ema ? 'UP' : 'DOWN';
}
function confusionMetrics(records, predictedKey, actualKey) {
  const matrix = Object.fromEntries(CLASSES.map(actual => [actual, Object.fromEntries(CLASSES.map(predicted => [predicted, 0]))]));
  const actualCounts = Object.fromEntries(CLASSES.map(k => [k, 0]));
  const predictedCounts = Object.fromEntries(CLASSES.map(k => [k, 0]));
  let correct = 0, directionalN = 0, directionalCorrect = 0;
  for (const row of records) {
    const actual = row[actualKey], predicted = row[predictedKey];
    if (!CLASSES.includes(actual) || !CLASSES.includes(predicted)) continue;
    matrix[actual][predicted]++;
    actualCounts[actual]++;
    predictedCounts[predicted]++;
    if (actual === predicted) correct++;
    if (predicted !== 'NEUTRAL') {
      directionalN++;
      if (actual === predicted) directionalCorrect++;
    }
  }
  const perClass = {};
  const recalls = [];
  for (const k of CLASSES) {
    const tp = matrix[k][k];
    const fp = CLASSES.reduce((sum, actual) => sum + matrix[actual][k], 0) - tp;
    const fn = CLASSES.reduce((sum, predicted) => sum + matrix[k][predicted], 0) - tp;
    const precision = tp + fp ? tp / (tp + fp) : null;
    const recall = tp + fn ? tp / (tp + fn) : null;
    const f1 = precision != null && recall != null && precision + recall ? 2 * precision * recall / (precision + recall) : null;
    perClass[k] = { precision, recall, f1, support: actualCounts[k] };
    if (recall != null) recalls.push(recall);
  }
  const n = records.length;
  return {
    n,
    accuracy: n ? correct / n : null,
    balanced_accuracy: recalls.length ? recalls.reduce((a, b) => a + b, 0) / recalls.length : null,
    directional_coverage: n ? directionalN / n : null,
    directional_accuracy_when_non_neutral: directionalN ? directionalCorrect / directionalN : null,
    actual_class_counts: actualCounts,
    predicted_class_counts: predictedCounts,
    confusion_matrix: matrix,
    per_class: perClass
  };
}
function buildEvidenceEnvelope(snapshot, timeframe, asOf) {
  return {
    status: 'VALID',
    completeness: 'PARTIAL',
    snapshot_id: snapshot.snapshot_id,
    symbol: snapshot.canonical_symbol,
    timeframe,
    analysis_as_of_ms: asOf,
    decision_authority: 'READ_ONLY_NO_SIGNAL',
    module_statuses: {
      structure: { state: 'UNAVAILABLE', reason: 'NOT_INCLUDED_IN_R3_DOMAIN_REPLAY' },
      zones: { state: 'UNAVAILABLE', reason: 'NOT_INCLUDED_IN_R3_DOMAIN_REPLAY' },
      breakout_quality: { state: 'VALID' },
      regime: { state: 'VALID' },
      impulse: { state: 'VALID' },
      setups: { state: 'UNAVAILABLE', reason: 'NOT_INCLUDED_IN_R3_DOMAIN_REPLAY' },
      shadow_decision: { state: 'UNAVAILABLE', reason: 'NOT_INCLUDED_IN_R3_DOMAIN_REPLAY' },
      entry_readiness: { state: 'UNAVAILABLE', reason: 'NOT_INCLUDED_IN_R3_DOMAIN_REPLAY' }
    }
  };
}
function makePrediction(rows, index, symbol, timeframe) {
  const end = rows[index];
  const asOf = end.close_time_ms + LAG;
  const snapshotId = 'r3-historical:' + symbol + ':' + timeframe + ':' + end.close_time_ms;
  const structure = runStructure(
    rows.slice(index - WARMUP_BARS + 1, index + 1),
    symbol, timeframe, asOf, snapshotId, 2, 'binance-um-archive', 'binance'
  );
  const zones = runZones(structure, symbol, timeframe);
  const context = runAnalyticalContext(structure, zones);
  const evidence = buildEvidenceEnvelope(structure.snapshot, timeframe, asOf);
  const result = DirectionalAssessmentEngine.analyze({
    policy: POLICY,
    snapshot: structure.snapshot,
    quality_report: structure.quality,
    timeframe,
    analysis_as_of_ms: asOf,
    regime: context.regime,
    impulse: context.impulse,
    breakout_quality: context.breakoutQuality,
    causal_evidence: evidence
  });
  assert(result.status === 'VALID',
    'R3 blocked ' + symbol + ' ' + timeframe + ' at ' + asOf + ': ' + JSON.stringify(result.admission && result.admission.reasons));
  assert(result.decision_authority === 'READ_ONLY_NO_SIGNAL' && result.probability === null,
    'R3 decision authority/probability contract changed');
  const bias = result.bias === 'UP' ? 'UP' : result.bias === 'DOWN' ? 'DOWN' : 'NEUTRAL';
  return {
    symbol, timeframe, index, close_time_ms: end.close_time_ms, analysis_as_of_ms: asOf,
    bias, completeness: result.completeness, reasons: result.reasons,
    evidence_domains: result.evidence_domains,
    diagnostics: result.diagnostics,
    atr14: atr14At(rows, index),
    ema200_baseline: ema200At(rows, index),
    majority_baseline: Object.fromEntries(HORIZONS.map(h => [h, majorityAt(rows, index, h)]))
  };
}
async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const metadataPath = path.join(DATA_DIR, 'metadata.json');
  assert(fs.existsSync(metadataPath), 'BINANCE_ARCHIVE_METADATA_MISSING');
  const metadataBytes = fs.readFileSync(metadataPath);
  const metadata = JSON.parse(metadataBytes.toString('utf8'));
  const allRows = {};
  const predictions = [];

  for (const symbol of Object.keys(FILES)) {
    allRows[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      const loaded = await loadRows(FILES[symbol][timeframe], timeframe);
      const rows = loaded.rows;
      allRows[symbol][timeframe] = { rows, integrity: loaded.integrity };
      const lastIndex = rows.length - Math.max(...HORIZONS) - 1;
      const indices = [];
      for (let i = WARMUP_BARS; i <= lastIndex; i += STRIDE_BARS) indices.push(i);
      assert(indices.length >= 10, 'INSUFFICIENT_R3_SAMPLES_' + symbol + '_' + timeframe);
      for (const index of indices) {
        const prediction = makePrediction(rows, index, symbol, timeframe);
        predictions.push({
          ...prediction,
          majority_baseline: prediction.majority_baseline,
          ema200_baseline: prediction.ema200_baseline
        });
      }
    }
  }

  const predictionsPath = path.join(OUT_DIR, 'directional_assessment_holdout_predictions.json');
  writeJson(predictionsPath, {
    protocol: 'R3_DIRECTIONAL_ASSESSMENT_HISTORICAL_REPLAY_V1',
    engine_version: DirectionalAssessmentEngine.ENGINE_VERSION,
    policy_version: DirectionalAssessmentEngine.POLICY_VERSION,
    stride_bars: STRIDE_BARS,
    predictions
  });
  const predictionsHash = sha256(fs.readFileSync(predictionsPath));
  const seal = {
    protocol: 'R3_DIRECTIONAL_ASSESSMENT_HISTORICAL_REPLAY_V1',
    sealed_at: new Date().toISOString(),
    engine_version: DirectionalAssessmentEngine.ENGINE_VERSION,
    policy_version: DirectionalAssessmentEngine.POLICY_VERSION,
    data_manifest_sha256: sha256(metadataBytes),
    predictions_sha256: predictionsHash,
    prediction_count: predictions.length,
    evidence_envelope: 'SYNTHETIC_PARTIAL_SCOPE_MATCHED_R2_WRAPPER',
    future_labels_joined: false
  };
  writeJson(path.join(OUT_DIR, 'holdout_seal.json'), seal);

  const outcomes = [];
  for (const prediction of predictions) {
    const rows = allRows[prediction.symbol][prediction.timeframe].rows;
    for (const horizon of HORIZONS) {
      const actual = labelAt(rows, prediction.index, horizon);
      if (!actual) continue;
      outcomes.push({
        ...prediction,
        horizon,
        actual,
        predicted: prediction.bias,
        majority_predicted: prediction.majority_baseline[horizon],
        ema200_predicted: prediction.ema200_baseline
      });
    }
  }

  const results = {};
  for (const symbol of Object.keys(FILES)) {
    results[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      results[symbol][timeframe] = {};
      for (const horizon of HORIZONS) {
        const rows = outcomes.filter(x => x.symbol === symbol && x.timeframe === timeframe && x.horizon === horizon);
        results[symbol][timeframe][horizon] = {
          r3: confusionMetrics(rows.map(x => ({ prediction: x.predicted, actual: x.actual })), 'prediction', 'actual'),
          rolling_majority: confusionMetrics(rows.map(x => ({ prediction: x.majority_predicted, actual: x.actual })), 'prediction', 'actual'),
          ema200: confusionMetrics(rows.map(x => ({ prediction: x.ema200_predicted, actual: x.actual })), 'prediction', 'actual')
        };
      }
    }
  }

  const report = {
    protocol: 'R3_DIRECTIONAL_ASSESSMENT_HISTORICAL_REPLAY_V1',
    engine_version: DirectionalAssessmentEngine.ENGINE_VERSION,
    policy_version: DirectionalAssessmentEngine.POLICY_VERSION,
    data_source: metadata.source,
    data_manifest_sha256: seal.data_manifest_sha256,
    prediction_seal: seal,
    sampling: {
      warmup_bars: WARMUP_BARS,
      stride_bars: STRIDE_BARS,
      horizons: HORIZONS,
      no_shared_horizon_windows: true,
      decision_rule: 'only closed candles; analysis_as_of = last close + 500ms'
    },
    evidence_scope: {
      mode: 'SYNTHETIC_PARTIAL_SCOPE_MATCHED_R2_WRAPPER',
      modules_used: ['regime', 'impulse', 'breakout_quality'],
      modules_not_included: ['structure', 'zones', 'setups', 'shadow_decision', 'entry_readiness'],
      completeness: 'PARTIAL',
      note: 'The three analytical modules are executed on real Binance OHLCV history. A synthetic, scope-matched R2 envelope is used because the current CausalEvidencePipeline B1 provenance contract is Bybit-specific. This replay does not validate live provider quality or the complete R2 pipeline.'
    },
    source_series: metadata.series.map(s => ({
      symbol: s.symbol, timeframe: s.timeframe, rows: s.rows,
      start: s.start, end: s.end, archive_count: s.archive_count,
      missing_archives: s.missing_archives.length
    })),
    sample_counts: predictions.reduce((acc, p) => {
      const key = p.symbol + ':' + p.timeframe;
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {}),
    metrics: results,
    limitations: [
      'This is a directional assessment replay, not a PnL backtest.',
      'The R2 evidence envelope is synthetic and partial; full provider-specific B1/R2 validation is not performed.',
      'The model is diagnostic only and has no probability calibration.',
      'No fees, spread, slippage, funding, leverage, sizing, liquidation or drawdown are modeled.',
      'Only BTCUSDT and ETHUSDT are tested.'
    ]
  };
  writeJson(path.join(OUT_DIR, 'directional_assessment_historical_replay_report.json'), report);
  writeJson(path.join(OUT_DIR, 'directional_assessment_historical_replay_outcomes.json'), outcomes);
  process.stdout.write(JSON.stringify({
    protocol: report.protocol,
    engine_version: report.engine_version,
    sample_counts: report.sample_counts,
    sealed_predictions_sha256: predictionsHash,
    metrics_written: true
  }, null, 2) + '\n');
}
if (require.main === module) {
  main().catch(error => {
    process.stderr.write((error && error.stack) || String(error));
    process.exitCode = 1;
  });
}
module.exports = {
  atr14At, labelAt, majorityAt, ema200At, confusionMetrics, buildEvidenceEnvelope,
  HORIZONS, STRIDE_BARS, WARMUP_BARS, CLASSES
};
