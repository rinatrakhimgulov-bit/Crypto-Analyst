'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../src/analysis/causal-evidence-pipeline.js');

const TF = '1h';
const STEP = 3600000;
const CUTOFF = 11 * STEP + 500;

function fixture() {
  const candles = [];
  for (let i = 0; i < 10; i++) {
    const open = 100 + i;
    candles.push({
      open_time_ms: (i + 1) * STEP,
      close_time_ms: (i + 2) * STEP,
      open, high: open + 2, low: open - 1, close: open + 1,
      volume_base: 10, volume_quote: i % 2 ? 1000 : null,
      provider_id: 'bybit-v5-rest',
      venue: 'bybit',
      canonical_symbol: 'BTC/USDT',
      provider_symbol: 'BTCUSDT',
      market_type: 'linear_perpetual',
      timeframe: TF,
      closed_state: 'TIME_DERIVED',
      provider_event_time_ms: CUTOFF,
      received_at_ms: CUTOFF,
      source_reference: { endpoint: '/v5/market/kline', host: 'api.bybit.com', raw_index: i },
      normalizer_version: 'bybit-rest-v1'
    });
  }
  const snapshot = {
    contract_version: '1.1.0',
    snapshot_id: 'snapshot-btc-1h-001',
    canonical_symbol: 'BTC/USDT',
    market_type: 'linear_perpetual',
    analysis_as_of_ms: CUTOFF,
    provider_server_time_ms: CUTOFF,
    received_at_ms: CUTOFF,
    provider_metadata: {
      provider_id: 'bybit-v5-rest', venue: 'bybit',
      provider_symbol: 'BTCUSDT', host: 'api.bybit.com',
      time_source: 'provider'
    },
    candles_by_timeframe: { [TF]: candles },
    forming_candle_by_timeframe: { [TF]: null },
    unclassified_candles_by_timeframe: { [TF]: [] }
  };
  const quality_report = {
    validator_version: '1.1.0',
    policy_version: 'b1-quality-policy-2026-11-27-v1',
    snapshot_id: snapshot.snapshot_id,
    status: 'VALID',
    reasons: [],
    symbol: 'BTC/USDT',
    timeframe: TF,
    analysis_as_of_ms: CUTOFF,
    received_at_ms: CUTOFF,
    valid_count: candles.length,
    closed_count: candles.length,
    forming_count: 0,
    unknown_finality_count: 0,
    insufficient_history: false,
    checked_at_ms: CUTOFF
  };
  return { snapshot, quality_report, timeframe: TF, analysis_as_of_ms: CUTOFF, engine_results: {} };
}

function validModule(input, key, extra = {}) {
  const { snapshot, timeframe, analysis_as_of_ms } = input;
  input.engine_results[key] = {
    engine_version: key + '-1.0.0',
    policy_version: key + '-policy-v1',
    status: 'VALID',
    admission: { status: 'ADMITTED', snapshot_id: snapshot.snapshot_id },
    snapshot_id: snapshot.snapshot_id,
    symbol: snapshot.canonical_symbol,
    timeframe,
    analysis_as_of_ms,
    ...extra
  };
  return input.engine_results[key];
}

test('returns a read-only partial evidence packet for a valid B1 snapshot', () => {
  const input = fixture();
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.completeness, 'PARTIAL');
  assert.equal(result.decision_authority, 'READ_ONLY_NO_SIGNAL');
  assert.equal(result.diagnostics.unavailable_module_count, 8);
  assert.equal(result.diagnostics.probability_computed, false);
  assert.equal(result.diagnostics.production_decision_changed, false);
  assert.equal(result.diagnostics.event_identity_scope, 'WITHIN_SNAPSHOT_ONLY');
  assert.equal(result.diagnostics.unique_setup_id_count_within_snapshot, 0);
  assert.equal(result.directional_evidence.setup_candidates.length, 0);
  assert.equal(result.directional_evidence.regime, null);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.module_statuses), true);
});

