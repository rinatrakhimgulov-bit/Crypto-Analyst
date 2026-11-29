'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { analyze: analyzeShadow } = require('../src/analysis/shadow-decision-engine.js');
const { analyze: analyzeEntry } = require('../src/analysis/entry-readiness-engine.js');
const { analyze: analyzeEventLedger } = require('../src/analysis/setup-event-ledger.js');
const { analyze: analyzeLifecycleGuard } = require('../src/analysis/entry-lifecycle-guard.js');
const {
  loadRows, runStructure, runZones, runSetups, runAnalyticalContext,
  FILES, LAG
} = require('./shadow_context_replay_base.cjs');

const WINDOW_BARS = 260;
const TIMEFRAME_STEP_MS = { '1h': 3600000, '4h': 14400000, '1d': 86400000 };
const DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const REPORT_PATH = 'setup_event_ledger_historical_replay_report.json';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function moduleVersion(result) {
  return {
    state: 'VALID',
    engine_version: result.engine_version || null,
    policy_version: result.policy_version || null
  };
}

function summarizeLedger(ledger) {
  const events = ledger.events;
  const ageThresholds = [5, 10, 20, 50, 100, 150, 180, 240];
  const policies = [
    { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null },
    { invalidation_mode: 'LATCH_FIRST_INVALIDATION', max_candidate_age_bars: null },
    ...ageThresholds.flatMap(maxAge => [
      { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: maxAge },
      { invalidation_mode: 'LATCH_FIRST_INVALIDATION', max_candidate_age_bars: maxAge }
    ])
  ];
  const policySensitivity = policies.map(policy => {
    const guarded = analyzeLifecycleGuard({ event_ledger: ledger, policy });
    assert(guarded.status === 'VALID', 'LIFECYCLE_GUARD_BLOCKED:' + JSON.stringify(guarded.admission.reasons));
    return {
      invalidation_mode: policy.invalidation_mode,
      max_candidate_age_bars: policy.max_candidate_age_bars,
      status_counts: guarded.diagnostics.status_counts,
      invalidation_latched_count: guarded.diagnostics.invalidation_latched_count,
      stale_by_age_count: guarded.diagnostics.stale_by_age_count,
      not_observed_latest_count: guarded.diagnostics.not_observed_latest_count,
      manual_review_allowed_count: guarded.diagnostics.manual_review_allowed_count,
      source_events_with_invalidation_reversion: guarded.diagnostics.source_events_with_invalidation_reversion,
      post_invalidation_nonterminal_observations: guarded.diagnostics.post_invalidation_nonterminal_observations,
      production_decision_changed: guarded.diagnostics.production_decision_changed,
      probability_computed: guarded.diagnostics.probability_computed
    };
  });
  const count = key => events.reduce((out, event) => {
    const value = event[key] || 'UNKNOWN';
    out[value] = (out[value] || 0) + 1;
    return out;
  }, {});
  const appearances = events.map(event => event.appearance_count);
  const eventAgeBars = events.map(event =>
    (event.last_seen_at_ms - event.first_available_at_ms) / TIMEFRAME_STEP_MS[event.timeframe]);
  const observedSpanBars = events.map(event =>
    (event.last_seen_at_ms - event.first_seen_at_ms) / TIMEFRAME_STEP_MS[event.timeframe] + 1);
  const transitionCounts = {};
  for (const event of events) {
    for (const transition of event.transitions) {
      const key = transition.field + ':' + (transition.previous_value == null ? 'NONE' : transition.previous_value) +
        '->' + transition.value;
      transitionCounts[key] = (transitionCounts[key] || 0) + 1;
    }
  }
  return {
    status: ledger.status,
    identity_scope: ledger.identity_scope,
    policy_sensitivity: policySensitivity,
    outcome_status: ledger.outcome_status,
    diagnostics: ledger.diagnostics,
    latest_candidate_statuses: count('candidate_status'),
    latest_shadow_states: count('shadow_state'),
    latest_entry_readiness_states: count('entry_readiness_status'),
    presence_in_latest_snapshot: count('presence_in_latest_snapshot'),
    source_mode_counts: events.reduce((out, event) => {
      const mode = event.data_provenance && event.data_provenance.source_mode || 'UNKNOWN';
      out[mode] = (out[mode] || 0) + 1;
      return out;
    }, {}),
    outcome_inferred_from_absence_count: events.filter(event => event.outcome_inferred_from_absence).length,
    events_with_repeated_appearances: events.filter(event => event.appearance_count > 1).length,
    events_ever_aligned: events.filter(event => event.observations.some(o => o.shadow_state === 'ALIGNED')).length,
    events_ever_invalidated: events.filter(event => event.invalidation_observed_once).length,
    events_with_invalidation_reversion: events.filter(event => event.invalidation_reversion_count > 0).length,
    total_invalidation_reversions: events.reduce((sum, event) => sum + event.invalidation_reversion_count, 0),
    post_invalidation_nonterminal_observations: events.reduce((sum, event) =>
      sum + event.post_invalidation_nonterminal_observation_count, 0),
    events_ever_manual_review: events.filter(event => event.observations.some(o => o.entry_readiness_status === 'MANUAL_REVIEW')).length,
    transition_counts: transitionCounts,
    age_bars_at_last_observation: {
      min: eventAgeBars.length ? Number(Math.min(...eventAgeBars).toFixed(2)) : 0,
      median: median(eventAgeBars),
      max: eventAgeBars.length ? Number(Math.max(...eventAgeBars).toFixed(2)) : 0
    },
    observed_span_bars: {
      min: observedSpanBars.length ? Number(Math.min(...observedSpanBars).toFixed(2)) : 0,
      median: median(observedSpanBars),
      max: observedSpanBars.length ? Number(Math.max(...observedSpanBars).toFixed(2)) : 0
    },
    appearance_count_distribution: {
      min: appearances.length ? Math.min(...appearances) : 0,
      median: median(appearances),
      max: appearances.length ? Math.max(...appearances) : 0
    },
    top_repeated_events: events
      .filter(event => event.appearance_count > 1)
      .sort((a, b) => b.appearance_count - a.appearance_count)
      .slice(0, 10)
      .map(event => ({
        setup_id: event.setup_id,
        symbol: event.symbol,
        timeframe: event.timeframe,
        direction: event.identity.direction,
        appearance_count: event.appearance_count,
        age_bars_at_last_observation: Number(((event.last_seen_at_ms - event.first_available_at_ms) /
          TIMEFRAME_STEP_MS[event.timeframe]).toFixed(2)),
        observed_span_bars: Number(((event.last_seen_at_ms - event.first_seen_at_ms) /
          TIMEFRAME_STEP_MS[event.timeframe] + 1).toFixed(2)),
        transition_count: event.transitions.length,
        state_transitions: event.transitions,
        first_seen_at_ms: event.first_seen_at_ms,
        last_seen_at_ms: event.last_seen_at_ms,
        candidate_status: event.candidate_status,
        shadow_state: event.shadow_state,
        entry_readiness_status: event.entry_readiness_status
      }))
  };
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return Number((sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2).toFixed(4));
}

