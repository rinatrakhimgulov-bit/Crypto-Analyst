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
const MIN_HISTORY = 200;
const ANALYSIS_WINDOW_RAW_BARS = 400;
const ANALYSIS_WINDOW_CLOSED_BARS = ANALYSIS_WINDOW_RAW_BARS - 1;
const REPORT_PATH = 'basic_baseline_causal_replay_v2_report.json';
const PREDICTION_DIR = 'basic_baseline_causal_predictions_v2';
const STRATEGIES = [
  'production_decision',
  'comparator_without_volume',
  'comparator_ema50_trend',
  'comparator_ema200_trend',
  'comparator_simple_majority'
];

function assert(condition, message) { if (!condition) throw new Error(message); }
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function median(values) {
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(6));
}
function ema(values, period) {
  if (!Array.isArray(values) || values.length < period) return [];
  const out = new Array(values.length).fill(null);
  const alpha = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i++) seed += values[i];
  let value = seed / period;
  out[period - 1] = value;
  for (let i = period; i < values.length; i++) {
    value = values[i] * alpha + value * (1 - alpha);
    out[i] = value;
  }
  return out;
}
function atr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 1) return [];
  const out = new Array(candles.length).fill(null);
  let seed = 0;
  for (let i = 1; i <= period; i++) {
    const c = candles[i], prev = candles[i - 1].close;
    seed += Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
  }
  let value = seed / period;
  out[period] = value;
  for (let i = period + 1; i < candles.length; i++) {
    const c = candles[i], prev = candles[i - 1].close;
    const tr = Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
    value = (value * (period - 1) + tr) / period;
    out[i] = value;
  }
  return out;
}
function computeIndicators(rows) {
  return {
    ema20: ema(rows.map(x => x.close), 20),
    ema50: ema(rows.map(x => x.close), 50),
    ema200: ema(rows.map(x => x.close), 200),
    atr14: atr(rows, 14)
  };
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
    if (i) {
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
function classifyBaseline(rows, index) {
  const c = rows[index];
  const windowStart = Math.max(0, index + 1 - ANALYSIS_WINDOW_CLOSED_BARS);
  const windowRows = rows.slice(windowStart, index + 1);
  const localIndex = windowRows.length - 1;
  const indicators = computeIndicators(windowRows);
  const e20 = indicators.ema20[localIndex], e20Prev = indicators.ema20[localIndex - 1];
  const e50 = indicators.ema50[localIndex], e50Prev = indicators.ema50[localIndex - 1];
  const e200 = indicators.ema200[localIndex], e200Prev = indicators.ema200[localIndex - 1];
  const atr14 = indicators.atr14[localIndex];
  const priorVolumes = windowRows.slice(Math.max(0, localIndex - 20), localIndex).map(x => x.volume_base);
  const avgPrior = priorVolumes.length
    ? priorVolumes.reduce((sum, v) => sum + v, 0) / priorVolumes.length : null;
  const volumeRatio = Number.isFinite(avgPrior) && avgPrior > 0 ? c.volume_base / avgPrior : null;
  const ready = [e20, e20Prev, e50, atr14].every(Number.isFinite);
  let production = 'WAIT';
  let reason = 'REQUIRED_INDICATORS_NOT_READY';
  if (ready) {
    const above = c.close > e20, below = c.close < e20;
    const rising = e20 > e20Prev, falling = e20 < e20Prev;
    const fastAboveMid = e20 > e50, fastBelowMid = e20 < e50;
    const volumeConfirmed = Number.isFinite(volumeRatio) && priorVolumes.length > 0 && volumeRatio >= 1.0;
    if (above && rising && fastAboveMid && volumeConfirmed) {
      production = 'LONG'; reason = 'BASELINE_LONG_CONDITIONS_MET';
    } else if (below && falling && fastBelowMid && volumeConfirmed) {
      production = 'SHORT'; reason = 'BASELINE_SHORT_CONDITIONS_MET';
    } else {
      const reasons = [];
      if (!above && !below) reasons.push('PRICE_AT_EMA20');
      else if (above && !rising) reasons.push('EMA20_NOT_RISING');
      else if (below && !falling) reasons.push('EMA20_NOT_FALLING');
      if (above && !fastAboveMid) reasons.push('EMA20_NOT_ABOVE_EMA50');
      if (below && !fastBelowMid) reasons.push('EMA20_NOT_BELOW_EMA50');
      if (!Number.isFinite(volumeRatio)) reasons.push('VOLUME_RATIO_UNAVAILABLE');
      else if (volumeRatio < 1.0) reasons.push('VOLUME_BELOW_CONFIRMATION_THRESHOLD');
      reason = reasons[0] || 'BASELINE_CONDITIONS_NOT_MET';
    }
  }

  const withoutVolume = ready
    ? (c.close > e20 && e20 > e20Prev && e20 > e50 ? 'LONG'
      : c.close < e20 && e20 < e20Prev && e20 < e50 ? 'SHORT' : 'WAIT')
    : 'WAIT';
  const ema50Trend = Number.isFinite(e50) && Number.isFinite(e50Prev)
    ? (c.close > e50 && e50 > e50Prev ? 'LONG'
      : c.close < e50 && e50 < e50Prev ? 'SHORT' : 'WAIT') : 'WAIT';
  const ema200Trend = Number.isFinite(e200) && Number.isFinite(e200Prev)
    ? (c.close > e200 && e200 > e200Prev ? 'LONG'
      : c.close < e200 && e200 < e200Prev ? 'SHORT' : 'WAIT') : 'WAIT';
  const votes = [withoutVolume, ema50Trend, ema200Trend];
  const longs = votes.filter(x => x === 'LONG').length;
  const shorts = votes.filter(x => x === 'SHORT').length;
  const majority = longs >= 2 ? 'LONG' : shorts >= 2 ? 'SHORT' : 'WAIT';

  return {
    index, candle_open_time_ms: c.open_time_ms, analysis_as_of_ms: c.close_time_ms + 500,
    close: c.close, atr14: Number.isFinite(atr14) ? atr14 : null,
    ema20: Number.isFinite(e20) ? e20 : null,
    previous_ema20: Number.isFinite(e20Prev) ? e20Prev : null,
    ema50: Number.isFinite(e50) ? e50 : null,
    previous_ema50: Number.isFinite(e50Prev) ? e50Prev : null,
    ema200: Number.isFinite(e200) ? e200 : null,
    previous_ema200: Number.isFinite(e200Prev) ? e200Prev : null,
    volume_ratio: Number.isFinite(volumeRatio) ? volumeRatio : null,
    volume_baseline_count: priorVolumes.length,
    production_decision: production,
    production_reason: reason,
    comparator_without_volume: withoutVolume,
    comparator_ema50_trend: ema50Trend,
    comparator_ema200_trend: ema200Trend,
    comparator_simple_majority: majority
  };
}
function forwardStats(event, rows, horizon) {
  const end = Math.min(rows.length - 1, event.index + horizon);
  if (end <= event.index || !Number.isFinite(event.atr14) || event.atr14 <= 0) return null;
  const future = rows.slice(event.index + 1, end + 1);
  if (!future.length) return null;
  const last = rows[end].close;
  const sign = event.direction === 'LONG' ? 1 : -1;
  const ret = ((last - event.close) / event.atr14) * sign;
  const best = event.direction === 'LONG'
    ? Math.max(...future.map(x => x.high)) - event.close
    : event.close - Math.min(...future.map(x => x.low));
  const worst = event.direction === 'LONG'
    ? event.close - Math.min(...future.map(x => x.low))
    : Math.max(...future.map(x => x.high)) - event.close;
  return { return_atr: Number(ret.toFixed(6)),
    mfe_atr: Number((Math.max(0, best) / event.atr14).toFixed(6)),
    mae_atr: Number((Math.max(0, worst) / event.atr14).toFixed(6)) };
}
function summarize(values) {
  const valid = values.filter(Number.isFinite);
  return { n: valid.length,
    positive_rate: valid.length ? Number((valid.filter(x => x > 0).length / valid.length).toFixed(4)) : null,
    median: median(valid) };
}
function collectMetrics(events, rows) {
  const horizons = {};
  for (const h of HORIZONS) {
    const outcomes = events.map(e => forwardStats(e, rows, h)).filter(Boolean);
    horizons[h] = {
      n: outcomes.length,
      positive_rate: outcomes.length ? Number((outcomes.filter(x => x.return_atr > 0).length / outcomes.length).toFixed(4)) : null,
      median_directional_return_atr: median(outcomes.map(x => x.return_atr)),
      median_mfe_atr: median(outcomes.map(x => x.mfe_atr)),
      median_mae_atr: median(outcomes.map(x => x.mae_atr))
    };
  }
  return horizons;
}
function collapseEpisodes(predictions, strategy) {
  const episodes = [];
  let active = null;
  for (const p of predictions) {
    const direction = p[strategy];
    if (!['LONG', 'SHORT'].includes(direction)) {
      active = null;
      continue;
    }
    if (active && active.direction === direction && p.index === active.last_index + 1) {
      active.last_index = p.index;
      active.length++;
      continue;
    }
    active = { ...p, direction, first_index: p.index, last_index: p.index, length: 1 };
    episodes.push(active);
  }
  return episodes;
}
function nonOverlappingEpisodes(episodes, horizon) {
  const chosen = [];
  let last = -Infinity;
  for (const event of episodes) {
    if (event.index <= last + horizon) continue;
    chosen.push(event);
    last = event.index;
  }
  return chosen;
}
function summarizeStrategy(predictions, rows, strategy) {
  const appearances = predictions.filter(p => ['LONG', 'SHORT'].includes(p[strategy]))
    .map(p => ({ ...p, direction: p[strategy] }));
  const episodes = collapseEpisodes(predictions, strategy);
  return {
    signal_appearances: appearances.length,
    directional_episodes: episodes.length,
    long_episodes: episodes.filter(x => x.direction === 'LONG').length,
    short_episodes: episodes.filter(x => x.direction === 'SHORT').length,
    appearance_outcomes: collectMetrics(appearances, rows),
    episode_outcomes: collectMetrics(episodes, rows),
    non_overlapping_episode_count_by_horizon: Object.fromEntries(HORIZONS.map(h =>
      [h, nonOverlappingEpisodes(episodes, h).length])),
    non_overlapping_episode_outcomes: Object.fromEntries(HORIZONS.map(h =>
      [h, collectMetrics(nonOverlappingEpisodes(episodes, h), rows)[h]]))
  };
}
function prefixCheck(rows, index) {
  const full = classifyBaseline(rows, index);
  const prefixRows = rows.slice(0, index + 1);
  const prefix = classifyBaseline(prefixRows, index);
  const keys = ['ema20','previous_ema20','ema50','previous_ema50','ema200','previous_ema200',
    'atr14','volume_ratio','production_decision','comparator_without_volume',
    'comparator_ema50_trend','comparator_ema200_trend','comparator_simple_majority'];
  return keys.every(key => full[key] === prefix[key]);
}
function reasonCounts(predictions) {
  const counts = {};
  for (const p of predictions) if (p.production_decision === 'WAIT') {
    counts[p.production_reason] = (counts[p.production_reason] || 0) + 1;
  }
  return counts;
}
function summarizeAggregate(seriesList, strategy) {
  const output = { signal_appearances: 0, directional_episodes: 0, long_episodes: 0, short_episodes: 0,
    appearance_returns: Object.fromEntries(HORIZONS.map(h => [h, []])),
    episode_returns: Object.fromEntries(HORIZONS.map(h => [h, []])),
    appearance_mfe: Object.fromEntries(HORIZONS.map(h => [h, []])),
    appearance_mae: Object.fromEntries(HORIZONS.map(h => [h, []])) };
  for (const item of seriesList) {
    const data = item.strategies[strategy];
    output.signal_appearances += data.signal_appearances;
    output.directional_episodes += data.directional_episodes;
    output.long_episodes += data.long_episodes;
    output.short_episodes += data.short_episodes;
    for (const h of HORIZONS) {
      // Aggregates are recomputed from per-series raw outcome arrays below.
      const a = item.raw[strategy].appearances[h];
      const e = item.raw[strategy].episodes[h];
      output.appearance_returns[h].push(...a.map(x => x.return_atr));
      output.episode_returns[h].push(...e.map(x => x.return_atr));
      output.appearance_mfe[h].push(...a.map(x => x.mfe_atr));
      output.appearance_mae[h].push(...a.map(x => x.mae_atr));
    }
  }
  const horizons = {};
  for (const h of HORIZONS) horizons[h] = {
    appearances: summarize(output.appearance_returns[h]),
    episodes: summarize(output.episode_returns[h]),
    median_mfe_atr: median(output.appearance_mfe[h]),
    median_mae_atr: median(output.appearance_mae[h])
  };
  return { signal_appearances: output.signal_appearances,
    directional_episodes: output.directional_episodes,
    long_episodes: output.long_episodes, short_episodes: output.short_episodes, horizons };
}
async function replaySeries(symbol, timeframe, file) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const evaluationStartMs = rows[rows.length - 1].close_time_ms - EVALUATION_DAYS[timeframe] * 86400000;
  const found = rows.findIndex(x => x.open_time_ms >= evaluationStartMs);
  const first = Math.max(MIN_HISTORY - 1, found < 0 ? rows.length - 1 : found);
  const last = rows.length - Math.max(...HORIZONS) - 1;
  const predictions = [];
  for (let index = first; index <= last; index++) {
    predictions.push(classifyBaseline(rows, index));
  }
  assert(predictions.length > 0, 'NO_PREDICTIONS:' + symbol + ':' + timeframe);
  const checkIndices = [0, Math.floor(predictions.length / 2), predictions.length - 1]
    .map(i => predictions[i].index);
  const prefixChecks = checkIndices.map(index => ({ index, pass: prefixCheck(rows, index) }));
  assert(prefixChecks.every(x => x.pass), 'PREFIX_INVARIANCE_FAILED:' + symbol + ':' + timeframe);
  const predictionFile = path.join(PREDICTION_DIR, symbol + '_' + timeframe + '.json');
  fs.mkdirSync(PREDICTION_DIR, { recursive: true });
  const predictionPayload = { protocol: 'BASIC_BASELINE_CAUSAL_PREDICTIONS_V2',
    symbol, timeframe, dataset_commit: DATASET_COMMIT,
    analysis_window_raw_bars: ANALYSIS_WINDOW_RAW_BARS,
    analysis_window_closed_bars: ANALYSIS_WINDOW_CLOSED_BARS,
    predictions };
  const predictionBytes = JSON.stringify(predictionPayload, null, 2) + '\n';
  fs.writeFileSync(predictionFile, predictionBytes);
  const predictionSeal = { prediction_file: predictionFile, prediction_count: predictions.length,
    predictions_sha256: sha256(predictionBytes), future_labels_joined: false,
    analysis_window_closed_bars: ANALYSIS_WINDOW_CLOSED_BARS,
    sampling: 'every closed candle in evaluation window' };
  const strategies = {};
  const raw = {};
  for (const strategy of STRATEGIES) {
    const appearances = predictions.filter(p => ['LONG','SHORT'].includes(p[strategy]))
      .map(p => ({ ...p, direction: p[strategy] }));
    const episodes = collapseEpisodes(predictions, strategy);
    strategies[strategy] = summarizeStrategy(predictions, rows, strategy);
    raw[strategy] = { appearances: {}, episodes: {} };
    for (const h of HORIZONS) {
      raw[strategy].appearances[h] = appearances.map(e => forwardStats(e, rows, h)).filter(Boolean);
      raw[strategy].episodes[h] = episodes.map(e => forwardStats(e, rows, h)).filter(Boolean);
    }
  }
  return {
    symbol, timeframe, source: { venue: 'Bybit USDT-M perpetual historical archive',
      repository: DATASET_REPOSITORY, commit: DATASET_COMMIT, file,
      integrity: loaded.integrity, csv_sha256: loaded.csv_sha256 },
    evaluation_window_days: EVALUATION_DAYS[timeframe],
    sample_stride_bars: 1, prediction_seal: predictionSeal,
    prefix_invariance_checks: prefixChecks,
    prediction_count: predictions.length,
    decision_distribution: {
      LONG: predictions.filter(p => p.production_decision === 'LONG').length,
      SHORT: predictions.filter(p => p.production_decision === 'SHORT').length,
      WAIT: predictions.filter(p => p.production_decision === 'WAIT').length
    },
    wait_reason_counts: reasonCounts(predictions),
    strategies, raw
  };
}
async function main() {
  const report = { report_version: 'basic-baseline-causal-replay-v2',
    generated_at: new Date().toISOString(),
    scope: 'Research-only causal prefix replay of the current production baseline and transparent EMA comparators. Not a trade simulation or profitability claim.',
    dataset: { repository: DATASET_REPOSITORY, commit: DATASET_COMMIT,
      venue: 'Bybit USDT-M perpetual historical archive', symbols: ['BTCUSDT','ETHUSDT'],
      timeframes: ['1h','4h','1d'] },
    methodology: {
      production_rule: 'close vs EMA20 + EMA20 rising/falling + EMA20 vs EMA50 + volume ratio >= 1.0',
      production_history_window: {
        raw_api_request_bars: ANALYSIS_WINDOW_RAW_BARS,
        expected_closed_bars_after_forming_candle_exclusion: ANALYSIS_WINDOW_CLOSED_BARS,
        derivation: 'Main application requests 400 raw Bybit kline rows; the current forming candle is excluded from BasicAnalyticsEngine closedCandles.'
      },
      ema_seed: 'SMA of first N closes, then recursive alpha=2/(N+1)',
      atr14: 'Wilder smoothing seeded by mean true range of bars 1..14',
      volume_ratio: 'current closed candle base volume / mean of previous 20 closed candles',
      sample_stride_bars: 1, analysis_window_closed_bars: ANALYSIS_WINDOW_CLOSED_BARS, horizons_bars: HORIZONS,
      evaluation_window_days_by_timeframe: EVALUATION_DAYS,
      predictions_sealed_before_labels: true,
      episode_definition: 'contiguous same-direction signal run; WAIT or opposite direction closes an episode; first appearance is the episode observation',
      non_overlap_definition: 'greedy chronological selection of episodes with no shared forward horizon window',
      return_definition: 'signed close-to-close return from signal close, normalized by pre-cutoff ATR14',
      excursion_definition: 'future high/low MFE and MAE over bars 1..H, normalized by signal-time ATR14; descriptive, not executable stop simulation',
      comparators: {
        comparator_without_volume: 'production EMA20/EMA50 conditions with volume filter removed',
        comparator_ema50_trend: 'close above/below EMA50 and EMA50 rising/falling',
        comparator_ema200_trend: 'close above/below EMA200 and EMA200 rising/falling',
        comparator_simple_majority: '2-of-3 vote among no-volume EMA20/EMA50, EMA50 trend and EMA200 trend'
      },
      prefix_invariance_checks_per_series: 3,
      limitations: [
        'Historical dataset ends 2025-12-05; not a current 2026 market-regime holdout.',
        'Dataset overlaps prior project research windows; not an independent blind holdout.',
        'The simple EMA comparators are research baselines, not the production Market Regime engine.',
        'No fees, spread, slippage, funding, latency, fills, leverage, liquidation, position sizing, drawdown or expectancy.',
        'MFE/MAE use candle high/low ranges and do not resolve intrabar event order or actual execution.'
      ]
    }, series: {} };
  const seriesList = [];
  for (const symbol of Object.keys(FILES)) {
    report.series[symbol] = {};
    for (const timeframe of Object.keys(FILES[symbol])) {
      const item = await replaySeries(symbol, timeframe, FILES[symbol][timeframe]);
      seriesList.push(item);
      report.series[symbol][timeframe] = { ...item, raw: undefined };
    }
  }
  report.aggregate = { series_count: seriesList.length,
    strategies: Object.fromEntries(STRATEGIES.map(strategy =>
      [strategy, summarizeAggregate(seriesList, strategy)])) };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write('Basic baseline causal replay v2 written: ' + REPORT_PATH + '\n');
}
if (require.main === module) main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
module.exports = { ema, atr, computeIndicators, validateRows, classifyBaseline, loadRows,
  FILES, STEP_MS, EVALUATION_DAYS, ANALYSIS_WINDOW_RAW_BARS, ANALYSIS_WINDOW_CLOSED_BARS,
  forwardStats, collapseEpisodes, nonOverlappingEpisodes, summarizeStrategy,
  forwardStats, collapseEpisodes, nonOverlappingEpisodes, prefixCheck, summarizeStrategy };
