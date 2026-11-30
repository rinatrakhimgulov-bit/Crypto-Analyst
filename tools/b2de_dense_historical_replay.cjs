'use strict';

// Dense causal B2-D/B2-E/B2-H/B2-I historical replay.
// One completed-candle cutoff per step. Forward candles are used only by the
// outcome scorer, never passed to the engines at the historical cutoff.
const fs = require('node:fs');
const {
  loadRows, runStructure, runZones, FILES, STEP, LAG
} = require('./shadow_context_replay_base.cjs');

const WINDOW = 260;
const HORIZONS = [5, 10, 20];
const REPORT = 'b2de_dense_historical_replay_report.json';
const BINANCE_DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const BINANCE_FILES = { '1h': '60', '4h': '240', '1d': 'D' };

function assert(ok, message) { if (!ok) throw new Error(message); }
function median(values) {
  const a = values.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function mean(values) {
  const a = values.filter(Number.isFinite);
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
}
function parseNormalizedCsv(csv, timeframe) {
  const step = STEP[timeframe];
  assert(step, 'UNSUPPORTED_TIMEFRAME:' + timeframe);
  const lines = csv.trim().split(/\r?\n/);
  assert(lines.length > 1, 'BINANCE_SERIES_EMPTY:' + timeframe);
  const rows = lines.slice(1).filter(Boolean).map((line, index) => {
    const p = line.split(',').map(Number);
    assert(p.length >= 7 && p.every(Number.isFinite), 'BINANCE_ROW_INVALID:' + index);
    const [open_time_ms, open, high, low, close, volume_base, volume_quote] = p;
    return { open_time_ms, close_time_ms: open_time_ms + step,
      open, high, low, close, volume_base, volume_quote };
  });
  let invalid = 0, duplicates = 0, gaps = 0, offGrid = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Number.isSafeInteger(r.open_time_ms) || r.open_time_ms <= 0 ||
        ![r.open, r.high, r.low, r.close, r.volume_base, r.volume_quote].every(Number.isFinite) ||
        r.open <= 0 || r.low <= 0 || r.high < Math.max(r.open, r.close, r.low) ||
        r.low > Math.min(r.open, r.close, r.high) || r.volume_base < 0 || r.volume_quote < 0) invalid++;
    if (r.open_time_ms % step !== 0) offGrid++;
    if (i) {
      const delta = r.open_time_ms - rows[i - 1].open_time_ms;
      if (delta === 0) duplicates++;
      else if (delta !== step) gaps++;
    }
  }
  assert(rows.length > 0, 'BINANCE_HISTORY_EMPTY:' + timeframe);
  assert(!invalid && !duplicates && !gaps && !offGrid,
    'BINANCE_INTEGRITY_FAILED:' + JSON.stringify({ invalid, duplicates, gaps, offGrid }));
  return { rows, integrity: { rows: rows.length, invalid, duplicates, gaps, offGrid,
    start: new Date(rows[0].open_time_ms).toISOString(),
    end: new Date(rows[rows.length - 1].open_time_ms).toISOString() } };
}
async function loadBybitRows(file, timeframe) {
  // The workflow also sets SHADOW_REPLAY_DATA_DIR for Binance. Temporarily unset
  // it so the pinned Bybit loader cannot read same-named Binance CSV files.
  const prior = process.env.SHADOW_REPLAY_DATA_DIR;
  delete process.env.SHADOW_REPLAY_DATA_DIR;
  try { return await loadRows(file, timeframe); }
  finally {
    if (prior === undefined) delete process.env.SHADOW_REPLAY_DATA_DIR;
    else process.env.SHADOW_REPLAY_DATA_DIR = prior;
  }
}
function loadBinanceRows(symbol, timeframe) {
  const filename = symbol + '_' + BINANCE_FILES[timeframe] + '.csv';
  const file = require('node:path').join(BINANCE_DATA_DIR, filename);
  assert(fs.existsSync(file), 'BINANCE_SERIES_FILE_MISSING:' + file);
  const parsed = parseNormalizedCsv(fs.readFileSync(file, 'utf8'), timeframe);
  assert(parsed.rows.length > WINDOW, 'BINANCE_HISTORY_TOO_SHORT:' + timeframe);
  return parsed;
}
function firstIndexAfter(rows, timestamp) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].open_time_ms < timestamp) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function firstCandleAvailableAfter(rows, timestamp) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].close_time_ms + LAG <= timestamp) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function summarizeZoneOutcome(zone, rows, availableIndex) {
  const first = availableIndex;
  const end = Math.min(rows.length - 1, availableIndex + 20);
  let touch = null;
  for (let i = first; i <= end; i++) {
    const c = rows[i];
    if (c.low <= zone.upper_bound && c.high >= zone.lower_bound) {
      const broken = zone.role === 'SUPPORT'
        ? c.close < zone.lower_bound
        : c.close > zone.upper_bound;
      touch = {
        bars_after_availability: i - availableIndex,
        time_ms: c.close_time_ms,
        close: c.close,
        outcome: broken ? 'CLOSE_BREAK_ON_FIRST_TOUCH' : 'HELD_OR_CLOSED_INSIDE_ON_FIRST_TOUCH'
      };
      break;
    }
  }
  return {
    first_touch: touch,
    no_touch_within_20_bars: touch === null && end - first >= 19,
    horizon_censored: end - first < 19
  };
}
function directionalReturns(event, rows, eventIndex) {
  const direction = event.direction === 'BULLISH' ? 1 : -1;
  const base = event.breaking_candle_close;
  const out = {};
  for (const h of HORIZONS) {
    const i = eventIndex + h;
    out[h] = i < rows.length
      ? Number((direction * (rows[i].close / base - 1) * 100).toFixed(6))
      : null;
  }
  return out;
}
function summarize(values) {
  const a = values.filter(Number.isFinite);
  return {
    n: a.length,
    positive: a.filter(x => x > 0).length,
    positive_rate: a.length ? Number((a.filter(x => x > 0).length / a.length).toFixed(6)) : null,
    mean_pct: mean(a) === null ? null : Number(mean(a).toFixed(6)),
    median_pct: median(a) === null ? null : Number(median(a).toFixed(6))
  };
}
function countBy(items, key) {
  const out = {};
  for (const item of items) {
    const value = item[key] || 'UNKNOWN';
    out[value] = (out[value] || 0) + 1;
  }
  return out;
}

