'use strict';

(function attachDirectionalAssessmentEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DirectionalAssessmentEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createDirectionalAssessmentEngine() {
  'use strict';

  const ENGINE_VERSION = '1.1.0-directional-assessment-majority';
  const POLICY_VERSION = 'directional-assessment-v1.1.0-majority';
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const CLOSED_STATES = new Set(['CONFIRMED', 'TIME_DERIVED']);
  const DIRECTIONS = new Set(['BULLISH', 'BEARISH', 'NEUTRAL']);

  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }

  function blocked(code, meta = {}) {
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'BLOCKED',
      bias: 'NO_CLEAR_EDGE',
      admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      snapshot_id: meta.snapshot_id || null,
      symbol: meta.symbol || null,
      timeframe: meta.timeframe || null,
      analysis_as_of_ms: meta.analysis_as_of_ms ?? null,
      evidence_domains: {},
      diagnostics: { available_domains: 0, supporting_domains: 0, opposing_domains: 0 },
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      probability: null
    });
  }

  function validateScope(result, meta, expectedEngine, expectedPolicy) {
    if (!isObject(result) || result.status !== 'VALID') return false;
    return result.engine_version === expectedEngine &&
      result.policy_version === expectedPolicy &&
      result.snapshot_id === meta.snapshot_id &&
      result.symbol === meta.symbol &&
      result.timeframe === meta.timeframe &&
      result.analysis_as_of_ms === meta.analysis_as_of_ms &&
      isObject(result.admission) &&
      result.admission.status === 'ADMITTED' &&
      result.admission.snapshot_id === meta.snapshot_id;
  }

  function validateSnapshot(snapshot, report, meta, policy) {
    if (!isObject(snapshot) || !isObject(report)) return 'B1_INPUT_MISSING';
    if (snapshot.contract_version !== policy.b1_contract_version ||
        snapshot.snapshot_id !== meta.snapshot_id ||
        snapshot.canonical_symbol !== meta.symbol ||
        snapshot.market_type !== 'linear_perpetual' ||
        snapshot.analysis_as_of_ms !== meta.analysis_as_of_ms ||
        snapshot.provider_server_time_ms !== meta.analysis_as_of_ms ||
        !isObject(snapshot.provider_metadata) ||
        snapshot.provider_metadata.time_source !== 'provider') return 'B1_SNAPSHOT_IDENTITY_INVALID';
    if (report.status !== 'VALID' ||
        report.validator_version !== policy.b1_validator_version ||
        report.policy_version !== policy.b1_quality_policy_version ||
        report.snapshot_id !== meta.snapshot_id ||
        report.symbol !== meta.symbol ||
        report.timeframe !== meta.timeframe ||
        report.analysis_as_of_ms !== meta.analysis_as_of_ms ||
        !Number.isSafeInteger(report.checked_at_ms) ||
        !Number.isSafeInteger(report.closed_count) ||
        !Number.isSafeInteger(report.valid_count) ||
        report.closed_count < 2 || report.valid_count < report.closed_count) return 'B1_QUALITY_REPORT_INVALID';

    const candles = snapshot.candles_by_timeframe && snapshot.candles_by_timeframe[meta.timeframe];
    const step = TIMEFRAME_MS[meta.timeframe];
    if (!Array.isArray(candles) || !step || candles.length !== report.closed_count) return 'B1_CANDLE_SERIES_INVALID';
    let previousOpen = -1;
    for (const candle of candles) {
      if (!isObject(candle) ||
          !Number.isSafeInteger(candle.open_time_ms) ||
          !Number.isSafeInteger(candle.close_time_ms) ||
          candle.close_time_ms - candle.open_time_ms !== step ||
          candle.open_time_ms % step !== 0 ||
          candle.close_time_ms + policy.finality_safety_lag_ms > meta.analysis_as_of_ms ||
          !CLOSED_STATES.has(candle.closed_state) ||
          candle.canonical_symbol !== meta.symbol ||
          candle.market_type !== snapshot.market_type ||
          candle.timeframe !== meta.timeframe ||
          candle.open_time_ms <= previousOpen ||
          ['open', 'high', 'low', 'close'].some(key => !Number.isFinite(candle[key]) || candle[key] <= 0) ||
          candle.high < Math.max(candle.open, candle.close, candle.low) ||
          candle.low > Math.min(candle.open, candle.close, candle.high)) return 'B1_CANDLE_CAUSALITY_OR_OHLC_INVALID';
      if (previousOpen >= 0 && candle.open_time_ms - previousOpen !== step) return 'B1_CANDLE_GAP_INVALID';
      previousOpen = candle.open_time_ms;
    }
    return null;
  }

  function moduleState(result, meta, engineVersion, policyVersion) {
    if (!result || result.status !== 'VALID') return 'UNAVAILABLE';
    return validateScope(result, meta, engineVersion, policyVersion) ? 'VALID' : 'INVALID';
  }

  function trendStructureDomain(regime) {
    const bias = regime.directional_bias;
    if (bias === 'BULLISH') return { state: 'SUPPORTS_UP', direction: 'BULLISH', source: 'REGIME_TREND_AND_STRUCTURE' };
    if (bias === 'BEARISH') return { state: 'SUPPORTS_DOWN', direction: 'BEARISH', source: 'REGIME_TREND_AND_STRUCTURE' };
    return { state: 'NEUTRAL', direction: 'NEUTRAL', source: 'REGIME_TREND_AND_STRUCTURE' };
  }

  function impulseDomain(impulse) {
    const event = impulse.event;
    if (!isObject(event) || !DIRECTIONS.has(event.direction)) {
      return { state: 'UNAVAILABLE', direction: 'NEUTRAL', source: 'MARKET_IMPULSE_EVENT' };
    }
    if (event.classification === 'NO_IMPULSE' ||
        event.classification === 'DIRECTIONAL_MOVE_UNCONFIRMED' ||
        event.direction === 'NEUTRAL') {
      return { state: 'NEUTRAL', direction: 'NEUTRAL', source: 'MARKET_IMPULSE_EVENT',
        classification: event.classification || 'UNKNOWN' };
    }
    if (!['BULLISH_IMPULSE', 'BEARISH_IMPULSE', 'STRONG_SELL_OFF', 'SELL_OFF_PARTIAL_EVIDENCE'].includes(event.classification)) {
      return { state: 'NEUTRAL', direction: 'NEUTRAL', source: 'MARKET_IMPULSE_EVENT',
        classification: event.classification || 'UNKNOWN' };
    }
    return {
      state: event.direction === 'BULLISH' ? 'SUPPORTS_UP' : 'SUPPORTS_DOWN',
      direction: event.direction,
      source: 'MARKET_IMPULSE_EVENT',
      classification: event.classification,
      metrics: event.metrics || null
    };
  }

  function breakoutDomain(quality, lastCloseTime, step, maxAgeBars) {
    const rows = Array.isArray(quality.breakouts) ? quality.breakouts : [];
    if (rows.some(item => !isObject(item) ||
        !['BULLISH', 'BEARISH'].includes(item.direction) ||
        !Number.isSafeInteger(item.breakout_candle_close_time_ms) ||
        item.breakout_candle_close_time_ms % step !== 0 ||
        !['STRONG_EVIDENCE', 'MIXED_EVIDENCE', 'WEAK_EVIDENCE', 'PARTIAL_EVIDENCE']
          .includes(item.quality_status) ||
        !['RETEST_SUCCESSFUL', 'RETEST_FAILED', 'RETEST_EXPIRED', 'WAITING_RETEST',
          'RETEST_PENDING_CONFIRMATION', 'RETEST_UNRESOLVED', 'REJECTED', 'UNCONFIRMED', 'PENDING'].includes(item.retest_status))) {
      return { state: 'INVALID', direction: 'NEUTRAL', source: 'BREAKOUT_RETEST', reason: 'BREAKOUT_FIELDS_INVALID' };
    }

    // Future events are excluded, not allowed to poison an otherwise causal snapshot.
    const eligible = rows
      .filter(item => item.breakout_candle_close_time_ms <= lastCloseTime)
      .slice()
      .sort((a, b) => b.breakout_candle_close_time_ms - a.breakout_candle_close_time_ms);
    const futureExcludedCount = rows.length - eligible.length;
    if (!eligible.length) return {
      state: 'NEUTRAL', direction: 'NEUTRAL', source: 'BREAKOUT_RETEST',
      reason: futureExcludedCount ? 'FUTURE_BREAKOUTS_EXCLUDED' : 'NO_CAUSAL_BREAKOUT',
      future_excluded_count: futureExcludedCount
    };

    const item = eligible[0];
    const ageMs = lastCloseTime - item.breakout_candle_close_time_ms;
    if (ageMs < 0 || ageMs % step !== 0) {
      return { state: 'INVALID', direction: 'NEUTRAL', source: 'BREAKOUT_RETEST', reason: 'BREAKOUT_TIME_NOT_ALIGNED' };
    }
    const ageBars = ageMs / step;
    if (ageBars > maxAgeBars) return {
      state: 'NEUTRAL', direction: 'NEUTRAL', source: 'BREAKOUT_RETEST',
      reason: 'LATEST_BREAKOUT_STALE', age_bars: ageBars,
      future_excluded_count: futureExcludedCount
    };
    if (item.retest_status === 'RETEST_FAILED') {
      const failedDirection = item.direction === 'BULLISH' ? 'BEARISH' : 'BULLISH';
      return {
        state: failedDirection === 'BULLISH' ? 'SUPPORTS_UP' : 'SUPPORTS_DOWN',
        direction: failedDirection, source: 'BREAKOUT_RETEST',
        reason: 'FAILED_BREAKOUT_IS_OPPOSING_EVIDENCE',
        breakout_direction: item.direction, retest_status: item.retest_status,
        quality_status: item.quality_status, age_bars: ageBars,
        future_excluded_count: futureExcludedCount
      };
    }
    if (item.retest_status === 'RETEST_SUCCESSFUL' && item.quality_status === 'STRONG_EVIDENCE') {
      return {
        state: item.direction === 'BULLISH' ? 'SUPPORTS_UP' : 'SUPPORTS_DOWN',
        direction: item.direction, source: 'BREAKOUT_RETEST',
        reason: 'STRONG_BREAKOUT_WITH_SUCCESSFUL_RETEST',
        retest_status: item.retest_status, quality_status: item.quality_status, age_bars: ageBars,
        future_excluded_count: futureExcludedCount
      };
    }
    return {
      state: 'NEUTRAL', direction: 'NEUTRAL', source: 'BREAKOUT_RETEST',
      reason: 'BREAKOUT_NOT_CONFIRMED_BY_STRONG_SUCCESSFUL_RETEST',
      retest_status: item.retest_status || 'UNKNOWN',
      quality_status: item.quality_status || 'UNKNOWN', age_bars: ageBars,
      future_excluded_count: futureExcludedCount
    };
  }

  function analyze(input) {
    if (!isObject(input) || !isObject(input.policy)) return blocked('DIRECTIONAL_INPUT_OR_POLICY_MISSING');
    const policy = input.policy;
    if (policy.version !== POLICY_VERSION ||
        policy.b1_contract_version !== '1.1.0' ||
        policy.b1_validator_version !== '1.1.0' ||
        typeof policy.b1_quality_policy_version !== 'string' ||
        !Number.isSafeInteger(policy.finality_safety_lag_ms) || policy.finality_safety_lag_ms < 0 ||
        !Number.isSafeInteger(policy.min_supporting_domains) || policy.min_supporting_domains !== 2 ||
        !['STRICT_NO_OPPOSITION', 'MAJORITY_2_OF_3'].includes(policy.consensus_mode) ||
        !Number.isSafeInteger(policy.breakout_max_age_bars) || policy.breakout_max_age_bars < 1 || policy.breakout_max_age_bars > 100 ||
        policy.regime_engine_version !== '1.0.0-market-regime' ||
        policy.regime_policy_version !== 'market-regime-policy-v1' ||
        policy.impulse_engine_version !== '1.0.0-market-impulse-event' ||
        policy.impulse_policy_version !== 'market-impulse-event-v1' ||
        policy.breakout_quality_engine_version !== '1.0.0-b2e-breakout-quality' ||
        policy.breakout_quality_policy_version !== 'b2e-breakout-quality-v1') {
      return blocked('DIRECTIONAL_POLICY_INVALID');
    }

    const snapshot = input.snapshot;
    const report = input.quality_report;
    const meta = {
      snapshot_id: snapshot && snapshot.snapshot_id,
      symbol: snapshot && snapshot.canonical_symbol,
      timeframe: input.timeframe,
      analysis_as_of_ms: input.analysis_as_of_ms
    };
    if (!meta.snapshot_id || !meta.symbol ||
        !TIMEFRAME_MS[meta.timeframe] ||
        !Number.isSafeInteger(meta.analysis_as_of_ms) || meta.analysis_as_of_ms <= 0) {
      return blocked('DIRECTIONAL_SCOPE_INVALID', meta);
    }
    const snapshotError = validateSnapshot(snapshot, report, meta, policy);
    if (snapshotError) return blocked(snapshotError, meta);

    const evidence = input.causal_evidence;
    if (!isObject(evidence) || evidence.status !== 'VALID' ||
        evidence.snapshot_id !== meta.snapshot_id ||
        evidence.symbol !== meta.symbol ||
        evidence.timeframe !== meta.timeframe ||
        evidence.analysis_as_of_ms !== meta.analysis_as_of_ms ||
        evidence.decision_authority !== 'READ_ONLY_NO_SIGNAL') {
      return blocked('R2_EVIDENCE_PACKET_INVALID', meta);
    }

    const states = {
      regime: moduleState(input.regime, meta, policy.regime_engine_version, policy.regime_policy_version),
      impulse: moduleState(input.impulse, meta, policy.impulse_engine_version, policy.impulse_policy_version),
      breakout_quality: moduleState(input.breakout_quality, meta, policy.breakout_quality_engine_version, policy.breakout_quality_policy_version)
    };
    if (Object.values(states).includes('INVALID')) return blocked('DIRECTIONAL_MODULE_SCOPE_INVALID', meta);
    const reportedStates = evidence.module_statuses;
    if (!isObject(reportedStates)) return blocked('R2_MODULE_STATUS_MAP_MISSING', meta);
    for (const key of Object.keys(states)) {
      const reported = reportedStates[key] && reportedStates[key].state;
      const expected = states[key];
      if ((expected === 'VALID' && reported !== 'VALID') ||
          (expected !== 'VALID' && reported === 'VALID') ||
          !['VALID', 'BLOCKED', 'UNAVAILABLE'].includes(reported)) {
        return blocked('R2_MODULE_STATUS_BINDING_MISMATCH_' + key.toUpperCase(), meta);
      }
    }
    if (states.regime === 'VALID' &&
        !['BULLISH', 'BEARISH', 'NEUTRAL'].includes(input.regime.directional_bias)) {
      return blocked('DIRECTIONAL_REGIME_FIELDS_INVALID', meta);
    }
    if (states.impulse === 'VALID' &&
        (!isObject(input.impulse.event) ||
         !DIRECTIONS.has(input.impulse.event.direction) ||
         !['NO_IMPULSE', 'DIRECTIONAL_MOVE_UNCONFIRMED', 'BULLISH_IMPULSE',
           'BEARISH_IMPULSE', 'STRONG_SELL_OFF', 'SELL_OFF_PARTIAL_EVIDENCE']
           .includes(input.impulse.event.classification))) {
      return blocked('DIRECTIONAL_IMPULSE_FIELDS_INVALID', meta);
    }
    if (states.breakout_quality === 'VALID' &&
        (!Array.isArray(input.breakout_quality.breakouts) ||
         input.breakout_quality.breakouts.some(item => !isObject(item) ||
           !['BULLISH', 'BEARISH'].includes(item.direction) ||
           !Number.isSafeInteger(item.breakout_candle_close_time_ms) ||
           !['STRONG_EVIDENCE', 'MIXED_EVIDENCE', 'WEAK_EVIDENCE', 'PARTIAL_EVIDENCE']
             .includes(item.quality_status) ||
           !['RETEST_SUCCESSFUL', 'RETEST_FAILED', 'RETEST_EXPIRED', 'WAITING_RETEST',
             'RETEST_PENDING_CONFIRMATION', 'RETEST_UNRESOLVED', 'REJECTED',
           'UNCONFIRMED', 'PENDING'].includes(item.retest_status)))) {
      return blocked('DIRECTIONAL_BREAKOUT_FIELDS_INVALID', meta);
    }

    const candles = snapshot.candles_by_timeframe[meta.timeframe];
    const lastCloseTime = candles[candles.length - 1].close_time_ms;
    const step = TIMEFRAME_MS[meta.timeframe];
    const domains = {
      trend_structure: states.regime === 'VALID'
        ? trendStructureDomain(input.regime)
        : { state: 'UNAVAILABLE', direction: 'NEUTRAL', source: 'REGIME_TREND_AND_STRUCTURE' },
      impulse: states.impulse === 'VALID'
        ? impulseDomain(input.impulse)
        : { state: 'UNAVAILABLE', direction: 'NEUTRAL', source: 'MARKET_IMPULSE_EVENT' },
      breakout_retest: states.breakout_quality === 'VALID'
        ? breakoutDomain(input.breakout_quality, lastCloseTime, step, policy.breakout_max_age_bars)
        : { state: 'UNAVAILABLE', direction: 'NEUTRAL', source: 'BREAKOUT_RETEST' }
    };
    if (Object.values(domains).some(domain => domain.state === 'INVALID')) {
      return blocked('DIRECTIONAL_BREAKOUT_EVIDENCE_INVALID', meta);
    }

    const up = Object.values(domains).filter(domain => domain.direction === 'BULLISH').length;
    const down = Object.values(domains).filter(domain => domain.direction === 'BEARISH').length;
    const available = Object.values(domains).filter(domain => domain.state !== 'UNAVAILABLE').length;
    let bias = 'NO_CLEAR_EDGE';
    const majorityMode = policy.consensus_mode === 'MAJORITY_2_OF_3';
    if (available >= policy.min_supporting_domains && up >= policy.min_supporting_domains &&
        (majorityMode ? up > down : down === 0)) bias = 'UP';
    else if (available >= policy.min_supporting_domains && down >= policy.min_supporting_domains &&
        (majorityMode ? down > up : up === 0)) bias = 'DOWN';

    const partial = Object.values(states).some(state => state !== 'VALID') ||
      evidence.completeness !== 'COMPLETE';
    const reasons = [];
    if (bias === 'UP') reasons.push(majorityMode && down > 0
      ? 'TWO_DOMAINS_OUTVOTE_ONE_OPPOSING_DOMAIN_UP'
      : 'TWO_OR_MORE_EVIDENCE_DOMAINS_SUPPORT_UP');
    else if (bias === 'DOWN') reasons.push(majorityMode && up > 0
      ? 'TWO_DOMAINS_OUTVOTE_ONE_OPPOSING_DOMAIN_DOWN'
      : 'TWO_OR_MORE_EVIDENCE_DOMAINS_SUPPORT_DOWN');
    else reasons.push(up && down ? 'DIRECTIONAL_EVIDENCE_CONFLICT' : 'INSUFFICIENT_DIRECTIONAL_CONSENSUS');
    if (partial) reasons.push('SOME_ANALYTICAL_MODULES_UNAVAILABLE');

    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'VALID',
      completeness: partial ? 'PARTIAL' : 'COMPLETE',
      bias,
      evidence_domains: domains,
      diagnostics: {
        available_domains: available,
        supporting_up_domains: up,
        supporting_down_domains: down,
        minimum_supporting_domains: policy.min_supporting_domains,
        consensus_mode: policy.consensus_mode,
        breakout_max_age_bars: policy.breakout_max_age_bars
      },
      reasons,
      snapshot_id: meta.snapshot_id,
      symbol: meta.symbol,
      timeframe: meta.timeframe,
      analysis_as_of_ms: meta.analysis_as_of_ms,
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      probability: null,
      calibration_status: 'NOT_CALIBRATED',
      production_decision_changed: false
    });
  }

  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, analyze });
});
