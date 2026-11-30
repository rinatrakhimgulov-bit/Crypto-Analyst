'use strict';

// Dense causal B2-D/B2-E historical replay.
// One completed-candle cutoff per step. Forward candles are used only by the
// outcome scorer, never passed to the engines at the historical cutoff.
const fs = require('node:fs');
const {
  loadRows, runStructure, runZones, FILES, STEP, LAG
} = require('./shadow_context_replay_base.cjs');

const WINDOW = 260;
const HORIZONS = [5, 10, 20];
const REPORT = 'b2de_dense_historical_replay_report.json';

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

async function replaySeries(symbol, timeframe) {
  const file = FILES[symbol][timeframe];
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const zonesById = new Map();
  const lifecyclesById = new Map();
  const breakoutsById = new Map();
  const unmatchedById = new Map();
  let snapshots = 0, blocked = 0, lateZoneDiscovery = 0, lateLifecycleDiscovery = 0;
  let zoneAppearances = 0, lifecycleAppearances = 0;

  for (let end = WINDOW - 1; end < rows.length; end++) {
    const windowRows = rows.slice(end - WINDOW + 1, end + 1);
    const cutoff = rows[end].close_time_ms + LAG;
    const structure = runStructure(windowRows, symbol, timeframe, cutoff,
      'dense-b2de:' + symbol + ':' + timeframe + ':' + rows[end].open_time_ms);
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
        const availableIndex = firstCandleAvailableAfter(rows, zone.available_at_ms);
        const firstSeenIndex = end;
        const late = zone.available_at_ms < cutoff;
        if (late) lateZoneDiscovery++;
        zonesById.set(zone.zone_id, {
          zone_id: zone.zone_id, role: zone.role,
          lower_bound: zone.lower_bound, upper_bound: zone.upper_bound,
          representative_price: zone.representative_price,
          touch_count: zone.touch_count,
          first_touch_time_ms: zone.first_touch_time_ms,
          last_touch_time_ms: zone.last_touch_time_ms,
          available_at_ms: zone.available_at_ms,
          first_seen_cutoff_ms: cutoff,
          first_seen_index: firstSeenIndex,
          late_discovery: late,
          outcome: late ? null : summarizeZoneOutcome(zone, rows, availableIndex)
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
        !lifecycle.confirmation || !Number.isSafeInteger(lifecycle.confirmation.candle_close_time_ms) ||
        !Number.isFinite(lifecycle.confirmation.candle_close)) continue;
    const confirmationOpen = lifecycle.confirmation.candle_close_time_ms - STEP[timeframe];
    const confirmationIndex = firstIndexAfter(rows, confirmationOpen);
    const pseudoEvent = {
      direction: lifecycle.direction,
      breaking_candle_close: lifecycle.confirmation.candle_close
    };
    const returns = directionalReturns(pseudoEvent, rows, confirmationIndex);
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
    symbol, timeframe, dataset_file: file,
    coverage: loaded.integrity,
    replay: {
      rolling_window_candles: WINDOW, stride_candles: 1,
      snapshots_evaluated: snapshots, blocked_snapshots: blocked,
      zone_appearances: zoneAppearances, unique_zones: zones.length,
      late_zone_discoveries: lateZoneDiscovery,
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
      late_discovery_excluded_from_outcomes: lateZoneDiscovery,
      note: 'First touch is a descriptive event label, not a zone-accuracy score. HELD_OR_CLOSED_INSIDE includes closes within the zone.'
    },
    b2e: {
      final_lifecycle_statuses: finalLifecycleCounts,
      forward_directional_close_returns_pct_from_breakout: returnSummary,
      forward_directional_close_returns_pct_after_retest_confirmation: retestConfirmationSummary,
      late_lifecycle_discoveries_excluded_from_confirmation_scoring: lifecycles.filter(x => x.late_discovery).length,
      lifecycle_sample: lifecycles.length,
      unmatched_breakout_reasons: unmatchedReasonCounts
    },
    provenance: {
      engine_source: 'repository candidate commit; recorded by workflow metadata',
      dataset_repository: 'mestoness/btc-eth-candles-history',
      dataset_commit: '9ca04178df06ce649f00779a49e11094fe5b1c70',
      finality_lag_ms: LAG,
      synthetic_b1_wrapper: true,
      interpretation: 'dense causal event census; not independent ground truth and not a profitability test'
    }
  };
}

async function main() {
  const output = {
    report_version: 'b2de-dense-historical-replay-v1',
    generated_at: new Date().toISOString(),
    scope: 'BTCUSDT/ETHUSDT x 1H/4H/1D; one cutoff per completed candle',
    limitations: [
      'The pinned archive ends 2025-12-05 and is not a current-market test.',
      'Historical B1 admission uses a synthetic valid wrapper, not the live validator.',
      'The replay measures engine event behavior and descriptive forward outcomes, not independent annotation accuracy.',
      'No fees, slippage, funding, executable fills, or trading profitability are modelled.',
      'Repeated rolling appearances are deduplicated by stable engine event/zone/lifecycle IDs.',
      'Late-discovered events are reported and are not treated as timely detections.'
    ],
    series: {}
  };
  for (const symbol of Object.keys(FILES)) {
    output.series[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      output.series[symbol][timeframe] = await replaySeries(symbol, timeframe);
    }
  }
  fs.writeFileSync(REPORT, JSON.stringify(output, null, 2) + '\n');
  console.log(JSON.stringify(output, null, 2));
}
if (require.main === module) main().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
module.exports = { firstIndexAfter, summarize, summarizeZoneOutcome, directionalReturns };
