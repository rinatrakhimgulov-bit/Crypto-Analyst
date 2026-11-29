'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../src/analysis/entry-lifecycle-guard.js');

const STEP = 3600000;

function event(overrides = {}) {
  return {
    event_key: '["bybit-v5-rest","bybit","BTC/USDT","1h","setup-1"]',
    setup_id: 'setup-1',
    provider_id: 'bybit-v5-rest',
    venue: 'bybit',
    symbol: 'BTC/USDT',
    timeframe: '1h',
    first_available_at_ms: 1000,
    last_seen_at_ms: 1000 + 12 * STEP,
    entry_readiness_status: 'WAIT',
    presence_in_latest_snapshot: 'OBSERVED_IN_LATEST_SNAPSHOT',
    invalidation_observed_once: false,
    first_invalidated_at_ms: null,
    invalidation_reversion_count: 0,
    post_invalidation_nonterminal_observation_count: 0,
    ...overrides
  };
}

function ledger(events = [event()]) {
  return {
    status: 'VALID',
    decision_authority: 'READ_ONLY_NO_SIGNAL',
    outcome_status: 'NOT_EVALUATED',
    identity_scope: 'CROSS_SNAPSHOT_BY_SYMBOL_TIMEFRAME_SETUP_ID',
    events
  };
}

test('latches first invalidation even when the latest stateless assessment is WAIT', () => {
  const item = event({
    invalidation_observed_once: true,
    first_invalidated_at_ms: 1000 + 5 * STEP,
    invalidation_reversion_count: 1,
    post_invalidation_nonterminal_observation_count: 7
  });
  const result = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'LATCH_FIRST_INVALIDATION', max_candidate_age_bars: null }
  });
  assert.equal(result.status, 'VALID');
  assert.equal(result.events[0].latest_entry_readiness_status, 'WAIT');
  assert.equal(result.events[0].effective_status, 'INVALIDATED_LATCHED');
  assert.equal(result.events[0].manual_review_allowed, false);
  assert.equal(result.diagnostics.invalidation_latched_count, 1);
});

test('snapshot-local mode preserves the latest status for comparison', () => {
  const item = event({
    invalidation_observed_once: true,
    first_invalidated_at_ms: 1000 + 5 * STEP,
    invalidation_reversion_count: 1,
    post_invalidation_nonterminal_observation_count: 7
  });
  const result = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  });
  assert.equal(result.events[0].effective_status, 'WAIT');
  assert.equal(result.events[0].manual_review_allowed, false);
  assert.equal(result.diagnostics.invalidation_latched_count, 0);
});

test('first-invalidation latch prevents later manual review on the same event', () => {
  const item = event({
    entry_readiness_status: 'MANUAL_REVIEW',
    invalidation_observed_once: true,
    first_invalidated_at_ms: 1000 + 5 * STEP,
    invalidation_reversion_count: 1,
    post_invalidation_nonterminal_observation_count: 7
  });
  const latched = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'LATCH_FIRST_INVALIDATION', max_candidate_age_bars: null }
  });
  const local = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  });
  assert.equal(latched.events[0].effective_status, 'INVALIDATED_LATCHED');
  assert.equal(latched.events[0].manual_review_allowed, false);
  assert.equal(local.events[0].effective_status, 'MANUAL_REVIEW');
  assert.equal(local.events[0].manual_review_allowed, true);
});

test('applies explicit age thresholds without inventing a default', () => {
  const item = event();
  const stale = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: 10 }
  });
  const within = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: 20 }
  });
  const unset = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  });
  assert.equal(stale.events[0].effective_status, 'STALE_BY_AGE_POLICY');
  assert.equal(stale.events[0].age_gate_applied, true);
  assert.equal(within.events[0].effective_status, 'WAIT');
  assert.equal(unset.events[0].effective_status, 'WAIT');
  assert.equal(unset.events[0].age_gate_applied, false);
});

test('invalidation latch takes precedence over an age threshold', () => {
  const item = event({
    invalidation_observed_once: true,
    first_invalidated_at_ms: 1000 + 5 * STEP,
    invalidation_reversion_count: 1,
    post_invalidation_nonterminal_observation_count: 7
  });
  const result = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'LATCH_FIRST_INVALIDATION', max_candidate_age_bars: 2 }
  });
  assert.equal(result.events[0].effective_status, 'INVALIDATED_LATCHED');
  assert.equal(result.diagnostics.invalidation_latched_count, 1);
  assert.equal(result.diagnostics.stale_by_age_count, 0);
});

test('absence from latest snapshot remains a nonterminal observation state', () => {
  const item = event({ presence_in_latest_snapshot: 'NOT_OBSERVED_IN_LATEST_SNAPSHOT' });
  const result = analyze({
    event_ledger: ledger([item]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  });
  assert.equal(result.events[0].effective_status, 'NOT_OBSERVED_IN_LATEST_SNAPSHOT');
  assert.equal(result.events[0].terminal_reason, null);
});

test('rejects unsupported modes, invalid age limits and contradictory invalidation history', () => {
  assert.equal(analyze({
    event_ledger: ledger(),
    policy: { invalidation_mode: 'AUTOMATIC', max_candidate_age_bars: null }
  }).admission.reasons[0].code, 'INVALIDATION_MODE_MISSING_OR_UNSUPPORTED');

  for (const value of [0, -1, 1.5, '20', Infinity]) {
    assert.equal(analyze({
      event_ledger: ledger(),
      policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: value }
    }).admission.reasons[0].code, 'MAX_CANDIDATE_AGE_INVALID');
  }

  const contradictory = event({ invalidation_observed_once: false, first_invalidated_at_ms: 1500 });
  assert.equal(analyze({
    event_ledger: ledger([contradictory]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  }).admission.reasons[0].code, 'INVALIDATION_HISTORY_CONTRADICTORY');
});

test('rejects duplicate event keys and never mutates the ledger', () => {
  const input = {
    event_ledger: ledger([event(), event()]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  };
  const before = JSON.stringify(input);
  const blocked = analyze(input);
  assert.equal(blocked.status, 'BLOCKED');
  assert.equal(blocked.admission.reasons[0].code, 'EVENT_LEDGER_EVENT_INVALID');
  assert.equal(JSON.stringify(input), before);

  const validInput = {
    event_ledger: ledger([event()]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  };
  const result = analyze(validInput);
  assert.equal(JSON.stringify(validInput), JSON.stringify({
    event_ledger: ledger([event()]),
    policy: { invalidation_mode: 'SNAPSHOT_LOCAL', max_candidate_age_bars: null }
  }));
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.events), true);
});

test('never computes a trade signal, probability or outcome', () => {
  const result = analyze({
    event_ledger: ledger([event()]),
    policy: { invalidation_mode: 'LATCH_FIRST_INVALIDATION', max_candidate_age_bars: null }
  });
  assert.equal(result.decision_authority, 'READ_ONLY_NO_SIGNAL');
  assert.equal(result.outcome_status, 'NOT_EVALUATED');
  assert.equal(result.diagnostics.directional_score_computed, false);
  assert.equal(result.diagnostics.probability_computed, false);
  assert.equal(result.diagnostics.production_decision_changed, false);
});
