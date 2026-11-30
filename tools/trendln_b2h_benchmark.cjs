'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const { loadRows, runStructure, FILES, STEP, LAG, QUALITY } = require('./shadow_context_replay_base.cjs');
const { analyze: analyzeH } = require('../src/analysis/b2h-trendline-engine.js');

const WINDOW = 260;
const FORWARD = 20;
const SAMPLE_COUNT = 24;
const POLICY = {
  version: 'b2h-trendln-benchmark-v1',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: QUALITY,
  b2a_engine_version: '2.0.0-b2a',
  b2a_policy_version: 'b2a-causal-swing-v1',
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  atr_period: 14,
  max_pivots_per_side: 16,
  max_anchor_age_bars: 160,
  min_anchor_separation_bars: 5,
  max_active_lines_per_side: 4,
  min_touch_episode_bars: 3,
  min_inter_anchor_touch_episodes: 1,
  max_line_lifetime_bars: 200,
  max_slope_atr_per_bar: 0.10,
  touch_tolerance_atr: 0.35,
  break_buffer_atr: 0.25,
  near_line_atr: 0.75,
  finality_safety_lag_ms: LAG
};

function assert(ok, message) { if (!ok) throw new Error(message); }
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

async function buildSeries(symbol, timeframe, file) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const first = WINDOW - 1;
  const last = rows.length - FORWARD - 1;
  assert(last > first, 'Insufficient rows for benchmark ' + symbol + ' ' + timeframe);
  const indices = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const index = Math.round(first + (last - first) * (i / (SAMPLE_COUNT - 1)));
    if (!indices.length || indices[indices.length - 1] !== index) indices.push(index);
  }
  const samples = [];
  for (const endIndex of indices) {
    const windowRows = rows.slice(endIndex - WINDOW + 1, endIndex + 1);
    const futureRows = rows.slice(endIndex + 1, endIndex + 1 + FORWARD);
    assert(windowRows.length === WINDOW && futureRows.length === FORWARD, 'Window/future split invalid');
    const end = windowRows[windowRows.length - 1];
    const asOf = end.close_time_ms + LAG;
    const structure = runStructure(windowRows, symbol, timeframe, asOf,
      'trendln-benchmark:' + symbol + ':' + timeframe + ':' + end.open_time_ms, 2);
    const result = analyzeH({
      policy: POLICY,
      snapshot: structure.snapshot,
      quality_report: structure.quality,
      b2a_result: structure.a,
      b2b_result: structure.b,
      timeframe,
      analysis_as_of_ms: asOf
    });
    assert(result.status === 'VALID', 'B2-H blocked: ' + JSON.stringify(result.admission));
    const candles = windowRows.map(c => ({
      open_time_ms: c.open_time_ms, close_time_ms: c.close_time_ms,
      open: c.open, high: c.high, low: c.low, close: c.close,
      volume_base: c.volume_base, volume_quote: c.volume_quote
    }));
    const future = futureRows.map(c => ({
      open_time_ms: c.open_time_ms, close_time_ms: c.close_time_ms,
      open: c.open, high: c.high, low: c.low, close: c.close
    }));
    samples.push({
      cutoff_ms: asOf,
      cutoff_candle_close_ms: end.close_time_ms,
      window_start_ms: windowRows[0].open_time_ms,
      window_end_ms: end.close_time_ms,
      candles,
      future,
      b2h: result.lines.map(line => ({
        line_id: line.line_id,
        type: line.type,
        slope: line.slope_per_bar,
        intercept: line.anchor_price_1 - line.slope_per_bar * line.anchor_index_1,
        anchor_indices: [line.anchor_index_1, line.anchor_index_2],
        available_at_ms: line.available_at_ms,
        state: line.state
      }))
    });
  }
  const fingerprint = sha256(JSON.stringify(rows.map(r => [
    r.open_time_ms, r.open, r.high, r.low, r.close, r.volume_base, r.volume_quote
  ])));
  return { symbol, timeframe, integrity: loaded.integrity, normalized_rows_sha256: fingerprint, samples };
}

async function main() {
  const series = [];
  for (const symbol of Object.keys(FILES)) {
    for (const timeframe of ['1h', '4h', '1d']) {
      series.push(await buildSeries(symbol, timeframe, FILES[symbol][timeframe]));
    }
  }
  const request = {
    metadata: {
      dataset_repository: 'mestoness/btc-eth-candles-history',
      dataset_commit: '9ca04178df06ce649f00779a49e11094fe5b1c70',
      venue: 'Bybit USDT-M perpetual archive',
      b1_admission: 'Synthetic VALID wrapper after CSV integrity checks; live B1 validator is not executed',
      cutoff_policy: 'Only the 260 candles ending at cutoff are passed to either algorithm; next 20 candles are isolated for forward evaluation',
      window_bars: WINDOW,
      forward_bars: FORWARD,
      sample_count_per_series: SAMPLE_COUNT,
      sample_selection: '24 evenly spaced cutoffs per series; overlapping forward windows are descriptive and not independent observations',
      b2h_engine_version: '1.0.0-b2h',
      b2h_policy: POLICY
    },
    series
  };
  const child = spawnSync('python3', ['tools/trendln_reference_runner.py'], {
    input: JSON.stringify(request),
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024
  });
  if (child.error) throw child.error;
  assert(child.status === 0, 'trendln runner failed: ' + (child.stderr || child.stdout));
  const report = JSON.parse(child.stdout);
  assert(report.summary && report.summary.cutoff_count === series.length * SAMPLE_COUNT,
    'Unexpected benchmark cutoff count');
  for (const method of ['NSQUAREDLOGN', 'HOUGHPOINTS', 'HOUGHLINES']) {
    assert(report.method_failures && report.method_failures[method] === 0,
      'trendln method failed at one or more cutoffs: ' + method + ' failures=' +
      (report.method_failures && report.method_failures[method]));
  }
  report.metadata = { ...request.metadata, ...report.metadata };
  report.dataset = series.map(s => ({
    symbol: s.symbol, timeframe: s.timeframe, integrity: s.integrity,
    normalized_rows_sha256: s.normalized_rows_sha256,
    evaluated_cutoffs: s.samples.length
  }));
  fs.writeFileSync('trendln_b2h_benchmark_report.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({
    status: 'COMPLETED',
    series: report.dataset,
    methods: report.methods,
    summary: report.summary,
    output: 'trendln_b2h_benchmark_report.json'
  }, null, 2));
}

main().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
