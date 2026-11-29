'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../src/analysis/setup-event-ledger.js');
const { analyze: analyzeR2 } = require('../src/analysis/causal-evidence-pipeline.js');

const STEP = 3600000;
const FINALITY_LAG = 500;
const B1_POLICY = 'b1-quality-policy-2026-11-27-v1';

function packet({
  snapshotId,
  asOf,
  candidates = [],
  shadow = [],
  shadowState = 'VALID',
  entry = null,
  entryState = 'UNAVAILABLE',
  symbol = 'BTC/USDT',
  timeframe = '1h'
}) {
  return {
    status: 'VALID',
    admission: { status: 'ADMITTED', snapshot_id: snapshotId },
    decision_authority: 'READ_ONLY_NO_SIGNAL',
    completeness: 'COMPLETE',
    provenance: {
      contract_version: '1.1.0',
      provider_id: 'bybit-v5-rest',
      venue: 'bybit',
      provider_symbol: 'BTCUSDT',
      quality_validator_version: '1.1.0',
      quality_policy_version: 'b1-quality-policy-2026-11-27-v1'
    },
    snapshot_id: snapshotId,
    symbol,
    timeframe,
    analysis_as_of_ms: asOf,
    module_statuses: {
      setups: { state: 'VALID', engine_version: 'b7-1', policy_version: 'b7-policy-1' },
      shadow_decision: { state: shadowState, engine_version: shadowState === 'VALID' ? 'shadow-1' : null },
      entry_readiness: { state: entryState, engine_version: entryState === 'VALID' ? 'entry-1' : null }
    },
    directional_evidence: { setup_candidates: candidates },
    shadow_decisions: shadow,
    entry_readiness: entry
  };
}

function candidate(overrides = {}) {
  return {
    setup_id: 'B7:BREAKOUT_RETEST:B2E:B2C:BULLISH_BREAK:1000:pivot-1:zone-1',
    setup_type: 'BREAKOUT_RETEST',
    direction: 'LONG',
    status: 'PENDING',
    available_at_ms: 1100,
    invalidation_level: null,
    breakout_event_id: 'B2C:BULLISH_BREAK:1000:pivot-1',
    lifecycle_id: 'B2E:B2C:BULLISH_BREAK:1000:pivot-1:zone-1',
    zone_id: 'zone-1',
    reason_codes: ['B2E_RETEST_PENDING'],
    ...overrides
  };
}

function shadow(overrides = {}) {
  return {
    setup_id: candidate().setup_id,
    direction: 'LONG',
    shadow_state: 'UNCONFIRMED',
    reason_codes: ['SHADOW_NOT_ALIGNED'],
    ...overrides
  };
}

function entry(status = 'WAIT', overrides = {}) {
  return {
    assessment_count: 1,
    manual_review_count: status === 'MANUAL_REVIEW' ? 1 : 0,
    wait_count: status === 'WAIT' ? 1 : 0,
    invalidated_count: status === 'INVALIDATED' ? 1 : 0,
    assessments: [{
      setup_id: candidate().setup_id,
      direction: 'LONG',
      status,
      reason_codes: ['ENTRY_TEST'],
      ...overrides
    }]
  };
}

