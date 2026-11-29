(function attachCausalEvidencePipeline(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CausalEvidencePipeline = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createCausalEvidencePipeline() {
  'use strict';

  const ENGINE_VERSION = '1.1.0-causal-evidence-pipeline-event-binding';
  const CONTRACT_VERSION = '1.2.0';
  const QUALITY_VALIDATOR_VERSION = '1.1.0';
  const QUALITY_POLICY_VERSION = 'b1-quality-policy-2026-11-27-v1';
  const FINALITY_SAFETY_LAG_MS = 500;
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const CLOSED_STATES = new Set(['CONFIRMED', 'TIME_DERIVED']);
  const MODULE_KEYS = Object.freeze([
    'structure', 'zones', 'breakout_quality', 'regime',
    'impulse', 'setups', 'shadow_decision', 'entry_readiness'
  ]);
  const DIRECTIONS = new Set(['LONG', 'SHORT']);
  const SHADOW_STATES = new Set(['ALIGNED', 'WATCH', 'CONFLICT', 'UNCONFIRMED', 'PENDING']);

  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }

  function copyData(value) {
    if (Array.isArray(value)) return value.map(copyData);
    if (!isObject(value)) return value;
    const copy = {};
    for (const [key, child] of Object.entries(value)) copy[key] = copyData(child);
    return copy;
  }

  function blocked(code, meta = {}, details = null) {
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      snapshot_id: meta.snapshot_id || null,
      symbol: meta.symbol || null,
      timeframe: meta.timeframe || null,
      analysis_as_of_ms: Number.isSafeInteger(meta.analysis_as_of_ms) ? meta.analysis_as_of_ms : null,
      completeness: 'BLOCKED',
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      module_statuses: {},
      diagnostics: { available_module_count: 0, blocked_module_count: 0, unavailable_module_count: 0 },
      details
    });
  }

  function canonicalizeProviderSymbol(value) {
    const symbol = String(value || '').toUpperCase();
    const match = symbol.match(/^([A-Z0-9]+)(USDT|USDC)$/);
    return match ? match[1] + '/' + match[2] : symbol;
  }

  function scopeOf(snapshot, timeframe, asOf) {
    return {
      snapshot_id: snapshot && snapshot.snapshot_id,
      symbol: snapshot && snapshot.canonical_symbol,
      timeframe,
      analysis_as_of_ms: asOf
    };
  }

  function validateEnvelope(input) {
    if (!isObject(input)) return 'PIPELINE_INPUT_MISSING';
    const snapshot = input.snapshot;
    const report = input.quality_report;
    const timeframe = input.timeframe;
    const asOf = input.analysis_as_of_ms;
    if (!isObject(snapshot) || !isObject(report)) return 'CANONICAL_SNAPSHOT_OR_B1_REPORT_MISSING';
    if (!Object.prototype.hasOwnProperty.call(TIMEFRAME_MS, timeframe)) return 'TIMEFRAME_UNSUPPORTED';
    if (!Number.isSafeInteger(asOf) || asOf <= 0 ||
        snapshot.analysis_as_of_ms !== asOf ||
        snapshot.provider_server_time_ms !== asOf) return 'ANALYSIS_CUTOFF_IDENTITY_INVALID';
    if (snapshot.contract_version !== CONTRACT_VERSION ||
        typeof snapshot.snapshot_id !== 'string' || !snapshot.snapshot_id ||
        typeof snapshot.canonical_symbol !== 'string' || !snapshot.canonical_symbol ||
        snapshot.market_type !== 'linear_perpetual') return 'CANONICAL_SNAPSHOT_SCHEMA_INVALID';
    const provider = snapshot.provider_metadata;
    if (!isObject(provider) || provider.time_source !== 'provider' ||
        typeof provider.provider_id !== 'string' || !provider.provider_id ||
        typeof provider.venue !== 'string' || !provider.venue ||
        typeof provider.provider_symbol !== 'string' || !provider.provider_symbol ||
        canonicalizeProviderSymbol(provider.provider_symbol) !== snapshot.canonical_symbol ||
        typeof provider.host !== 'string' || !provider.host) return 'PROVIDER_PROVENANCE_INVALID';
    if (report.validator_version !== QUALITY_VALIDATOR_VERSION ||
        report.policy_version !== QUALITY_POLICY_VERSION) return 'B1_VALIDATOR_OR_POLICY_VERSION_MISMATCH';
    if (report.status !== 'VALID') return 'B1_QUALITY_NOT_VALID';
    if (report.snapshot_id !== snapshot.snapshot_id ||
        report.symbol !== snapshot.canonical_symbol ||
        report.timeframe !== timeframe ||
        report.analysis_as_of_ms !== asOf) return 'B1_REPORT_SCOPE_MISMATCH';
    if (!Number.isSafeInteger(report.valid_count) ||
        !Number.isSafeInteger(report.closed_count) ||
        !Number.isSafeInteger(report.forming_count) ||
        !Number.isSafeInteger(report.unknown_finality_count) ||
        report.closed_count < 1 ||
        report.valid_count < report.closed_count ||
        report.unknown_finality_count !== 0 ||
        report.insufficient_history === true) return 'B1_REPORT_COUNTS_INVALID';
    const candlesByTf = snapshot.candles_by_timeframe;
    const candles = isObject(candlesByTf) ? candlesByTf[timeframe] : null;
    if (!Array.isArray(candles) || candles.length !== report.closed_count) return 'CANONICAL_CLOSED_CANDLE_COUNT_MISMATCH';
    const step = TIMEFRAME_MS[timeframe];
    let previousOpen = null;
    for (const candle of candles) {
      if (!isObject(candle) ||
          !Number.isSafeInteger(candle.open_time_ms) ||
          !Number.isSafeInteger(candle.close_time_ms) ||
          candle.close_time_ms - candle.open_time_ms !== step ||
          candle.open_time_ms <= 0 ||
          candle.open_time_ms % step !== 0 ||
          candle.close_time_ms + FINALITY_SAFETY_LAG_MS > asOf ||
          !CLOSED_STATES.has(candle.closed_state) ||
          candle.canonical_symbol !== snapshot.canonical_symbol ||
          candle.market_type !== snapshot.market_type ||
          candle.provider_id !== provider.provider_id ||
          candle.venue !== provider.venue ||
          candle.provider_symbol !== provider.provider_symbol ||
          candle.timeframe !== timeframe ||
          candle.provider_event_time_ms !== asOf ||
          candle.received_at_ms !== snapshot.received_at_ms ||
          candle.normalizer_version !== 'bybit-rest-v1' ||
          !isObject(candle.source_reference) ||
          candle.source_reference.endpoint !== '/v5/market/kline' ||
          candle.source_reference.host !== provider.host ||
          !['open', 'high', 'low', 'close', 'volume_base'].every(k => Number.isFinite(candle[k])) ||
          !(candle.volume_quote == null || Number.isFinite(candle.volume_quote)) ||
          candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
          candle.volume_base < 0 || (Number.isFinite(candle.volume_quote) && candle.volume_quote < 0) ||
          candle.high < Math.max(candle.open, candle.close, candle.low) ||
          candle.low > Math.min(candle.open, candle.close, candle.high) ||
          (previousOpen !== null && candle.open_time_ms - previousOpen !== step)) {
        return 'CANONICAL_CANDLE_INVALID_OR_NON_CAUSAL';
      }
      previousOpen = candle.open_time_ms;
    }
    return null;
  }

  function validateAvailability(value, cutoff, path, seen) {
    if (!value || typeof value !== 'object') return null;
    if (seen.has(value)) return null;
    seen.add(value);
    for (const [key, child] of Object.entries(value)) {
      if ((key === 'available_at_ms' || key.endsWith('_available_at_ms')) && child != null) {
        if (!Number.isSafeInteger(child)) return { code: 'AVAILABILITY_TIMESTAMP_INVALID', path: path + '.' + key };
        if (child > cutoff) return { code: 'FUTURE_EVIDENCE_AFTER_CUTOFF', path: path + '.' + key };
      }
      const nested = validateAvailability(child, cutoff, path + '.' + key, seen);
      if (nested) return nested;
    }
    return null;
  }

  function validateModuleResult(key, result, meta) {
    if (result == null) return { state: 'UNAVAILABLE', reason: 'MODULE_RESULT_NOT_PROVIDED' };
    if (!isObject(result)) return { state: 'FATAL', reason: 'MODULE_RESULT_NOT_OBJECT' };
    for (const field of ['snapshot_id', 'symbol', 'timeframe', 'analysis_as_of_ms']) {
      if (result[field] != null && result[field] !== meta[field]) {
        return { state: 'FATAL', reason: 'MODULE_SCOPE_MISMATCH_' + field.toUpperCase() };
      }
    }
    if (['BLOCKED', 'INVALID', 'STALE', 'INSUFFICIENT'].includes(result.status)) {
      if (result.snapshot_id !== meta.snapshot_id || result.symbol !== meta.symbol ||
          result.timeframe !== meta.timeframe || result.analysis_as_of_ms !== meta.analysis_as_of_ms ||
          !isObject(result.admission) || result.admission.status !== 'BLOCKED') {
        return { state: 'FATAL', reason: 'BLOCKED_MODULE_SCOPE_INVALID' };
      }
      const first = result.admission && Array.isArray(result.admission.reasons) ? result.admission.reasons[0] : null;
      return { state: 'BLOCKED', reason: first && first.code ? first.code : 'MODULE_' + result.status };
    }
    if (result.status !== 'VALID') return { state: 'FATAL', reason: 'MODULE_STATUS_NOT_VALID' };
    if (typeof result.engine_version !== 'string' || !result.engine_version.trim() ||
        typeof result.policy_version !== 'string' || !result.policy_version.trim()) {
      return { state: 'FATAL', reason: 'MODULE_VERSION_IDENTITY_INVALID' };
    }
    if (result.snapshot_id !== meta.snapshot_id || result.symbol !== meta.symbol ||
        result.timeframe !== meta.timeframe || result.analysis_as_of_ms !== meta.analysis_as_of_ms ||
        !isObject(result.admission) || result.admission.status !== 'ADMITTED' ||
        result.admission.snapshot_id !== meta.snapshot_id) {
      return { state: 'FATAL', reason: 'MODULE_ADMISSION_OR_SCOPE_INVALID' };
    }
    if (typeof result.engine_version !== 'string' || !result.engine_version.trim() ||
        typeof result.policy_version !== 'string' || !result.policy_version.trim()) {
      return { state: 'FATAL', reason: 'MODULE_VERSION_IDENTITY_INVALID' };
    }
    const availability = validateAvailability(result, meta.analysis_as_of_ms, key, new WeakSet());
    if (availability) return { state: 'FATAL', reason: availability.code, path: availability.path };
    return {
      state: 'VALID',
      engine_version: typeof result.engine_version === 'string' ? result.engine_version : null,
      policy_version: typeof result.policy_version === 'string' ? result.policy_version : null
    };
  }

  function summarizeSetupCandidates(setups, cutoff) {
    if (!setups) return { candidates: [], error: null };
    if (!Array.isArray(setups.setup_candidates)) return { candidates: [], error: 'SETUP_CANDIDATE_COLLECTION_INVALID' };
    const seen = new Set();
    const candidates = [];
    for (const item of setups.setup_candidates) {
      if (!isObject(item) || typeof item.setup_id !== 'string' || !item.setup_id ||
          !DIRECTIONS.has(item.direction) || !['CONFIRMED', 'PENDING'].includes(item.status) ||
          !Number.isSafeInteger(item.available_at_ms) || item.available_at_ms > cutoff) {
        return { candidates: [], error: 'SETUP_CANDIDATE_INVALID_OR_NON_CAUSAL' };
      }
      if (seen.has(item.setup_id)) return { candidates: [], error: 'DUPLICATE_SETUP_ID_WITHIN_SNAPSHOT' };
      seen.add(item.setup_id);
      candidates.push({
        setup_id: item.setup_id,
        setup_type: item.setup_type || 'UNKNOWN',
        direction: item.direction,
        status: item.status,
        available_at_ms: item.available_at_ms,
        invalidation_level: Number.isFinite(item.invalidation_level) ? item.invalidation_level : null,
        breakout_event_id: item.evidence && item.evidence.breakout_event_id || null,
        lifecycle_id: item.evidence && item.evidence.lifecycle_id || null,
        zone_id: item.evidence && (item.evidence.zone_id || item.evidence.historical_zone_id) || null
      });
    }
    return { candidates, error: null };
  }

  function summarize(input) {
    const results = isObject(input.engine_results) ? input.engine_results : {};
    const meta = scopeOf(input.snapshot, input.timeframe, input.analysis_as_of_ms);
    const moduleStatuses = {};
    let available = 0, blockedCount = 0, unavailable = 0;
    for (const key of MODULE_KEYS) {
      const validation = validateModuleResult(key, results[key], meta);
      moduleStatuses[key] = validation;
      if (validation.state === 'VALID') available++;
      else if (validation.state === 'BLOCKED') blockedCount++;
      else if (validation.state === 'UNAVAILABLE') unavailable++;
    }
    for (const [key, validation] of Object.entries(moduleStatuses)) {
      if (validation.state === 'FATAL') {
        return blocked('ENGINE_RESULT_INVALID_OR_NON_CAUSAL', meta, {
          module: key, reason: validation.reason, path: validation.path || null
        });
      }
    }
    const setups = moduleStatuses.setups.state === 'VALID' ? results.setups : null;
    const candidateSummary = summarizeSetupCandidates(setups, meta.analysis_as_of_ms);
    if (candidateSummary.error) return blocked(candidateSummary.error, meta);
    const setupIds = new Set(candidateSummary.candidates.map(item => item.setup_id));
    const setupById = new Map(candidateSummary.candidates.map(item => [item.setup_id, item]));

    const shadow = moduleStatuses.shadow_decision.state === 'VALID' ? results.shadow_decision : null;
    if (shadow && !Array.isArray(shadow.decisions)) return blocked('SHADOW_DECISION_COLLECTION_INVALID', meta);
    const shadowDecisions = shadow ? shadow.decisions : [];
    const shadowIds = new Set();
    const breakoutBindingCounts = {};
    for (const item of shadowDecisions) {
      const candidate = item && setupById.get(item.setup_id);
      if (!isObject(item) || typeof item.setup_id !== 'string' || shadowIds.has(item.setup_id) ||
          !candidate || item.direction !== candidate.direction || item.setup_status !== candidate.status ||
          !SHADOW_STATES.has(item.shadow_state)) {
        return blocked('SHADOW_SETUP_BINDING_INVALID', meta);
      }
      const expectedBreakoutEventId = typeof candidate.breakout_event_id === 'string' && candidate.breakout_event_id
        ? candidate.breakout_event_id : null;
      const breakoutContext = isObject(item.breakout_context) ? item.breakout_context : null;
      const bindingStatus = breakoutContext && typeof breakoutContext.binding_status === 'string'
        ? breakoutContext.binding_status : 'NOT_REPORTED';
      if (expectedBreakoutEventId && (!breakoutContext ||
          breakoutContext.candidate_event_id !== expectedBreakoutEventId)) {
        return blocked('SHADOW_BREAKOUT_CANDIDATE_EVENT_BINDING_INVALID', meta);
      }
      if (!expectedBreakoutEventId && breakoutContext) {
        const requiresEventId = ['BREAKOUT_RETEST', 'FALSE_BREAKOUT_RECLAIM'].includes(candidate.setup_type);
        const expectedNoEventStatus = requiresEventId ? 'MISSING_REQUIRED_EVENT_ID' : 'NO_CANDIDATE_EVENT_ID';
        if (bindingStatus !== expectedNoEventStatus) {
          return blocked('SHADOW_BREAKOUT_EVENT_ID_REQUIREMENT_INVALID', meta);
        }
      }
      if (bindingStatus === 'EXACT_MATCH' &&
          (!expectedBreakoutEventId || breakoutContext.event_id !== expectedBreakoutEventId)) {
        return blocked('SHADOW_BREAKOUT_EXACT_EVENT_ID_MISMATCH', meta);
      }
      breakoutBindingCounts[bindingStatus] = (breakoutBindingCounts[bindingStatus] || 0) + 1;
      shadowIds.add(item.setup_id);
    }

    const entry = moduleStatuses.entry_readiness.state === 'VALID' ? results.entry_readiness : null;
    if (entry && !Array.isArray(entry.assessments)) return blocked('ENTRY_ASSESSMENT_COLLECTION_INVALID', meta);
    const entryAssessments = entry ? entry.assessments : [];
    const entryIds = new Set();
    for (const item of entryAssessments) {
      const candidate = item && setupById.get(item.setup_id);
      if (!isObject(item) || typeof item.setup_id !== 'string' || !candidate ||
          entryIds.has(item.setup_id) || item.direction !== candidate.direction ||
          !['MANUAL_REVIEW', 'WAIT', 'INVALIDATED'].includes(item.status)) {
        return blocked('ENTRY_SETUP_BINDING_INVALID', meta);
      }
      entryIds.add(item.setup_id);
    }

    const regime = moduleStatuses.regime.state === 'VALID' ? results.regime : null;
    const impulse = moduleStatuses.impulse.state === 'VALID' ? results.impulse : null;
    const regimeBias = regime && regime.directional_bias;
    const impulseDirection = impulse && impulse.event && impulse.event.direction;
    const conflicts = [];
    if (['BULLISH', 'BEARISH'].includes(regimeBias) &&
        ['BULLISH', 'BEARISH'].includes(impulseDirection) && regimeBias !== impulseDirection) {
      conflicts.push({ code: 'REGIME_IMPULSE_DIRECTION_CONFLICT', regime_bias: regimeBias, impulse_direction: impulseDirection });
    }
    for (const candidate of candidateSummary.candidates) {
      const expected = candidate.direction === 'LONG' ? 'BULLISH' : 'BEARISH';
      if (['BULLISH', 'BEARISH'].includes(regimeBias) && regimeBias !== expected) {
        conflicts.push({ code: 'REGIME_OPPOSES_SETUP', setup_id: candidate.setup_id, setup_direction: candidate.direction, regime_bias: regimeBias });
      }
      if (['BULLISH', 'BEARISH'].includes(impulseDirection) && impulseDirection !== expected) {
        conflicts.push({ code: 'IMPULSE_OPPOSES_SETUP', setup_id: candidate.setup_id, setup_direction: candidate.direction, impulse_direction: impulseDirection });
      }
    }

    const zones = moduleStatuses.zones.state === 'VALID' ? results.zones : null;
    const breakout = moduleStatuses.breakout_quality.state === 'VALID' ? results.breakout_quality : null;
    const structure = moduleStatuses.structure.state === 'VALID' ? results.structure : null;

    return freezeDeep({
      engine_version: ENGINE_VERSION,
      status: 'VALID',
      admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id, quality_validator_version: QUALITY_VALIDATOR_VERSION },
      snapshot_id: meta.snapshot_id,
      symbol: meta.symbol,
      timeframe: meta.timeframe,
      analysis_as_of_ms: meta.analysis_as_of_ms,
      provenance: {
        contract_version: input.snapshot.contract_version,
        provider_id: input.snapshot.provider_metadata.provider_id,
        venue: input.snapshot.provider_metadata.venue,
        provider_symbol: input.snapshot.provider_metadata.provider_symbol,
        quality_validator_version: input.quality_report.validator_version,
        quality_policy_version: input.quality_report.policy_version
      },
      data_quality: {
        status: input.quality_report.status,
        valid_count: input.quality_report.valid_count,
        closed_count: input.quality_report.closed_count,
        forming_count: input.quality_report.forming_count,
        unknown_finality_count: input.quality_report.unknown_finality_count,
        insufficient_history: input.quality_report.insufficient_history === true
      },
      completeness: blockedCount || unavailable ? 'PARTIAL' : 'COMPLETE',
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      module_statuses: moduleStatuses,
      directional_evidence: {
        regime: regime ? {
          regime: regime.regime || null,
          directional_bias: regime.directional_bias || 'UNKNOWN',
          evidence_alignment: regime.evidence_alignment || null
        } : null,
        impulse: impulse && impulse.event ? {
          classification: impulse.event.classification || null,
          direction: impulse.event.direction || 'UNKNOWN',
          metrics: copyData(impulse.event.metrics || null)
        } : null,
        setup_candidates: candidateSummary.candidates,
        conflicts
      },
      structure: structure ? {
        structure_state: structure.structure_state || null,
        event_count: Array.isArray(structure.events) ? structure.events.length : null,
        event_types: Array.isArray(structure.events)
          ? structure.events.reduce((acc, event) => {
              const type = event && event.event_type || 'UNKNOWN';
              acc[type] = (acc[type] || 0) + 1;
              return acc;
            }, {}) : null
      } : null,
      zones: zones ? {
        zone_count: Array.isArray(zones.zones) ? zones.zones.length : null,
        active_zone_selection: copyData(zones.active_zone_selection || null),
        diagnostics: copyData(zones.diagnostics || null)
      } : null,
      breakout_quality: breakout ? {
        breakout_count: Array.isArray(breakout.breakouts) ? breakout.breakouts.length : null,
        latest: Array.isArray(breakout.breakouts) && breakout.breakouts.length
          ? copyData(breakout.breakouts.slice().sort((a, b) =>
              (b.breakout_candle_close_time_ms || 0) - (a.breakout_candle_close_time_ms || 0))[0])
          : null
      } : null,
      shadow_decisions: shadowDecisions.map(item => ({
        setup_id: item.setup_id,
        direction: item.direction,
        shadow_state: item.shadow_state,
        breakout_binding_status: item.breakout_context && item.breakout_context.binding_status || 'NOT_REPORTED',
        breakout_event_id: item.breakout_context && item.breakout_context.event_id || null,
        candidate_breakout_event_id: item.breakout_context && item.breakout_context.candidate_event_id || null,
        reason_codes: Array.isArray(item.reason_codes) ? item.reason_codes.slice() : []
      })),
      entry_readiness: entry ? {
        assessment_count: entryAssessments.length,
        manual_review_count: entryAssessments.filter(item => item.status === 'MANUAL_REVIEW').length,
        wait_count: entryAssessments.filter(item => item.status === 'WAIT').length,
        invalidated_count: entryAssessments.filter(item => item.status === 'INVALIDATED').length,
        assessments: entryAssessments.map(item => ({
          setup_id: item.setup_id,
          direction: item.direction,
          status: item.status,
          reason_codes: Array.isArray(item.reason_codes) ? item.reason_codes.slice() : []
        }))
      } : null,
      diagnostics: {
        available_module_count: available,
        blocked_module_count: blockedCount,
        unavailable_module_count: unavailable,
        candidate_appearance_count: candidateSummary.candidates.length,
        unique_setup_id_count_within_snapshot: setupIds.size,
        event_identity_scope: 'WITHIN_SNAPSHOT_ONLY',
        breakout_binding_status_counts: breakoutBindingCounts,
        directional_score_computed: false,
        probability_computed: false,
        production_decision_changed: false
      }
    });
  }

  function analyze(input) {
    const meta = scopeOf(input && input.snapshot, input && input.timeframe, input && input.analysis_as_of_ms);
    const error = validateEnvelope(input);
    if (error) return blocked(error, meta);
    return summarize(input);
  }

  return Object.freeze({
    ENGINE_VERSION,
    CONTRACT_VERSION,
    QUALITY_VALIDATOR_VERSION,
    QUALITY_POLICY_VERSION,
    FINALITY_SAFETY_LAG_MS,
    TIMEFRAME_MS,
    MODULE_KEYS,
    analyze
  });
});