async function replaySeries(symbol, timeframe, source = 'bybit') {
  const file = source === 'bybit' ? FILES[symbol][timeframe] :
    symbol + '_' + BINANCE_FILES[timeframe] + '.csv';
  const loaded = source === 'bybit' ? await loadBybitRows(file, timeframe) : loadBinanceRows(symbol, timeframe);
  const rows = loaded.rows;
  const providerId = source === 'bybit' ? 'bybit-v5-rest-archive' : 'binance-um-archive';
  const venue = source === 'bybit' ? 'bybit' : 'binance';
  const zonesById = new Map();
  const lifecyclesById = new Map();
  const breakoutsById = new Map();
  const unmatchedById = new Map();
  let snapshots = 0, blocked = 0, backdatedZoneProjection = 0, membershipEarlierThanFirstObserved = 0, lateLifecycleDiscovery = 0;
  let zoneAppearances = 0, lifecycleAppearances = 0;
  let b2hBlockedSnapshots = 0, b2iBlockedSnapshots = 0;
  let b2hLineAppearances = 0, b2iPatternAppearances = 0, b2iChannels = 0, b2iFormations = 0;
  let b2hFutureVisibilityViolations = 0, b2iFutureVisibilityViolations = 0;
  const b2hLineIds = new Set(), b2hLineTypes = {}, b2iPatternIds = new Set(), b2iPatternTypes = {}, b2iPatternStates = {};

  for (let end = WINDOW - 1; end < rows.length; end++) {
    const windowRows = rows.slice(end - WINDOW + 1, end + 1);
    const cutoff = rows[end].close_time_ms + LAG;
    const structure = runStructure(windowRows, symbol, timeframe, cutoff,
      'dense-b2de:' + source + ':' + symbol + ':' + timeframe + ':' + rows[end].open_time_ms,
      2, providerId, venue);
    if (structure.h && structure.h.status === 'VALID') {
      for (const line of structure.h.lines || []) {
        b2hLineAppearances++; b2hLineIds.add(line.line_id);
        b2hLineTypes[line.type] = (b2hLineTypes[line.type] || 0) + 1;
        if (!Number.isSafeInteger(line.available_at_ms) || line.available_at_ms > cutoff) b2hFutureVisibilityViolations++;
      }
    } else b2hBlockedSnapshots++;
    if (structure.i && structure.i.status === 'VALID') {
      b2iChannels += (structure.i.channels || []).length;
      b2iFormations += (structure.i.formations || []).length;
      for (const pattern of structure.i.patterns || []) {
        b2iPatternAppearances++; b2iPatternIds.add(pattern.pattern_id);
        b2iPatternTypes[pattern.pattern_type] = (b2iPatternTypes[pattern.pattern_type] || 0) + 1;
        b2iPatternStates[pattern.current_state] = (b2iPatternStates[pattern.current_state] || 0) + 1;
        if (pattern.visible_at_ms > cutoff || pattern.evidence_available_at_ms > cutoff) b2iFutureVisibilityViolations++;
      }
    } else b2iBlockedSnapshots++;
    const zones = runZones(structure, symbol, timeframe);
    snapshots++;
    if (zones.d.status !== 'VALID' || zones.e.status !== 'VALID') {
      blocked++;
      continue;
    }

    for (const zone of zones.d.zones) {
      zoneAppearances++;
      if (zone.available_at_ms > cutoff) continue;
      if (!zonesById.has(zone.zone_id)) {
        const projectionBackdated = zone.projection_visible_from_ms < cutoff;
        const membershipEarlier = zone.first_visible_at_ms < cutoff;
        const firstSeenIndex = end;
        const projectionIndex = firstCandleAvailableAfter(rows, zone.projection_visible_from_ms);
        if (projectionBackdated) backdatedZoneProjection++;
        if (membershipEarlier) membershipEarlierThanFirstObserved++;
        zonesById.set(zone.zone_id, {
          zone_id: zone.zone_id, role: zone.role,
          lower_bound: zone.lower_bound, upper_bound: zone.upper_bound,
          representative_price: zone.representative_price,
          touch_count: zone.touch_count,
          first_touch_time_ms: zone.first_touch_time_ms,
          last_touch_time_ms: zone.last_touch_time_ms,
          available_at_ms: zone.available_at_ms,
          membership_first_observed_at_ms: zone.first_visible_at_ms,
          projection_visible_from_ms: zone.projection_visible_from_ms,
          visibility_history_complete: zone.visibility_history_complete,
          first_seen_cutoff_ms: cutoff,
          first_seen_index: firstSeenIndex,
          membership_reconstructed_earlier_than_first_seen: membershipEarlier,
          projection_backdated: projectionBackdated,
          outcome: projectionBackdated ? null : summarizeZoneOutcome(zone, rows, projectionIndex)
        });
      }
    }

    const eventById = new Map(structure.c.events.map(e => [e.event_id, e]));
    for (const event of structure.c.events) {
      if (!eventById.has(event.event_id) || event.available_at_ms > cutoff) continue;
      if (!breakoutsById.has(event.event_id)) {
        const eventIndex = firstIndexAfter(rows, event.breaking_candle_open_time_ms);
        breakoutsById.set(event.event_id, {
          event_id: event.event_id, event_type: event.event_type,
          direction: event.direction, level_price: event.level_price,
          breaking_candle_close: event.breaking_candle_close,
          breaking_candle_close_time_ms: event.breaking_candle_close_time_ms,
          available_at_ms: event.available_at_ms,
          first_seen_cutoff_ms: cutoff,
          returns_pct: directionalReturns(event, rows, eventIndex)
        });
      }
    }

    for (const lifecycle of zones.e.lifecycles) {
      lifecycleAppearances++;
      const firstSeen = !lifecyclesById.has(lifecycle.lifecycle_id);
      const prior = lifecyclesById.get(lifecycle.lifecycle_id);
      if (firstSeen && lifecycle.breakout_available_at_ms < cutoff) lateLifecycleDiscovery++;
      if (!prior || cutoff >= prior.last_observed_cutoff_ms) {
        lifecyclesById.set(lifecycle.lifecycle_id, {
          lifecycle_id: lifecycle.lifecycle_id,
          breakout_event_id: lifecycle.breakout_event_id,
          direction: lifecycle.direction,
          status: lifecycle.status,
          role_transition_status: lifecycle.role_transition_status,
          breakout_available_at_ms: lifecycle.breakout_available_at_ms,
          confirmation: lifecycle.confirmation || null,
          touch: lifecycle.touch || null,
          first_seen_cutoff_ms: prior ? prior.first_seen_cutoff_ms : cutoff,
          late_discovery: prior ? prior.late_discovery : lifecycle.breakout_available_at_ms < cutoff,
          last_observed_cutoff_ms: cutoff
        });
      }
    }
    for (const item of zones.e.unmatched_breakouts) {
      if (!unmatchedById.has(item.breakout_event_id)) unmatchedById.set(item.breakout_event_id, item);
    }
  }

  const zones = [...zonesById.values()];
  const lifecycles = [...lifecyclesById.values()];
  const breakouts = [...breakoutsById.values()];
  const finalLifecycleCounts = countBy(lifecycles, 'status');
  const returnSummary = {};
  for (const h of HORIZONS) returnSummary[h] = summarize(breakouts.map(x => x.returns_pct[h]));
  const zoneOutcomes = zones.filter(z => z.outcome && z.outcome.first_touch);
  const zoneOutcomeCounts = countBy(zoneOutcomes.map(z => z.outcome.first_touch), 'outcome');
  const unmatchedReasonCounts = countBy([...unmatchedById.values()], 'reason');
  const retestConfirmationReturns = {};
  for (const lifecycle of lifecycles) {
    if (lifecycle.late_discovery || !['RETEST_SUCCESSFUL', 'RETEST_FAILED'].includes(lifecycle.status) ||
        !lifecycle.confirmation || !Number.isSafeInteger(lifecycle.confirmation.available_at_ms)) continue;
    // Confirmation is not an executable entry. Enter at the close of the first
    // candle whose finality is strictly later than the confirmation availability.
    const confirmationEntryIndex = firstCandleAvailableAfter(rows, lifecycle.confirmation.available_at_ms);
    if (confirmationEntryIndex >= rows.length) continue;
    const pseudoEvent = {
      direction: lifecycle.direction,
      breaking_candle_close: rows[confirmationEntryIndex].close
    };
    const returns = directionalReturns(pseudoEvent, rows, confirmationEntryIndex);
    retestConfirmationReturns[lifecycle.status] ||= {};
    for (const h of HORIZONS) {
      retestConfirmationReturns[lifecycle.status][h] ||= [];
      if (Number.isFinite(returns[h])) retestConfirmationReturns[lifecycle.status][h].push(returns[h]);
    }
  }
  const retestConfirmationSummary = {};
  for (const [status, horizons] of Object.entries(retestConfirmationReturns)) {
    retestConfirmationSummary[status] = {};
    for (const [h, values] of Object.entries(horizons)) {
      retestConfirmationSummary[status][h] = summarize(values);
    }
  }

  return {
    source, symbol, timeframe, dataset_file: file,
    coverage: loaded.integrity,
    replay: {
      rolling_window_candles: WINDOW, stride_candles: 1,
      snapshots_evaluated: snapshots, blocked_snapshots: blocked,
      b2h_blocked_snapshots: b2hBlockedSnapshots,
      b2h_line_appearances: b2hLineAppearances, b2h_unique_line_ids: b2hLineIds.size,
      b2h_line_types: b2hLineTypes, b2h_future_visibility_violations: b2hFutureVisibilityViolations,
      b2i_blocked_snapshots: b2iBlockedSnapshots,
      b2i_pattern_appearances: b2iPatternAppearances, b2i_unique_pattern_ids: b2iPatternIds.size,
      b2i_channels: b2iChannels, b2i_formations: b2iFormations,
      b2i_pattern_types: b2iPatternTypes, b2i_pattern_states: b2iPatternStates,
      b2i_future_visibility_violations: b2iFutureVisibilityViolations,
      zone_appearances: zoneAppearances, unique_zones: zones.length,
      backdated_zone_projections: backdatedZoneProjection,
      membership_visibility_reconstructed_earlier_than_first_seen: membershipEarlierThanFirstObserved,
      breakout_events_unique: breakouts.length,
      lifecycle_appearances: lifecycleAppearances,
      unique_retest_lifecycles: lifecycles.length,
      late_lifecycle_discoveries: lateLifecycleDiscovery,
      unmatched_breakout_events: unmatchedById.size
    },
    b2d: {
      first_touch_outcomes: zoneOutcomeCounts,
      first_touch_scored_zones: zoneOutcomes.length,
      no_touch_20_bars: zones.filter(z => z.outcome && z.outcome.no_touch_within_20_bars).length,
      censored: zones.filter(z => z.outcome && z.outcome.horizon_censored).length,
      backdated_projections_excluded_from_outcomes: backdatedZoneProjection,
      note: 'First touch is scored only after the conservative projection_visible_from_ms (the current cutoff), not the constituent evidence availability. It is a descriptive event label, not a zone-accuracy score. HELD_OR_CLOSED_INSIDE includes closes within the zone.'
    },
    b2e: {
      final_lifecycle_statuses: finalLifecycleCounts,
      forward_directional_close_returns_pct_from_breakout: returnSummary,
      forward_directional_close_returns_pct_after_retest_confirmation: retestConfirmationSummary,
      late_lifecycle_discoveries_excluded_from_confirmation_scoring: lifecycles.filter(x => x.late_discovery).length,
      lifecycle_sample: lifecycles.length,
      unmatched_breakout_reasons: unmatchedReasonCounts,
      confirmation_entry_convention: 'First candle close whose finality availability is strictly later than confirmation.available_at_ms; confirmation candle is never reused as entry.'
    },
    provenance: {
      engine_source: 'repository candidate commit; recorded by workflow metadata',
      dataset_repository: source === 'bybit' ? 'mestoness/btc-eth-candles-history' : 'Binance official USD-M futures archive',
      dataset_commit: source === 'bybit' ? '9ca04178df06ce649f00779a49e11094fe5b1c70' : null,
      provider_id: providerId,
      venue,
      finality_lag_ms: LAG,
      synthetic_b1_wrapper: true,
      interpretation: 'dense causal event census; not independent ground truth and not a profitability test'
    }
  };
}

