'use strict';

const CLASS_NAMES = Object.freeze(['DOWN', 'NEUTRAL', 'UP']);
const FEATURE_NAMES = Object.freeze([
  'ret1_atr', 'ret5_atr', 'ret20_atr',
  'ema20_gap_atr', 'ema50_gap_atr', 'ema200_gap_atr',
  'ema50_slope10_atr', 'ema200_slope20_atr',
  'atr_pct', 'body_atr', 'range_atr', 'close_location',
  'volume_ratio20_log',
  'h4_ema50_gap_atr', 'h4_ema200_gap_atr', 'h4_ema50_slope5_atr',
  'd1_ema20_gap_atr', 'd1_ema50_gap_atr', 'd1_ema20_slope5_atr'
]);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function emaSeries(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let current = sum / period;
  out[period - 1] = current;
  const alpha = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    current = values[i] * alpha + current * (1 - alpha);
    out[i] = current;
  }
  return out;
}
function atrSeries(candles, period = 14) {
  const out = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const tr = new Array(candles.length).fill(null);
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i], previousClose = candles[i - 1].close;
    tr[i] = Math.max(c.high - c.low, Math.abs(c.high - previousClose),
      Math.abs(c.low - previousClose));
  }
  let current = 0;
  for (let i = 1; i <= period; i++) current += tr[i];
  current /= period;
  out[period] = current;
  for (let i = period + 1; i < candles.length; i++) {
    current = (current * (period - 1) + tr[i]) / period;
    out[i] = current;
  }
  return out;
}
function validateCandles(candles, stepMs, label) {
  assert(Array.isArray(candles) && candles.length > 250, label + '_INSUFFICIENT_HISTORY');
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    assert(Number.isSafeInteger(c.open_time_ms) && c.close_time_ms === c.open_time_ms + stepMs,
      label + '_TIME_INVALID');
    assert(c.open_time_ms % stepMs === 0, label + '_OFF_GRID');
    assert([c.open, c.high, c.low, c.close, c.volume_base, c.volume_quote].every(Number.isFinite),
      label + '_NON_FINITE');
    assert(c.open > 0 && c.high >= Math.max(c.open, c.close, c.low) &&
      c.low <= Math.min(c.open, c.close, c.high) && c.volume_base >= 0,
      label + '_OHLCV_INVALID');
    if (i) assert(c.open_time_ms - candles[i - 1].open_time_ms === stepMs,
      label + '_GAP_OR_DUPLICATE');
  }
}
function makeIndicatorPack(candles, emaPeriods) {
  const close = candles.map(c => c.close);
  const emas = {};
  for (const period of emaPeriods) emas[period] = emaSeries(close, period);
  return { emas, atr: atrSeries(candles, 14) };
}
function findClosedIndex(candles, cutoffMs, startIndex) {
  let lo = Math.max(0, startIndex || 0), hi = candles.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].close_time_ms <= cutoffMs) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}
