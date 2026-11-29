'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { audit } = require('../src/analysis/basic-decision-audit.js');

const DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const REPORT_PATH = process.env.BASIC_BASELINE_REPORT_PATH || 'basic_baseline_historical_replay_report.json';
const HTML_PATH = process.env.BASIC_BASELINE_HTML_PATH || 'CryptoAnalyst_StageA_S6_updated.html';
const WINDOW_BARS = 400;
const SCORE_WARMUP_BARS = 400;
const HORIZONS = [5, 10, 20];
const QUALITY_POLICY_VERSION = 'b1-quality-policy-2026-11-27-v1';
const TIMEFRAME_CONFIG = {
  '1h': { interval: '60', step_ms: 3600000 },
  '4h': { interval: '240', step_ms: 14400000 },
  '1d': { interval: 'D', step_ms: 86400000 }
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function increment(target, key) {
  const name = key || 'UNKNOWN';
  target[name] = (target[name] || 0) + 1;
}
function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(6));
}
function quantile(values, q) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const value = sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
  return Number(value.toFixed(6));
}
function summarizeOutcomes(items) {
  const returns = items.map(x => x.directional_return_atr).filter(Number.isFinite);
  const maes = items.map(x => x.mae_atr).filter(Number.isFinite);
  const mfes = items.map(x => x.mfe_atr).filter(Number.isFinite);
  return {
    n: returns.length,
    positive_rate: returns.length ? Number((returns.filter(x => x > 0).length / returns.length).toFixed(4)) : null,
    median_directional_return_atr: median(returns),
    mean_directional_return_atr: returns.length ? Number((returns.reduce((a, b) => a + b, 0) / returns.length).toFixed(6)) : null,
    q10_directional_return_atr: quantile(returns, 0.1),
    q90_directional_return_atr: quantile(returns, 0.9),
    median_mae_atr: median(maes),
    median_mfe_atr: median(mfes)
  };
}
function readSeriesCsv(file, stepMs) {
  const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  assert(lines.length > 1, 'SERIES_EMPTY ' + file);
  const rows = lines.slice(1).filter(Boolean).map((line, index) => {
    const p = line.split(',').map(Number);
    assert(p.length >= 7 && p.every(Number.isFinite), 'SERIES_ROW_INVALID ' + file + ' row ' + index);
    const [open_time_ms, open, high, low, close, volume_base, volume_quote] = p;
    const close_time_ms = open_time_ms + stepMs;
    assert(Number.isSafeInteger(open_time_ms) && open_time_ms % stepMs === 0, 'SERIES_OFF_GRID ' + file);
    assert(open > 0 && high >= Math.max(open, close, low) && low <= Math.min(open, close, high) &&
      low > 0 && volume_base >= 0 && volume_quote >= 0, 'SERIES_OHLCV_INVALID ' + file);
    return { open_time_ms, close_time_ms, open, high, low, close, volume_base, volume_quote };
  });
  for (let i = 1; i < rows.length; i++) {
    const delta = rows[i].open_time_ms - rows[i - 1].open_time_ms;
    assert(delta === stepMs, 'SERIES_GAP_OR_DUPLICATE ' + file + ' ' + rows[i - 1].open_time_ms + '->' + rows[i].open_time_ms);
  }
  return rows;
}
function loadProductionEngine(htmlPath = HTML_PATH) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const start = html.indexOf('const BasicAnalyticsEngine = {');
  const end = html.indexOf('// 3. ВИЗУАЛИЗАЦИЯ НА CANVAS', start);
  assert(start >= 0 && end > start, 'PRODUCTION_BASIC_ENGINE_BLOCK_NOT_FOUND');
  const block = html.slice(start, end);
  const sandbox = {
    B1QualityValidator: { VERSION: '1.1.0' },
    B1_QUALITY_POLICY: { version: QUALITY_POLICY_VERSION },
    fmtPrice: value => Number.isFinite(value) ? Number(value).toFixed(2) : '—'
  };
  vm.createContext(sandbox);
  const executable = block.replace('const BasicAnalyticsEngine = {', 'globalThis.BasicAnalyticsEngine = {');
  new vm.Script(executable, { filename: 'production-basic-analytics-engine.js' }).runInContext(sandbox);
  assert(sandbox.BasicAnalyticsEngine && typeof sandbox.BasicAnalyticsEngine.analyze === 'function',
    'PRODUCTION_BASIC_ENGINE_FAILED_TO_LOAD');
  return sandbox.BasicAnalyticsEngine;
}
function buildDataset(prefix, symbol, timeframe) {
  assert(Array.isArray(prefix) && prefix.length === WINDOW_BARS, 'PREFIX_LENGTH_MUST_MATCH_PRODUCTION_REQUEST_LIMIT');
  const config = TIMEFRAME_CONFIG[timeframe];
  assert(config, 'UNSUPPORTED_TIMEFRAME ' + timeframe);
  const last = prefix[prefix.length - 1];
  const analysisAsOfMs = last.close_time_ms + 500;
  assert(prefix.every(c => c.close_time_ms + 500 <= analysisAsOfMs), 'FUTURE_CANDLE_IN_PREFIX');
  const closedCandles = prefix.map(c => ({
    ts: c.open_time_ms, closeTs: c.close_time_ms,
    open: c.open, high: c.high, low: c.low, close: c.close,
    volume: c.volume_base, turnover: c.volume_quote
  }));
  const canonicalCandles = prefix.map(c => ({
    open_time_ms: c.open_time_ms, close_time_ms: c.close_time_ms,
    open: c.open, high: c.high, low: c.low, close: c.close,
    volume_base: c.volume_base, volume_quote: c.volume_quote
  }));
  const snapshotId = [symbol, timeframe, last.open_time_ms].join('|');
  return {
    symbol,
    interval: config.interval,
    closedCandles,
    canonicalSnapshot: {
      snapshot_id: snapshotId,
      canonical_symbol: symbol.replace('USDT', '/USDT'),
      analysis_as_of_ms: analysisAsOfMs,
      candles_by_timeframe: { [timeframe]: canonicalCandles }
    },
    qualityReport: {
      status: 'VALID',
      validator_version: '1.1.0',
      policy_version: QUALITY_POLICY_VERSION,
      snapshot_id: snapshotId,
      reasons: []
    },
    prices: {
      lastClosedPrice: last.close,
      formingClosePrice: null,
      tickerLastPrice: last.close,
      currentMarketPrice: last.close,
      currentPriceSource: 'Binance USD-M historical archive',
      priceWarning: null
    }
  };
}
function calculateEmaSeries(rows, period = 200) {
  const output = Array(rows.length).fill(null);
  if (rows.length < period) return output;
  const alpha = 2 / (period + 1);
  let sum = 0;
  let ema = null;
  for (let i = 0; i < rows.length; i++) {
    if (i < period) {
      sum += rows[i].close;
      if (i === period - 1) {
        ema = sum / period;
        output[i] = ema;
      }
    } else {
      ema = rows[i].close * alpha + ema * (1 - alpha);
      output[i] = ema;
    }
  }
  return output;
}
function measureOutcome(rows, index, horizon, direction, atr) {
  const future = rows[index + horizon];
  if (!future || !Number.isFinite(atr) || atr <= 0) return null;
  const path = rows.slice(index + 1, index + horizon + 1);
  if (path.length !== horizon) return null;
  const entry = rows[index].close;
  const maxHigh = Math.max(...path.map(x => x.high));
  const minLow = Math.min(...path.map(x => x.low));
  const sign = direction === 'LONG' ? 1 : -1;
  const directionalReturn = ((future.close - entry) / atr) * sign;
  const mae = direction === 'LONG' ? (entry - minLow) / atr : (maxHigh - entry) / atr;
  const mfe = direction === 'LONG' ? (maxHigh - entry) / atr : (entry - minLow) / atr;
  return {
    directional_return_atr: Number(directionalReturn.toFixed(6)),
    mae_atr: Number(Math.max(0, mae).toFixed(6)),
    mfe_atr: Number(Math.max(0, mfe).toFixed(6))
  };
}
function summarizeOutcomeGroups(groups) {
  return Object.fromEntries(HORIZONS.map(h => [String(h), summarizeOutcomes(groups[h])]));
}
function replaySeries(rows, seriesMeta, engine) {
  const symbol = seriesMeta.symbol;
  const timeframe = seriesMeta.timeframe;
  const decisions = { LONG: 0, SHORT: 0, WAIT: 0 };
  const waitPrimaryReasons = {};
  const waitAllReasons = {};
  const allPrimaryReasons = {};
  const rawSignals = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const firstPerEpisode = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const nonOverlapping = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const ema50Baseline = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const ema200ProductionWindowBaseline = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const ema200FullHistoryBaseline = Object.fromEntries(HORIZONS.map(h => [h, []]));
  const lastAcceptedIndex = Object.fromEntries(HORIZONS.map(h => [h, -Infinity]));
  const externalEma200 = calculateEmaSeries(rows, 200);
  let productionEma200AvailableCount = 0;
  let auditEma200AvailableCount = 0;
  let activeDirection = null;
  let signalAppearances = 0;
  let episodeCount = 0;
  let longEpisodes = 0;
  let shortEpisodes = 0;
  let parityMismatches = 0;
  let prefixViolations = 0;
  let maxInputBars = 0;
  const mismatchExamples = [];
  const signalExamples = [];

  const scoreEndExclusive = SCORE_WARMUP_BARS + seriesMeta.target_bars;
  assert(rows.length >= scoreEndExclusive + Math.max(...HORIZONS), 'FORWARD_LABEL_BUFFER_TOO_SHORT');
  for (let index = SCORE_WARMUP_BARS; index < scoreEndExclusive; index++) {
    const start = Math.max(0, index - WINDOW_BARS + 1);
    const prefix = rows.slice(start, index + 1);
    const cutoff = rows[index].close_time_ms + 500;
    if (prefix.some(c => c.close_time_ms + 500 > cutoff)) prefixViolations++;
    maxInputBars = Math.max(maxInputBars, prefix.length);
    const dataset = buildDataset(prefix, symbol, timeframe);
    assert(dataset.canonicalSnapshot.analysis_as_of_ms === cutoff, 'SNAPSHOT_CUTOFF_MISMATCH');
    const analysis = engine.analyze(dataset);
    const diagnostic = audit({
      dataset, analysis, volume_threshold: engine.volConfirmationThreshold
    });
    if (diagnostic.calculated_but_not_used.ema200) auditEma200AvailableCount++;
    if (diagnostic.parity_status !== 'MATCH') {
      parityMismatches++;
      if (mismatchExamples.length < 10) mismatchExamples.push({
        snapshot_id: diagnostic.snapshot_id,
        actual: diagnostic.actual_decision,
        reconstructed: diagnostic.reconstructed_baseline_decision,
        reason_codes: diagnostic.reason_codes
      });
    }
    if (Number.isFinite(analysis.metrics.lastEma200)) productionEma200AvailableCount++;
    const decision = analysis.decision;
    decisions[decision] = (decisions[decision] || 0) + 1;
    increment(allPrimaryReasons, diagnostic.primary_reason_code);
    if (decision === 'WAIT') {
      increment(waitPrimaryReasons, diagnostic.primary_reason_code);
      for (const code of diagnostic.reason_codes) increment(waitAllReasons, code);
    }

    const isSignal = decision === 'LONG' || decision === 'SHORT';
    const firstInEpisode = isSignal && activeDirection !== decision;
    if (isSignal) {
      signalAppearances++;
      if (firstInEpisode) {
        episodeCount++;
        if (decision === 'LONG') longEpisodes++;
        else shortEpisodes++;
      }
      activeDirection = decision;
      if (signalExamples.length < 20 && firstInEpisode) {
        signalExamples.push({
          snapshot_id: diagnostic.snapshot_id,
          open_time_ms: rows[index].open_time_ms,
          direction: decision,
          last_closed_price: analysis.metrics.lastClosedPrice,
          ema20: analysis.metrics.lastEma20,
          ema50: analysis.metrics.lastEma50,
          ema200: analysis.metrics.lastEma200,
          volume_ratio: analysis.metrics.volRatio,
          primary_reason_code: diagnostic.primary_reason_code
        });
      }
    } else {
      activeDirection = null;
    }

    for (const horizon of HORIZONS) {
      if (index + horizon >= rows.length) continue;
      const atr = analysis.metrics.lastAtr;
      if (isSignal) {
        const outcome = measureOutcome(rows, index, horizon, decision, atr);
        if (outcome) {
          rawSignals[horizon].push(outcome);
          if (firstInEpisode) firstPerEpisode[horizon].push(outcome);
          if (firstInEpisode && index > lastAcceptedIndex[horizon] + horizon) {
            nonOverlapping[horizon].push(outcome);
            lastAcceptedIndex[horizon] = index;
          }
        }
      }
      const close = analysis.metrics.lastClosedPrice;
      const ema50 = analysis.metrics.lastEma50;
      if (Number.isFinite(ema50)) {
        const direction50 = close > ema50 ? 'LONG' : close < ema50 ? 'SHORT' : 'WAIT';
        if (direction50 !== 'WAIT') {
          const outcome = measureOutcome(rows, index, horizon, direction50, atr);
          if (outcome) ema50Baseline[horizon].push(outcome);
        }
      }
      const productionEma200 = analysis.metrics.lastEma200;
      if (Number.isFinite(productionEma200)) {
        const direction200 = close > productionEma200 ? 'LONG' : close < productionEma200 ? 'SHORT' : 'WAIT';
        if (direction200 !== 'WAIT') {
          const outcome = measureOutcome(rows, index, horizon, direction200, atr);
          if (outcome) ema200ProductionWindowBaseline[horizon].push(outcome);
        }
      }
      const fullHistoryEma200 = externalEma200[index];
      if (Number.isFinite(fullHistoryEma200)) {
        const direction200 = close > fullHistoryEma200 ? 'LONG' : close < fullHistoryEma200 ? 'SHORT' : 'WAIT';
        if (direction200 !== 'WAIT') {
          const outcome = measureOutcome(rows, index, horizon, direction200, atr);
          if (outcome) ema200FullHistoryBaseline[horizon].push(outcome);
        }
      }
    }
  }

  const snapshotCount = seriesMeta.target_bars;
  return {
    symbol, timeframe,
    data_start: new Date(rows[0].open_time_ms).toISOString(),
    analysis_start: new Date(rows[SCORE_WARMUP_BARS].open_time_ms).toISOString(),
    analysis_end: new Date(rows[SCORE_WARMUP_BARS + seriesMeta.target_bars - 1].close_time_ms).toISOString(),
    data_end: new Date(rows[rows.length - 1].close_time_ms).toISOString(),
    input_window_bars: WINDOW_BARS,
    snapshot_count: snapshotCount,
    decisions,
    signal_coverage_pct: Number(((signalAppearances / snapshotCount) * 100).toFixed(4)),
    signal_appearances: signalAppearances,
    signal_episodes: { total: episodeCount, long: longEpisodes, short: shortEpisodes },
    wait_primary_reason_counts: waitPrimaryReasons,
    wait_all_reason_counts: waitAllReasons,
    all_primary_reason_counts: allPrimaryReasons,
    baseline_parity_mismatches: parityMismatches,
    prefix_violations: prefixViolations,
    max_input_bars: maxInputBars,
    production_ema200_available_count: productionEma200AvailableCount,
    audit_ema200_available_count: auditEma200AvailableCount,
    ema200_comparator_sources: ['PRODUCTION_400_CANDLE_WINDOW', 'CAUSAL_FULL_HISTORY_EMA200'],
    mismatch_examples: mismatchExamples,
    signal_examples: signalExamples,
    outcomes: {
      raw_signal_appearances: summarizeOutcomeGroups(rawSignals),
      first_signal_per_episode: summarizeOutcomeGroups(firstPerEpisode),
      greedy_non_overlapping_episodes: summarizeOutcomeGroups(nonOverlapping)
    },
    baselines: {
      ema50: summarizeOutcomeGroups(ema50Baseline),
      ema200_production_window: summarizeOutcomeGroups(ema200ProductionWindowBaseline),
      ema200_full_history: summarizeOutcomeGroups(ema200FullHistoryBaseline)
    }
  };
}
function main() {
  const metadataPath = path.join(DATA_DIR, 'metadata.json');
  const metadata = readJson(metadataPath);
  assert(Array.isArray(metadata.series) && metadata.series.length === 6, 'EXPECTED_SIX_SERIES');
  const engine = loadProductionEngine(HTML_PATH);
  const results = [];
  let totalSnapshots = 0;
  let totalSignals = 0;
  let totalEpisodes = 0;
  let totalParityMismatches = 0;
  let totalPrefixViolations = 0;

  for (const meta of metadata.series) {
    const config = TIMEFRAME_CONFIG[meta.timeframe];
    assert(config, 'UNSUPPORTED_METADATA_TIMEFRAME');
    const filename = meta.symbol + '_' + ({ '1h': '60', '4h': '240', '1d': 'D' })[meta.timeframe] + '.csv';
    const rows = readSeriesCsv(path.join(DATA_DIR, filename), config.step_ms);
    assert(rows.length === meta.rows, 'METADATA_ROW_COUNT_MISMATCH ' + filename);
    assert(rows.length === meta.warmup_bars + meta.target_bars + meta.buffer_bars, 'METADATA_WINDOW_COUNT_MISMATCH ' + filename);
    const result = replaySeries(rows, meta, engine);
    results.push(result);
    totalSnapshots += result.snapshot_count;
    totalSignals += result.signal_appearances;
    totalEpisodes += result.signal_episodes.total;
    totalParityMismatches += result.baseline_parity_mismatches;
    totalPrefixViolations += result.prefix_violations;
    process.stdout.write(JSON.stringify({
      symbol: result.symbol, timeframe: result.timeframe,
      snapshots: result.snapshot_count, decisions: result.decisions,
      signal_appearances: result.signal_appearances, signal_episodes: result.signal_episodes,
      parity_mismatches: result.baseline_parity_mismatches
    }) + '\n');
  }

  const report = {
    schema_version: '1.0.0-basic-baseline-historical-replay',
    generated_at_utc: new Date().toISOString(),
    replay_classification: 'DEVELOPMENT_REPLAY_NOT_BLIND_HOLDOUT',
    production_rule_version: 'BasicAnalyticsEngine_EMA20_EMA50_VOLUME_THRESHOLD_1.0',
    diagnostic_engine_version: '1.0.0-basic-decision-audit',
    source: {
      provider: metadata.source,
      market_type: metadata.market_type,
      checksum_policy: metadata.checksum,
      captured_at: metadata.captured_at,
      manifest_sha256: sha256File(metadataPath),
      series: metadata.series.map(x => ({
        symbol: x.symbol, timeframe: x.timeframe, rows: x.rows,
        warmup_bars: x.warmup_bars, target_bars: x.target_bars, buffer_bars: x.buffer_bars,
        start: x.start,
        analysis_start: (results.find(r => r.symbol === x.symbol && r.timeframe === x.timeframe) || {}).analysis_start || null,
        analysis_end: (results.find(r => r.symbol === x.symbol && r.timeframe === x.timeframe) || {}).analysis_end || null,
        end: x.end, archive_count: x.archive_count,
        missing_archive_count: (x.missing_archives || []).length
      }))
    },
    code: {
      commit: (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_) { return null; } })(),
      html_sha256: sha256File(HTML_PATH),
      audit_module_sha256: sha256File('src/analysis/basic-decision-audit.js')
    },
    protocol: {
      symbols: ['BTCUSDT', 'ETHUSDT'],
      timeframes: ['1h', '4h', '1d'],
      rolling_input_window_bars: WINDOW_BARS,
      scored_warmup_bars: SCORE_WARMUP_BARS,
      production_main_chart_request_limit: 400,
      ema200_comparators: ['production 400-candle EMA200', 'causal full-history EMA200'],
      target_window_start_approx_utc: '2023-10-01',
      target_window_end: 'latest published closed archive minus 20 bars reserved for forward labels',
      finality_safety_lag_ms: 500,
      horizons_bars: HORIZONS,
      decision_inputs_are_closed_candles_only: true,
      future_ohlc_used_only_for_post_decision_outcome_labels: true,
      historical_b1_quality_wrapper: 'SYNTHETIC_VALID_AFTER_ARCHIVE_INTEGRITY_CHECKS',
      outcome_unit: 'ATR at decision snapshot',
      no_execution_or_pnl_simulation: true
    },
    totals: {
      snapshots: totalSnapshots,
      signal_appearances: totalSignals,
      signal_episodes: totalEpisodes,
      baseline_parity_mismatches: totalParityMismatches,
      prefix_violations: totalPrefixViolations
    },
    results
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  assert(totalParityMismatches === 0, 'BASELINE_PARITY_MISMATCHES:' + totalParityMismatches);
  assert(totalPrefixViolations === 0, 'FUTURE_CANDLES_IN_PREFIX:' + totalPrefixViolations);
  process.stdout.write('BASIC BASELINE REPLAY: ' + totalSnapshots + ' snapshots, ' +
    totalSignals + ' signal appearances, ' + totalEpisodes + ' signal episodes; parity and prefix checks PASS\n');
}
if (require.main === module) {
  try { main(); }
  catch (error) { process.stderr.write((error && error.stack) || String(error)); process.exitCode = 1; }
}
module.exports = {
  readSeriesCsv, loadProductionEngine, buildDataset, measureOutcome,
  summarizeOutcomes, calculateEmaSeries, replaySeries, WINDOW_BARS, SCORE_WARMUP_BARS, HORIZONS
};