test('rejects a missing canonical snapshot or B1 report', () => {
  const input = fixture();
  assert.equal(analyze({ ...input, snapshot: null }).admission.reasons[0].code,
    'CANONICAL_SNAPSHOT_OR_B1_REPORT_MISSING');
  assert.equal(analyze({ ...input, quality_report: null }).admission.reasons[0].code,
    'CANONICAL_SNAPSHOT_OR_B1_REPORT_MISSING');
});

test('rejects synthetic or mismatched B1 validator provenance', () => {
  const input = fixture();
  input.quality_report.validator_version = 'synthetic-replay-wrapper';
  assert.equal(analyze(input).admission.reasons[0].code,
    'B1_VALIDATOR_OR_POLICY_VERSION_MISMATCH');
});

test('rejects a B1 report bound to another snapshot', () => {
  const input = fixture();
  input.quality_report.snapshot_id = 'another-snapshot';
  assert.equal(analyze(input).admission.reasons[0].code, 'B1_REPORT_SCOPE_MISMATCH');
});

test('rejects local-clock time in place of provider time', () => {
  const input = fixture();
  input.snapshot.provider_metadata.time_source = 'local';
  assert.equal(analyze(input).admission.reasons[0].code, 'PROVIDER_PROVENANCE_INVALID');
});

test('rejects a closed candle whose finality is after the cutoff', () => {
  const input = fixture();
  input.snapshot.candles_by_timeframe[TF][9].close_time_ms = CUTOFF;
  assert.equal(analyze(input).admission.reasons[0].code, 'CANONICAL_CANDLE_INVALID_OR_NON_CAUSAL');
});

test('rejects a module result from a different snapshot', () => {
  const input = fixture();
  validModule(input, 'structure', { structure_state: 'UP' });
  input.engine_results.structure.snapshot_id = 'stale-snapshot';
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.admission.reasons[0].code, 'ENGINE_RESULT_INVALID_OR_NON_CAUSAL');
  assert.equal(result.details.reason, 'MODULE_SCOPE_MISMATCH_SNAPSHOT_ID');
});

test('rejects nested evidence that became available after the cutoff', () => {
  const input = fixture();
  validModule(input, 'impulse', {
    event: { classification: 'BULLISH_IMPULSE', direction: 'BULLISH', available_at_ms: CUTOFF + 1 }
  });
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.details.reason, 'FUTURE_EVIDENCE_AFTER_CUTOFF');
});

test('rejects duplicate setup IDs instead of counting repeated appearances as separate events', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [
      { setup_id: 'setup-1', direction: 'LONG', status: 'CONFIRMED', available_at_ms: CUTOFF },
      { setup_id: 'setup-1', direction: 'LONG', status: 'CONFIRMED', available_at_ms: CUTOFF }
    ]
  });
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.admission.reasons[0].code, 'DUPLICATE_SETUP_ID_WITHIN_SNAPSHOT');
});

test('rejects setup candidate evidence after the cutoff', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [
      { setup_id: 'setup-future', direction: 'SHORT', status: 'CONFIRMED', available_at_ms: CUTOFF + 1 }
    ]
  });
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.admission.reasons[0].code, 'ENGINE_RESULT_INVALID_OR_NON_CAUSAL');
  assert.equal(result.details.reason, 'FUTURE_EVIDENCE_AFTER_CUTOFF');
});

test('binds shadow and entry assessments to known setup IDs', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [
      { setup_id: 'setup-1', direction: 'LONG', status: 'CONFIRMED', available_at_ms: CUTOFF }
    ]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{ setup_id: 'orphan', direction: 'LONG', shadow_state: 'ALIGNED' }]
  });
  assert.equal(analyze(input).admission.reasons[0].code, 'SHADOW_SETUP_BINDING_INVALID');
});

