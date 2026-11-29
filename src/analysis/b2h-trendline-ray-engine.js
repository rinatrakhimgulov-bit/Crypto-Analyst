'use strict';

(function attachB2HTrendlineRayEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.B2HTrendlineRayEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createB2HTrendlineRayEngine() {
  'use strict';

  const ENGINE_VERSION = '1.0.0-b2h';
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });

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
      policy_version: meta.policyVersion || null,
      status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code }] },
      snapshot_id: meta.snapshotId || null,
      symbol: meta.symbol || null,
      timeframe: meta.timeframe || null,
      analysis_as_of_ms: meta.analysisAsOfMs ?? null,
      trendlines: [],
      diagnostics: { trendline_count: 0, third_touch_confirmed_count: 0, broken_count: 0 }
    });
  }
  function validatePolicy(policy) {
    if (!isObject(policy)) return 'POLICY_MISSING';
    if (typeof policy.version !== 'string' || !policy.version.trim()) return 'POLICY_VERSION_INVALID';
    for (const key of ['b1_contract_version', 'b1_validator_version', 'b1_quality_policy_version',
      'b2a_engine_version', 'b2a_policy_version', 'b2b_engine_version', 'b2b_policy_version']) {
      if (typeof policy[key] !== 'string' || !policy[key].trim()) return 'POLICY_' + key.toUpperCase() + '_MISSING';
    }
    if (!Number.isSafeInteger(policy.finality_safety_lag_ms) || policy.finality_safety_lag_ms < 0) return 'FINALITY_LAG_INVALID';
    if (!Number.isFinite(policy.line_tolerance_pct) || policy.line_tolerance_pct < 0 || policy.line_tolerance_pct > 0.02) return 'LINE_TOLERANCE_INVALID';
    if (!Number.isSafeInteger(policy.min_anchor_separation_bars) || policy.min_anchor_separation_bars < 2 || policy.min_anchor_separation_bars > 100) return 'ANCHOR_SEPARATION_INVALID';
    if (!Number.isSafeInteger(policy.max_lines) || policy.max_lines < 1 || policy.max_lines > 4) return 'MAX_LINES_INVALID';
    return null;
  }
  function analyze(input) {
    if (!isObject(input)) return blocked('INPUT_INVALID');
    const { policy, snapshot, quality_report: quality, timeframe, analysis_as_of_ms: asOf,
      b2a_result: b2a, b2b_result: b2b } = input;
    const policyError = validatePolicy(policy);
    if (policyError) return blocked(policyError, { policyVersion: policy && policy.version });
    const meta = {
      policyVersion: policy.version,
      snapshotId: snapshot && snapshot.snapshot_id,
      symbol: snapshot && snapshot.canonical_symbol,
      timeframe,
      analysisAsOfMs: asOf
    };
    if (!isObject(snapshot) || !isObject(quality) || !isObject(b2a) || !isObject(b2b)) return blocked('REQUIRED_INPUT_MISSING', meta);
    if (!Number.isSafeInteger(asOf) || asOf !== snapshot.analysis_as_of_ms) return blocked('ANALYSIS_CUTOFF_MISMATCH', meta);
    if (!TIMEFRAME_MS[timeframe]) return blocked('TIMEFRAME_INVALID', meta);
    if (snapshot.contract_version !== policy.b1_contract_version) return blocked('B1_CONTRACT_VERSION_MISMATCH', meta);
    if (quality.status !== 'VALID') return blocked('B1_NOT_VALID', meta);
    if (quality.snapshot_id !== snapshot.snapshot_id || quality.symbol !== snapshot.canonical_symbol ||
        quality.timeframe !== timeframe || quality.analysis_as_of_ms !== asOf) return blocked('B1_SCOPE_MISMATCH', meta);
    if (quality.validator_version !== policy.b1_validator_version ||
        quality.policy_version !== policy.b1_quality_policy_version) return blocked('B1_POLICY_MISMATCH', meta);
    if (b2a.status !== 'VALID' || b2b.status !== 'VALID') return blocked('B2_SWING_INPUT_NOT_VALID', meta);
    if (b2a.engine_version !== policy.b2a_engine_version || b2a.policy_version !== policy.b2a_policy_version ||
        b2b.engine_version !== policy.b2b_engine_version || b2b.policy_version !== policy.b2b_policy_version) return blocked('B2_SWING_POLICY_MISMATCH', meta);
    for (const result of [b2a, b2b]) {
      if (result.snapshot_id !== snapshot.snapshot_id || result.symbol !== snapshot.canonical_symbol ||
          result.timeframe !== timeframe || result.analysis_as_of_ms !== asOf) return blocked('B2_SWING_SCOPE_MISMATCH', meta);
    }
    if (!Array.isArray(b2b.sequence) || !Array.isArray(b2a.pivots)) return blocked('SWING_PIVOTS_MISSING', meta);
    const candles = snapshot.candles_by_timeframe && snapshot.candles_by_timeframe[timeframe];
    if (!Array.isArray(candles)) return blocked('CLOSED_CANDLES_MISSING', meta);

    const step = TIMEFRAME_MS[timeframe];
    const availablePivots = b2b.sequence.filter(p => isObject(p) &&
      (p.type === 'SWING_HIGH' || p.type === 'SWING_LOW') &&
      Number.isFinite(p.price) && p.price > 0 &&
      Number.isSafeInteger(p.source_time_ms) && Number.isSafeInteger(p.available_at_ms) &&
      p.available_at_ms <= asOf
    ).sort((a, b) => a.source_time_ms - b.source_time_ms || a.available_at_ms - b.available_at_ms);
    const closedCandles = candles.filter(c => isObject(c) &&
      Number.isSafeInteger(c.open_time_ms) && Number.isSafeInteger(c.close_time_ms) &&
      c.close_time_ms + policy.finality_safety_lag_ms <= asOf &&
      Number.isFinite(c.close) && c.close > 0
    ).sort((a, b) => a.open_time_ms - b.open_time_ms);

    function buildLine(type, expectedSlope) {
      const pivots = availablePivots.filter(p => p.type === type);
      let provisional = null;
      let broken = null;
      for (let i = pivots.length - 1; i >= 1; i--) {
        const first = pivots[i - 1];
        const second = pivots[i];
        const deltaBars = (second.source_time_ms - first.source_time_ms) / step;
        if (deltaBars < policy.min_anchor_separation_bars) continue;
        const deltaPrice = second.price - first.price;
        if (expectedSlope === 'UP' ? deltaPrice <= 0 : deltaPrice >= 0) continue;
        const slope = deltaPrice / (second.source_time_ms - first.source_time_ms);
        const intercept = first.price - slope * first.source_time_ms;
        const priceAt = time => slope * time + intercept;
        const tolerance = Math.max(first.price, second.price) * policy.line_tolerance_pct;
        let brokenAt = null;
        for (const candle of closedCandles) {
          const availableAt = candle.close_time_ms + policy.finality_safety_lag_ms;
          if (availableAt < second.available_at_ms || availableAt > asOf) continue;
          const linePrice = priceAt(candle.close_time_ms);
          if ((expectedSlope === 'UP' && candle.close < linePrice - tolerance) ||
              (expectedSlope === 'DOWN' && candle.close > linePrice + tolerance)) {
            brokenAt = availableAt;
            break;
          }
        }
        const laterPivots = pivots.slice(i + 1).filter(p => p.available_at_ms >= second.available_at_ms);
        const thirdTouch = laterPivots.find(p => Math.abs(p.price - priceAt(p.source_time_ms)) <=
          Math.max(p.price, priceAt(p.source_time_ms)) * policy.line_tolerance_pct);
        const candidate = {
          id: 'b2h-' + (expectedSlope === 'UP' ? 'support-' : 'resistance-') + first.pivot_id + '-' + second.pivot_id,
          line_type: expectedSlope === 'UP' ? 'RISING_SUPPORT_RAY' : 'FALLING_RESISTANCE_RAY',
          direction: expectedSlope === 'UP' ? 'BULLISH' : 'BEARISH',
          status: brokenAt === null ? (thirdTouch ? 'THIRD_TOUCH_CONFIRMED' : 'PROVISIONAL') : 'BROKEN',
          anchor_points: [
            { pivot_id: first.pivot_id, time_ms: first.source_time_ms, price: first.price, available_at_ms: first.available_at_ms },
            { pivot_id: second.pivot_id, time_ms: second.source_time_ms, price: second.price, available_at_ms: second.available_at_ms }
          ],
          slope_price_per_ms: slope,
          projected_price_at_as_of: priceAt(asOf),
          visible_from_ms: Math.max(first.available_at_ms, second.available_at_ms),
          third_touch: thirdTouch ? { pivot_id: thirdTouch.pivot_id, time_ms: thirdTouch.source_time_ms, price: thirdTouch.price, available_at_ms: thirdTouch.available_at_ms } : null,
          broken_at_ms: brokenAt,
          tolerance_price: tolerance,
          method: 'TWO_CONFIRMED_SWING_ANCHORS_WITH_CAUSAL_THIRD_TOUCH'
        };
        if (brokenAt === null && thirdTouch) return candidate;
        if (brokenAt === null && provisional === null) provisional = candidate;
        if (brokenAt !== null && broken === null) broken = candidate;
      }
      return provisional || broken;
    }

    const candidates = [
      buildLine('SWING_LOW', 'UP'),
      buildLine('SWING_HIGH', 'DOWN')
    ].filter(Boolean).sort((a, b) => b.visible_from_ms - a.visible_from_ms).slice(0, policy.max_lines);
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: policy.version,
      status: 'VALID',
      admission: { status: 'ADMITTED', snapshot_id: snapshot.snapshot_id, quality_report: {
        snapshot_id: quality.snapshot_id, validator_version: quality.validator_version,
        policy_version: quality.policy_version, checked_at_ms: quality.checked_at_ms
      }},
      snapshot_id: snapshot.snapshot_id,
      symbol: snapshot.canonical_symbol,
      timeframe,
      analysis_as_of_ms: asOf,
      trendlines: candidates,
      diagnostics: {
        confirmed_pivot_count: availablePivots.length,
        closed_candle_count: closedCandles.length,
        trendline_count: candidates.length,
        third_touch_confirmed_count: candidates.filter(x => x.status === 'THIRD_TOUCH_CONFIRMED').length,
        broken_count: candidates.filter(x => x.status === 'BROKEN').length
      }
    });
  }
  return Object.freeze({ ENGINE_VERSION, analyze });
});