function makeReplayPacket(structure, setups, shadow, entry, symbol, timeframe, snapshotId, asOf) {
  const snapshot = structure.snapshot;
  const candidates = setups.setup_candidates.map(item => ({
    setup_id: item.setup_id,
    setup_type: item.setup_type,
    direction: item.direction,
    status: item.status,
    available_at_ms: item.available_at_ms,
    invalidation_level: Number.isFinite(item.invalidation_level) ? item.invalidation_level : null,
    breakout_event_id: item.evidence && item.evidence.breakout_event_id || null,
    lifecycle_id: item.evidence && item.evidence.lifecycle_id || null,
    zone_id: item.evidence && (item.evidence.zone_id || item.evidence.historical_zone_id) || null,
    reason_codes: Array.isArray(item.reason_codes) ? item.reason_codes.slice() : []
  }));
  const shadowDecisions = shadow.decisions.map(item => ({
    setup_id: item.setup_id,
    direction: item.direction,
    shadow_state: item.shadow_state,
    reason_codes: Array.isArray(item.reason_codes) ? item.reason_codes.slice() : []
  }));
  const assessments = entry.assessments.map(item => ({
    setup_id: item.setup_id,
    direction: item.direction,
    status: item.status,
    reason_codes: Array.isArray(item.reason_codes) ? item.reason_codes.slice() : []
  }));

  return {
    status: 'VALID',
    admission: { status: 'ADMITTED', snapshot_id: snapshotId },
    decision_authority: 'READ_ONLY_NO_SIGNAL',
    completeness: 'COMPLETE',
    snapshot_id: snapshotId,
    symbol,
    timeframe,
    analysis_as_of_ms: asOf,
    provenance: {
      source_mode: 'SYNTHETIC_REPLAY',
      contract_version: snapshot.contract_version,
      provider_id: snapshot.provider_metadata.provider_id,
      venue: snapshot.provider_metadata.venue,
      provider_symbol: snapshot.provider_metadata.provider_symbol,
      quality_validator_version: 'synthetic-replay-wrapper',
      quality_policy_version: structure.quality.policy_version
    },
    module_statuses: {
      setups: moduleVersion(setups),
      shadow_decision: moduleVersion(shadow),
      entry_readiness: moduleVersion(entry)
    },
    directional_evidence: { setup_candidates: candidates },
    shadow_decisions: shadowDecisions,
    entry_readiness: {
      assessment_count: assessments.length,
      manual_review_count: assessments.filter(x => x.status === 'MANUAL_REVIEW').length,
      wait_count: assessments.filter(x => x.status === 'WAIT').length,
      invalidated_count: assessments.filter(x => x.status === 'INVALIDATED').length,
      assessments
    }
  };
}

