(function attachEntryReadinessEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EntryReadinessEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createEntryReadinessEngine() {
  'use strict';

  // Research gate only: MANUAL_REVIEW is not an executable trade instruction; higher-timeframe zone references remain diagnostic only.
  const ENGINE_VERSION = '1.0.0-entry-readiness';
  const POLICY_VERSION = 'entry-readiness-policy-v1';
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const CLOSED_STATES = new Set(['CONFIRMED', 'TIME_DERIVED']);
  const FINALITY_SAFETY_LAG_MS = 500;

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }
  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }
  function blocked(code, meta = {}) {
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      snapshot_id: meta.snapshot_id || null,
      symbol: meta.symbol || null,
      timeframe: meta.timeframe || null,
      analysis_as_of_ms: meta.analysis_as_of_ms ?? null,
      assessments: [],
      diagnostics: { candidate_count: 0, manual_review_count: 0, wait_count: 0, invalidated_count: 0 }
    });
  }
  function sameScope(result, meta) {
    return isObject(result) && result.status === 'VALID' &&
      result.snapshot_id === meta.snapshot_id && result.symbol === meta.symbol &&
      result.timeframe === meta.timeframe && result.analysis_as_of_ms === meta.analysis_as_of_ms &&
      isObject(result.admission) && result.admission.status === 'ADMITTED' &&
      result.admission.snapshot_id === meta.snapshot_id;
  }
  function confirmationReference(candidate) {
    const evidence = candidate && candidate.evidence;
    if (!isObject(evidence)) return null;
    if (isObject(evidence.confirmation) &&
        Number.isFinite(evidence.confirmation.candle_close) &&
        Number.isSafeInteger(evidence.confirmation.available_at_ms)) {
      return {
        price: evidence.confirmation.candle_close,
        available_at_ms: evidence.confirmation.available_at_ms,
        source: 'B2E_RETEST_CONFIRMATION'
      };
    }
    if (isObject(evidence.confirmation_candle) &&
        Number.isFinite(evidence.confirmation_candle.close) &&
        Number.isSafeInteger(evidence.confirmation_candle.close_time_ms)) {
      return {
        price: evidence.confirmation_candle.close,
        available_at_ms: evidence.confirmation_candle.close_time_ms,
        source: 'B7_TREND_CONFIRMATION_CANDLE'
      };
    }
    return null;
  }
  // v1 intentionally requires B2-D zone context; B2-A swing fallback is measured separately and is not a target substitute.
  function opposingZone(zoneContext, direction) {
    const selection = zoneContext && zoneContext.active_zone_selection;
    if (!isObject(selection)) return null;
    return direction === 'LONG' ? selection.nearest_resistance : selection.nearest_support;
  }
  function analyze(input) {
    if (!isObject(input)) return blocked('ENTRY_READINESS_INPUT_MISSING');
    const snapshot = input.snapshot;
    const setups = input.setups;
    const shadow = input.shadow_decision;
    const zoneContext = input.zone_context;
    const asOf = input.analysis_as_of_ms;
    const timeframe = input.timeframe;
    const meta = {
      snapshot_id: snapshot && snapshot.snapshot_id,
      symbol: snapshot && snapshot.canonical_symbol,
      timeframe,
      analysis_as_of_ms: asOf
    };
    if (!isObject(snapshot) || typeof meta.snapshot_id !== 'string' || !meta.snapshot_id ||
        typeof meta.symbol !== 'string' || !meta.symbol ||
        snapshot.market_type !== 'linear_perpetual' ||
        !Number.isSafeInteger(asOf) || asOf <= 0 || snapshot.analysis_as_of_ms !== asOf ||
        snapshot.provider_server_time_ms !== asOf ||
        !['1h', '4h', '1d'].includes(timeframe) || !TIMEFRAME_MS[timeframe]) {
      return blocked('ENTRY_READINESS_SCOPE_INVALID', meta);
    }
    if (!sameScope(setups, meta) || !Array.isArray(setups.setup_candidates)) {
      return blocked('ENTRY_B7_SCOPE_OR_STATUS_INVALID', meta);
    }
    if (!sameScope(shadow, meta) || !Array.isArray(shadow.decisions)) {
      return blocked('ENTRY_SHADOW_SCOPE_OR_STATUS_INVALID', meta);
    }
    if (zoneContext != null && !sameScope(zoneContext, meta)) {
      return blocked('ENTRY_ZONE_CONTEXT_SCOPE_INVALID', meta);
    }
    const candles = snapshot.candles_by_timeframe && snapshot.candles_by_timeframe[timeframe];
    const step = TIMEFRAME_MS[timeframe];
    if (!Array.isArray(candles) || candles.length < 2) return blocked('ENTRY_CANDLES_MISSING', meta);
    let previousOpen = -1;
    for (const candle of candles) {
      if (!isObject(candle) || !Number.isSafeInteger(candle.open_time_ms) ||
          !Number.isSafeInteger(candle.close_time_ms) ||
          candle.close_time_ms - candle.open_time_ms !== step ||
          candle.open_time_ms % step !== 0 ||
          candle.close_time_ms + FINALITY_SAFETY_LAG_MS > asOf ||
          !CLOSED_STATES.has(candle.closed_state) ||
          candle.canonical_symbol !== meta.symbol ||
          candle.market_type !== snapshot.market_type || candle.timeframe !== timeframe ||
          candle.open_time_ms <= previousOpen ||
          !['open', 'high', 'low', 'close'].every(k => Number.isFinite(candle[k]) && candle[k] > 0) ||
          candle.high < Math.max(candle.open, candle.close, candle.low) ||
          candle.low > Math.min(candle.open, candle.close, candle.high)) {
        return blocked('ENTRY_CANDLE_INVALID_OR_NOT_CLOSED', meta);
      }
      if (previousOpen >= 0 && candle.open_time_ms - previousOpen !== step) {
        return blocked('ENTRY_CANDLE_GAP_INVALID', meta);
      }
      previousOpen = candle.open_time_ms;
    }
    const last = candles[candles.length - 1];
    if (last.close_time_ms > asOf) return blocked('ENTRY_LATEST_CANDLE_AFTER_CUTOFF', meta);
    if (zoneContext && (zoneContext.current_close !== candles[candles.length - 1].close ||
        !Number.isFinite(zoneContext.atr) || zoneContext.atr <= 0)) {
      return blocked('ENTRY_ZONE_CONTEXT_PRICE_OR_ATR_MISMATCH', meta);
    }
    const atr = zoneContext && Number.isFinite(zoneContext.atr) && zoneContext.atr > 0
      ? zoneContext.atr : null;
    const currentPrice = last.close;
    const decisionById = new Map(shadow.decisions.filter(d => isObject(d) &&
      typeof d.setup_id === 'string').map(d => [d.setup_id, d]));
    const assessments = [];
    for (const candidate of setups.setup_candidates) {
      if (!isObject(candidate) || typeof candidate.setup_id !== 'string' ||
          !['LONG', 'SHORT'].includes(candidate.direction) ||
          !['CONFIRMED', 'PENDING'].includes(candidate.status) ||
          !Number.isSafeInteger(candidate.available_at_ms) ||
          candidate.available_at_ms > asOf) continue;
      const decision = decisionById.get(candidate.setup_id);
      if (!decision || decision.direction !== candidate.direction ||
          decision.setup_status !== candidate.status ||
          !['ALIGNED', 'WATCH', 'CONFLICT', 'UNCONFIRMED', 'PENDING'].includes(decision.shadow_state)) {
        return blocked('ENTRY_SHADOW_CANDIDATE_BINDING_INVALID', meta);
      }
      const base = {
        setup_id: candidate.setup_id,
        setup_type: candidate.setup_type || 'UNKNOWN',
        direction: candidate.direction,
        setup_status: candidate.status,
        shadow_state: decision.shadow_state,
        current_close: currentPrice,
        available_at_ms: candidate.available_at_ms,
        reason_codes: []
      };
      if (candidate.status === 'PENDING' || decision.shadow_state === 'PENDING') {
        assessments.push({ ...base, status: 'WAIT', reason_codes: ['SETUP_PENDING_CONFIRMATION'] });
        continue;
      }
      if (decision.shadow_state !== 'ALIGNED') {
        assessments.push({ ...base, status: 'WAIT', reason_codes: ['SHADOW_CONTEXT_NOT_ALIGNED'] });
        continue;
      }
      if (!Number.isFinite(candidate.invalidation_level) || candidate.invalidation_level <= 0) {
        assessments.push({ ...base, status: 'WAIT', reason_codes: ['STRUCTURAL_INVALIDATION_LEVEL_UNAVAILABLE'] });
        continue;
      }
      const riskDistance = candidate.direction === 'LONG'
        ? currentPrice - candidate.invalidation_level
        : candidate.invalidation_level - currentPrice;
      if (!(riskDistance > 0)) {
        assessments.push({ ...base, status: 'INVALIDATED',
          structural_invalidation_level: candidate.invalidation_level,
          reason_codes: ['CURRENT_CLOSE_REACHED_OR_CROSSED_INVALIDATION'] });
        continue;
      }
      const zone = opposingZone(zoneContext, candidate.direction);
      if (!zoneContext || !zone) {
        assessments.push({ ...base, status: 'WAIT',
          structural_invalidation_level: candidate.invalidation_level,
          risk_distance_price: riskDistance,
          risk_distance_atr: atr ? Number((riskDistance / atr).toFixed(5)) : null,
          reason_codes: ['OPPOSING_ZONE_CONTEXT_UNAVAILABLE'] });
        continue;
      }
      if (!Number.isFinite(zone.lower_bound) || !Number.isFinite(zone.upper_bound) ||
          zone.lower_bound <= 0 || zone.upper_bound < zone.lower_bound) {
        return blocked('ENTRY_OPPOSING_ZONE_INVALID', meta);
      }
      const roomDistance = candidate.direction === 'LONG'
        ? zone.lower_bound - currentPrice
        : currentPrice - zone.upper_bound;
      if (!(roomDistance > 0)) {
        assessments.push({ ...base, status: 'WAIT',
          structural_invalidation_level: candidate.invalidation_level,
          opposing_zone_id: zone.zone_id || null,
          opposing_zone_bounds: { lower: zone.lower_bound, upper: zone.upper_bound },
          risk_distance_price: riskDistance,
          risk_distance_atr: atr ? Number((riskDistance / atr).toFixed(5)) : null,
          room_distance_price: roomDistance,
          reason_codes: ['PRICE_AT_OR_INSIDE_OPPOSING_ZONE'] });
        continue;
      }
      const reference = confirmationReference(candidate);
      const ageBars = Math.max(0, Math.floor((last.close_time_ms - (candidate.available_at_ms - FINALITY_SAFETY_LAG_MS)) / step));
      const extensionAtr = reference && atr
        ? Number((((candidate.direction === 'LONG' ? 1 : -1) *
          (currentPrice - reference.price)) / atr).toFixed(5)) : null;
      const structuralRewardRisk = Number((roomDistance / riskDistance).toFixed(5));
      assessments.push({
        ...base,
        status: 'MANUAL_REVIEW',
        structural_invalidation_level: candidate.invalidation_level,
        opposing_zone_id: zone.zone_id || null,
        opposing_zone_bounds: { lower: zone.lower_bound, upper: zone.upper_bound },
        risk_distance_price: Number(riskDistance.toFixed(8)),
        risk_distance_atr: atr ? Number((riskDistance / atr).toFixed(5)) : null,
        room_distance_price: Number(roomDistance.toFixed(8)),
        room_distance_atr: atr ? Number((roomDistance / atr).toFixed(5)) : null,
        structural_reward_risk: structuralRewardRisk,
        reward_risk_interpretation: structuralRewardRisk >= 1
          ? 'ROOM_TO_OPPOSING_ZONE_AT_LEAST_STRUCTURAL_RISK'
          : 'ROOM_TO_OPPOSING_ZONE_BELOW_STRUCTURAL_RISK',
        confirmation_reference: reference,
        confirmation_age_bars: ageBars,
        confirmation_extension_atr: extensionAtr,
        age_policy: 'REPORTED_ONLY_NOT_CALIBRATED',
        entry_price: null,
        stop_loss: null,
        take_profit: null,
        reason_codes: ['ALIGNED_CONTEXT_AND_POSITIVE_STRUCTURAL_ROOM'],
        explanation: 'Структурные условия допускают ручную проверку. Это не команда входить в сделку; точка входа, стоп и цель не рассчитаны.'
      });
    }
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'VALID',
      admission: {
        status: 'ADMITTED',
        snapshot_id: meta.snapshot_id,
        b7_engine_version: setups.engine_version,
        shadow_engine_version: shadow.engine_version,
        zone_context_engine_version: zoneContext ? zoneContext.engine_version : null
      },
      snapshot_id: meta.snapshot_id,
      symbol: meta.symbol,
      timeframe: meta.timeframe,
      analysis_as_of_ms: asOf,
      current_close: currentPrice,
      assessments,
      diagnostics: {
        candidate_count: assessments.length,
        manual_review_count: assessments.filter(x => x.status === 'MANUAL_REVIEW').length,
        wait_count: assessments.filter(x => x.status === 'WAIT').length,
        invalidated_count: assessments.filter(x => x.status === 'INVALIDATED').length,
        production_decision_unchanged: true,
        entry_policy_calibrated: false
      }
    });
  }
  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, analyze });
});
