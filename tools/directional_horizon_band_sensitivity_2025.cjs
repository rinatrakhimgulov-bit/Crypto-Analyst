'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  prepare, makeSamples, fitModel, calibrateTemperature, predictRows,
  evaluate
} = require('../src/research/directional-probability-engine.js');

const DATA_DIR = process.env.DIRECTIONAL_2025_DATA_DIR || 'directional_2025_data';
const OUT_DIR = process.env.DIRECTIONAL_2025_REPORT_DIR || 'directional_2025_report';
const HORIZONS = [5, 10, 20];
const BASE_BAND_ATR = 0.5;
const POLICIES = [
  { id: 'fixed_050', band: h => 0.5 },
  { id: 'sqrt_horizon', band: h => BASE_BAND_ATR * Math.sqrt(h / 5) },
  { id: 'fixed_075', band: h => 0.75 },
  { id: 'fixed_100', band: h => 1.0 }
];
const TRAIN_START = Date.UTC(2024, 0, 1);
const TRAIN_END = Date.UTC(2024, 11, 31, 23, 59, 59, 999);
const CAL_START = Date.UTC(2025, 0, 1);
const CAL_END = Date.UTC(2025, 2, 31, 23, 59, 59, 999);
const HOLDOUT_START = Date.UTC(2025, 3, 1);
const HOLDOUT_END = Date.UTC(2025, 11, 31, 23, 59, 59, 999);
const CLASS_NAMES = ['DOWN', 'NEUTRAL', 'UP'];

function assert(condition, message) { if (!condition) throw new Error(message); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function writeJson(file, value) { fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); }
function countLabels(rows) {
  const out = { DOWN: 0, NEUTRAL: 0, UP: 0 };
  for (const row of rows) out[CLASS_NAMES[row.label]]++;
  return out;
}
function labelRows(rows, oneHour, horizon, band) {
  return rows.map(row => {
    const future = oneHour[row.index + horizon];
    const normalizedReturn = (future.close - row.close) / row.atr;
    const label = normalizedReturn > band ? 2 : normalizedReturn < -band ? 0 : 1;
    return { ...row, label, normalized_return: normalizedReturn,
      future_close_time_ms: future.close_time_ms };
  });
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
    protocol: 'DIRECTIONAL_HORIZON_NEUTRAL_BAND_SENSITIVITY_2025_V1',
    purpose: 'DEVELOPMENT_ONLY_HOLDOUT_ALREADY_OPENED',
    split: { training: ['2024-01-01','2024-12-31'],
      calibration: ['2025-01-01','2025-03-31'],
      development_evaluation: ['2025-04-01','2025-12-31'] },
    label_definition: 'Close-to-close return divided by decision-time 1H ATR(14); labels only opened after feature predictions are generated',
    policies: POLICIES.map(p => ({ id:p.id, formula:p.id==='sqrt_horizon'?'0.5 * sqrt(horizon / 5)':String(p.band(5)) })),
    horizons: {}
  };

  for (const horizon of HORIZONS) {
    const rowsByPolicy = {};
    for (const policy of POLICIES) {
      const band = policy.band(horizon);
      const trainRows = makeSamples(data, packs, horizon, {
        startMs: TRAIN_START, endMs: TRAIN_END, stepBars: 5, neutralBandAtr: band
      });
      const calibrationRows = makeSamples(data, packs, horizon, {
        startMs: CAL_START, endMs: CAL_END, stepBars: 5, neutralBandAtr: band
      });
      const holdoutFeatures = makeSamples(data, packs, horizon, {
        startMs: HOLDOUT_START, endMs: HOLDOUT_END, stepBars: 20,
        neutralBandAtr: band, includeLabels: false
      });
      assert(holdoutFeatures.every(row => row.label === null && row.normalized_return === null),
        'HOLDOUT_LABELS_PRESENT_BEFORE_EVALUATION');
      const model = fitModel(trainRows);
      const calibration = calibrateTemperature(calibrationRows, model);
      const predictions = predictRows(holdoutFeatures, model, calibration.temperature);
      const holdoutRows = labelRows(holdoutFeatures, data.oneHour, horizon, band);
      rowsByPolicy[policy.id] = {
        neutral_band_atr: band,
        training_n: trainRows.length,
        training_class_counts: countLabels(trainRows),
        calibration_n: calibrationRows.length,
        calibration_class_counts: countLabels(calibrationRows),
        calibration,
        holdout_n: holdoutRows.length,
        actual_class_counts: countLabels(holdoutRows),
        predicted_class_counts: predictions.reduce((a,p)=>{a[p.predicted]++;return a;},{DOWN:0,NEUTRAL:0,UP:0}),
        metrics: evaluate(predictions, holdoutRows)
      };
    }
    report.horizons[String(horizon)] = rowsByPolicy;
  }

  const out=path.join(OUT_DIR,'directional_2025_horizon_band_sensitivity.json');
  writeJson(out,report);
  process.stdout.write('BAND_SENSITIVITY_READY '+path.resolve(out)+'\n');
  for(const horizon of HORIZONS){
    for(const policy of POLICIES){
      const v=report.horizons[String(horizon)][policy.id];
      process.stdout.write('H'+horizon+' '+policy.id+' band='+v.neutral_band_atr.toFixed(3)+
        ' acc='+v.metrics.accuracy.toFixed(4)+' balanced='+v.metrics.balanced_accuracy.toFixed(4)+
        ' neutralRecall='+v.metrics.per_class.NEUTRAL.recall.toFixed(4)+
        ' coverage='+v.metrics.directional_coverage.toFixed(4)+'\n');
    }
  }
}
try { main(); } catch(error) {
  process.stderr.write(String(error && error.stack || error)+'\n');
  process.exitCode=1;
}