async function replaySeries(symbol, timeframe, file, metadata) {
  const loaded = await loadRows(file, timeframe);
  const rows = loaded.rows;
  const seriesMeta = metadata.series.find(x => x.symbol === symbol && x.timeframe === timeframe);
  assert(seriesMeta, 'BINANCE_SOURCE_METADATA_SERIES_MISSING:' + symbol + ':' + timeframe);
  assert(rows.length >= WINDOW_BARS, 'INSUFFICIENT_WARMUP:' + symbol + ':' + timeframe);

  const packets = [];
  for (let endIndex = WINDOW_BARS - 1; endIndex < rows.length; endIndex++) {
    const slice = rows.slice(endIndex - WINDOW_BARS + 1, endIndex + 1);
    const end = slice[slice.length - 1];
    const asOf = end.close_time_ms + LAG;
    const snapshotId = ['event-ledger', symbol, timeframe, end.open_time_ms].join(':');
    const structure = runStructure(slice, symbol, timeframe, asOf, snapshotId, 2,
      'binance-um-archive', 'binance');
    const zones = runZones(structure, symbol, timeframe);
    const setups = runSetups(structure, zones);
    const context = runAnalyticalContext(structure, zones, WINDOW_BARS);

    assert(setups.status === 'VALID', 'B7_INVALID:' + snapshotId);
    assert(context.regime.status === 'VALID', 'REGIME_INVALID:' + snapshotId);
    assert(context.zoneContext.status === 'VALID', 'ZONE_CONTEXT_INVALID:' + snapshotId);
    assert(context.breakoutQuality.status === 'VALID', 'BREAKOUT_QUALITY_INVALID:' + snapshotId);
    assert(context.impulse.status === 'VALID', 'IMPULSE_INVALID:' + snapshotId);
    assert(setups.setup_candidates.every(x => x.available_at_ms <= asOf), 'B7_LOOKAHEAD:' + snapshotId);

    const shadow = analyzeShadow({
      snapshot_id: snapshotId,
      symbol,
      timeframe,
      analysis_as_of_ms: asOf,
      setups,
      regime: context.regime,
      impulse: context.impulse,
      breakout_quality: context.breakoutQuality,
      zone_context: context.zoneContext
    });
    assert(shadow.status === 'VALID', 'SHADOW_INVALID:' + snapshotId);

    const entry = analyzeEntry({
      snapshot: structure.snapshot,
      setups,
      shadow_decision: shadow,
      zone_context: context.zoneContext,
      analysis_as_of_ms: asOf,
      timeframe
    });
    assert(entry.status === 'VALID', 'ENTRY_READINESS_INVALID:' + snapshotId);
    assert(entry.assessments.every(x => x.available_at_ms <= asOf), 'ENTRY_LOOKAHEAD:' + snapshotId);

    packets.push(makeReplayPacket(structure, setups, shadow, entry, symbol, timeframe, snapshotId, asOf));
  }

  const ledger = analyzeEventLedger({ evidence_packets: packets });
  assert(ledger.status === 'VALID',
    'EVENT_LEDGER_BLOCKED:' + symbol + ':' + timeframe + ':' +
    JSON.stringify(ledger.admission && ledger.admission.reasons));

  return {
    symbol,
    timeframe,
    dataset_integrity: loaded.integrity,
    source_metadata: {
      rows: seriesMeta.rows,
      start: seriesMeta.start,
      end: seriesMeta.end,
      archive_count: seriesMeta.archive_count
    },
    method: {
      lookback_bars: WINDOW_BARS,
      stride_bars: 1,
      sampling_mode: 'every_closed_candle_after_warmup',
      snapshot_count: packets.length,
      cutoff_rule: 'only closed candles at or before each snapshot cutoff; fixed 500ms time-derived finality lag',
      future_data_used_for_features: false
    },
    ledger: summarizeLedger(ledger)
  };
}

