'use strict';

const fs = require('node:fs');
const { fetchVerifiedZip, parseArchiveCsv, validateRows } = require('./fetch_binance_um_recent_history.cjs');
const { runStructure, runZones, STEP, LAG } = require('./shadow_context_replay_base.cjs');

const START = Date.UTC(2024, 0, 1);
const HOLDOUT = Date.UTC(2024, 6, 1);
const END = Date.UTC(2025, 0, 1);

async function loadHourlyArchive() {
  fs.mkdirSync(process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data', { recursive: true });
  const rows = [], archives = [];
  for (let month = 1; month <= 12; month++) {
    const filename = 'SOLUSDT-1h-2024-' + String(month).padStart(2, '0') + '.zip';
    const archive = await fetchVerifiedZip('monthly/klines/SOLUSDT/1h/' + filename);
    archives.push({ url: archive.url, sha256: archive.sha256 });
    rows.push(...parseArchiveCsv(archive.csv, STEP['1h'], END + LAG));
  }
  const expected = (END - START) / STEP['1h'];
  if (rows.length !== expected || rows[0].open_time_ms !== START || rows.at(-1).close_time_ms !== END) {
    throw new Error('Incomplete 2024 hourly archive');
  }
  return { rows: validateRows(rows, expected, STEP['1h'], 'SOLUSDT'), archives };
}

function aggregate(hourly, timeframe) {
  const size = STEP[timeframe] / STEP['1h'];
  const rows = [];
  for (let i = 0; i < hourly.length; i += size) {
    const group = hourly.slice(i, i + size);
    rows.push({
      ...group[0], close_time_ms: group.at(-1).close_time_ms, close: group.at(-1).close,
      high: Math.max(...group.map(c => c.high)), low: Math.min(...group.map(c => c.low)),
      volume_base: group.reduce((sum, c) => sum + c.volume_base, 0),
      volume_quote: group.reduce((sum, c) => sum + c.volume_quote, 0)
    });
  }
  return rows;
}

function replay(rows, timeframe) {
  const summary = { cutoffs: 0, comparisons: 0, price_ties_excluded: 0, swing_highs: 0, swing_lows: 0,
    detection_mismatches: 0, timestamp_mismatches: 0, blocked_cutoffs: 0, states: {} };
  const labels = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].open_time_ms < HOLDOUT) continue;
    const visible = rows.slice(Math.max(0, i - 259), i + 1);
    const cutoff = rows[i].close_time_ms + LAG;
    const result = runStructure(visible, 'SOLUSDT', timeframe, cutoff, 'sol-2024-' + timeframe + '-' + i,
      2, 'binance-um-archive', 'binance');
    const zones = runZones(result, 'SOLUSDT', timeframe);
    summary.cutoffs++;
    if ([result.a, result.b, result.c, result.h, zones.d, zones.e].some(module => module.status !== 'VALID')) {
      summary.blocked_cutoffs++;
    }
    const state = result.c.structure_state;
    summary.states[state] = (summary.states[state] || 0) + 1;
    labels.push({ index: i, state });
    for (const [field, type] of [['high', 'SWING_HIGH'], ['low', 'SWING_LOW']]) {
      const center = visible.at(-3);
      const price = center[field];
      const neighbors = [-5, -4, -2, -1].map(offset => visible.at(offset)[field]);
      if (neighbors.includes(price)) { summary.price_ties_excluded++; continue; }
      const expected = field === 'high' ? price > Math.max(...neighbors) : price < Math.min(...neighbors);
      const pivot = result.a.pivots.find(p => p.source_time_ms === center.open_time_ms && p.type === type);
      summary.comparisons++;
      if (expected !== Boolean(pivot)) summary.detection_mismatches++;
      if (pivot) {
        summary[field === 'high' ? 'swing_highs' : 'swing_lows']++;
        if (pivot.available_at_ms !== cutoff) summary.timestamp_mismatches++;
      }
    }
  }
  // Score only after freezing every structural label. Consecutive horizons overlap.
  const direction = { scored: 0, correct: 0, always_up_correct: 0, flat_excluded: 0 };
  for (const { index, state } of labels) {
    if (!['UP', 'DOWN'].includes(state) || index + 5 >= rows.length) continue;
    const move = Math.sign(rows[index + 5].close - rows[index].close);
    if (!move) { direction.flat_excluded++; continue; }
    direction.scored++;
    if (move > 0) direction.always_up_correct++;
    if ((state === 'UP') === (move > 0)) direction.correct++;
  }
  return { ...summary, structural_direction_five_bar_horizon: direction };
}

async function main() {
  const { rows, archives } = await loadHourlyArchive();
  const series = {};
  for (const timeframe of ['1h', '4h', '1d']) series[timeframe] = replay(aggregate(rows, timeframe), timeframe);
  console.log(JSON.stringify({ symbol: 'SOLUSDT', venue: 'Binance USD-M', holdout_start_utc: '2024-07-01',
    holdout_end_exclusive_utc: '2025-01-01', max_window_bars: 260, synthetic_b1: true, series, archives }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