function realR2EvidencePacket({
  snapshotId,
  barCount,
  candidateStatus,
  candidateAvailableAt,
  shadowState,
  entryStatus
}) {
  const asOf = (barCount + 1) * STEP + FINALITY_LAG;
  const candles = Array.from({ length: barCount }, (_, index) => {
    const openTime = (index + 1) * STEP;
    const open = 100 + index;
    return {
      open_time_ms: openTime,
      close_time_ms: openTime + STEP,
      open, high: open + 2, low: open - 1, close: open + 1,
      volume_base: 10,
      volume_quote: 1000,
      provider_id: 'bybit-v5-rest',
      venue: 'bybit',
      canonical_symbol: 'BTC/USDT',
      provider_symbol: 'BTCUSDT',
      market_type: 'linear_perpetual',
      timeframe: '1h',
      closed_state: 'TIME_DERIVED',
      provider_event_time_ms: asOf,
      received_at_ms: asOf,
      source_reference: {
        endpoint: '/v5/market/kline',
        host: 'api.bybit.com',
        raw_index: index
      },
      normalizer_version: 'bybit-rest-v1'
    };
  });
  const snapshot = {
    contract_version: '1.1.0',
    snapshot_id: snapshotId,
    canonical_symbol: 'BTC/USDT',
    market_type: 'linear_perpetual',
    analysis_as_of_ms: asOf,
    provider_server_time_ms: asOf,
    received_at_ms: asOf,
    provider_metadata: {
      provider_id: 'bybit-v5-rest',
      venue: 'bybit',
      provider_symbol: 'BTCUSDT',
      host: 'api.bybit.com',
      time_source: 'provider'
    },
    candles_by_timeframe: { '1h': candles },
    forming_candle_by_timeframe: { '1h': null },
    unclassified_candles_by_timeframe: { '1h': [] }
  };
  const qualityReport = {
    validator_version: '1.1.0',
    policy_version: B1_POLICY,
    snapshot_id: snapshotId,
    status: 'VALID',
    reasons: [],
    symbol: 'BTC/USDT',
    timeframe: '1h',
    analysis_as_of_ms: asOf,
    received_at_ms: asOf,
    valid_count: candles.length,
    closed_count: candles.length,
    forming_count: 0,
    unknown_finality_count: 0,
    insufficient_history: false,
    checked_at_ms: asOf
  };
  const moduleResult = extra => ({
    status: 'VALID',
    admission: { status: 'ADMITTED', snapshot_id: snapshotId },
    snapshot_id: snapshotId,
    symbol: 'BTC/USDT',
    timeframe: '1h',
    analysis_as_of_ms: asOf,
    ...extra
  });
  const setupId = 'B7:BREAKOUT_RETEST:B2E:B2C:BULLISH_BREAK:7200000:pivot-1:zone-1';
  const engineResults = {
    setups: moduleResult({
      engine_version: 'b7-1',
      policy_version: 'b7-policy-1',
      setup_candidates: [{
        setup_id: setupId,
        setup_type: 'BREAKOUT_RETEST',
        direction: 'LONG',
        status: candidateStatus,
        available_at_ms: candidateAvailableAt,
        invalidation_level: candidateStatus === 'CONFIRMED' ? 98 : null,
        reason_codes: [],
        evidence: {
          breakout_event_id: 'B2C:BULLISH_BREAK:7200000:pivot-1',
          lifecycle_id: 'B2E:B2C:BULLISH_BREAK:7200000:pivot-1:zone-1',
          historical_zone_id: 'zone-1'
        }
      }]
    }),
    shadow_decision: moduleResult({
      engine_version: 'shadow-1',
      policy_version: 'shadow-policy-1',
      decisions: [{
        setup_id: setupId,
        direction: 'LONG',
        setup_status: candidateStatus,
        shadow_state: shadowState,
        reason_codes: []
      }]
    }),
    entry_readiness: moduleResult({
      engine_version: 'entry-1',
      policy_version: 'entry-policy-1',
      assessments: [{
        setup_id: setupId,
        direction: 'LONG',
        status: entryStatus,
        reason_codes: []
      }]
    })
  };
  const evidence = analyzeR2({
    snapshot,
    quality_report: qualityReport,
    timeframe: '1h',
    analysis_as_of_ms: asOf,
    engine_results: engineResults
  });
  assert.equal(evidence.status, 'VALID', JSON.stringify(evidence.admission));
  return evidence;
}