async function main() {
  const metadataPath = path.join(DATA_DIR, 'metadata.json');
  assert(fs.existsSync(metadataPath), 'BINANCE_ARCHIVE_METADATA_MISSING');
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  assert(/Binance official public USD-M futures archive/.test(metadata.source || ''),
    'BINANCE_ARCHIVE_SOURCE_PROVENANCE_INVALID');
  assert(Array.isArray(metadata.series) && metadata.series.length === 6,
    'BINANCE_ARCHIVE_SERIES_COVERAGE_INVALID');

  const report = {
    report_version: 'setup-event-ledger-replay-v1',
    generated_at: new Date().toISOString(),
    dataset: {
      source: metadata.source,
      base_url: metadata.base_url,
      market_type: metadata.market_type,
      checksum: metadata.checksum,
      captured_at: metadata.captured_at,
      series_count: metadata.series.length
    },
    scope: 'Research-only cross-snapshot setup event identity replay. Synthetic R2-shaped packets are assembled from the existing causal B2/B7/Shadow/Entry replay engines; this is not live B1 validation or a production replay.',
    method: {
      lookback_bars: WINDOW_BARS,
      sampling_mode: 'every_closed_candle_after_warmup',
      identity_key: 'provider_id|venue|symbol|timeframe|setup_id',
      outcome_status: 'NOT_EVALUATED',
      independence_claim: 'NONE'
    },
    series: {},
    summary: {
      snapshot_count: 0,
      candidate_appearances: 0,
      unique_setup_events: 0,
      repeated_appearances_collapsed: 0,
      state_transitions: 0,
      events_with_repeated_appearances: 0
    },
    limitations: [
      'The B1 quality report is a synthetic replay wrapper after Binance archive OHLCV integrity checks; it is not produced by the live application B1 validator.',
      'Binance USD-M archive is not the application live Bybit feed.',
      'Every snapshot uses a rolling 260-closed-candle window and fixed 500ms time-derived finality lag.',
      'The ledger collapses repeated appearances by stable setup ID but makes no statistical independence claim.',
      'Absence from a later snapshot does not imply expiry, invalidation, completion or a market outcome.',
      'No future OHLC is used for setup/event construction; no outcome labels, PnL, probability or predictive score are computed.'
    ]
  };

  for (const symbol of Object.keys(FILES)) {
    report.series[symbol] = {};
    for (const timeframe of ['1h', '4h', '1d']) {
      const result = await replaySeries(symbol, timeframe, FILES[symbol][timeframe], metadata);
      report.series[symbol][timeframe] = result;
      report.summary.snapshot_count += result.ledger.diagnostics.input_packet_count;
      report.summary.candidate_appearances += result.ledger.diagnostics.appearance_count;
      report.summary.unique_setup_events += result.ledger.diagnostics.event_count;
      report.summary.repeated_appearances_collapsed += result.ledger.diagnostics.collapsed_repeated_appearances;
      report.summary.state_transitions += result.ledger.diagnostics.transition_count;
      report.summary.events_with_repeated_appearances += result.ledger.events_with_repeated_appearances;
    }
  }

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify(report.summary, null, 2) + '\n');
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write((error && error.stack) || String(error));
    process.exitCode = 1;
  });
}

module.exports = { makeReplayPacket, summarizeLedger, replaySeries, WINDOW_BARS };