function safeRatio(value, denominator) {
  return Number.isFinite(value) && Number.isFinite(denominator) && denominator > 0
    ? value / denominator : null;
}
function featureAt(data, packs, index, h4Index, d1Index) {
  const c = data.oneHour[index];
  const atr = packs.oneHour.atr[index];
  if (!Number.isFinite(atr) || atr <= 0 || index < 200) return null;
  const close = c.close;
  const e20 = packs.oneHour.emas[20][index];
  const e50 = packs.oneHour.emas[50][index];
  const e200 = packs.oneHour.emas[200][index];
  const e50Old = packs.oneHour.emas[50][index - 10];
  const e200Old = packs.oneHour.emas[200][index - 20];
  const priorVolume = data.oneHour.slice(index - 20, index)
    .reduce((sum, row) => sum + row.volume_quote, 0) / 20;
  const range = c.high - c.low;
  const values = {
    ret1_atr: safeRatio(close - data.oneHour[index - 1].close, atr),
    ret5_atr: safeRatio(close - data.oneHour[index - 5].close, atr),
    ret20_atr: safeRatio(close - data.oneHour[index - 20].close, atr),
    ema20_gap_atr: safeRatio(close - e20, atr),
    ema50_gap_atr: safeRatio(close - e50, atr),
    ema200_gap_atr: safeRatio(close - e200, atr),
    ema50_slope10_atr: safeRatio(e50 - e50Old, atr),
    ema200_slope20_atr: safeRatio(e200 - e200Old, atr),
    atr_pct: atr / close,
    body_atr: safeRatio(c.close - c.open, atr),
    range_atr: safeRatio(range, atr),
    close_location: range > 0 ? (c.close - c.low) / range : 0.5,
    volume_ratio20_log: priorVolume > 0 ? Math.log(Math.max(c.volume_quote / priorVolume, 1e-8)) : 0
  };

  const h4 = data.fourHour[h4Index];
  const h4Atr = packs.fourHour.atr[h4Index];
  const h4E50 = packs.fourHour.emas[50][h4Index];
  const h4E200 = packs.fourHour.emas[200][h4Index];
  const h4E50Old = packs.fourHour.emas[50][h4Index - 5];
  values.h4_ema50_gap_atr = safeRatio(h4.close - h4E50, h4Atr);
  values.h4_ema200_gap_atr = safeRatio(h4.close - h4E200, h4Atr);
  values.h4_ema50_slope5_atr = safeRatio(h4E50 - h4E50Old, h4Atr);

  const d1 = data.oneDay[d1Index];
  const d1Atr = packs.oneDay.atr[d1Index];
  const d1E20 = packs.oneDay.emas[20][d1Index];
  const d1E50 = packs.oneDay.emas[50][d1Index];
  const d1E20Old = packs.oneDay.emas[20][d1Index - 5];
  values.d1_ema20_gap_atr = safeRatio(d1.close - d1E20, d1Atr);
  values.d1_ema50_gap_atr = safeRatio(d1.close - d1E50, d1Atr);
  values.d1_ema20_slope5_atr = safeRatio(d1E20 - d1E20Old, d1Atr);

  const vector = FEATURE_NAMES.map(name => values[name]);
  if (vector.some(value => !Number.isFinite(value))) return null;
  return vector.map(value => Math.max(-12, Math.min(12, value)));
}
function prepare(data) {
  validateCandles(data.oneHour, 3600000, '1H');
  validateCandles(data.fourHour, 14400000, '4H');
  validateCandles(data.oneDay, 86400000, '1D');
  return {
    oneHour: makeIndicatorPack(data.oneHour, [20, 50, 200]),
    fourHour: makeIndicatorPack(data.fourHour, [50, 200]),
    oneDay: makeIndicatorPack(data.oneDay, [20, 50])
  };
}
function makeSamples(data, packs, horizon, options = {}) {
  const step = options.stepBars || 5;
  const start = options.startMs || Date.UTC(2024, 0, 1);
  const end = options.endMs || Date.UTC(2024, 12, 31, 23, 59, 59, 999);
  const neutralBand = options.neutralBandAtr ?? 0.5;
  const rows = [];
  let h4Index = -1, d1Index = -1;
  for (let i = 200; i + horizon < data.oneHour.length; i++) {
    const candle = data.oneHour[i];
    const cutoff = candle.close_time_ms;
    if (cutoff < start || cutoff > end || ((i - 200) % step !== 0)) continue;
    h4Index = findClosedIndex(data.fourHour, cutoff, Math.max(0, h4Index));
    d1Index = findClosedIndex(data.oneDay, cutoff, Math.max(0, d1Index));
    if (h4Index < 200 || d1Index < 50) continue;
    const future = data.oneHour[i + horizon];
    if (future.close_time_ms > end) continue;
    const features = featureAt(data, packs, i, h4Index, d1Index);
    if (!features) continue;
    const atr = packs.oneHour.atr[i];
    const normalizedReturn = options.includeLabels === false ? null : ((future.close - candle.close) / atr);
    const label = options.includeLabels === false ? null : (normalizedReturn > neutralBand ? 2 :
      normalizedReturn < -neutralBand ? 0 : 1);
    rows.push({
      index: i,
      decision_time_ms: cutoff,
      close: candle.close,
      atr,
      features,
      label,
      normalized_return: normalizedReturn,
      future_close_time_ms: future.close_time_ms
    });
  }
  return rows;
}
function fitScaler(rows) {
  assert(rows.length >= 30, 'TRAINING_SAMPLE_TOO_SMALL');
  const dimensions = rows[0].features.length;
  const mean = new Array(dimensions).fill(0);
  const std = new Array(dimensions).fill(0);
  for (const row of rows) row.features.forEach((v, i) => { mean[i] += v; });
  for (let i = 0; i < dimensions; i++) mean[i] /= rows.length;
  for (const row of rows) row.features.forEach((v, i) => { std[i] += (v - mean[i]) ** 2; });
  for (let i = 0; i < dimensions; i++) std[i] = Math.sqrt(std[i] / rows.length) || 1;
  return { mean, std };
}
function transform(features, scaler) {
  return features.map((v, i) => Math.max(-6, Math.min(6, (v - scaler.mean[i]) / scaler.std[i])));
}
function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map(v => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map(v => v / sum);
}
function probabilities(features, model, temperature = 1) {
  const x = transform(features, model.scaler);
  const logits = model.weights.map(weights =>
    weights[0] + x.reduce((sum, value, i) => sum + value * weights[i + 1], 0));
  return softmax(logits.map(v => v / temperature));
}
function fitModel(rows, options = {}) {
  assert(rows.length >= 30, 'TRAINING_SAMPLE_TOO_SMALL');
  const scaler = fitScaler(rows);
  const dimensions = rows[0].features.length;
  const weights = Array.from({ length: 3 }, () => new Array(dimensions + 1).fill(0));
  const learningRate = options.learningRate || 0.035;
  const epochs = options.epochs || 450;
  const l2 = options.l2 ?? 0.02;
  const classWeightPower = options.classWeightPower ?? 0;
  assert(Number.isFinite(classWeightPower) && classWeightPower >= 0 && classWeightPower <= 1,
    'CLASS_WEIGHT_POWER_INVALID');
  const classCounts = countLabels(rows);
  const classWeights = Object.fromEntries(CLASS_NAMES.map(name => {
    if (classWeightPower === 0) return [name, 1];
    assert(classCounts[name] > 0, 'TRAINING_CLASS_MISSING_' + name);
    return [name, Math.pow(rows.length / (3 * classCounts[name]), classWeightPower)];
  }));
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradients = Array.from({ length: 3 }, () => new Array(dimensions + 1).fill(0));
    for (const row of rows) {
      const x = [1, ...transform(row.features, scaler)];
      const p = softmax(weights.map(w => w.reduce((sum, value, i) => sum + value * x[i], 0)));
      for (let cls = 0; cls < 3; cls++) {
        const error = (p[cls] - (row.label === cls ? 1 : 0)) * classWeights[CLASS_NAMES[cls]];
        for (let j = 0; j < x.length; j++) gradients[cls][j] += error * x[j];
      }
    }
    for (let cls = 0; cls < 3; cls++) {
      for (let j = 0; j < weights[cls].length; j++) {
        const penalty = j === 0 ? 0 : l2 * weights[cls][j];
        weights[cls][j] -= learningRate * ((gradients[cls][j] / rows.length) + penalty);
      }
    }
  }
  return {
    model_version: classWeightPower === 0 ? 'directional-softmax-logistic-v0.1' : 'directional-softmax-logistic-v0.2-class-balanced',
    feature_names: [...FEATURE_NAMES],
    class_names: [...CLASS_NAMES],
    training_sample_count: rows.length,
    training_class_counts: countLabels(rows),
    scaler,
    weights,
    class_weights: classWeights,
    hyperparameters: { learning_rate: learningRate, epochs, l2, class_weight_power: classWeightPower }
  };
}
function countLabels(rows) {
  const counts = { DOWN: 0, NEUTRAL: 0, UP: 0 };
  for (const row of rows) counts[CLASS_NAMES[row.label]]++;
  return counts;
}
function calibrateTemperature(rows, model) {
  if (rows.length < 50) return { temperature: 1, status: 'INSUFFICIENT_CALIBRATION_SAMPLE', n: rows.length };
  let best = { temperature: 1, loss: Infinity };
  for (let t = 0.5; t <= 3.0001; t += 0.05) {
    const temperature = Number(t.toFixed(2));
    let loss = 0;
    for (const row of rows) {
      const p = probabilities(row.features, model, temperature)[row.label];
      loss -= Math.log(Math.max(p, 1e-12));
    }
    loss /= rows.length;
    if (loss < best.loss) best = { temperature, loss };
  }
  const boundaryHit = best.temperature === 0.5 || best.temperature === 3;
  return {
    temperature: best.temperature,
    status: boundaryHit ? 'CALIBRATION_OPTIMUM_AT_SEARCH_BOUNDARY' : 'CALIBRATED_WITHIN_SEARCH_RANGE',
    boundary_hit: boundaryHit,
    search_bounds: { min_temperature: 0.5, max_temperature: 3 },
    n: rows.length,
    log_loss: best.loss
  };
}
function predictRows(rows, model, temperature) {
  return rows.map(row => {
    const probs = probabilities(row.features, model, temperature);
    const predicted = probs.indexOf(Math.max(...probs));
    return {
      decision_time_ms: row.decision_time_ms,
      index: row.index,
      probabilities: { DOWN: probs[0], NEUTRAL: probs[1], UP: probs[2] },
      predicted: CLASS_NAMES[predicted],
      confidence: probs[predicted]
    };
  });
}
function evaluate(predictions, labelledRows) {
  assert(predictions.length === labelledRows.length, 'PREDICTION_LABEL_COUNT_MISMATCH');
  const confusion = Object.fromEntries(CLASS_NAMES.map(name =>
    [name, Object.fromEntries(CLASS_NAMES.map(other => [other, 0]))]));
  const actualCounts = countLabels(labelledRows);
  let correct = 0, brier = 0, logLoss = 0, directionalN = 0, directionalCorrect = 0;
  const confidenceBins = Array.from({ length: 10 }, () => ({ n: 0, confidence_sum: 0, correct: 0 }));
  let highConfidenceWrong = 0;
  for (let i = 0; i < predictions.length; i++) {
    const p = predictions[i], actual = CLASS_NAMES[labelledRows[i].label];
    confusion[actual][p.predicted]++;
    if (actual === p.predicted) correct++;
    if (p.predicted !== 'NEUTRAL') {
      directionalN++;
      if (p.predicted === actual) directionalCorrect++;
    }
    const probs = [p.probabilities.DOWN, p.probabilities.NEUTRAL, p.probabilities.UP];
    const oneHot = CLASS_NAMES.map(name => name === actual ? 1 : 0);
    for (let k = 0; k < 3; k++) brier += (probs[k] - oneHot[k]) ** 2;
    logLoss -= Math.log(Math.max(p.probabilities[actual], 1e-12));
    const bin = Math.min(9, Math.floor(p.confidence * 10));
    confidenceBins[bin].n++;
    confidenceBins[bin].confidence_sum += p.confidence;
    if (p.predicted === actual) confidenceBins[bin].correct++;
    if (p.confidence >= 0.7 && p.predicted !== actual) highConfidenceWrong++;
  }
  const metrics = {};
  let balancedSum = 0;
  for (const name of CLASS_NAMES) {
    const tp = confusion[name][name];
    const actual = actualCounts[name];
    const predicted = CLASS_NAMES.reduce((sum, actualName) => sum + confusion[actualName][name], 0);
    const precision = predicted ? tp / predicted : null;
    const recall = actual ? tp / actual : null;
    const f1 = precision != null && recall != null && precision + recall > 0
      ? 2 * precision * recall / (precision + recall) : null;
    metrics[name] = { support: actual, precision, recall, f1 };
    if (recall != null) balancedSum += recall;
  }
  const n = predictions.length;
  return {
    n,
    actual_class_counts: actualCounts,
    predicted_class_counts: Object.fromEntries(CLASS_NAMES.map(name =>
      [name, predictions.filter(p => p.predicted === name).length])),
    confusion_matrix_actual_rows_predicted_columns: confusion,
    accuracy: n ? correct / n : null,
    balanced_accuracy: n ? balancedSum / 3 : null,
    per_class: metrics,
    directional_coverage: n ? directionalN / n : null,
    directional_accuracy_when_non_neutral: directionalN ? directionalCorrect / directionalN : null,
    multiclass_brier_score: n ? brier / n : null,
    log_loss: n ? logLoss / n : null,
    confidence_bins: confidenceBins.map((bin, i) => ({
      lower: i / 10, upper: (i + 1) / 10, n: bin.n,
      mean_confidence: bin.n ? bin.confidence_sum / bin.n : null,
      observed_accuracy: bin.n ? bin.correct / bin.n : null
    })),
    high_confidence_wrong_count: highConfidenceWrong
  };
}
function majorityBaseline(trainRows, testRows) {
  const counts = countLabels(trainRows);
  const majority = CLASS_NAMES.reduce((best, name) =>
    counts[name] > counts[best] ? name : best, CLASS_NAMES[0]);
  return testRows.map(row => ({
    predicted: majority,
    probabilities: Object.fromEntries(CLASS_NAMES.map(name => [name, name === majority ? 1 : 0])),
    confidence: 1
  }));
}
function emaBaseline(data, packs, rows) {
  return rows.map(row => {
    const i = row.index;
    const close = data.oneHour[i].close;
    const e50 = packs.oneHour.emas[50][i];
    const e200 = packs.oneHour.emas[200][i];
    const predicted = close > e200 && e50 > e200 ? 'UP' :
      close < e200 && e50 < e200 ? 'DOWN' : 'NEUTRAL';
    return {
      predicted,
      confidence: 1,
      probabilities: Object.fromEntries(CLASS_NAMES.map(name => [name, name === predicted ? 1 : 0]))
    };
  });
}
function blockBootstrapAccuracy(predictions, labels, blockSize = 5, iterations = 500) {
  const n = predictions.length;
  if (n < blockSize * 4) return { status: 'INSUFFICIENT_SAMPLE', n, block_size: blockSize };
  let seed = 20241129;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const scores = [];
  const blocksNeeded = Math.ceil(n / blockSize);
  for (let b = 0; b < iterations; b++) {
    let hits = 0, total = 0;
    for (let k = 0; k < blocksNeeded; k++) {
      const start = Math.floor(random() * Math.max(1, n - blockSize + 1));
      for (let j = start; j < Math.min(n, start + blockSize) && total < n; j++) {
        if (predictions[j].predicted === CLASS_NAMES[labels[j].label]) hits++;
        total++;
      }
    }
    if (total) scores.push(hits / total);
  }
  scores.sort((a, b) => a - b);
  return {
    status: 'BLOCK_BOOTSTRAP',
    n,
    block_size: blockSize,
    iterations,
    accuracy_ci95: [scores[Math.floor(scores.length * 0.025)], scores[Math.min(scores.length - 1, Math.floor(scores.length * 0.975))]]
  };
}

module.exports = {
  CLASS_NAMES, FEATURE_NAMES, prepare, makeSamples, fitModel, calibrateTemperature,
  predictRows, evaluate, majorityBaseline, emaBaseline, blockBootstrapAccuracy
};