test('consumes actual R2 pipeline output across sequential B1 snapshots', () => {
  const first = realR2EvidencePacket({
    snapshotId: 'real-r2-snapshot-1',
    barCount: 2,
    candidateStatus: 'PENDING',
    candidateAvailableAt: 2 * STEP + FINALITY_LAG,
    shadowState: 'UNCONFIRMED',
    entryStatus: 'WAIT'
  });
  const second = realR2EvidencePacket({
    snapshotId: 'real-r2-snapshot-2',
    barCount: 3,
    candidateStatus: 'CONFIRMED',
    candidateAvailableAt: 3 * STEP + FINALITY_LAG,
    shadowState: 'ALIGNED',
    entryStatus: 'MANUAL_REVIEW'
  });
  const result = analyze({ evidence_packets: [first, second] });
  assert.equal(result.status, 'VALID');
  assert.equal(result.diagnostics.event_count, 1);
  assert.equal(result.diagnostics.appearance_count, 2);
  assert.equal(result.events[0].candidate_status, 'CONFIRMED');
  assert.equal(result.events[0].shadow_state, 'ALIGNED');
  assert.ok(result.events[0].transitions.some(t =>
    t.field === 'candidate_status' && t.previous_value === 'PENDING' && t.value === 'CONFIRMED'));
  assert.ok(result.events[0].transitions.some(t =>
    t.field === 'shadow_state' && t.previous_value === 'UNCONFIRMED' && t.value === 'ALIGNED'));
  assert.equal(result.events[0].entry_readiness_status, 'MANUAL_REVIEW');
  assert.equal(result.events[0].data_provenance.quality_validator_version, '1.1.0');
  assert.equal(result.events[0].data_provenance.source_mode, 'LIVE_ORIGIN_UNDECLARED');
});

test('deduplicates repeated appearances into one stable setup event and tracks state transitions', () => {
  const first = packet({
    snapshotId: 'snapshot-1',
    asOf: 1200,
    candidates: [candidate()],
    shadow: [shadow()],
    entryState: 'UNAVAILABLE'
  });
  const second = packet({
    snapshotId: 'snapshot-2',
    asOf: 2400,
    candidates: [candidate({
      status: 'CONFIRMED',
      available_at_ms: 2300,
      invalidation_level: 98,
      reason_codes: ['B2E_RETEST_SUCCESSFUL']
    })],
    shadow: [shadow({ shadow_state: 'ALIGNED', reason_codes: ['SHADOW_ALIGNED'] })],
    entryState: 'VALID',
    entry: entry('MANUAL_REVIEW')
  });

  const result = analyze({ evidence_packets: [second, first] });
  assert.equal(result.status, 'VALID');
  assert.equal(result.identity_scope, 'CROSS_SNAPSHOT_BY_SYMBOL_TIMEFRAME_SETUP_ID');
  assert.equal(result.events.length, 1);
  assert.equal(result.diagnostics.appearance_count, 2);
  assert.equal(result.diagnostics.collapsed_repeated_appearances, 1);
  assert.equal(result.events[0].appearance_count, 2);
  assert.equal(result.events[0].first_seen_at_ms, 1200);
  assert.equal(result.events[0].last_seen_at_ms, 2400);
  assert.equal(result.events[0].first_available_at_ms, 1100);
  assert.equal(result.events[0].last_available_at_ms, 2300);
  assert.equal(result.events[0].candidate_status, 'CONFIRMED');
  assert.equal(result.events[0].shadow_state, 'ALIGNED');
  assert.equal(result.events[0].entry_readiness_status, 'MANUAL_REVIEW');
  assert.equal(result.events[0].data_provenance.quality_policy_version, 'b1-quality-policy-2026-11-27-v1');
  assert.equal(result.events[0].observations[0].module_versions.setups.policy_version, 'b7-policy-1');
  assert.equal(result.events[0].presence_in_latest_snapshot, 'OBSERVED_IN_LATEST_SNAPSHOT');
  assert.equal(result.events[0].outcome_status, 'NOT_EVALUATED');
  assert.equal(result.events[0].outcome_inferred_from_absence, false);
  assert.equal(result.diagnostics.production_decision_changed, false);
  assert.equal(result.diagnostics.probability_computed, false);
  assert.equal(result.decision_authority, 'READ_ONLY_NO_SIGNAL');
});

