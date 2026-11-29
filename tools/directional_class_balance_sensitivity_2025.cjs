'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  prepare, makeSamples, fitModel, calibrateTemperature, predictRows,
  evaluate, majorityBaseline, emaBaseline
} = require('../src/research/directional-probability-engine.js');

const DATA_DIR = process.env.DIRECTIONAL_2025_DATA_DIR || 'directional_2025_data';
const OUT_DIR = process.env.DIRECTIONAL_2025_REPORT_DIR || 'directional_2025_report';
const HORIZONS = [5, 10, 20];
const WEIGHT_POWERS = [0, 0.5, 1];
const NEUTRAL_BAND_ATR = 0.5;
const TRAIN_START = Date.UTC(2024, 0, 1);
const TRAIN_END = Date.UTC(2024, 11, 31, 23, 59, 59, 999);
const CAL_START = Date.UTC(2025, 0, 1);
const CAL_END = Date.UTC(2025, 2, 31, 23, 59, 59, 999);
const HOLDOUT_START = Date.UTC(2025, 3, 1);
const HOLDOUT_END = Date.UTC(2025, 11, 31, 23, 59, 59, 999);
const CLASS_NAMES = ['DOWN', 'NEUTRAL', 'UP'];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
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
    return { ...row, label, normalized_return: normalizedReturn,
      future_close_time_ms: future.close_time_ms };
  });
}
function classCounts(rows) {
  const counts = { DOWN: 0, NEUTRAL: 0, UP: 0 };
  for (const row of rows) counts[CLASS_NAMES[row.label]]++;
  return counts;
}
function main() {
  assert(fs.existsSync(path.join(DATA_DIR, 'manifest.json')), 'DATASET_MANIFEST_MISSING');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = readJson(path.join(DATA_DIR, 'manifest.json'));
  const data = {
    oneHour: readJson(path.join(DATA_DIR, manifest.series.BTCUSDT_1h.file)),
    fourHour: readJson(path.join(DATA_DIR, manifest.series.BTCUSDT_4h.file)),
    oneDay: readJson(path.join(DATA_DIR, manifest.series.BTCUSDT_1d.file))
  };
  const packs = prepare(data);
  const report = {
    protocol: 'DIRECTIONAL_CLASS_BALANCE_SENSITIVITY_2025_V1',
    purpose: 'DEVELOPMENT_ONLY_HOLDOUT_ALREADY_OPENED',
    source_manifest: manifest,
    instrument: 'BTCUSDT',
    split: {
      training: ['2024-01-01', '2024-12-31'],
      calibration: ['2025-01-01', '2025-03-31'],
      development_evaluation: ['2025-04-01', '2025-12-31']
    },
    neutral_band_atr: NEUTRAL_BAND_ATR,
    class_weight_powers: WEIGHT_POWERS,
    horizons: {}
  };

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
      neutralBandAtr: NEUTRAL_BAND_ATR, includeLabels: false
    });
    assert(holdoutFeatures.every(row => row.label === null && row.normalized_return === null),
      'DEVELOPMENT_FEATURES_CONTAIN_LABELS');
    const holdoutRows = labelHoldoutRows(holdoutFeatures, data.oneHour, horizon);
    const variants = {};

    for (const power of WEIGHT_POWERS) {
      const model = fitModel(trainRows, { classWeightPower: power });
      const calibration = calibrateTemperature(calibrationRows, model);
      const predictions = predictRows(holdoutFeatures, model, calibration.temperature);
      const majority = majorityBaseline(trainRows, holdoutRows);
      const ema = emaBaseline(data, packs, holdoutRows);
      variants[String(power)] = {
        model_version: model.model_version,
        class_weights: model.class_weights,
        calibration,
        prediction_counts: predictions.reduce((acc, p) => {
          acc[p.predicted]++;
          return acc;
        }, { DOWN: 0, NEUTRAL: 0, UP: 0 }),
        metrics: evaluate(predictions, holdoutRows),
        majority_baseline: evaluate(majority, holdoutRows),
        ema200_baseline: evaluate(ema, holdoutRows)
      };
    }
    report.horizons[String(horizon)] = {
      training_n: trainRows.length,
      training_class_counts: classCounts(trainRows),
      calibration_n: calibrationRows.length,
      calibration_class_counts: classCounts(calibrationRows),
      development_n: holdoutRows.length,
      development_actual_class_counts: classCounts(holdoutRows),
      variants
    };
  }

  const out = path.join(OUT_DIR, 'directional_2025_class_balance_sensitivity.json');
  writeJson(out, report);
  process.stdout.write('SENSITIVITY_REPORT_READY ' + path.resolve(out) + '\n');
  for (const horizon of HORIZONS) {
    const variants = report.horizons[String(horizon)].variants;
    for (const power of WEIGHT_POWERS) {
      const v = variants[String(power)];
      process.stdout.write('H' + horizon + ' power=' + power +
        ' acc=' + v.metrics.accuracy.toFixed(4) +
        ' balanced=' + v.metrics.balanced_accuracy.toFixed(4) +
        ' neutralRecall=' + v.metrics.per_class.NEUTRAL.recall.toFixed(4) +
        ' coverage=' + v.metrics.directional_coverage.toFixed(4) + '\n');
    }
  }
}
try { main(); } catch (error) {
  process.stderr.write(String(error && error.stack || error) + '\n');
  process.exitCode = 1;
}