test('binds Shadow breakout context to the candidate exact B7 event ID', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [{
      setup_id: 'setup-event-1', direction: 'LONG', status: 'CONFIRMED',
      available_at_ms: CUTOFF, evidence: { breakout_event_id: 'breakout-event-1' }
    }]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-event-1', direction: 'LONG', setup_status: 'CONFIRMED',
      shadow_state: 'ALIGNED',
      breakout_context: {
        binding_status: 'EXACT_MATCH',
        candidate_event_id: 'breakout-event-1',
        event_id: 'breakout-event-1'
      }
    }]
  });
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.diagnostics.breakout_binding_status_counts.EXACT_MATCH, 1);
  assert.equal(result.shadow_decisions[0].breakout_binding_status, 'EXACT_MATCH');
  assert.equal(result.shadow_decisions[0].breakout_event_id, 'breakout-event-1');
  assert.equal(result.shadow_decisions[0].candidate_breakout_event_id, 'breakout-event-1');
});

test('blocks Shadow breakout context bound to a different candidate event ID', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [{
      setup_id: 'setup-event-2', direction: 'SHORT', status: 'CONFIRMED',
      available_at_ms: CUTOFF, evidence: { breakout_event_id: 'candidate-event' }
    }]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-event-2', direction: 'SHORT', setup_status: 'CONFIRMED',
      shadow_state: 'CONFLICT',
      breakout_context: {
        binding_status: 'EXACT_MATCH',
        candidate_event_id: 'different-event',
        event_id: 'different-event'
      }
    }]
  });
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.admission.reasons[0].code, 'SHADOW_BREAKOUT_CANDIDATE_EVENT_BINDING_INVALID');
});

test('blocks an EXACT_MATCH label when the selected event ID differs from B7 evidence', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [{
      setup_id: 'setup-event-3', direction: 'LONG', status: 'CONFIRMED',
      available_at_ms: CUTOFF, evidence: { breakout_event_id: 'expected-event' }
    }]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-event-3', direction: 'LONG', setup_status: 'CONFIRMED',
      shadow_state: 'ALIGNED',
      breakout_context: {
        binding_status: 'EXACT_MATCH',
        candidate_event_id: 'expected-event',
        event_id: 'other-event'
      }
    }]
  });
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.admission.reasons[0].code, 'SHADOW_BREAKOUT_EXACT_EVENT_ID_MISMATCH');
});

test('accepts a candidate without a breakout event ID only when Shadow reports no candidate event ID', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [{
      setup_id: 'setup-no-breakout', direction: 'LONG', status: 'CONFIRMED',
      available_at_ms: CUTOFF, setup_type: 'TREND_CONTINUATION_AFTER_CORRECTION'
    }]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-no-breakout', direction: 'LONG', setup_status: 'CONFIRMED',
      shadow_state: 'WATCH',
      breakout_context: {
        binding_status: 'NO_CANDIDATE_EVENT_ID',
        candidate_event_id: null,
        event_id: null
      }
    }]
  });
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.diagnostics.breakout_binding_status_counts.NO_CANDIDATE_EVENT_ID, 1);
});

test('keeps Entry Readiness manual review separate from directional evidence and signals', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [{
      setup_id: 'setup-manual-1',
      direction: 'LONG',
      status: 'CONFIRMED',
      available_at_ms: CUTOFF,
      invalidation_level: 98
    }]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-manual-1',
      direction: 'LONG',
      setup_status: 'CONFIRMED',
      shadow_state: 'ALIGNED',
      reason_codes: ['TEST_ALIGNED']
    }]
  });
  validModule(input, 'entry_readiness', {
    assessments: [{
      setup_id: 'setup-manual-1',
      direction: 'LONG',
      status: 'MANUAL_REVIEW',
      reason_codes: ['ALIGNED_CONTEXT_AND_POSITIVE_STRUCTURAL_ROOM']
    }]
  });
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.entry_readiness.manual_review_count, 1);
  assert.equal(result.entry_readiness.assessments[0].status, 'MANUAL_REVIEW');
  assert.equal(result.decision_authority, 'READ_ONLY_NO_SIGNAL');
  assert.equal(result.diagnostics.production_decision_changed, false);
  assert.equal(result.diagnostics.probability_computed, false);
});