test('records invalidation as an observed event even if a later stateless assessment returns WAIT', () => {
  const first = packet({
    snapshotId: 'snapshot-invalidated',
    asOf: 1200,
    candidates: [candidate({ status: 'CONFIRMED', invalidation_level: 98 })],
    shadow: [shadow({ shadow_state: 'ALIGNED' })],
    entryState: 'VALID',
    entry: entry('INVALIDATED')
  });
  const later = packet({
    snapshotId: 'snapshot-after-invalidation',
    asOf: 2400,
    candidates: [candidate({ status: 'CONFIRMED', invalidation_level: 98 })],
    shadow: [shadow({ shadow_state: 'ALIGNED' })],
    entryState: 'VALID',
    entry: entry('WAIT')
  });
  const result = analyze({ evidence_packets: [first, later] });
  const event = result.events[0];
  assert.equal(event.entry_readiness_status, 'WAIT');
  assert.equal(event.invalidation_observed_once, true);
  assert.equal(event.first_invalidated_at_ms, 1200);
  assert.equal(event.invalidation_reversion_count, 1);
  assert.equal(event.post_invalidation_nonterminal_observation_count, 1);
});

test('absence from a later snapshot does not imply expiry, invalidation or outcome', () => {
  const first = packet({
    snapshotId: 'snapshot-1',
    asOf: 1200,
    candidates: [candidate()],
    shadow: [shadow()]
  });
  const later = packet({
    snapshotId: 'snapshot-2',
    asOf: 2400,
    candidates: [],
    shadow: [],
    entryState: 'UNAVAILABLE'
  });
  const result = analyze({ evidence_packets: [first, later] });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].presence_in_latest_snapshot, 'NOT_OBSERVED_IN_LATEST_SNAPSHOT');
  assert.equal(result.events[0].outcome_status, 'NOT_EVALUATED');
  assert.equal(result.events[0].outcome_inferred_from_absence, false);
});

test('keeps same setup IDs separate across symbols and timeframes', () => {
  const id = candidate().setup_id;
  const packets = [
    packet({ snapshotId: 'btc-1h', asOf: 1200, candidates: [candidate()], shadow: [shadow()] }),
    packet({ snapshotId: 'eth-1h', asOf: 1200, symbol: 'ETH/USDT', candidates: [candidate()], shadow: [shadow()] }),
    packet({ snapshotId: 'btc-4h', asOf: 1200, timeframe: '4h', candidates: [candidate()], shadow: [shadow()] })
  ];
  const result = analyze({ evidence_packets: packets });
  assert.equal(result.status, 'VALID');
  assert.equal(result.events.length, 3);
  assert.equal(new Set(result.events.map(x => x.event_key)).size, 3);
});

test('blocks a stable setup ID whose direction or lifecycle identity changes', () => {
  const first = packet({ snapshotId: 'snapshot-1', asOf: 1200, candidates: [candidate()], shadow: [shadow()] });
  const changedDirection = packet({
    snapshotId: 'snapshot-2',
    asOf: 2400,
    candidates: [candidate({ direction: 'SHORT' })],
    shadow: [shadow({ direction: 'SHORT' })]
  });
  assert.equal(analyze({ evidence_packets: [first, changedDirection] }).admission.reasons[0].code,
    'STABLE_SETUP_IDENTITY_MUTATED');

  const changedLifecycle = packet({
    snapshotId: 'snapshot-3',
    asOf: 3600,
    candidates: [candidate({ lifecycle_id: 'different-lifecycle' })],
    shadow: [shadow()]
  });
  assert.equal(analyze({ evidence_packets: [first, changedLifecycle] }).admission.reasons[0].code,
    'STABLE_SETUP_IDENTITY_MUTATED');
});

