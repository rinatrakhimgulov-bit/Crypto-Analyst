'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { evaluateCandidate } = require('../src/research/b8-outcome-evaluator.js');
const RR = require('../src/research/b8-risk-reward-study.js');
const { summarize, summarizeOutcomes, summarizeBarrierOutcomes, summarizeClusteredOutcomes } = require('../src/research/b8-statistics.js');
const { deduplicateCandidates, chronologicalSplit, isEligibleNoSetupWindow } = require('../src/research/b8-candidate-collection.js');
const { buildEmaSeries, directionAtAvailability, ema200TrendDirectionAtAvailability } = require('../src/research/b8-ema-baseline.js');

const REPOSITORY = 'mestoness/btc-eth-candles-history';
const DATASET_COMMIT = '9ca04178df06ce649f00779a49e11094fe5b1c70';
const RAW_BASE = 'https://raw.githubusercontent.com/' + REPOSITORY + '/' + DATASET_COMMIT + '/';
const LOCAL_DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || null;
const LOCAL_DATASET_METADATA = LOCAL_DATA_DIR && fs.existsSync(path.join(LOCAL_DATA_DIR, 'metadata.json'))
  ? JSON.parse(fs.readFileSync(path.join(LOCAL_DATA_DIR, 'metadata.json'), 'utf8')) : null;
const DATASET_SOURCE = LOCAL_DATA_DIR ? 'Binance official public USD-M futures archive' : REPOSITORY + ' (Bybit USDT-M perpetual archive)';
const LAG_MS = 500;
const TIMEFRAMES = {
  BTCUSDT: { '1h': ['BTCUSDT_60.csv', 3600000], '4h': ['BTCUSDT_240.csv', 14400000], '1d': ['BTCUSDT_D.csv', 86400000] },
  ETHUSDT: { '1h': ['ETHUSDT_60.csv', 3600000], '4h': ['ETHUSDT_240.csv', 14400000], '1d': ['ETHUSDT_D.csv', 86400000] }
};
function assert(condition, message) { if (!condition) throw new Error(message); }
async function loadSeries(symbol, timeframe, file, step) {
  let csvText;
  if (LOCAL_DATA_DIR) {
    const localPath = path.join(LOCAL_DATA_DIR, file);
    assert(fs.existsSync(localPath), 'B8_LOCAL_DATASET_FILE_MISSING:' + localPath);
    csvText = fs.readFileSync(localPath, 'utf8');
  } else {
    const response = await fetch(RAW_BASE + file);
    assert(response.ok, 'B8_DATASET_DOWNLOAD_FAILED:' + file + ':' + response.status);
    csvText = await response.text();
  }
  const lines = csvText.trim().split(/\r?\n/);
  const rows = lines.slice(1).filter(Boolean).map(line => {
    const p = line.split(',');
    const openTime = Number(p[0]);
    return {
      open_time_ms: openTime, close_time_ms: openTime + step,
      open: Number(p[1]), high: Number(p[2]), low: Number(p[3]), close: Number(p[4]),
      volume_base: Number(p[5]), volume_quote: Number(p[6]),
      canonical_symbol: symbol, market_type: 'linear_perpetual',
      timeframe, closed_state: 'TIME_DERIVED'
    };
  });
  assert(rows.length > 200, 'B8_DATASET_TOO_SHORT:' + file);
  let invalid = 0, duplicates = 0, gaps = 0, offGrid = 0;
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
  assert(!invalid && !duplicates && !gaps && !offGrid,
    'B8_DATASET_INTEGRITY_FAILED:' + JSON.stringify({ symbol, timeframe, invalid, duplicates, gaps, offGrid }));
  return rows;
}

function collectSeriesEntries(replay) {
  const entries = [];
  for (const symbol of Object.keys(replay.symbols || {})) {
    const history = replay.symbols[symbol].history || {};
    for (const timeframe of Object.keys(history)) {
      const dense = history[timeframe].b7_dense_scan;
      const windows = dense && Array.isArray(dense.windows) && dense.windows.length
        ? dense.windows.map(window => ({
            quantile: null, end_time_ms: window.end_time_ms,
            b7_status: window.b7_status || null,
            b7_admission_status: window.b7_admission_status || null,
            candidates: Array.isArray(window.candidates) ? window.candidates : []
          }))
        : (history[timeframe]['160_candle_windows'] || []).map(window => ({
            quantile: window.quantile,
            end_time_ms: Date.parse(window.end),
            b7_status: window.b7 && window.b7.status || null,
            b7_admission_status: window.b7 && window.b7.admission_status || null,
            candidates: window.b7 && Array.isArray(window.b7.candidates) ? window.b7.candidates : []
          }));
      entries.push({ symbol, timeframe, windows, scan: dense ? {
        stride_bars: dense.stride_bars,
        window_size_bars: dense.window_size_bars,
        windows_evaluated: dense.windows_evaluated,
        candidate_appearances: dense.candidate_appearances
      } : null });
    }
  }
  return entries;
}

