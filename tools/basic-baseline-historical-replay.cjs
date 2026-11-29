'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DATASET_REPOSITORY = 'mestoness/btc-eth-candles-history';
const DATASET_COMMIT = '9ca04178df06ce649f00779a49e11094fe5b1c70';
const RAW_BASE = 'https://raw.githubusercontent.com/' + DATASET_REPOSITORY + '/' + DATASET_COMMIT + '/';
const FILES = {
  BTCUSDT: { '1h': 'BTCUSDT_60.csv', '4h': 'BTCUSDT_240.csv', '1d': 'BTCUSDT_D.csv' },
  ETHUSDT: { '1h': 'ETHUSDT_60.csv', '4h': 'ETHUSDT_240.csv', '1d': 'ETHUSDT_D.csv' }
};
const STEP_MS = { '1h': 3600000, '4h': 14400000, '1d': 86400000 };
const EVALUATION_DAYS = { '1h': 120, '4h': 240, '1d': 365 };
const HORIZONS = [5, 10, 20];
const STRIDE_BARS = 21;
const MIN_HISTORY = 200;
const REPORT_PATH = 'basic_baseline_historical_replay_report.json';
const PREDICTION_DIR = 'basic_baseline_predictions';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function median(values) {
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(6));
}
function ema(values, period) {
  if (!Array.isArray(values) || values.length < period) return [];
  const out = new Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i++) seed += values[i];
  let value = seed / period;
  out[period - 1] = value;
  for (let i = period; i < values.length; i++) {
    value = values[i] * k + value * (1 - k);
    out[i] = value;
  }
  return out;
}
function atr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 1) return [];
  const out = new Array(candles.length).fill(null);
  let sum = 0;
  for (let i = 1; i <= period; i++) {
    const current = candles[i], previousClose = candles[i - 1].close;
    sum += Math.max(current.high - current.low,
      Math.abs(current.high - previousClose), Math.abs(current.low - previousClose));
  }
  let value = sum / period;
  out[period] = value;
  for (let i = period + 1; i < candles.length; i++) {
    const current = candles[i], previousClose = candles[i - 1].close;
    const tr = Math.max(current.high - current.low,
      Math.abs(current.high - previousClose), Math.abs(current.low - previousClose));
    value = (value * (period - 1) + tr) / period;
    out[i] = value;
  }
  return out;
}
function validateRows(rows, timeframe) {
  let invalid = 0, duplicates = 0, gaps = 0, offGrid = 0;
  const step = STEP_MS[timeframe];
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i];
    if (!Number.isSafeInteger(c.open_time_ms) ||
      ![c.open, c.high, c.low, c.close, c.volume_base, c.volume_quote].every(Number.isFinite) ||
      c.open_time_ms <= 0 || c.open <= 0 || c.high <= 0 || c.low <= 0 || c.close <= 0 ||
      c.volume_base < 0 || c.volume_quote < 0 ||
      c.high < Math.max(c.open, c.close, c.low) || c.low > Math.min(c.open, c.close, c.high)) invalid++;
    if (c.open_time_ms % step !== 0) offGrid++;
    if (i > 0) {
      const delta = c.open_time_ms - rows[i - 1].open_time_ms;
      if (delta === 0) duplicates++;
      else if (delta !== step) gaps++;
    }
  }
  return { rows: rows.length, invalid, duplicates, gaps, off_grid: offGrid,
    start: rows.length ? new Date(rows[0].open_time_ms).toISOString() : null,
    end: rows.length ? new Date(rows[rows.length - 1].open_time_ms).toISOString() : null };
}
async function loadRows(file, timeframe) {
  const response = await fetch(RAW_BASE + file);
  assert(response.ok, 'DATASET_DOWNLOAD_FAILED:' + file + ':HTTP_' + response.status);
  const csv = await response.text();
  const lines = csv.trim().split(/\r?\n/);
  const rows = lines.slice(1).filter(Boolean).map(line => {
    const p = line.split(',');
    const open = Number(p[0]);
    return { open_time_ms: open, close_time_ms: open + STEP_MS[timeframe],
      open: Number(p[1]), high: Number(p[2]), low: Number(p[3]), close: Number(p[4]),
      volume_base: Number(p[5]), volume_quote: Number(p[6]) };
  });
  const integrity = validateRows(rows, timeframe);
  assert(rows.length > 300, 'INSUFFICIENT_DATA:' + file);
  assert(integrity.invalid === 0 && integrity.duplicates === 0 &&
    integrity.gaps === 0 && integrity.off_grid === 0,
    'DATA_INTEGRITY_FAILURE:' + file + ':' + JSON.stringify(integrity));
  return { rows, integrity, csv_sha256: sha256(csv) };
}

