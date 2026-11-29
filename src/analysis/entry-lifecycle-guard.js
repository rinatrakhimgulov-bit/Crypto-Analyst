(function attachEntryLifecycleGuard(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EntryLifecycleGuard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createEntryLifecycleGuard() {
  'use strict';

  const ENGINE_VERSION = '1.0.0-entry-lifecycle-guard';
  const POLICY_VERSION = 'entry-lifecycle-guard-research-v1';
  const INVALIDATION_MODES = new Set(['SNAPSHOT_LOCAL', 'LATCH_FIRST_INVALIDATION']);
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const ENTRY_STATES = new Set([
    'MANUAL_REVIEW', 'WAIT', 'INVALIDATED',
    'NOT_ASSESSED', 'UNAVAILABLE', 'BLOCKED'
  ]);
  const PRESENCE_STATES = new Set([
    'OBSERVED_IN_LATEST_SNAPSHOT', 'NOT_OBSERVED_IN_LATEST_SNAPSHOT'
  ]);

  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }

  function blocked(code, details = null) {
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      outcome_status: 'NOT_EVALUATED',
      events: [],
      diagnostics: {
        event_count: 0,
        invalidation_latched_count: 0,
        stale_by_age_count: 0,
        not_observed_latest_count: 0,
        manual_review_allowed_count: 0,
        directional_score_computed: false,
        probability_computed: false,
        production_decision_changed: false
      },
      details
    });
  }

  function analyze(input) {
    if (!isObject(input) || !isObject(input.event_ledger) ||
        input.event_ledger.status !== 'VALID' ||
        input.event_ledger.decision_authority !== 'READ_ONLY_NO_SIGNAL' ||
        input.event_ledger.outcome_status !== 'NOT_EVALUATED' ||
        input.event_ledger.identity_scope !== 'CROSS_SNAPSHOT_BY_SYMBOL_TIMEFRAME_SETUP_ID' ||
        !Array.isArray(input.event_ledger.events)) {
      return blocked('EVENT_LEDGER_INPUT_INVALID');
    }

    const policy = input.policy;
    if (!isObject(policy) || !INVALIDATION_MODES.has(policy.invalidation_mode)) {
      return blocked('INVALIDATION_MODE_MISSING_OR_UNSUPPORTED');
    }
    const maxAge = policy.max_candidate_age_bars;
    if (maxAge != null && (!Number.isSafeInteger(maxAge) || maxAge < 1 || maxAge > 100000)) {
      return blocked('MAX_CANDIDATE_AGE_INVALID');
    }

    const seen = new Set();
    const events = [];
    let invalidationLatched = 0;
    let staleCount = 0;
    let notObservedCount = 0;
    let manualReviewAllowed = 0;

    for (const event of input.event_ledger.events) {
      if (!isObject(event) || typeof event.event_key !== 'string' || !event.event_key ||
          typeof event.setup_id !== 'string' || !event.setup_id ||
          typeof event.symbol !== 'string' || !event.symbol ||
          !Object.prototype.hasOwnProperty.call(TIMEFRAME_MS, event.timeframe) ||
          seen.has(event.event_key) ||
          !Number.isSafeInteger(event.first_available_at_ms) ||
          !Number.isSafeInteger(event.last_seen_at_ms) ||
          event.last_seen_at_ms < event.first_available_at_ms ||
          !ENTRY_STATES.has(event.entry_readiness_status) ||
          !PRESENCE_STATES.has(event.presence_in_latest_snapshot) ||
          typeof event.invalidation_observed_once !== 'boolean' ||
          !Number.isSafeInteger(event.invalidation_reversion_count) ||
          event.invalidation_reversion_count < 0 ||
          !Number.isSafeInteger(event.post_invalidation_nonterminal_observation_count) ||
          event.post_invalidation_nonterminal_observation_count < 0) {
        return blocked('EVENT_LEDGER_EVENT_INVALID');
      }
      seen.add(event.event_key);

      if (event.invalidation_observed_once) {
        if (!Number.isSafeInteger(event.first_invalidated_at_ms) ||
            event.first_invalidated_at_ms < event.first_available_at_ms ||
            event.first_invalidated_at_ms > event.last_seen_at_ms) {
          return blocked('FIRST_INVALIDATION_TIMESTAMP_INVALID', { setup_id: event.setup_id });
        }
      } else if (event.first_invalidated_at_ms != null ||
                 event.invalidation_reversion_count > 0 ||
                 event.post_invalidation_nonterminal_observation_count > 0) {
        return blocked('INVALIDATION_HISTORY_CONTRADICTORY', { setup_id: event.setup_id });
      }
      if (event.entry_readiness_status === 'INVALIDATED' && !event.invalidation_observed_once) {
        return blocked('CURRENT_INVALIDATION_NOT_RECORDED_IN_HISTORY', { setup_id: event.setup_id });
      }

      const ageBars = (event.last_seen_at_ms - event.first_available_at_ms) / TIMEFRAME_MS[event.timeframe];
      const isStale = maxAge != null && ageBars > maxAge;
      const invalidationLatchedForEvent =
        policy.invalidation_mode === 'LATCH_FIRST_INVALIDATION' && event.invalidation_observed_once;
      let effectiveStatus;
      let terminalReason = null;

      if (invalidationLatchedForEvent) {
        effectiveStatus = 'INVALIDATED_LATCHED';
        terminalReason = 'FIRST_INVALIDATION_OBSERVED';
        invalidationLatched++;
      } else if (isStale) {
        effectiveStatus = 'STALE_BY_AGE_POLICY';
        terminalReason = 'MAX_CANDIDATE_AGE_EXCEEDED';
        staleCount++;
      } else if (event.presence_in_latest_snapshot === 'NOT_OBSERVED_IN_LATEST_SNAPSHOT') {
        effectiveStatus = 'NOT_OBSERVED_IN_LATEST_SNAPSHOT';
        notObservedCount++;
      } else {
        effectiveStatus = event.entry_readiness_status;
      }

      const manualAllowed = effectiveStatus === 'MANUAL_REVIEW';
      if (manualAllowed) manualReviewAllowed++;

      events.push({
        event_key: event.event_key,
        setup_id: event.setup_id,
        provider_id: event.provider_id || null,
        venue: event.venue || null,
        symbol: event.symbol,
        timeframe: event.timeframe,
        age_bars_at_last_observation: Number(ageBars.toFixed(4)),
        max_candidate_age_bars: maxAge,
        age_gate_applied: maxAge != null,
        latest_entry_readiness_status: event.entry_readiness_status,
        presence_in_latest_snapshot: event.presence_in_latest_snapshot,
        invalidation_observed_once: event.invalidation_observed_once,
        first_invalidated_at_ms: event.first_invalidated_at_ms,
        invalidation_reversion_count: event.invalidation_reversion_count,
        post_invalidation_nonterminal_observation_count: event.post_invalidation_nonterminal_observation_count,
        effective_status: effectiveStatus,
        terminal_reason: terminalReason,
        manual_review_allowed: manualAllowed
      });
    }

    const statusCounts = events.reduce((out, event) => {
      out[event.effective_status] = (out[event.effective_status] || 0) + 1;
      return out;
    }, {});

    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'VALID',
      admission: { status: 'ADMITTED', event_count: events.length },
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      outcome_status: 'NOT_EVALUATED',
      policy: {
        invalidation_mode: policy.invalidation_mode,
        max_candidate_age_bars: maxAge == null ? null : maxAge,
        age_comparison: maxAge == null ? 'NOT_APPLIED' : 'AGE_BARS_STRICTLY_GREATER_THAN_LIMIT',
        promotion_status: 'RESEARCH_SENSITIVITY_ONLY'
      },
      events,
      diagnostics: {
        event_count: events.length,
        status_counts: statusCounts,
        invalidation_latched_count: invalidationLatched,
        stale_by_age_count: staleCount,
        not_observed_latest_count: notObservedCount,
        manual_review_allowed_count: manualReviewAllowed,
        source_events_with_invalidation_reversion: events.filter(x => x.invalidation_reversion_count > 0).length,
        post_invalidation_nonterminal_observations: events.reduce((sum, x) =>
          sum + x.post_invalidation_nonterminal_observation_count, 0),
        directional_score_computed: false,
        probability_computed: false,
        production_decision_changed: false
      }
    });
  }

  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, TIMEFRAME_MS, analyze });
});