async function main() {
  const replayPath = 'b2_historical_replay_report.json';
  assert(fs.existsSync(replayPath), 'B8_REQUIRES_B2_HISTORICAL_REPLAY_REPORT');
  const replay = JSON.parse(fs.readFileSync(replayPath, 'utf8'));
  assert(replay.dataset_source === DATASET_SOURCE &&
    replay.dataset_commit === (LOCAL_DATA_DIR ? null : DATASET_COMMIT),
    'B8_B2_REPLAY_DATASET_PROVENANCE_MISMATCH');
  const seriesEntries = collectSeriesEntries(replay);
  const candidates = deduplicateCandidates(seriesEntries);
  const datasets = {};
  const results = [];
  const baselineResults = [];
  const seriesSummary = [];
  const rrSeries = [];

  for (const symbol of Object.keys(TIMEFRAMES)) {
    datasets[symbol] = {};
    for (const timeframe of Object.keys(TIMEFRAMES[symbol])) {
      const [file, step] = TIMEFRAMES[symbol][timeframe];
      const rows = await loadSeries(symbol, timeframe, file, step);
      const emaSeries = buildEmaSeries(rows, [20, 50, 200]);
      const rrWindows = replay.symbols[symbol]?.history?.[timeframe]?.b7_dense_scan?.windows;
      if (!Array.isArray(rrWindows) || !rrWindows.length) throw Error('B8_RR_REQUIRES_DENSE_WINDOWS');
      const rr = RR.evaluateSeries(rrWindows, rows, step);
      rrSeries.push({symbol,timeframe,...rr,metrics:RR.summarizeSeries(rr.records,step)});
      datasets[symbol][timeframe] = rows;
      const startMs = rows[0].open_time_ms;
      const endMs = rows[rows.length - 1].close_time_ms;
      const selected = candidates.filter(c => c.symbol === symbol && c.timeframe === timeframe);
      const scanMeta = seriesEntries.find(entry => entry.symbol === symbol && entry.timeframe === timeframe)?.scan || null;
      const statusCounts = selected.reduce((acc, c) => {
        acc[c.status] = (acc[c.status] || 0) + 1;
        return acc;
      }, {});
      let evaluated = 0, excluded = 0, purged = 0;
      for (const candidate of selected) {
        if (candidate.status !== 'CONFIRMED') continue;
        const entryIndex = rows.findIndex(c => c.close_time_ms + LAG_MS > candidate.available_at_ms);
        const maxOutcomeIndex = entryIndex < 0 ? -1 : entryIndex + 20;
        const maxOutcomeAvailableAt = maxOutcomeIndex >= 0 && maxOutcomeIndex < rows.length
          ? rows[maxOutcomeIndex].close_time_ms + LAG_MS : null;
        const split = chronologicalSplit(candidate, startMs, endMs, maxOutcomeAvailableAt);
        if (split.startsWith('PURGED_')) {
          purged++;
          results.push({
            symbol, timeframe, split, setup_type: candidate.setup_type,
            direction: candidate.direction, setup_id: candidate.setup_id,
            available_at_ms: candidate.available_at_ms,
            first_seen_window_quantile: candidate.first_seen_window_quantile,
            first_seen_window_end_ms: candidate.first_seen_window_end_ms,
            confirmation_observed_window_end_ms: candidate.confirmation_observed_window_end_ms,
            invalidation_level_conflict: candidate.invalidation_level_conflict === true,
            availability_time_conflict: candidate.availability_time_conflict === true,
            outcome: { status: 'PURGED', reason: split }
          });
          continue;
        }
        const outcome = evaluateCandidate({
          candidate, candles: rows, finalitySafetyLagMs: LAG_MS,
          horizons: [5, 10, 20], targetRMultiples: [1, 2], barrierMaxBars: 20
        });
        if (outcome.status === 'EVALUATED') evaluated++;
        else excluded++;
        results.push({
          symbol, timeframe, split, setup_type: candidate.setup_type,
          direction: candidate.direction, setup_id: candidate.setup_id,
          available_at_ms: candidate.available_at_ms, first_seen_window_quantile: candidate.first_seen_window_quantile,
          first_seen_window_end_ms: candidate.first_seen_window_end_ms,
          confirmation_observed_window_end_ms: candidate.confirmation_observed_window_end_ms,
          invalidation_level_conflict: candidate.invalidation_level_conflict === true,
          availability_time_conflict: candidate.availability_time_conflict === true,
          outcome
        });

        // Matched baselines use the exact B7 availability cutoff and the same
        // next-available-close entry convention. NO_SIGNAL rows are retained so
        // coverage is visible rather than silently discarded.
        const baselineDirection = directionAtAvailability(rows, emaSeries, candidate.available_at_ms, { lagMs: LAG_MS });
        const baselineCandidate = {
          setup_id: 'EMA20_50_MATCHED:' + candidate.setup_id,
          setup_type: 'EMA20_50_MATCHED_BASELINE',
          status: 'CONFIRMED', direction: baselineDirection || 'NONE',
          available_at_ms: candidate.available_at_ms
        };
        const baselineOutcome = split.startsWith('PURGED_') ? { status: 'PURGED', reason: split } :
          baselineDirection ? evaluateCandidate({ candidate: baselineCandidate, candles: rows,
            finalitySafetyLagMs: LAG_MS, horizons: [5, 10, 20], barrierMaxBars: 20 }) :
            { status: 'NO_SIGNAL', reason: 'EMA20_EMA50_NOT_SEPARATED' };
        baselineResults.push({ symbol, timeframe, split,
          setup_type: 'EMA20_50_MATCHED_BASELINE', direction: baselineDirection || 'NONE',
          candidate_setup_type: candidate.setup_type, candidate_direction: candidate.direction,
          paired_setup_id: candidate.setup_id, setup_id: baselineCandidate.setup_id,
          available_at_ms: candidate.available_at_ms, outcome: baselineOutcome });

        const ema200Direction = ema200TrendDirectionAtAvailability(rows, emaSeries,
          candidate.available_at_ms, { lagMs: LAG_MS });
        const ema200Candidate = {
          setup_id: 'EMA200_TREND_MATCHED:' + candidate.setup_id,
          setup_type: 'EMA200_TREND_BASELINE',
          status: 'CONFIRMED', direction: ema200Direction || 'NONE',
          available_at_ms: candidate.available_at_ms
        };
        const ema200Outcome = split.startsWith('PURGED_') ? { status: 'PURGED', reason: split } :
          ema200Direction ? evaluateCandidate({ candidate: ema200Candidate, candles: rows,
            finalitySafetyLagMs: LAG_MS, horizons: [5, 10, 20], barrierMaxBars: 20 }) :
            { status: 'NO_SIGNAL', reason: 'EMA200_PRICE_AND_SLOPE_NOT_ALIGNED' };
        baselineResults.push({ symbol, timeframe, split,
          setup_type: 'EMA200_TREND_BASELINE', direction: ema200Direction || 'NONE',
          candidate_setup_type: candidate.setup_type, candidate_direction: candidate.direction,
          paired_setup_id: candidate.setup_id, setup_id: ema200Candidate.setup_id,
          available_at_ms: candidate.available_at_ms, outcome: ema200Outcome });
      }
      // Unmatched control: sampled cutoffs where no B7 candidate of any status exists.
      // Windows are already spaced by the replay stride; every control is scored
      // with the same EMA20/EMA50 directional rule and next-available-close entry.
      const seriesEntry = seriesEntries.find(entry => entry.symbol === symbol && entry.timeframe === timeframe);
      const seenControlCutoffs = new Set();
      for (const window of (seriesEntry && seriesEntry.windows) || []) {
        if (!isEligibleNoSetupWindow(window) || seenControlCutoffs.has(window.end_time_ms)) continue;
        seenControlCutoffs.add(window.end_time_ms);
        const availableAt = window.end_time_ms + LAG_MS;
        const directions = [
          { type: 'NO_SETUP_EMA20_50_BASELINE', direction: directionAtAvailability(rows, emaSeries, availableAt, { lagMs: LAG_MS }),
            id: 'NO_SETUP_EMA20_50:' },
          { type: 'NO_SETUP_EMA200_TREND_BASELINE', direction: ema200TrendDirectionAtAvailability(rows, emaSeries, availableAt, { lagMs: LAG_MS }),
            id: 'NO_SETUP_EMA200_TREND:' }
        ];
        for (const baseline of directions) {
          const pseudoCandidate = {
            setup_id: baseline.id + symbol + ':' + timeframe + ':' + window.end_time_ms,
            setup_type: baseline.type,
            status: 'CONFIRMED', direction: baseline.direction || 'NONE', available_at_ms: availableAt
          };
          const entryIndex = rows.findIndex(row => row.close_time_ms + LAG_MS > availableAt);
          const outcomeEndIndex = entryIndex < 0 ? -1 : entryIndex + 20;
          const outcomeEndMs = outcomeEndIndex >= 0 && outcomeEndIndex < rows.length
            ? rows[outcomeEndIndex].close_time_ms + LAG_MS : null;
          const split = chronologicalSplit(pseudoCandidate, startMs, endMs, outcomeEndMs);
          const outcome = split.startsWith('PURGED_') ? { status: 'PURGED', reason: split } :
            baseline.direction ? evaluateCandidate({ candidate: pseudoCandidate, candles: rows,
              finalitySafetyLagMs: LAG_MS, horizons: [5, 10, 20], barrierMaxBars: 20 }) :
              { status: 'NO_SIGNAL', reason: 'BASELINE_RULE_NOT_ALIGNED' };
          baselineResults.push({ symbol, timeframe, split,
            setup_type: baseline.type, direction: baseline.direction || 'NONE',
            setup_id: pseudoCandidate.setup_id, available_at_ms: availableAt,
            source_window_end_ms: window.end_time_ms, outcome });
        }
      }
      seriesSummary.push({
        symbol, timeframe, dataset_start: new Date(startMs).toISOString(),
        dataset_end: new Date(endMs).toISOString(), unique_candidate_count: selected.length,
        dense_scan: scanMeta,
        status_counts: statusCounts, confirmed_evaluated: evaluated,
        confirmed_excluded: excluded, confirmed_purged_at_split_boundary: purged,
        split_boundaries: {
          train_end_exclusive: new Date(startMs + (endMs - startMs) * 0.6).toISOString(),
          validation_end_exclusive: new Date(startMs + (endMs - startMs) * 0.8).toISOString()
        }
      });
    }
  }

  const groups = new Map();
  for (const row of [...results, ...baselineResults]) {
    for (const horizon of [5, 10, 20]) {
      const key = [row.symbol, row.timeframe, row.split, row.setup_type, row.direction, horizon].join('|');
      if (!groups.has(key)) groups.set(key, { symbol: row.symbol, timeframe: row.timeframe,
        split: row.split, setup_type: row.setup_type, direction: row.direction, horizon, results: [] });
      groups.get(key).results.push(row);
    }
  }
  const metrics = Array.from(groups.values()).sort((a,b) =>
    a.symbol.localeCompare(b.symbol) || a.timeframe.localeCompare(b.timeframe) ||
    a.split.localeCompare(b.split) || a.setup_type.localeCompare(b.setup_type) ||
    a.direction.localeCompare(b.direction) || a.horizon - b.horizon
  ).map(group => ({ ...group,
    ...summarizeOutcomes(group.results.map(row => row.outcome), group.horizon),
    ...summarizeClusteredOutcomes(group.results, group.horizon), results: undefined }));
  const barrierGroups = new Map();
  for (const row of results) {
    const key = [row.symbol, row.timeframe, row.split, row.setup_type, row.direction].join('|');
    if (!barrierGroups.has(key)) barrierGroups.set(key, {
      symbol: row.symbol, timeframe: row.timeframe, split: row.split,
      setup_type: row.setup_type, direction: row.direction, rows: []
    });
    barrierGroups.get(key).rows.push(row);
  }
  const barrierMetrics = Array.from(barrierGroups.values()).map(group => ({
    symbol: group.symbol, timeframe: group.timeframe, split: group.split,
    setup_type: group.setup_type, direction: group.direction,
    ...summarizeBarrierOutcomes(group.rows)
  })).sort((a, b) => a.symbol.localeCompare(b.symbol) || a.timeframe.localeCompare(b.timeframe) ||
    a.split.localeCompare(b.split) || a.setup_type.localeCompare(b.setup_type) || a.direction.localeCompare(b.direction));

  const candidateById = new Map(results.map(row => [row.setup_id, row]));
  const pairedValues = new Map();
  for (const baseline of baselineResults) {
    if (!['EMA20_50_MATCHED_BASELINE', 'EMA200_TREND_BASELINE'].includes(baseline.setup_type) ||
        !baseline.paired_setup_id || baseline.direction === 'NONE') continue;
    const candidate = candidateById.get(baseline.paired_setup_id);
    if (!candidate || candidate.split !== baseline.split) continue;
    for (const horizon of [5, 10, 20]) {
      const candidateHorizon = candidate.outcome && candidate.outcome.horizons && candidate.outcome.horizons[horizon];
      const baselineHorizon = baseline.outcome && baseline.outcome.horizons && baseline.outcome.horizons[horizon];
      if (!candidateHorizon || candidateHorizon.status !== 'AVAILABLE' ||
          !baselineHorizon || baselineHorizon.status !== 'AVAILABLE') continue;
      const key = [baseline.setup_type, candidate.symbol, candidate.timeframe, candidate.split,
        candidate.setup_type, horizon].join('|');
      if (!pairedValues.has(key)) pairedValues.set(key, {
        baseline_type: baseline.setup_type, symbol: candidate.symbol, timeframe: candidate.timeframe,
        split: candidate.split, setup_type: candidate.setup_type, horizon, deltas: [],
        candidate_returns: [], baseline_returns: [], candidate_direction_matches_baseline: 0
      });
      const group = pairedValues.get(key);
      group.deltas.push(candidateHorizon.forward_return_pct - baselineHorizon.forward_return_pct);
      group.candidate_returns.push(candidateHorizon.forward_return_pct);
      group.baseline_returns.push(baselineHorizon.forward_return_pct);
      if (candidate.direction === baseline.direction) group.candidate_direction_matches_baseline++;
    }
  }
  const pairedBaselineComparison = Array.from(pairedValues.values()).map(group => {
    const wins = group.deltas.filter(value => value > 1e-12).length;
    const losses = group.deltas.filter(value => value < -1e-12).length;
    return {
      baseline_type: group.baseline_type, symbol: group.symbol, timeframe: group.timeframe,
      split: group.split, setup_type: group.setup_type, horizon: group.horizon, n: group.deltas.length,
      candidate_minus_baseline_return_pct: summarize(group.deltas),
      candidate_return_pct: summarize(group.candidate_returns),
      baseline_return_pct: summarize(group.baseline_returns),
      candidate_beats_baseline_count: wins, candidate_loses_to_baseline_count: losses,
      ties: group.deltas.length - wins - losses,
      direction_match_rate: group.deltas.length
        ? group.candidate_direction_matches_baseline / group.deltas.length : null
    };
  }).sort((a, b) => a.baseline_type.localeCompare(b.baseline_type) ||
    a.symbol.localeCompare(b.symbol) || a.timeframe.localeCompare(b.timeframe) ||
    a.split.localeCompare(b.split) || a.setup_type.localeCompare(b.setup_type) || a.horizon - b.horizon);

  const baselineCoverageGroups = new Map();
  for (const row of baselineResults) {
    const key = [row.setup_type, row.symbol, row.timeframe, row.split].join('|');
    if (!baselineCoverageGroups.has(key)) baselineCoverageGroups.set(key, {
      baseline_type: row.setup_type, symbol: row.symbol, timeframe: row.timeframe,
      split: row.split, total_cutoffs: 0, signal_cutoffs: 0, evaluated_cutoffs: 0,
      no_signal_cutoffs: 0, purged_cutoffs: 0
    });
    const group = baselineCoverageGroups.get(key);
    group.total_cutoffs++;
    if (row.direction !== 'NONE') group.signal_cutoffs++;
    if (row.outcome && row.outcome.status === 'EVALUATED') group.evaluated_cutoffs++;
    if (row.outcome && row.outcome.status === 'NO_SIGNAL') group.no_signal_cutoffs++;
    if (row.outcome && row.outcome.status === 'PURGED') group.purged_cutoffs++;
  }
  const baselineSignalCoverage = Array.from(baselineCoverageGroups.values()).map(group => ({
    ...group, signal_coverage_rate: group.total_cutoffs ? group.signal_cutoffs / group.total_cutoffs : null,
    evaluated_rate: group.total_cutoffs ? group.evaluated_cutoffs / group.total_cutoffs : null
  })).sort((a, b) => a.baseline_type.localeCompare(b.baseline_type) ||
    a.symbol.localeCompare(b.symbol) || a.timeframe.localeCompare(b.timeframe) || a.split.localeCompare(b.split));

  const report = {
    report_version: 'b8-historical-validation-v2',
    generated_at: new Date().toISOString(),
    dataset: { repository: DATASET_SOURCE, commit: LOCAL_DATA_DIR ? null : DATASET_COMMIT,
      metadata: LOCAL_DATASET_METADATA,
      finality: 'TIME_DERIVED with fixed 500ms research lag; not observed provider finality' },
    candidate_source: 'Deduplicated stable candidate IDs surfaced by causal 160-candle windows at the configured per-series stride (recorded in each series report), plus the final endpoint. This is sampled, not exhaustive; events shorter than the scan stride can still be missed.',
    candidate_count: candidates.length,
    baseline_sample_count: baselineResults.length,
    paired_baseline_comparison: pairedBaselineComparison,
    baseline_signal_coverage: baselineSignalCoverage,
    invalidation_level_conflict_count: candidates.filter(c => c.invalidation_level_conflict).length,
    availability_time_conflict_count: candidates.filter(c => c.availability_time_conflict).length,
    candidate_status_counts: candidates.reduce((acc,c) => {
      acc[c.status] = (acc[c.status] || 0) + 1; return acc;
    }, {}),
    series: seriesSummary,
    metrics,
    barrier_metrics: barrierMetrics,
    caveats: [
      'B2 replay uses a synthetic B1-VALID wrapper; the real B1 validator is not executed on this archive.',
      'The B7 candidate population is sampled from causal 160-candle windows at the configured per-series stride; this is denser than sparse checkpoints but not exhaustive, and shorter-lived events can still be missed.',
      'TRAIN and VALIDATION candidates whose 20-bar outcome endpoint crosses the next split boundary are purged; purged candidates are not reassigned.',
      'Overlapping candidates and common market moves are correlated; Wilson intervals are naive-independence descriptors. Weekly block bootstrap is reported within each symbol/timeframe subgroup; cross-series dependence is not captured.',
      'Entry is a bar-close proxy after candidate availability, not an executable exchange fill.',
      'No tick data, spread, fees, funding, slippage observations or actual trade outcomes are available.',
      'Positive forward close returns are not trade wins. Barrier outcomes are research simulations only.',
      'No threshold tuning or profitability conclusion is performed.'
    ],
    evaluations: results,
    baseline_evaluations: baselineResults
  };
  fs.writeFileSync('b8_risk_reward_2r_report.json', JSON.stringify({policy:RR.POLICY,dataset_source:DATASET_SOURCE,dataset_commit:LOCAL_DATA_DIR?null:DATASET_COMMIT,limitations:['First observed confirmed B7 candidate in sampled admitted window; next close proxy, not actual execution','Fixed 20-bar horizon and structural stop; 2R target; conservative stop first for ambiguous bars','0/16/30 bps illustrative round-trip reference costs, exit notional adjusted; funding unknown','Sampled historical archive, not untouched holdout; no portfolio simulation or proof of edge','Nonoverlap sample reserves entire horizon before outcomes; correlation remains'],series:rrSeries},null,2)+'\n');
  fs.writeFileSync('b8_historical_validation_report.json', JSON.stringify(report, null, 2) + '\n');
  const lines = [
    '# B8 Historical Outcome Exploration',
    '',
    'Status: exploratory research only; not a profitability backtest.',
    '',
    'Dataset: `' + DATASET_SOURCE + '`' + (LOCAL_DATA_DIR ? ' (captured ' + (LOCAL_DATASET_METADATA && LOCAL_DATASET_METADATA.captured_at || 'unknown time') + ').' : ' at commit `' + DATASET_COMMIT + '`.'),
    'Unique sampled candidates: **' + candidates.length + '**.',
    '',
    '| Symbol | TF | Unique candidates | Confirmed evaluated | Confirmed excluded | Confirmed purged |',
    '|---|---:|---:|---:|---:|---:|'
  ];
  for (const s of seriesSummary) lines.push('| ' + s.symbol + ' | ' + s.timeframe + ' | ' +
    s.unique_candidate_count + ' | ' + s.confirmed_evaluated + ' | ' + s.confirmed_excluded + ' | ' + s.confirmed_purged_at_split_boundary + ' |');
  lines.push('', '## Metrics', '',
    '| Symbol | TF | Split | Setup | Side | Horizon bars | N | Positive close rate | Mean return % | Mean MFE % | Mean MAE % |',
    '|---|---:|---|---|---|---:|---:|---:|---:|---:|---:|');
  lines.push('', '## Stop/target barrier outcomes', '',
    'Research-only barrier simulations use candidate invalidation levels and 1R/2R targets. No fees, slippage, funding or executable fills are applied.',
    '',
    '| Symbol | TF | Split | Setup | Side | Target | N | Status counts | Positive gross rate | Mean gross R |',
    '|---|---:|---|---|---|---|---:|---|---:|---:|');
  for (const group of barrierMetrics) for (const target of ['1R', '2R']) {
    const item = group[target];
    lines.push('| ' + [group.symbol,group.timeframe,group.split,group.setup_type,group.direction,target,
      item.barrier_available,JSON.stringify(item.status_counts),
      item.positive_gross_return_rate == null ? '—' : (item.positive_gross_return_rate*100).toFixed(1)+'%',
      item.gross_r.mean == null ? '—' : item.gross_r.mean.toFixed(3)].join(' | ') + ' |');
  }
  for (const m of metrics) lines.push('| ' + [m.symbol,m.timeframe,m.split,m.setup_type,m.direction,m.horizon,m.n,
    m.positive_close_rate == null ? '—' : (m.positive_close_rate*100).toFixed(1)+'%',
    m.forward_return_pct.mean == null ? '—' : m.forward_return_pct.mean.toFixed(3),
    m.mfe_pct.mean == null ? '—' : m.mfe_pct.mean.toFixed(3),
    m.mae_pct.mean == null ? '—' : m.mae_pct.mean.toFixed(3)].join(' | ') + ' |');
  lines.push('', '## Matched EMA baseline comparison', '',
    'Comparisons pair each confirmed B7 candidate with EMA20/EMA50 and EMA200 trend signals at the same availability cutoff. EMA200 requires price and EMA slope alignment; no-signal cutoffs remain in the coverage table.',
    '',
    '| Baseline | Symbol | TF | Split | Setup | Horizon | N | Candidate minus baseline mean % | Candidate wins | Candidate losses | Direction match |',
    '|---|---|---|---|---|---:|---:|---:|---:|---:|---:|');
  for (const group of pairedBaselineComparison) lines.push('| ' + [
    group.baseline_type, group.symbol, group.timeframe, group.split, group.setup_type, group.horizon, group.n,
    group.candidate_minus_baseline_return_pct.mean == null ? '—' : group.candidate_minus_baseline_return_pct.mean.toFixed(4),
    group.candidate_beats_baseline_count, group.candidate_loses_to_baseline_count,
    group.direction_match_rate == null ? '—' : (group.direction_match_rate*100).toFixed(1)+'%'
  ].join(' | ') + ' |');
  lines.push('', '## Baseline signal coverage', '',
    '| Baseline | Symbol | TF | Split | Cutoffs | Signals | Evaluated | No signal | Purged | Signal coverage |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|');
  for (const group of baselineSignalCoverage) lines.push('| ' + [
    group.baseline_type, group.symbol, group.timeframe, group.split, group.total_cutoffs,
    group.signal_cutoffs, group.evaluated_cutoffs, group.no_signal_cutoffs, group.purged_cutoffs,
    group.signal_coverage_rate == null ? '—' : (group.signal_coverage_rate*100).toFixed(1)+'%'
  ].join(' | ') + ' |');
  lines.push('', '## Limitations', '', ...report.caveats.map(x => '- ' + x), '');
  fs.writeFileSync('b8_historical_validation_report.md', lines.join('\n'));
  console.log(JSON.stringify({
    report: 'b8_historical_validation_report.json',
    candidate_count: report.candidate_count,
    baseline_sample_count: report.baseline_sample_count,
    paired_baseline_groups: report.paired_baseline_comparison.length,
    baseline_signal_coverage_groups: report.baseline_signal_coverage.length,
    candidate_status_counts: report.candidate_status_counts,
    series: seriesSummary,
    metric_groups: metrics.length,
    barrier_metric_groups: barrierMetrics.length,
    caveats: report.caveats
  }, null, 2));
}
main().catch(error => { console.error(error && error.stack ? error.stack : error); process.exitCode = 1; });