function buildPrediction(rows, index, timeframe, symbol) {
  const candles = rows.slice(0, index + 1);
  const closes = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume_base);
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const ema200 = ema(closes, 200);
  const atr14 = atr(candles, 14);
  const last = candles[candles.length - 1];
  const lastIndex = candles.length - 1;
  const lastEma20 = ema20[lastIndex];
  const previousEma20 = ema20[lastIndex - 1];
  const lastEma50 = ema50[lastIndex];
  const lastEma200 = ema200[lastIndex];
  const lastAtr = atr14[lastIndex];
  const priorVolumes = volumes.slice(-21, -1);
  const avgPriorVolume = priorVolumes.length
    ? priorVolumes.reduce((sum, value) => sum + value, 0) / priorVolumes.length : null;
  const volumeRatio = Number.isFinite(avgPriorVolume) && avgPriorVolume > 0
    ? last.volume_base / avgPriorVolume : null;

  const ready = [lastEma20, previousEma20, lastEma50, lastAtr].every(Number.isFinite);
  let production = 'WAIT';
  let reason = 'REQUIRED_INDICATORS_NOT_READY';
  if (ready) {
    const above = last.close > lastEma20;
    const below = last.close < lastEma20;
    const rising = lastEma20 > previousEma20;
    const falling = lastEma20 < previousEma20;
    const fastAboveMid = lastEma20 > lastEma50;
    const fastBelowMid = lastEma20 < lastEma50;
    const volumeConfirmed = Number.isFinite(volumeRatio) && volumeRatio >= 1.0;
    if (above && rising && fastAboveMid && volumeConfirmed) {
      production = 'LONG'; reason = 'BASELINE_LONG_CONDITIONS_MET';
    } else if (below && falling && fastBelowMid && volumeConfirmed) {
      production = 'SHORT'; reason = 'BASELINE_SHORT_CONDITIONS_MET';
    } else {
      reason = !Number.isFinite(volumeRatio) ? 'VOLUME_RATIO_UNAVAILABLE'
        : volumeRatio < 1.0 ? 'VOLUME_BELOW_CONFIRMATION_THRESHOLD'
        : 'BASELINE_DIRECTIONAL_CONDITIONS_NOT_MET';
    }
  }

  const withoutVolume = ready
    ? (last.close > lastEma20 && lastEma20 > previousEma20 && lastEma20 > lastEma50 ? 'LONG'
      : last.close < lastEma20 && lastEma20 < previousEma20 && lastEma20 < lastEma50 ? 'SHORT' : 'WAIT')
    : 'WAIT';
  const ema200Trend = Number.isFinite(lastEma200)
    ? (last.close > lastEma200 ? 'LONG' : last.close < lastEma200 ? 'SHORT' : 'WAIT') : 'WAIT';

  return {
    protocol: 'BASIC_BASELINE_PREDICTION_V1',
    symbol, timeframe, index, candle_open_time_ms: last.open_time_ms,
    analysis_as_of_ms: last.close_time_ms + 500,
    close: last.close, atr14: Number.isFinite(lastAtr) ? lastAtr : null,
    ema20: Number.isFinite(lastEma20) ? lastEma20 : null,
    previous_ema20: Number.isFinite(previousEma20) ? previousEma20 : null,
    ema50: Number.isFinite(lastEma50) ? lastEma50 : null,
    ema200: Number.isFinite(lastEma200) ? lastEma200 : null,
    volume_ratio: Number.isFinite(volumeRatio) ? volumeRatio : null,
    volume_baseline_count: priorVolumes.length,
    production_decision: production,
    production_reason: reason,
    comparator_without_volume: withoutVolume,
    comparator_ema200_position: ema200Trend
  };
}