async function main() {
  const output = {
    report_version: 'b2dehi-dense-historical-replay-v2',
    generated_at: new Date().toISOString(),
    scope: 'BTCUSDT/ETHUSDT x 1H/4H/1D; one cutoff per completed candle',
    limitations: [
      'B2-H and B2-I appearance counts are descriptive, not manual accuracy or trading-edge evidence.',
      'The Bybit pinned archive ends 2025-12-05; Binance USD-M is a separate later sample and must not be pooled as if it were the same provider.',
      'Historical B1 admission uses a synthetic valid wrapper, not the live validator.',
      'The replay measures engine event behavior and descriptive forward outcomes, not independent annotation accuracy.',
      'No fees, slippage, funding, executable fills, or trading profitability are modelled.',
      'Repeated rolling appearances are deduplicated by stable engine event/zone/lifecycle IDs.',
      'Late-discovered events are reported and are not treated as timely detections.'
    ],
    series: {},
    binance_usdm_series: {},
    binance_metadata: null
  };
  for (const symbol of Object.keys(FILES)) {
    output.series[symbol] = {};
    output.binance_usdm_series[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      output.series[symbol][timeframe] = await replaySeries(symbol, timeframe, 'bybit');
      output.binance_usdm_series[symbol][timeframe] = await replaySeries(symbol, timeframe, 'binance');
    }
  }
  const metadataPath = require('node:path').join(BINANCE_DATA_DIR, 'metadata.json');
  if (fs.existsSync(metadataPath)) output.binance_metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  fs.writeFileSync(REPORT, JSON.stringify(output, null, 2) + '\n');
  console.log(JSON.stringify(output, null, 2));
}
if (require.main === module) main().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
module.exports = { firstIndexAfter, firstCandleAvailableAfter, parseNormalizedCsv, summarize, summarizeZoneOutcome, directionalReturns };