test('rejects shadow decisions whose direction or setup status differs from the candidate', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [
      { setup_id: 'setup-1', direction: 'LONG', status: 'CONFIRMED', available_at_ms: CUTOFF }
    ]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-1', direction: 'SHORT', setup_status: 'CONFIRMED', shadow_state: 'ALIGNED'
    }]
  });
  assert.equal(analyze(input).admission.reasons[0].code, 'SHADOW_SETUP_BINDING_INVALID');
});

test('rejects entry assessments with a mismatched direction or duplicate setup ID', () => {
  const input = fixture();
  validModule(input, 'setups', {
    setup_candidates: [
      { setup_id: 'setup-1', direction: 'LONG', status: 'CONFIRMED', available_at_ms: CUTOFF }
    ]
  });
  validModule(input, 'shadow_decision', {
    decisions: [{
      setup_id: 'setup-1', direction: 'LONG', setup_status: 'CONFIRMED', shadow_state: 'ALIGNED'
    }]
  });
  validModule(input, 'entry_readiness', {
    assessments: [
      { setup_id: 'setup-1', direction: 'SHORT', status: 'WAIT' }
    ]
  });
  assert.equal(analyze(input).admission.reasons[0].code, 'ENTRY_SETUP_BINDING_INVALID');

  input.engine_results.entry_readiness.assessments = [
    { setup_id: 'setup-1', direction: 'LONG', status: 'WAIT' },
    { setup_id: 'setup-1', direction: 'LONG', status: 'MANUAL_REVIEW' }
  ];
  assert.equal(analyze(input).admission.reasons[0].code, 'ENTRY_SETUP_BINDING_INVALID');
});

test('reports direct directional conflicts without inventing a score or trade signal', () => {
  const input = fixture();
  validModule(input, 'regime', { regime: 'UPTREND', directional_bias: 'BULLISH' });
  validModule(input, 'impulse', {
    event: { classification: 'BEARISH_IMPULSE', direction: 'BEARISH', metrics: { displacement_atr: 2.1 } }
  });
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.deepEqual(result.directional_evidence.conflicts.map(x => x.code),
    ['REGIME_IMPULSE_DIRECTION_CONFLICT']);
  assert.equal(result.diagnostics.directional_score_computed, false);
  assert.equal(result.diagnostics.probability_computed, false);
});

test('does not mutate the supplied snapshot, quality report or engine results', () => {
  const input = fixture();
  validModule(input, 'structure', { structure_state: 'UP', events: [] });
  validModule(input, 'zones', {
    zones: [],
    active_zone_selection: { nearest_support: { zone_id: 'support-1', available_at_ms: CUTOFF } },
    diagnostics: { nested: { count: 1 } }
  });
  const before = JSON.stringify(input);
  const result = analyze(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.isFrozen(input.engine_results.structure), false);
  assert.equal(Object.isFrozen(input.engine_results.zones.active_zone_selection), false);
  assert.equal(Object.isFrozen(result.zones.active_zone_selection), true);
});

test('rejects VALID module results without non-empty engine and policy versions', () => {
  const input = fixture();
  const regime = validModule(input, 'regime', { regime: 'UPTREND', directional_bias: 'BULLISH' });
  delete regime.engine_version;
  regime.policy_version = '   ';
  const result = analyze(input);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.admission.reasons[0].code, 'ENGINE_RESULT_INVALID_OR_NON_CAUSAL');
  assert.equal(result.details.module, 'regime');
  assert.equal(result.details.reason, 'MODULE_VERSION_IDENTITY_INVALID');
});

test('keeps blocked optional modules distinct from absent modules', () => {
  const input = fixture();
  input.engine_results.zones = {
    status: 'BLOCKED',
    snapshot_id: input.snapshot.snapshot_id,
    symbol: 'BTC/USDT',
    timeframe: TF,
    analysis_as_of_ms: CUTOFF,
    admission: { status: 'BLOCKED', reasons: [{ code: 'ZONE_ENGINE_INPUT_INVALID' }] }
  };
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.completeness, 'PARTIAL');
  assert.equal(result.module_statuses.zones.state, 'BLOCKED');
  assert.equal(result.module_statuses.structure.state, 'UNAVAILABLE');
});