test('blocks future-available candidates and duplicate candidate IDs in one packet', () => {
  const future = packet({
    snapshotId: 'snapshot-future',
    asOf: 1200,
    candidates: [candidate({ available_at_ms: 1201 })],
    shadow: [shadow()]
  });
  assert.equal(analyze({ evidence_packets: [future] }).admission.reasons[0].code,
    'SETUP_CANDIDATE_INVALID_OR_NON_CAUSAL');

  const duplicate = packet({
    snapshotId: 'snapshot-duplicate',
    asOf: 1200,
    candidates: [candidate(), candidate()],
    shadow: [shadow()]
  });
  assert.equal(analyze({ evidence_packets: [duplicate] }).admission.reasons[0].code,
    'SETUP_CANDIDATE_INVALID_OR_NON_CAUSAL');
});

test('blocks duplicate snapshots and repeated cutoffs within the same stream', () => {
  const first = packet({ snapshotId: 'snapshot-1', asOf: 1200, candidates: [], shadow: [] });
  assert.equal(analyze({ evidence_packets: [first, first] }).admission.reasons[0].code,
    'DUPLICATE_SNAPSHOT_ID');

  const sameCutoff = packet({ snapshotId: 'snapshot-2', asOf: 1200, candidates: [], shadow: [] });
  assert.equal(analyze({ evidence_packets: [first, sameCutoff] }).admission.reasons[0].code,
    'NON_MONOTONIC_STREAM_CUTOFF');
});

test('preserves blocked and unavailable module states separately', () => {
  const blockedPacket = packet({
    snapshotId: 'snapshot-blocked',
    asOf: 1200,
    candidates: [candidate()],
    shadow: [],
    shadowState: 'BLOCKED',
    entryState: 'BLOCKED'
  });
  const result = analyze({ evidence_packets: [blockedPacket] });
  assert.equal(result.status, 'VALID');
  assert.equal(result.events[0].shadow_state, 'BLOCKED');
  assert.equal(result.events[0].entry_readiness_status, 'BLOCKED');
});

test('rejects orphan shadow and entry assessments', () => {
  const orphanShadow = packet({
    snapshotId: 'snapshot-shadow-orphan',
    asOf: 1200,
    candidates: [],
    shadow: [shadow()]
  });
  assert.equal(analyze({ evidence_packets: [orphanShadow] }).admission.reasons[0].code,
    'ORPHAN_SHADOW_DECISION');

  const orphanEntry = packet({
    snapshotId: 'snapshot-entry-orphan',
    asOf: 1200,
    candidates: [],
    shadow: [],
    entryState: 'VALID',
    entry: entry('WAIT')
  });
  assert.equal(analyze({ evidence_packets: [orphanEntry] }).admission.reasons[0].code,
    'ORPHAN_ENTRY_ASSESSMENT');
});

test('does not mutate evidence packets and freezes the result', () => {
  const input = {
    evidence_packets: [
      packet({ snapshotId: 'snapshot-1', asOf: 1200, candidates: [candidate()], shadow: [shadow()] }),
      packet({ snapshotId: 'snapshot-2', asOf: 2400, candidates: [candidate({ status: 'CONFIRMED' })], shadow: [shadow({ shadow_state: 'ALIGNED' })] })
    ]
  };
  const before = JSON.stringify(input);
  const result = analyze(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.events), true);
  assert.equal(Object.isFrozen(result.events[0].observations), true);
});

test('does not claim statistical independence or compute probabilities', () => {
  const result = analyze({
    evidence_packets: [
      packet({ snapshotId: 'snapshot-1', asOf: 1200, candidates: [candidate()], shadow: [shadow()] }),
      packet({ snapshotId: 'snapshot-2', asOf: 2400, candidates: [candidate({ status: 'CONFIRMED' })], shadow: [shadow({ shadow_state: 'ALIGNED' })] })
    ]
  });
  assert.equal(result.diagnostics.independence_claim, 'NONE');
  assert.equal(result.diagnostics.directional_score_computed, false);
  assert.equal(result.diagnostics.probability_computed, false);
});