function summarize(values) {
  const clean = values.filter(Number.isFinite);
  return { n: clean.length, positive_rate: clean.length
    ? Number((clean.filter(x => x > 0).length / clean.length).toFixed(4)) : null,
    median_directional_return_atr: median(clean) };
}
function signedReturn(direction, start, future, atrValue) {
  if (!['LONG', 'SHORT'].includes(direction) ||
      ![start, future, atrValue].every(Number.isFinite) || atrValue <= 0) return null;
  return Number((((future - start) / atrValue) * (direction === 'LONG' ? 1 : -1)).toFixed(6));
}
function evaluatePredictions(predictions, rows) {
  const strategies = ['production_decision', 'comparator_without_volume', 'comparator_ema200_position'];
  const output = {};
  for (const strategy of strategies) {
    output[strategy] = { calls: 0, long: 0, short: 0, wait: 0, horizons: {} };
    for (const horizon of HORIZONS) {
      const returns = [];
      for (const prediction of predictions) {
        const direction = prediction[strategy];
        if (direction === 'WAIT') continue;
        const future = rows[prediction.index + horizon];
        if (!future) continue;
        const result = signedReturn(direction, prediction.close, future.close, prediction.atr14);
        if (result !== null) returns.push(result);
      }
      output[strategy].horizons[horizon] = summarize(returns);
    }
    for (const prediction of predictions) {
      const decision = prediction[strategy];
      if (decision === 'WAIT') output[strategy].wait++;
      else {
        output[strategy].calls++;
        output[strategy][decision.toLowerCase()]++;
      }
    }
    output[strategy].coverage = predictions.length
      ? Number((output[strategy].calls / predictions.length).toFixed(4)) : null;
  }
  return output;
}
function nonOverlapping(predictions, horizon) {
  const selected = [];
  let last = -Infinity;
  for (const prediction of predictions) {
    if (prediction.index <= last + horizon) continue;
    selected.push(prediction);
    last = prediction.index;
  }
  return selected;
}

async function replaySeries(symbol, timeframe, file) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const evaluationStart = rows[rows.length - 1].close_time_ms - EVALUATION_DAYS[timeframe] * 86400000;
  const startFound = rows.findIndex(row => row.open_time_ms >= evaluationStart);
  const first = Math.max(MIN_HISTORY - 1, startFound < 0 ? rows.length - 1 : startFound);
  const predictions = [];
  for (let index = first; index < rows.length - Math.max(...HORIZONS); index += STRIDE_BARS) {
    const prediction = buildPrediction(rows, index, timeframe, symbol);
    assert(prediction.analysis_as_of_ms <= rows[index].close_time_ms + 500,
      'PREDICTION_CUTOFF_INVALID:' + symbol + ':' + timeframe + ':' + index);
    predictions.push(prediction);
  }
  const predictionFile = path.join(PREDICTION_DIR, symbol + '_' + timeframe + '.json');
  fs.mkdirSync(PREDICTION_DIR, { recursive: true });
  const payload = { protocol: 'BASIC_BASELINE_PREDICTIONS_V1', symbol, timeframe,
    dataset_commit: DATASET_COMMIT, predictions };
  const predictionBytes = JSON.stringify(payload, null, 2) + '\n';
  fs.writeFileSync(predictionFile, predictionBytes);
  const predictionSeal = { prediction_file: predictionFile,
    prediction_count: predictions.length, predictions_sha256: sha256(predictionBytes),
    future_labels_joined: false, prediction_stride_bars: STRIDE_BARS };
  const outcomes = evaluatePredictions(predictions, rows);
  const nonOverlap = Object.fromEntries(HORIZONS.map(h => [h, nonOverlapping(predictions, h).length]));
  return {
    symbol, timeframe, source: { venue: 'Bybit USDT-M perpetual historical archive',
      repository: DATASET_REPOSITORY, commit: DATASET_COMMIT, file,
      integrity: loaded.integrity, csv_sha256: loaded.csv_sha256 },
    evaluation_window_days: EVALUATION_DAYS[timeframe],
    sample_stride_bars: STRIDE_BARS, prediction_seal: predictionSeal,
    prediction_count: predictions.length, outcomes,
    non_overlapping_prediction_count_by_horizon: nonOverlap
  };
}

