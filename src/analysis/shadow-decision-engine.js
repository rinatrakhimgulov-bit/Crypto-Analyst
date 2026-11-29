(function attachShadowDecisionEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShadowDecisionEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createShadowDecisionEngine() {
  'use strict';

  const ENGINE_VERSION = '1.2.0-shadow-context-event-bound';
  const POLICY_VERSION = 'shadow-decision-context-policy-v2-event-bound';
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
  // Bind breakout context by B7 event identity; direction-only matching is not valid evidence.
  function breakoutAssessment(quality, candidate, cutoff) {
    const evidence = isObject(candidate.evidence) ? candidate.evidence : {};
    const candidateEventId = typeof evidence.breakout_event_id === 'string' && evidence.breakout_event_id
      ? evidence.breakout_event_id : null;
    if (!candidateEventId) {
      const requiredForSetup = ['BREAKOUT_RETEST', 'FALSE_BREAKOUT_RECLAIM'].includes(candidate.setup_type);
      return {
        state: quality && quality.status === 'VALID' ? 'NO_MATCHING_BREAKOUT' : 'UNAVAILABLE',
        quality_status: null, retest_status: null, retest_assessment: 'UNKNOWN',
        event_id: null, candidate_event_id: null,
        binding_status: requiredForSetup ? 'MISSING_REQUIRED_EVENT_ID' : 'NO_CANDIDATE_EVENT_ID',
        reason: requiredForSetup ? 'BREAKOUT_SETUP_MISSING_EVENT_ID' : 'CANDIDATE_HAS_NO_BREAKOUT_EVENT_ID'
      };
    }
    if (!quality || quality.status !== 'VALID' || !Array.isArray(quality.breakouts)) return {
      state: 'UNAVAILABLE', quality_status: null, retest_status: null, retest_assessment: 'UNKNOWN',
      event_id: null, candidate_event_id: candidateEventId, binding_status: 'QUALITY_UNAVAILABLE',
      reason: 'BREAKOUT_QUALITY_UNAVAILABLE'
    };
    const matches = quality.breakouts.filter(item => isObject(item) &&
      item.breakout_event_id === candidateEventId);
    if (matches.length > 1) return {
      state: 'CONFLICT', quality_status: null, retest_status: 'AMBIGUOUS_EVENT_ID',
      retest_assessment: 'CONFLICTS', event_id: null, candidate_event_id: candidateEventId,
      binding_status: 'DUPLICATE_EVENT_ID', reason: 'CANDIDATE_BREAKOUT_EVENT_ID_NOT_UNIQUE'
    };
    if (!matches.length) return {
      state: 'NO_MATCHING_BREAKOUT', quality_status: null, retest_status: null, retest_assessment: 'UNKNOWN',
      event_id: null, candidate_event_id: candidateEventId, binding_status: 'MISSING',
      reason: 'CANDIDATE_BREAKOUT_EVENT_NOT_FOUND'
    };
    const item = matches.find(value => Number.isSafeInteger(value.breakout_candle_close_time_ms) &&
      value.breakout_candle_close_time_ms <= cutoff);
    if (!item) return {
      state: 'NO_MATCHING_BREAKOUT', quality_status: null, retest_status: null, retest_assessment: 'UNKNOWN',
      event_id: null, candidate_event_id: candidateEventId, binding_status: 'AFTER_CUTOFF',
      reason: 'CANDIDATE_BREAKOUT_EVENT_AFTER_CUTOFF'
    };

    const candidateBias = candidate.direction === 'LONG' ? 'BULLISH'
      : candidate.direction === 'SHORT' ? 'BEARISH' : null;
    const isFalseReclaim = candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM';
    let directionValid = Boolean(candidateBias);
    if (isFalseReclaim) {
      directionValid = directionValid &&
        evidence.original_breakout_direction === item.direction &&
        candidateBias !== item.direction;
    } else {
      directionValid = directionValid && candidateBias === item.direction;
    }
    if (!directionValid) return {
      state: 'CONFLICT', quality_status: item.quality_status || 'UNKNOWN',
      retest_status: item.retest_status || 'UNKNOWN', retest_assessment: 'CONFLICTS',
      event_id: item.breakout_event_id, candidate_event_id: candidateEventId,
      binding_status: 'DIRECTION_MISMATCH', reason: 'CANDIDATE_BREAKOUT_DIRECTION_MISMATCH'
    };

    let state = 'MIXED';
    if (item.quality_status === 'STRONG_EVIDENCE') state = 'STRONG';
    else if (item.quality_status === 'WEAK_EVIDENCE') state = 'WEAK';
    else if (item.quality_status === 'PARTIAL_EVIDENCE') state = 'INSUFFICIENT';
    let retest = 'UNKNOWN';
    if (isFalseReclaim && RETEST_CONFLICT.has(item.retest_status)) retest = 'SUPPORTS';
    else if (isFalseReclaim && RETEST_SUPPORT.has(item.retest_status)) retest = 'CONFLICTS';
    else if (RETEST_SUPPORT.has(item.retest_status)) retest = 'SUPPORTS';
    else if (RETEST_CONFLICT.has(item.retest_status)) retest = 'CONFLICTS';
    else if (RETEST_WAIT.has(item.retest_status)) retest = 'WAITING';
    else if (RETEST_NEUTRAL.has(item.retest_status)) retest = 'EXPIRED';
    return {
      state, quality_status: item.quality_status || 'UNKNOWN',
      retest_status: item.retest_status || 'UNKNOWN', retest_assessment: retest,
      event_id: item.breakout_event_id, candidate_event_id: candidateEventId,
      binding_status: 'EXACT_MATCH',
      reason: isFalseReclaim ? 'EXACT_ORIGINAL_BREAKOUT_EVENT_FOR_FALSE_RECLAIM' : 'EXACT_CANDIDATE_BREAKOUT_EVENT'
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
      const bindingStatus = breakout.binding_status || 'NOT_REPORTED';
      const bindingConflict = ['DIRECTION_MISMATCH', 'DUPLICATE_EVENT_ID'].includes(bindingStatus);
      const bindingUnavailable = ['MISSING', 'MISSING_REQUIRED_EVENT_ID', 'AFTER_CUTOFF', 'QUALITY_UNAVAILABLE'].includes(bindingStatus);
      const reasons = [];
      let shadowState = 'UNCONFIRMED';
      if (candidate.status !== 'CONFIRMED') {
        shadowState = 'PENDING'; reasons.push('B7_SETUP_NOT_CONFIRMED');
      } else if (regimeAlignment === 'CONFLICT' || impulseAlignment === 'CONFLICTS' ||
          zone.state === 'VERY_NEAR' || breakout.retest_assessment === 'CONFLICTS' || bindingConflict) {
        shadowState = 'CONFLICT';
        if (regimeAlignment === 'CONFLICT') reasons.push('REGIME_OPPOSES_SETUP');
        if (impulseAlignment === 'CONFLICTS') reasons.push('IMPULSE_OPPOSES_SETUP');
        if (zone.state === 'VERY_NEAR') reasons.push('OPPOSING_ZONE_VERY_NEAR');
        if (breakout.retest_assessment === 'CONFLICTS') reasons.push(
          candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
            ? 'FALSE_BREAKOUT_RECLAIM_EVENT_EVIDENCE_CONFLICTS'
            : 'CANDIDATE_BREAKOUT_EVENT_EVIDENCE_CONFLICTS'
        );
      } else if (bindingUnavailable) {
        shadowState = 'WATCH';
        if (bindingStatus === 'MISSING') reasons.push('CANDIDATE_BREAKOUT_EVENT_MISSING');
        else if (bindingStatus === 'MISSING_REQUIRED_EVENT_ID') reasons.push('CANDIDATE_BREAKOUT_EVENT_ID_MISSING');
        else if (bindingStatus === 'AFTER_CUTOFF') reasons.push('CANDIDATE_BREAKOUT_EVENT_AFTER_CUTOFF');
        else reasons.push('BREAKOUT_QUALITY_UNAVAILABLE_FOR_CANDIDATE_EVENT');
      } else if (regimeAlignment === 'ALIGNED' && impulseAlignment === 'SUPPORTS' &&
          zone.state !== 'NEAR' && breakout.retest_assessment !== 'WAITING') {
        shadowState = 'ALIGNED'; reasons.push('REGIME_AND_IMPULSE_SUPPORT_SETUP');
      } else if (regimeAlignment === 'ALIGNED') {
        shadowState = 'WATCH'; reasons.push('PARTIAL_DIRECTIONAL_ALIGNMENT');
      } else {
        reasons.push('REGIME_DIRECTION_NOT_ESTABLISHED');
      }
      if (zone.state === 'NEAR') reasons.push('OPPOSING_ZONE_NEAR');
      if (zone.state === 'VERY_NEAR' && !reasons.includes('OPPOSING_ZONE_VERY_NEAR')) reasons.push('OPPOSING_ZONE_VERY_NEAR');
      if (breakout.state === 'STRONG') reasons.push('SAME_DIRECTION_BREAKOUT_STRONG_EVIDENCE');
      if (breakout.state === 'WEAK') reasons.push('SAME_DIRECTION_BREAKOUT_WEAK_EVIDENCE');
      if (breakout.retest_assessment === 'SUPPORTS') reasons.push(
        candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM'
          ? 'FALSE_BREAKOUT_RECLAIM_CONFIRMED_BY_FAILED_RETEST'
          : 'SAME_DIRECTION_BREAKOUT_RETEST_SUCCESSFUL'
      );
      if (breakout.retest_assessment === 'WAITING') reasons.push('SAME_DIRECTION_BREAKOUT_RETEST_PENDING');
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
