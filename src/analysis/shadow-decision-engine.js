(function attachShadowDecisionEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShadowDecisionEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createShadowDecisionEngine() {
  'use strict';

  const ENGINE_VERSION = '1.1.0-shadow-context';
  const POLICY_VERSION = 'shadow-decision-context-policy-v1';
  const DIRECTIONS = new Set(['LONG', 'SHORT']);
  const RETEST_SUPPORT = new Set(['RETEST_SUCCESSFUL']);
  const RETEST_CONFLICT = new Set(['RETEST_FAILED']);
  const RETEST_WAIT = new Set(['WAITING_RETEST', 'RETEST_PENDING_CONFIRMATION', 'RETEST_UNRESOLVED']);
  const RETEST_NEUTRAL = new Set(['RETEST_EXPIRED']);

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }
  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }
  function blocked(code, input = {}) {
    return freezeDeep({
      engine_version: ENGINE_VERSION, policy_version: POLICY_VERSION,
      status: 'BLOCKED', admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      snapshot_id: input.snapshot_id || null, symbol: input.symbol || null,
      timeframe: input.timeframe || null, analysis_as_of_ms: input.analysis_as_of_ms ?? null,
      decisions: [], diagnostics: { candidate_count: 0, confirmed_count: 0, aligned_count: 0, conflicted_count: 0 }
    });
  }
  function sameScope(result, input) {
    return isObject(result) && result.status === 'VALID' &&
      result.snapshot_id === input.snapshot_id && result.symbol === input.symbol &&
      result.timeframe === input.timeframe && result.analysis_as_of_ms === input.analysis_as_of_ms &&
      isObject(result.admission) && result.admission.status === 'ADMITTED' &&
      result.admission.snapshot_id === input.snapshot_id;
  }
  function nearestOpposingZone(zoneContext, direction) {
    if (!zoneContext || zoneContext.status !== 'VALID' || !isObject(zoneContext.active_zone_selection)) return null;
    const selection = zoneContext.active_zone_selection;
    const zone = direction === 'LONG' ? selection.nearest_resistance : selection.nearest_support;
    if (!isObject(zone) || !Number.isFinite(zone.distance_atr) ||
        !Number.isFinite(zone.lower_bound) || !Number.isFinite(zone.upper_bound)) return null;
    return zone;
  }
  function zoneAssessment(zoneContext, direction, thresholds) {
    const zone = nearestOpposingZone(zoneContext, direction);
    if (!zone) return { state: zoneContext && zoneContext.status === 'VALID' ? 'CLEAR' : 'UNAVAILABLE',
      distance_atr: null, zone_id: null, reason: zoneContext && zoneContext.status === 'VALID' ? 'NO_ACTIVE_OPPOSING_ZONE' : 'ZONE_CONTEXT_UNAVAILABLE' };
    const distance = zone.distance_atr;
    if (distance <= thresholds.very_near_atr) return { state: 'VERY_NEAR', distance_atr: distance, zone_id: zone.zone_id, reason: 'OPPOSING_ZONE_VERY_NEAR' };
    if (distance <= thresholds.near_atr) return { state: 'NEAR', distance_atr: distance, zone_id: zone.zone_id, reason: 'OPPOSING_ZONE_NEAR' };
    return { state: 'CLEAR', distance_atr: distance, zone_id: zone.zone_id, reason: 'OPPOSING_ZONE_NOT_NEAR' };
  }
  function latestRelevantBreakout(quality, candidate, cutoff) {
    if (!quality || quality.status !== 'VALID' || !Array.isArray(quality.breakouts)) {
      return { item: null, binding_status: 'UNAVAILABLE', reason: 'BREAKOUT_QUALITY_UNAVAILABLE' };
    }
    const evidence = isObject(candidate.evidence) ? candidate.evidence : {};
    const eventId = typeof evidence.breakout_event_id === 'string' && evidence.breakout_event_id
      ? evidence.breakout_event_id : null;
    const isFalseBreakout = candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM';

    // When B7 names the originating event, that identity is authoritative. Never substitute
    // a newer event merely because it has a convenient direction.
    if (eventId) {
      const matches = quality.breakouts.filter(item => isObject(item) && item.breakout_event_id === eventId);
      if (matches.length !== 1) return {
        item: null, binding_status: matches.length ? 'AMBIGUOUS' : 'MISSING',
        reason: matches.length ? 'BREAKOUT_EVENT_ID_NOT_UNIQUE' : 'CANDIDATE_BREAKOUT_EVENT_NOT_FOUND'
      };
      const item = matches[0];
      if (!Number.isSafeInteger(item.breakout_candle_close_time_ms) ||
          item.breakout_candle_close_time_ms > cutoff) {
        return { item: null, binding_status: 'FUTURE', reason: 'CANDIDATE_BREAKOUT_EVENT_AFTER_CUTOFF' };
      }
      if (isFalseBreakout) {
        // B7 carries the original event ID and sets the candidate opposite to that event.
        // Derive the original direction from the uniquely bound event itself; it is not a
        // separately required B7 evidence field.
        const candidateOpposite = item.direction === 'BULLISH' ? 'SHORT' :
          item.direction === 'BEARISH' ? 'LONG' : null;
        if (!candidateOpposite || candidate.direction !== candidateOpposite) {
          return { item: null, binding_status: 'MISMATCH', reason: 'FALSE_BREAKOUT_EVENT_DIRECTION_MISMATCH' };
        }
      } else {
        const expected = candidate.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
        if (item.direction !== expected) {
          return { item: null, binding_status: 'MISMATCH', reason: 'BREAKOUT_EVENT_DIRECTION_MISMATCH' };
        }
      }
      return { item, binding_status: 'BOUND', reason: 'EXACT_CANDIDATE_BREAKOUT_EVENT' };
    }

    // A false-breakout setup is meaningful only with its original event identity.
    if (isFalseBreakout) return {
      item: null, binding_status: 'MISSING_ID', reason: 'FALSE_BREAKOUT_EVENT_ID_REQUIRED'
    };

    // Legacy directional fallback is retained only for setup types that do not carry an event id.
    const expected = candidate.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
    const item = quality.breakouts.filter(value => isObject(value) && value.direction === expected &&
      Number.isSafeInteger(value.breakout_candle_close_time_ms) &&
      value.breakout_candle_close_time_ms <= cutoff)
      .sort((a, b) => b.breakout_candle_close_time_ms - a.breakout_candle_close_time_ms)[0] || null;
    return { item, binding_status: item ? 'DIRECTIONAL_FALLBACK' : 'MISSING',
      reason: item ? 'LATEST_SAME_DIRECTION_BREAKOUT_FALLBACK' : 'NO_DIRECTIONAL_BREAKOUT_EVIDENCE' };
  }
  function breakoutAssessment(quality, candidate, cutoff) {
    const binding = latestRelevantBreakout(quality, candidate, cutoff);
    const item = binding.item;
    if (!item) return {
      state: quality && quality.status === 'VALID' ? 'NO_MATCHING_BREAKOUT' : 'UNAVAILABLE',
      quality_status: null, retest_status: null, retest_assessment: 'UNKNOWN', event_id: null,
      binding_status: binding.binding_status, reason: binding.reason
    };
    const isFalseBreakout = candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM';
    let state = 'MIXED';
    if (item.quality_status === 'STRONG_EVIDENCE') state = 'STRONG';
    else if (item.quality_status === 'WEAK_EVIDENCE') state = 'WEAK';
    else if (item.quality_status === 'PARTIAL_EVIDENCE') state = 'INSUFFICIENT';
    let retest = 'UNKNOWN';
    if (isFalseBreakout) {
      // The original breakout failed, which supports the opposite-direction reclaim setup.
      if (RETEST_CONFLICT.has(item.retest_status)) retest = 'SUPPORTS';
      else if (RETEST_SUPPORT.has(item.retest_status)) retest = 'CONFLICTS';
    } else {
      if (RETEST_SUPPORT.has(item.retest_status)) retest = 'SUPPORTS';
      else if (RETEST_CONFLICT.has(item.retest_status)) retest = 'CONFLICTS';
    }
    if (RETEST_WAIT.has(item.retest_status)) retest = 'WAITING';
    else if (RETEST_NEUTRAL.has(item.retest_status)) retest = 'EXPIRED';
    return {
      state, quality_status: item.quality_status || 'UNKNOWN',
      retest_status: item.retest_status || 'UNKNOWN', retest_assessment: retest,
      event_id: item.breakout_event_id || null, binding_status: binding.binding_status,
      relationship: isFalseBreakout ? 'OPPOSITE_DIRECTION_FALSE_BREAKOUT' : 'SAME_DIRECTION_BREAKOUT',
      reason: binding.reason
    };
  }
  function analyze(input, options = {}) {
    if (!isObject(input)) return blocked('SHADOW_INPUT_MISSING');
    const meta = { snapshot_id: input.snapshot_id, symbol: input.symbol,
      timeframe: input.timeframe, analysis_as_of_ms: input.analysis_as_of_ms };
    if (options !== undefined && !isObject(options)) return blocked('SHADOW_OPTIONS_INVALID', input);
    const thresholds = {
      very_near_atr: options.zone_very_near_atr ?? 0.35,
      near_atr: options.zone_near_atr ?? 0.75
    };
    if (!Number.isFinite(thresholds.very_near_atr) || !Number.isFinite(thresholds.near_atr) ||
        thresholds.very_near_atr < 0 || thresholds.near_atr <= thresholds.very_near_atr) {
      return blocked('SHADOW_ZONE_POLICY_INVALID', input);
    }

    if (typeof meta.snapshot_id !== 'string' || !meta.snapshot_id ||
        typeof meta.symbol !== 'string' || !meta.symbol ||
        !['1h', '4h', '1d'].includes(meta.timeframe) ||
        !Number.isSafeInteger(meta.analysis_as_of_ms) || meta.analysis_as_of_ms <= 0) {
      return blocked('SHADOW_SCOPE_INVALID', meta);
    }
    const setups = input.setups, regime = input.regime, impulse = input.impulse;
    if (!sameScope(setups, meta)) return blocked('SHADOW_B7_SCOPE_OR_STATUS_INVALID', meta);
    if (!sameScope(regime, meta)) return blocked('SHADOW_REGIME_SCOPE_OR_STATUS_INVALID', meta);
    if (!sameScope(impulse, meta)) return blocked('SHADOW_IMPULSE_SCOPE_OR_STATUS_INVALID', meta);
    for (const [name, result] of [['breakout_quality', input.breakout_quality], ['zone_context', input.zone_context]]) {
      if (result != null && result.status === 'VALID' && !sameScope(result, meta)) {
        return blocked('SHADOW_' + name.toUpperCase() + '_SCOPE_MISMATCH', meta);
      }
    }
    const regimeBias = regime.directional_bias;
    const impulseEvent = impulse.event;
    if (!['BULLISH', 'BEARISH', 'NEUTRAL'].includes(regimeBias) || !isObject(impulseEvent) ||
        typeof impulseEvent.classification !== 'string' ||
        !['BULLISH', 'BEARISH', 'NEUTRAL'].includes(impulseEvent.direction)) {
      return blocked('SHADOW_CONTEXT_FIELDS_INVALID', meta);
    }
    const candidates = Array.isArray(setups.setup_candidates) ? setups.setup_candidates : [];
    const decisions = [];
    for (const candidate of candidates) {
      if (!isObject(candidate) || !DIRECTIONS.has(candidate.direction) ||
          typeof candidate.setup_id !== 'string' || !candidate.setup_id ||
          !['CONFIRMED', 'PENDING'].includes(candidate.status) ||
          !Number.isSafeInteger(candidate.available_at_ms) || candidate.available_at_ms > meta.analysis_as_of_ms) continue;
      const expectedBias = candidate.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
      const regimeAlignment = regimeBias === expectedBias ? 'ALIGNED' : regimeBias === 'NEUTRAL' ? 'NEUTRAL' : 'CONFLICT';
      const impulseRelevant = !['NO_IMPULSE', 'DIRECTIONAL_MOVE_UNCONFIRMED'].includes(impulseEvent.classification);
      const impulseAlignment = !impulseRelevant || impulseEvent.direction === 'NEUTRAL' ? 'NO_CONFIRMATION' :
        impulseEvent.direction === expectedBias ? 'SUPPORTS' : 'CONFLICTS';
      const zone = zoneAssessment(input.zone_context, candidate.direction, thresholds);
      const breakout = breakoutAssessment(input.breakout_quality, candidate, meta.analysis_as_of_ms);
      const reasons = [];
      let shadowState = 'UNCONFIRMED';
      if (candidate.status !== 'CONFIRMED') {
        shadowState = 'PENDING'; reasons.push('B7_SETUP_NOT_CONFIRMED');
      } else if (regimeAlignment === 'CONFLICT' || impulseAlignment === 'CONFLICTS' ||
          zone.state === 'VERY_NEAR' || breakout.retest_assessment === 'CONFLICTS' || breakout.binding_status === 'MISMATCH') {
        shadowState = 'CONFLICT';
        if (regimeAlignment === 'CONFLICT') reasons.push('REGIME_OPPOSES_SETUP');
        if (impulseAlignment === 'CONFLICTS') reasons.push('IMPULSE_OPPOSES_SETUP');
        if (zone.state === 'VERY_NEAR') reasons.push('OPPOSING_ZONE_VERY_NEAR');
        if (breakout.retest_assessment === 'CONFLICTS') reasons.push(candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
          ? 'FALSE_BREAKOUT_ORIGINAL_EVENT_HELD'
          : 'SAME_DIRECTION_BREAKOUT_RETEST_FAILED');
        if (breakout.binding_status === 'MISMATCH') reasons.push('BREAKOUT_EVENT_BINDING_MISMATCH');
      } else if (regimeAlignment === 'ALIGNED' && impulseAlignment === 'SUPPORTS' &&
          zone.state !== 'NEAR' && breakout.retest_assessment !== 'WAITING' &&
          !(candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM' && breakout.binding_status !== 'BOUND')) {
        shadowState = 'ALIGNED'; reasons.push('REGIME_AND_IMPULSE_SUPPORT_SETUP');
      } else if (regimeAlignment === 'ALIGNED') {
        shadowState = 'WATCH'; reasons.push('PARTIAL_DIRECTIONAL_ALIGNMENT');
      } else {
        reasons.push('REGIME_DIRECTION_NOT_ESTABLISHED');
      }
      if (zone.state === 'NEAR') reasons.push('OPPOSING_ZONE_NEAR');
      if (zone.state === 'VERY_NEAR' && !reasons.includes('OPPOSING_ZONE_VERY_NEAR')) reasons.push('OPPOSING_ZONE_VERY_NEAR');
      if (breakout.state === 'STRONG') reasons.push(candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
        ? 'FALSE_BREAKOUT_ORIGINAL_EVENT_STRONG_EVIDENCE' : 'SAME_DIRECTION_BREAKOUT_STRONG_EVIDENCE');
      if (breakout.state === 'WEAK') reasons.push(candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
        ? 'FALSE_BREAKOUT_ORIGINAL_EVENT_WEAK_EVIDENCE' : 'SAME_DIRECTION_BREAKOUT_WEAK_EVIDENCE');
      if (breakout.retest_assessment === 'SUPPORTS') reasons.push(candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
        ? 'FALSE_BREAKOUT_ORIGINAL_EVENT_FAILED_SUPPORTS_RECLAIM'
        : 'SAME_DIRECTION_BREAKOUT_RETEST_SUCCESSFUL');
      if (candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM' && breakout.binding_status !== 'BOUND') {
        reasons.push('FALSE_BREAKOUT_ORIGINAL_EVENT_NOT_BOUND');
      }
      if (breakout.retest_assessment === 'WAITING') reasons.push(candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
        ? 'FALSE_BREAKOUT_ORIGINAL_EVENT_RETEST_PENDING' : 'SAME_DIRECTION_BREAKOUT_RETEST_PENDING');
      if (breakout.retest_assessment === 'EXPIRED') reasons.push('SAME_DIRECTION_BREAKOUT_RETEST_EXPIRED');
      decisions.push({
        setup_id: candidate.setup_id, setup_type: candidate.setup_type || 'UNKNOWN',
        direction: candidate.direction, setup_status: candidate.status,
        available_at_ms: candidate.available_at_ms, shadow_state: shadowState,
        regime_alignment: regimeAlignment, impulse_alignment: impulseAlignment,
        zone_context: zone, breakout_context: breakout,
        invalidation_level: Number.isFinite(candidate.invalidation_level) ? candidate.invalidation_level : null,
        reason_codes: [...new Set(reasons)],
        explanation: 'Исследовательская оценка B7, режима, импульса, зон и пробоев. Не является торговым сигналом.'
      });
    }
    const confirmed = decisions.filter(x => x.setup_status === 'CONFIRMED');
    const counts = {
      candidate_count: decisions.length, confirmed_count: confirmed.length,
      aligned_count: confirmed.filter(x => x.shadow_state === 'ALIGNED').length,
      watch_count: confirmed.filter(x => x.shadow_state === 'WATCH').length,
      conflicted_count: confirmed.filter(x => x.shadow_state === 'CONFLICT').length,
      unconfirmed_count: confirmed.filter(x => x.shadow_state === 'UNCONFIRMED').length,
      pending_count: decisions.filter(x => x.setup_status === 'PENDING').length,
      zone_context_available: Boolean(input.zone_context && input.zone_context.status === 'VALID'),
      breakout_quality_available: Boolean(input.breakout_quality && input.breakout_quality.status === 'VALID')
    };
    return freezeDeep({
      engine_version: ENGINE_VERSION, policy_version: POLICY_VERSION, status: 'VALID',
      admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id,
        b7_engine_version: setups.engine_version, regime_engine_version: regime.engine_version,
        impulse_engine_version: impulse.engine_version },
      snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
      analysis_as_of_ms: meta.analysis_as_of_ms, regime: regime.regime,
      zone_distance_thresholds_atr: thresholds,
      impulse_classification: impulseEvent.classification, decisions, diagnostics: counts,
      production_decision_unchanged: true
    });
  }
  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, analyze });
});