async function main() {
  const report = { report_version: 'basic-baseline-historical-replay-v1',
    generated_at: new Date().toISOString(),
    scope: 'Research-only reconstruction of the current production EMA20/EMA50/volume decision rule. No strategy PnL or profitability claim.',
    dataset: { repository: DATASET_REPOSITORY, commit: DATASET_COMMIT,
      venue: 'Bybit USDT-M perpetual historical archive', symbols: ['BTCUSDT', 'ETHUSDT'],
      timeframes: ['1h', '4h', '1d'] },
    methodology: { baseline_rule: 'close vs EMA20 + EMA20 slope + EMA20 vs EMA50 + volume ratio >= 1.0',
      EMA20_seed: 'SMA of first 20 closes, then recursive alpha=2/21',
      EMA50_seed: 'SMA of first 50 closes, then recursive alpha=2/51',
      EMA200_seed: 'SMA of first 200 closes, then recursive alpha=2/201; comparator only',
      ATR14: 'Wilder smoothing seeded by mean true range of bars 1..14',
      volume_ratio: 'latest closed candle base volume / mean of previous 20 closed candles',
      sample_stride_bars: STRIDE_BARS, no_shared_horizon_windows: true,
      horizons_bars: HORIZONS, evaluation_window_days_by_timeframe: EVALUATION_DAYS,
      predictions_sealed_before_labels: true,
      return_definition: 'signed future close-to-close return divided by ATR14 at signal cutoff',
      limitations: ['Historical dataset ends 2025-12-05; this is not a current 2026 regime holdout.',
        'Dataset overlaps historical windows used by earlier project research and is not an independent blind holdout.',
        'No fees, spread, slippage, funding, latency, fills, leverage, liquidation or position sizing.',
        'Close-only outcomes do not model intrabar stop/target path or execution.',
        'EMA200 comparator uses position only and is not a production signal.'] },
    series: {} };
  for (const symbol of Object.keys(FILES)) {
    report.series[symbol] = {};
    for (const timeframe of Object.keys(FILES[symbol])) {
      report.series[symbol][timeframe] = await replaySeries(symbol, timeframe, FILES[symbol][timeframe]);
    }
  }
  const totals = {};
  for (const strategy of ['production_decision', 'comparator_without_volume', 'comparator_ema200_position']) {
    totals[strategy] = { calls: 0, long: 0, short: 0, wait: 0, total_predictions: 0,
      returns: Object.fromEntries(HORIZONS.map(h => [h, []])) };
    for (const symbol of Object.keys(report.series)) {
      for (const timeframe of Object.keys(report.series[symbol])) {
        const series = report.series[symbol][timeframe];
        const rows = (await loadRows(FILES[symbol][timeframe], timeframe)).rows;
        const predictionsFile = fs.readFileSync(series.prediction_seal.prediction_file, 'utf8');
        const predictions = JSON.parse(predictionsFile).predictions;
        for (const p of predictions) {
          totals[strategy].total_predictions++;
          const decision = p[strategy];
          if (decision === 'WAIT') totals[strategy].wait++;
          else { totals[strategy].calls++; totals[strategy][decision.toLowerCase()]++; }
          for (const h of HORIZONS) {
            if (decision === 'WAIT' || !rows[p.index + h]) continue;
            const value = signedReturn(decision, p.close, rows[p.index + h].close, p.atr14);
            if (value !== null) totals[strategy].returns[h].push(value);
          }
        }
      }
    }
    totals[strategy].coverage = totals[strategy].total_predictions
      ? Number((totals[strategy].calls / totals[strategy].total_predictions).toFixed(4)) : null;
    totals[strategy].horizons = Object.fromEntries(HORIZONS.map(h => [h, summarize(totals[strategy].returns[h])]));
    delete totals[strategy].returns;
  }
  report.aggregate = { series_count: 6, strategies: totals };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('Basic baseline historical replay written: ' + REPORT_PATH + '\n');
}

if (require.main === module) main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});

module.exports = { ema, atr, validateRows, buildPrediction, evaluatePredictions, nonOverlapping, signedReturn };
