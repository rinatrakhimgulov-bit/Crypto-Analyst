'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  prepare, makeSamples, fitModel, calibrateTemperature, predictRows,
  evaluate, FEATURE_NAMES
} = require('../src/research/directional-probability-engine.js');

function makeSeries(count, stepMs, baseIndex = 0) {
  const rows = [];
  let previous = 100;
  for (let i = 0; i < count; i++) {
    const absolute = baseIndex + i;
    const close = 100 + absolute * 0.002 + 2 * Math.sin(absolute / 19);
    const open = previous;
    rows.push({
      open_time_ms: absolute * stepMs,
      close_time_ms: (absolute + 1) * stepMs,
      open,
      high: Math.max(open, close) + 0.5,
      low: Math.min(open, close) - 0.5,
      close,
      volume_base: 10 + (absolute % 13),
      volume_quote: 1000 + (absolute % 13) * 100
    });
    previous = close;
  }
  return rows;
}
function makeData() {
  return {
    oneHour: makeSeries(6500, 3600000),
    fourHour: makeSeries(1625, 14400000),
    oneDay: makeSeries(280, 86400000)
  };
}

test('feature set is fixed and includes 1H, 4H and 1D context', () => {
  assert.equal(FEATURE_NAMES.length, 19);
  assert.ok(FEATURE_NAMES.includes('ema200_gap_atr'));
  assert.ok(FEATURE_NAMES.includes('h4_ema200_gap_atr'));
  assert.ok(FEATURE_NAMES.includes('d1_ema50_gap_atr'));
});

test('same-cutoff features are prefix-invariant when all future candles change', () => {
  const data = makeData();
  const packs = prepare(data);
  const targetIndex = 6000;
  const cutoff = data.oneHour[targetIndex].close_time_ms;
  const first = makeSamples(data, packs, 5, {
    startMs: cutoff,
    endMs: cutoff + 5 * 3600000,
    stepBars: 5
  });
  assert.ok(first.length > 0);
  assert.equal(first[0].index, targetIndex);

  const changed = {
    oneHour: data.oneHour.map((c, i) => i > targetIndex
      ? { ...c, open: c.open * 1.4, high: c.high * 1.4, low: c.low * 1.4, close: c.close * 1.4 }
      : { ...c }),
    fourHour: data.fourHour.map(c => c.close_time_ms > cutoff
      ? { ...c, open: c.open * 1.3, high: c.high * 1.3, low: c.low * 1.3, close: c.close * 1.3 }
      : { ...c }),
    oneDay: data.oneDay.map(c => c.close_time_ms > cutoff
      ? { ...c, open: c.open * 1.2, high: c.high * 1.2, low: c.low * 1.2, close: c.close * 1.2 }
      : { ...c })
  };
  const changedPacks = prepare(changed);
  const second = makeSamples(changed, changedPacks, 5, {
    startMs: cutoff,
    endMs: cutoff + 5 * 3600000,
    stepBars: 5
  });
  assert.deepEqual(second[0].features, first[0].features);
});

test('training and prediction pipeline is deterministic', () => {
  const data = makeData();
  const packs = prepare(data);
  const rows = makeSamples(data, packs, 5, {
    startMs: data.oneHour[5500].close_time_ms,
    endMs: data.oneHour[5900].close_time_ms,
    stepBars: 5
  });
  assert.ok(rows.length >= 30);
  const modelA = fitModel(rows, { epochs: 50 });
  const modelB = fitModel(rows, { epochs: 50 });
  const weightedRows = rows.map((row, i) => ({ ...row, label: i % 5 === 0 ? 1 : i % 5 <= 2 ? 0 : 2 }));
  const balancedA = fitModel(weightedRows, { epochs: 50, classWeightPower: 0.5 });
  const balancedB = fitModel(weightedRows, { epochs: 50, classWeightPower: 0.5 });
  assert.equal(balancedA.model_version, 'directional-softmax-logistic-v0.2-class-balanced');
  assert.deepEqual(balancedA.weights, balancedB.weights);
  assert.ok(balancedA.class_weights.NEUTRAL > balancedA.class_weights.DOWN);
  assert.equal(balancedA.hyperparameters.class_weight_power, 0.5);

  assert.deepEqual(modelA.weights, modelB.weights);
  const calibration = calibrateTemperature(rows, modelA);
  assert.ok(['INSUFFICIENT_CALIBRATION_SAMPLE', 'CALIBRATION_OPTIMUM_AT_SEARCH_BOUNDARY',
    'CALIBRATED_WITHIN_SEARCH_RANGE'].includes(calibration.status));
  if (calibration.status === 'CALIBRATION_OPTIMUM_AT_SEARCH_BOUNDARY') assert.equal(calibration.boundary_hit, true);
  if (calibration.status === 'CALIBRATED_WITHIN_SEARCH_RANGE') assert.equal(calibration.boundary_hit, false);
  const predictions = predictRows(rows.slice(0, 20), modelA, calibration.temperature);
  assert.equal(predictions.length, 20);
  assert.ok(predictions.every(p =>
    Math.abs(p.probabilities.DOWN + p.probabilities.NEUTRAL + p.probabilities.UP - 1) < 1e-10));
  const metrics = evaluate(predictions, rows.slice(0, 20));
  assert.equal(metrics.n, 20);
  assert.ok(metrics.multiclass_brier_score >= 0);
});

test('holdout feature mode does not calculate forward-return labels', () => {
  const data = makeData();
  const packs = prepare(data);
  const targetIndex = 6000;
  const cutoff = data.oneHour[targetIndex].close_time_ms;
  const rows = makeSamples(data, packs, 20, {
    startMs: cutoff,
    endMs: cutoff + 21 * 3600000,
    stepBars: 20,
    includeLabels: false
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, null);
  assert.equal(rows[0].normalized_return, null);
  assert.ok(Number.isSafeInteger(rows[0].future_close_time_ms));
});

test('missing candle interval is rejected before feature generation', () => {
  const data = makeData();
  data.oneHour.splice(500, 1);
  assert.throws(() => prepare(data), /1H_GAP_OR_DUPLICATE/);
});
