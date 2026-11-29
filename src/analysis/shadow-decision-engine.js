(function attachShadowDecisionEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShadowDecisionEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createShadowDecisionEngine() {
  'use strict';

  const ENGINE_VERSION = '1.0.0-shadow-decision';
  const POLICY_VERSION = 'shadow-decision-policy-v1';
  const DIRECTIONS = new Set(['LONG', 'SHORT']);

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
  function analyze(input) {
    if (!isObject(input)) return blocked('SHADOW_INPUT_MISSING');
    const meta = {
      snapshot_id: input.snapshot_id, symbol: input.symbol,
      timeframe: input.timeframe, analysis_as_of_ms: input.analysis_as_of_ms
    };
    if (typeof meta.snapshot_id !== 'string' || !meta.snapshot_id ||
        typeof meta.symbol !== 'string' || !meta.symbol ||
        !['1h', '4h', '1d'].includes(meta.timeframe) ||
        !Number.isSafeInteger(meta.analysis_as_of_ms) || meta.analysis_as_of_ms <= 0) {
      return blocked('SHADOW_SCOPE_INVALID', meta);
    }
    const setups = input.setups;
    const regime = input.regime;
    const impulse = input.impulse;
    if (!sameScope(setups, meta)) return blocked('SHADOW_B7_SCOPE_OR_STATUS_INVALID', meta);
    if (!sameScope(regime, meta)) return blocked('SHADOW_REGIME_SCOPE_OR_STATUS_INVALID', meta);
    if (!sameScope(impulse, meta)) return blocked('SHADOW_IMPULSE_SCOPE_OR_STATUS_INVALID', meta);
    if (input.breakout_quality && input.breakout_quality.status === 'VALID' &&
        !sameScope(input.breakout_quality, meta)) return blocked('SHADOW_BREAKOUT_QUALITY_SCOPE_MISMATCH', meta);
    if (input.zone_context && input.zone_context.status === 'VALID' &&
        !sameScope(input.zone_context, meta)) return blocked('SHADOW_ZONE_CONTEXT_SCOPE_MISMATCH', meta);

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
          !Number.isSafeInteger(candidate.available_at_ms) ||
          candidate.available_at_ms > meta.analysis_as_of_ms) continue;

      const expectedBias = candidate.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
      const regimeAlignment = regimeBias === expectedBias ? 'ALIGNED' :
        regimeBias === 'NEUTRAL' ? 'NEUTRAL' : 'CONFLICT';
      const impulseRelevant = !['NO_IMPULSE', 'DIRECTIONAL_MOVE_UNCONFIRMED'].includes(impulseEvent.classification);
      const impulseAlignment = !impulseRelevant || impulseEvent.direction === 'NEUTRAL' ? 'NO_CONFIRMATION' :
        impulseEvent.direction === expectedBias ? 'SUPPORTS' : 'CONFLICTS';
      let shadowState = 'UNCONFIRMED';
      const reasons = [];
      if (candidate.status !== 'CONFIRMED') {
        shadowState = 'PENDING';
        reasons.push('B7_SETUP_NOT_CONFIRMED');
      } else if (regimeAlignment === 'CONFLICT' || impulseAlignment === 'CONFLICTS') {
        shadowState = 'CONFLICT';
        if (regimeAlignment === 'CONFLICT') reasons.push('REGIME_OPPOSES_SETUP');
        if (impulseAlignment === 'CONFLICTS') reasons.push('IMPULSE_OPPOSES_SETUP');
      } else if (regimeAlignment === 'ALIGNED' && impulseAlignment === 'SUPPORTS') {
        shadowState = 'ALIGNED';
        reasons.push('REGIME_AND_IMPULSE_SUPPORT_SETUP');
      } else if (regimeAlignment === 'ALIGNED') {
        shadowState = 'WATCH';
        reasons.push('REGIME_SUPPORTS_SETUP', 'IMPULSE_NOT_CONFIRMING');
      } else {
        reasons.push('REGIME_DIRECTION_NOT_ESTABLISHED');
      }
      decisions.push({
        setup_id: candidate.setup_id, setup_type: candidate.setup_type || 'UNKNOWN',
        direction: candidate.direction, setup_status: candidate.status,
        available_at_ms: candidate.available_at_ms, shadow_state: shadowState,
        regime_alignment: regimeAlignment, impulse_alignment: impulseAlignment,
        invalidation_level: Number.isFinite(candidate.invalidation_level) ? candidate.invalidation_level : null,
        reason_codes: reasons,
        explanation: 'Исследовательская оценка сочетания B7, режима рынка и импульса. Не является торговым сигналом.'
      });
    }
    const confirmed = decisions.filter(x => x.setup_status === 'CONFIRMED');
    return freezeDeep({
      engine_version: ENGINE_VERSION, policy_version: POLICY_VERSION, status: 'VALID',
      admission: {
        status: 'ADMITTED', snapshot_id: meta.snapshot_id,
        b7_engine_version: setups.engine_version, regime_engine_version: regime.engine_version,
        impulse_engine_version: impulse.engine_version
      },
      snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
      analysis_as_of_ms: meta.analysis_as_of_ms, regime: regime.regime,
      impulse_classification: impulseEvent.classification, decisions,
      diagnostics: {
        candidate_count: decisions.length, confirmed_count: confirmed.length,
        aligned_count: confirmed.filter(x => x.shadow_state === 'ALIGNED').length,
        watch_count: confirmed.filter(x => x.shadow_state === 'WATCH').length,
        conflicted_count: confirmed.filter(x => x.shadow_state === 'CONFLICT').length,
        unconfirmed_count: confirmed.filter(x => x.shadow_state === 'UNCONFIRMED').length,
        pending_count: decisions.filter(x => x.setup_status === 'PENDING').length
      },
      production_decision_unchanged: true
    });
  }
  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, analyze });
});
