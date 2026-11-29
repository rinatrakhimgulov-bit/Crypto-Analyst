'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  prepare, makeSamples, fitModel, calibrateTemperature, predictRows,
  evaluate, majorityBaseline, emaBaseline, blockBootstrapAccuracy
} = require('../src/research/directional-probability-engine.js');

const DATA_DIR = process.env.DIRECTIONAL_2024_DATA_DIR || 'directional_2024_data';
const OUT_DIR = process.env.DIRECTIONAL_2024_REPORT_DIR || 'directional_2024_report';
const HORIZONS = [5, 10, 20];
const NEUTRAL_BAND_ATR = 0.5;
const TRAIN_START = Date.UTC(2024, 0, 1);
const TRAIN_END = Date.UTC(2024, 3, 30, 23, 59, 59, 999);
const CAL_START = Date.UTC(2024, 4, 1);
const CAL_END = Date.UTC(2024, 5, 30, 23, 59, 59, 999);
const HOLDOUT_START = Date.UTC(2024, 6, 1);
const HOLDOUT_END = Date.UTC(2024, 11, 31, 23, 59, 59, 999);
const CLASS_NAMES = ['DOWN', 'NEUTRAL', 'UP'];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function hashFile(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
function labelHoldoutRows(rows, oneHour, horizon) {
  return rows.map(row => {
    const future = oneHour[row.index + horizon];
    const normalizedReturn = (future.close - row.close) / row.atr;
    const label = normalizedReturn > NEUTRAL_BAND_ATR ? 2 :
      normalizedReturn < -NEUTRAL_BAND_ATR ? 0 : 1;
    return {
      ...row,
      label,
      normalized_return: normalizedReturn,
      future_close_time_ms: future.close_time_ms
    };
  });
}
function monthBreakdown(predictions, labelledRows) {
  const groups = new Map();
  for (let i = 0; i < predictions.length; i++) {
    const month = new Date(labelledRows[i].decision_time_ms).toISOString().slice(0, 7);
    if (!groups.has(month)) groups.set(month, { predictions: [], rows: [] });
    groups.get(month).predictions.push(predictions[i]);
    groups.get(month).rows.push(labelledRows[i]);
  }
  return Object.fromEntries([...groups.entries()].map(([month, group]) =>
    [month, evaluate(group.predictions, group.rows)]));
}
function baselineReport(predictions, labelledRows) {
  return evaluate(predictions, labelledRows);
}
function makeHoldoutSeal(hashes) {
  const canonical = JSON.stringify(hashes);
  return {
    sealed_at_utc: new Date().toISOString(),
    artifacts: hashes,
    seal_sha256: crypto.createHash('sha256').update(canonical).digest('hex')
  };
}
async function main() {
  assert(fs.existsSync(path.join(DATA_DIR, 'manifest.json')), 'DATASET_MANIFEST_MISSING');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = readJson(path.join(DATA_DIR, 'manifest.json'));
  assert(manifest.dataset === 'Binance USD-M official monthly klines archive',
    'UNEXPECTED_DATASET_SOURCE');
  const data = {
    oneHour: readJson(path.join(DATA_DIR, manifest.series.BTCUSDT_1h.file)),
    fourHour: readJson(path.join(DATA_DIR, manifest.series.BTCUSDT_4h.file)),
    oneDay: readJson(path.join(DATA_DIR, manifest.series.BTCUSDT_1d.file))
  };
  const packs = prepare(data);
  const report = {
    protocol: 'DIRECTIONAL_BLIND_TEST_2024_V1',
    source: manifest,
    instrument: 'BTCUSDT',
    primary_timeframe: '1h',
    context_timeframes: ['4h', '1d'],
    horizons_bars: HORIZONS,
    neutral_band_atr: NEUTRAL_BAND_ATR,
    split: {
      warmup_only: ['2023-10-01', '2023-12-31'],
      training: ['2024-01-01', '2024-04-30'],
      calibration: ['2024-05-01', '2024-06-30'],
      blind_holdout: ['2024-07-01', '2024-12-31']
    },
    sampling: {
      training_step_bars: 5,
      calibration_step_bars: 5,
      holdout_step_bars: 20,
      holdout_non_overlap_horizon: true
    },
    feature_names: null,
    horizons: {},
    holdout_seal: null,
    limitations: [
      'Historical Binance USD-M archive is not the application live feed.',
      'Directional classification is not a trade simulation or PnL result.',
      'The first experiment is BTCUSDT only; cross-asset generalization is not tested.',
      'The model is a research baseline and is not connected to production decisions.'
    ]
  };
  const artifactHashes = {};

  for (const horizon of HORIZONS) {
    const trainRows = makeSamples(data, packs, horizon, {
      startMs: TRAIN_START, endMs: TRAIN_END, stepBars: 5,
      neutralBandAtr: NEUTRAL_BAND_ATR
    });
    const calibrationRows = makeSamples(data, packs, horizon, {
      startMs: CAL_START, endMs: CAL_END, stepBars: 5,
      neutralBandAtr: NEUTRAL_BAND_ATR
    });
    const holdoutFeatures = makeSamples(data, packs, horizon, {
      startMs: HOLDOUT_START, endMs: HOLDOUT_END, stepBars: 20,
      neutralBandAtr: NEUTRAL_BAND_ATR,
      includeLabels: false
    });
    assert(trainRows.length >= 30, 'TRAINING_ROWS_TOO_FEW_H' + horizon);
    assert(calibrationRows.length >= 30, 'CALIBRATION_ROWS_TOO_FEW_H' + horizon);
    assert(holdoutFeatures.length >= 30, 'HOLDOUT_ROWS_TOO_FEW_H' + horizon);

    const model = fitModel(trainRows);
    const calibration = calibrateTemperature(calibrationRows, model);
    const temperature = calibration.temperature;
    const predictions = predictRows(holdoutFeatures, model, temperature);

    const modelPath = path.join(OUT_DIR, 'model_h' + horizon + '.json');
    const predictionsPath = path.join(OUT_DIR, 'holdout_predictions_h' + horizon + '.json');
    writeJson(modelPath, {
      ...model,
      horizon_bars: horizon,
      neutral_band_atr: NEUTRAL_BAND_ATR,
      calibration,
      training_window: ['2024-01-01', '2024-04-30'],
      calibration_window: ['2024-05-01', '2024-06-30']
    });
    writeJson(predictionsPath, {
      protocol: 'DIRECTIONAL_BLIND_TEST_2024_V1',
      horizon_bars: horizon,
      model_version: model.model_version,
      temperature,
      prediction_count: predictions.length,
      predictions
    });
    artifactHashes['model_h' + horizon] = hashFile(modelPath);
    artifactHashes['predictions_h' + horizon] = hashFile(predictionsPath);

    report.feature_names = model.feature_names;
    report.horizons[String(horizon)] = {
      training: { n: trainRows.length, class_counts: model.training_class_counts },
      calibration: { n: calibrationRows.length, class_counts: calibrationRows.length
        ? { DOWN: calibrationRows.filter(r => r.label === 0).length,
          NEUTRAL: calibrationRows.filter(r => r.label === 1).length,
          UP: calibrationRows.filter(r => r.label === 2).length } : {} },
      calibration_result: calibration,
      holdout: {
        prediction_count: predictions.length,
        prediction_file: path.basename(predictionsPath),
        model_file: path.basename(modelPath)
      }
    };
  }

  report.holdout_seal = makeHoldoutSeal(artifactHashes);
  const sealPath = path.join(OUT_DIR, 'holdout_seal.json');
  writeJson(sealPath, report.holdout_seal);
  report.artifact_hashes = artifactHashes;
  report.artifact_hashes.holdout_seal = hashFile(sealPath);

  // The blind predictions and model artefacts are now persisted and hashed.
  // Only below this point are holdout future closes read to create evaluation labels.
  for (const horizon of HORIZONS) {
    const key = String(horizon);
    const predictionsEnvelope = readJson(path.join(OUT_DIR, 'holdout_predictions_h' + horizon + '.json'));
    const predictionRows = predictionsEnvelope.predictions;
    const holdoutRows = predictionRows.map(p => ({
      index: p.index,
      decision_time_ms: p.decision_time_ms,
      close: data.oneHour[p.index].close,
      atr: packs.oneHour.atr[p.index]
    }));
    const labelledRows = labelHoldoutRows(holdoutRows, data.oneHour, horizon);

    const modelArtifact = readJson(path.join(OUT_DIR, 'model_h' + horizon + '.json'));
    const model = {
      scaler: modelArtifact.scaler,
      weights: modelArtifact.weights
    };
    const trainRows = makeSamples(data, packs, horizon, {
      startMs: TRAIN_START, endMs: TRAIN_END, stepBars: 5,
      neutralBandAtr: NEUTRAL_BAND_ATR
    });
    const complexPredictions = predictionRows;
    const majority = majorityBaseline(trainRows, labelledRows);
    const ema = emaBaseline(data, packs, holdoutRows);
    const mainMetrics = evaluate(complexPredictions, labelledRows);
    const majorityMetrics = baselineReport(majority, labelledRows);
    const emaMetrics = baselineReport(ema, labelledRows);

    report.horizons[key].holdout = {
      ...report.horizons[key].holdout,
      metrics: mainMetrics,
      majority_baseline: majorityMetrics,
      ema200_trend_baseline: emaMetrics,
      accuracy_block_bootstrap_95: blockBootstrapAccuracy(complexPredictions, labelledRows),
      monthly: monthBreakdown(complexPredictions, labelledRows),
      model_artifact_sha256: artifactHashes['model_h' + horizon],
      predictions_artifact_sha256: artifactHashes['predictions_h' + horizon]
    };
  }

  const reportPath = path.join(OUT_DIR, 'directional_blind_test_2024_report.json');
  writeJson(reportPath, report);
  process.stdout.write('REPORT_READY ' + path.resolve(reportPath) + '\n');
  for (const horizon of HORIZONS) {
    const h = report.horizons[String(horizon)].holdout;
    process.stdout.write('H' + horizon + ' n=' + h.metrics.n +
      ' accuracy=' + h.metrics.accuracy.toFixed(4) +
      ' balanced=' + h.metrics.balanced_accuracy.toFixed(4) +
      ' coverage=' + h.metrics.directional_coverage.toFixed(4) + '\n');
  }
}
main().catch(error => {
  process.stderr.write(String(error && error.stack || error) + '\n');
  process.exitCode = 1;
});
