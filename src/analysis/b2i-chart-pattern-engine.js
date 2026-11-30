'use strict';

// B2-I: descriptive channel and geometric-formation detection.
// It consumes only already-admitted B2-H rays and closed candles. It never
// emits LONG/SHORT, probabilities, or trade instructions.
(function attachB2I(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.B2IChartPatternEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createB2IChartPatternEngine() {
  const ENGINE_VERSION = '1.0.0-b2i';
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const GEOMETRY_LINE_STATES = new Set(['ACTIVE', 'THIRD_TOUCH_CONFIRMED', 'BROKEN', 'BROKEN_AGAIN', 'RECLAIMED']);
  const LINE_TYPES = new Set(['RISING_SUPPORT', 'FALLING_SUPPORT', 'RISING_RESISTANCE', 'FALLING_RESISTANCE']);

  const freezeDeep = value => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    Object.keys(value).forEach(key => freezeDeep(value[key]));
    return value;
  };
  const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const stableId = (...parts) => 'B2I-' + parts.map(x => String(x).replace(/[^A-Za-z0-9._-]/g, '_')).join('-');

  function blocked(code, meta = {}) {
    return freezeDeep({
      engine_version: ENGINE_VERSION, status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code, ...meta }] },
      channels: [], formations: [], patterns: [], diagnostics: { candidate_pair_count: 0 }
    });
  }

  function linePrice(line, index) {
    return line.anchor_price_1 + line.slope_per_bar * (index - line.anchor_index_1);
  }

  function pairState(support, resistance, supportPrice, resistancePrice, candle, buffer) {
    const supportBroken = ['BROKEN', 'BROKEN_AGAIN'].includes(support.state);
    const resistanceBroken = ['BROKEN', 'BROKEN_AGAIN'].includes(resistance.state);
    if (supportBroken && resistanceBroken) return 'CLOSE_BREAK_BOTH';
    if (resistanceBroken) return 'CLOSE_BREAK_ABOVE';
    if (supportBroken) return 'CLOSE_BREAK_BELOW';
    if (support.state === 'RECLAIMED' || resistance.state === 'RECLAIMED') return 'RECLAIMED';
    if (candle.close > resistancePrice + buffer) return 'CLOSE_BREAK_ABOVE';
    if (candle.close < supportPrice - buffer) return 'CLOSE_BREAK_BELOW';
    if (candle.high > resistancePrice || candle.low < supportPrice) return 'WICK_TEST';
    return 'INSIDE';
  }

  function firstFullCandleAfter(candles, availableAtMs) {
    let low = 0, high = candles.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (candles[middle].open_time_ms >= availableAtMs) high = middle;
      else low = middle + 1;
    }
    return low;
  }

  function latestLineEvidenceAt(line) {
    const eventTimes = (line.events || []).map(event => event.available_at_ms)
      .filter(Number.isSafeInteger);
    return Math.max(line.available_at_ms, Number.isSafeInteger(line.last_event_available_at_ms)
      ? line.last_event_available_at_ms : 0, ...eventTimes);
  }

  function analyze(input) {
    const { policy, snapshot, quality_report: quality, b2h_result: b2h,
      analysis_as_of_ms: asOf, timeframe } = input || {};
    if (!isObject(policy)) return blocked('POLICY_MISSING');
    if (!isObject(snapshot) || !isObject(quality) || !isObject(b2h)) return blocked('INPUT_MISSING');
    if (!Number.isSafeInteger(asOf) || asOf <= 0) return blocked('INVALID_ANALYSIS_CUTOFF');
    if (!TIMEFRAME_MS[timeframe]) return blocked('UNSUPPORTED_TIMEFRAME', { timeframe });
    if (snapshot.timeframe && snapshot.timeframe !== timeframe) return blocked('SNAPSHOT_TIMEFRAME_MISMATCH');
    if (snapshot.analysis_as_of_ms !== asOf) return blocked('SNAPSHOT_CUTOFF_MISMATCH');
    if (!snapshot.snapshot_id || quality.snapshot_id !== snapshot.snapshot_id) return blocked('QUALITY_SNAPSHOT_MISMATCH');
    if (quality.status !== 'VALID' && quality.admission_status !== 'VALID') return blocked('B1_QUALITY_NOT_VALID');
    if (!policy.version || !policy.b1_quality_policy_version || policy.b1_quality_policy_version !== quality.policy_version) {
      return blocked('B1_POLICY_VERSION_MISMATCH');
    }
    if (b2h.status !== 'VALID' || !b2h.admission || b2h.admission.status !== 'ADMITTED') return blocked('B2H_NOT_ADMITTED');
    if (b2h.snapshot_id !== snapshot.snapshot_id || b2h.admission.snapshot_id !== snapshot.snapshot_id ||
        b2h.analysis_as_of_ms !== asOf || b2h.timeframe !== timeframe) {
      return blocked('B2H_SNAPSHOT_CUTOFF_MISMATCH');
    }
    if (policy.b2h_engine_version !== b2h.engine_version || policy.b2h_policy_version !== b2h.policy_version) {
      return blocked('B2H_VERSION_MISMATCH');
    }
    if (!Number.isSafeInteger(policy.finality_safety_lag_ms) || policy.finality_safety_lag_ms < 0) {
      return blocked('INVALID_FINALITY_LAG');
    }
    const numericPolicy = [
      'parallel_slope_tolerance_atr_per_bar', 'flat_slope_threshold_atr_per_bar',
      'min_channel_width_atr', 'max_channel_width_atr', 'max_channel_width_drift_ratio',
      'max_formation_width_ratio', 'break_buffer_atr'
    ];
    if (numericPolicy.some(key => !finite(policy[key]) || policy[key] < 0)) return blocked('INVALID_GEOMETRY_POLICY');
    if (policy.min_channel_width_atr <= 0 || policy.max_formation_width_ratio <= 0 ||
        policy.max_formation_width_ratio >= 1 || policy.max_channel_width_atr <= policy.min_channel_width_atr ||
        !Number.isSafeInteger(policy.min_common_observation_bars) || policy.min_common_observation_bars < 1 ||
        !Number.isSafeInteger(policy.min_apex_bars) || policy.min_apex_bars < 1 ||
        !Number.isSafeInteger(policy.max_apex_bars) || policy.max_apex_bars <= policy.min_apex_bars) {
      return blocked('INVALID_GEOMETRY_BOUNDS');
    }

    const candlesByTf = snapshot.candles_by_timeframe;
    const candles = candlesByTf && candlesByTf[timeframe];
    if (!Array.isArray(candles) || candles.length < 20) return blocked('INSUFFICIENT_CANDLES');
    let previousOpen = -Infinity;
    for (const candle of candles) {
      if (!isObject(candle) || !Number.isSafeInteger(candle.open_time_ms) ||
          !Number.isSafeInteger(candle.close_time_ms) || candle.close_time_ms <= candle.open_time_ms ||
          ![candle.open, candle.high, candle.low, candle.close].every(finite) ||
          candle.high < Math.max(candle.open, candle.close) ||
          candle.low > Math.min(candle.open, candle.close) ||
          candle.high < candle.low) return blocked('INVALID_CANDLE');
      if (candle.open_time_ms <= previousOpen) return blocked('CANDLE_ORDER_INVALID');
      previousOpen = candle.open_time_ms;
      if (candle.close_time_ms + policy.finality_safety_lag_ms > asOf) {
        return blocked('FUTURE_OR_UNFINALIZED_CANDLE', { open_time_ms: candle.open_time_ms });
      }
    }
    if (!Array.isArray(b2h.lines)) return blocked('B2H_LINES_MISSING');
    for (const line of b2h.lines) {
      if (!isObject(line)) return blocked('B2H_LINE_INVALID');
      if (!LINE_TYPES.has(line.type)) return blocked('B2H_LINE_TYPE_UNSUPPORTED', { line_id: line.line_id || null });
      if (!Number.isSafeInteger(line.available_at_ms) || line.available_at_ms > asOf) {
        return blocked('B2H_LINE_FUTURE_AVAILABILITY', { line_id: line.line_id || null });
      }
      if (line.input_snapshot_id !== snapshot.snapshot_id || line.timeframe !== timeframe ||
          line.symbol !== snapshot.canonical_symbol) return blocked('B2H_LINE_PROVENANCE_MISMATCH', { line_id: line.line_id || null });
      if (!Number.isSafeInteger(line.anchor_index_1) || !Number.isSafeInteger(line.anchor_index_2) ||
          line.anchor_index_1 < 0 || line.anchor_index_2 <= line.anchor_index_1 ||
          line.anchor_index_2 >= candles.length || !finite(line.anchor_price_1) ||
          !finite(line.slope_per_bar) || !finite(line.atr_at_second_anchor) || line.atr_at_second_anchor <= 0) {
        return blocked('B2H_LINE_GEOMETRY_INVALID', { line_id: line.line_id || null });
      }
      const risingType = line.type.startsWith('RISING_');
      if ((risingType && line.slope_per_bar <= 0) || (!risingType && line.slope_per_bar >= 0)) {
        return blocked('B2H_LINE_ORIENTATION_MISMATCH', { line_id: line.line_id || null, type: line.type });
      }
      const anchorFinality = Math.max(
        candles[line.anchor_index_1].close_time_ms + policy.finality_safety_lag_ms,
        candles[line.anchor_index_2].close_time_ms + policy.finality_safety_lag_ms
      );
      if (line.available_at_ms < anchorFinality) {
        return blocked('B2H_LINE_AVAILABILITY_BEFORE_ANCHOR_FINALITY', { line_id: line.line_id || null });
      }
      if (line.events != null && !Array.isArray(line.events)) {
        return blocked('B2H_LINE_EVENTS_INVALID', { line_id: line.line_id || null });
      }
      for (const event of line.events || []) {
        if (!isObject(event) || !Number.isSafeInteger(event.available_at_ms) || event.available_at_ms > asOf) {
          return blocked('B2H_LINE_EVENT_FUTURE_OR_INVALID_AVAILABILITY', { line_id: line.line_id || null });
        }
      }
      if (line.last_event_available_at_ms != null &&
          (!Number.isSafeInteger(line.last_event_available_at_ms) || line.last_event_available_at_ms > asOf)) {
        return blocked('B2H_LINE_LAST_EVENT_FUTURE_AVAILABILITY', { line_id: line.line_id || null });
      }
    }

    const currentIndex = candles.length - 1;
    const currentCandle = candles[currentIndex];
    const geometryLines = b2h.lines.filter(line => isObject(line) && GEOMETRY_LINE_STATES.has(line.state) &&
      LINE_TYPES.has(line.type) && line.selection_status !== 'NOT_SELECTED');
    const supports = geometryLines.filter(line => line.type.endsWith('_SUPPORT'));
    const resistances = geometryLines.filter(line => line.type.endsWith('_RESISTANCE'));
    const channels = [], formations = [], rejected = {};
    let candidatePairCount = 0;
    const reject = code => { rejected[code] = (rejected[code] || 0) + 1; };

    for (const support of supports) {
      for (const resistance of resistances) {
        candidatePairCount++;
        const pairAvailableAt = Math.max(support.available_at_ms, resistance.available_at_ms);
        const firstFullyObservableIndex = firstFullCandleAfter(candles, pairAvailableAt);
        const commonStart = Math.max(support.anchor_index_2, resistance.anchor_index_2, firstFullyObservableIndex);
        const commonObservationBars = Math.max(0, currentIndex - commonStart);
        if (commonStart >= currentIndex || commonObservationBars < policy.min_common_observation_bars) {
          reject('INSUFFICIENT_COMMON_HISTORY'); continue;
        }
        const supportStart = linePrice(support, commonStart);
        const resistanceStart = linePrice(resistance, commonStart);
        const supportNow = linePrice(support, currentIndex);
        const resistanceNow = linePrice(resistance, currentIndex);
        const widthStart = resistanceStart - supportStart;
        const widthNow = resistanceNow - supportNow;
        if (!(widthStart > 0) || !(widthNow > 0)) { reject('LINES_CROSS_OR_INVERTED'); continue; }

        const atrScale = (support.atr_at_second_anchor + resistance.atr_at_second_anchor) / 2;
        if (!(atrScale > 0)) { reject('INVALID_ATR_SCALE'); continue; }
        const supportSlope = support.slope_per_bar / atrScale;
        const resistanceSlope = resistance.slope_per_bar / atrScale;
        const slopeDelta = Math.abs(supportSlope - resistanceSlope);
        const widthStartAtr = widthStart / atrScale;
        const widthNowAtr = widthNow / atrScale;
        const widthRatio = widthNow / widthStart;
        const averageSlope = (supportSlope + resistanceSlope) / 2;
        const state = pairState(support, resistance, supportNow, resistanceNow, currentCandle, atrScale * policy.break_buffer_atr);
        const common = {
          support_line_id: support.line_id, resistance_line_id: resistance.line_id,
          support_line_type: support.type, resistance_line_type: resistance.type,
          support_line_state: support.state, resistance_line_state: resistance.state,
          support_line_last_event_available_at_ms: latestLineEvidenceAt(support),
          resistance_line_last_event_available_at_ms: latestLineEvidenceAt(resistance),
          support_slope_atr_per_bar: supportSlope, resistance_slope_atr_per_bar: resistanceSlope,
          slope_delta_atr_per_bar: slopeDelta, width_atr: widthNowAtr,
          width_at_common_start_atr: widthStartAtr, width_ratio: widthRatio,
          common_observation_start_index: commonStart, common_observation_bars: commonObservationBars,
          current_state: state, current_close: currentCandle.close,
          support_price_at_cutoff: supportNow, resistance_price_at_cutoff: resistanceNow,
          evidence_available_at_ms: Math.max(latestLineEvidenceAt(support), latestLineEvidenceAt(resistance)),
          visible_at_ms: asOf, input_snapshot_id: snapshot.snapshot_id,
          symbol: snapshot.canonical_symbol, timeframe, engine_version: ENGINE_VERSION,
          policy_version: policy.version
        };

        if (slopeDelta <= policy.parallel_slope_tolerance_atr_per_bar &&
            widthNowAtr >= policy.min_channel_width_atr && widthNowAtr <= policy.max_channel_width_atr &&
            Math.abs(widthRatio - 1) <= policy.max_channel_width_drift_ratio) {
          const channelType = Math.abs(averageSlope) <= policy.flat_slope_threshold_atr_per_bar
            ? 'RANGE_CHANNEL' : averageSlope > 0 ? 'RISING_CHANNEL' : 'FALLING_CHANNEL';
          channels.push({
            pattern_id: stableId(snapshot.canonical_symbol, timeframe, policy.version, channelType, support.line_id, resistance.line_id),
            pattern_type: channelType, classification: 'CHANNEL', ...common
          });
          continue;
        }

        const denominator = support.slope_per_bar - resistance.slope_per_bar;
        const supportIntercept = support.anchor_price_1 - support.slope_per_bar * support.anchor_index_1;
        const resistanceIntercept = resistance.anchor_price_1 - resistance.slope_per_bar * resistance.anchor_index_1;
        const apexIndex = Math.abs(denominator) > 1e-12
          ? (resistanceIntercept - supportIntercept) / denominator : null;
        if (widthRatio > policy.max_formation_width_ratio || !finite(apexIndex) ||
            apexIndex < currentIndex + policy.min_apex_bars || apexIndex > currentIndex + policy.max_apex_bars) {
          reject('NOT_CONVERGING_WITHIN_APEX_WINDOW'); continue;
        }

        let formationType = null;
        const flat = policy.flat_slope_threshold_atr_per_bar;
        if (supportSlope > flat && resistanceSlope < -flat) formationType = 'SYMMETRICAL_TRIANGLE';
        else if (Math.abs(supportSlope) <= flat && resistanceSlope < -flat) formationType = 'DESCENDING_TRIANGLE';
        else if (supportSlope > flat && Math.abs(resistanceSlope) <= flat) formationType = 'ASCENDING_TRIANGLE';
        else if (supportSlope > flat && resistanceSlope > flat &&
                 supportSlope > resistanceSlope + policy.parallel_slope_tolerance_atr_per_bar) formationType = 'RISING_WEDGE';
        else if (supportSlope < -flat && resistanceSlope < -flat &&
                 supportSlope > resistanceSlope + policy.parallel_slope_tolerance_atr_per_bar) formationType = 'FALLING_WEDGE';
        if (!formationType) { reject('CONVERGENCE_GEOMETRY_UNCLASSIFIED'); continue; }
        formations.push({
          pattern_id: stableId(snapshot.canonical_symbol, timeframe, policy.version, formationType, support.line_id, resistance.line_id),
          pattern_type: formationType, classification: 'CONVERGING_FORMATION',
          projected_apex_index: apexIndex, bars_to_projected_apex: apexIndex - currentIndex,
          ...common
        });
      }
    }

    channels.sort((a,b)=>a.pattern_id.localeCompare(b.pattern_id));
    formations.sort((a,b)=>a.pattern_id.localeCompare(b.pattern_id));
    const patterns = channels.concat(formations);
    return freezeDeep({
      engine_version: ENGINE_VERSION, policy_version: policy.version, status: 'VALID',
      admission: { status: 'ADMITTED', snapshot_id: snapshot.snapshot_id,
        b2h_engine_version: b2h.engine_version, b2h_policy_version: b2h.policy_version,
        quality_report: { snapshot_id: quality.snapshot_id, validator_version: quality.validator_version,
          policy_version: quality.policy_version, checked_at_ms: quality.checked_at_ms } },
      snapshot_id: snapshot.snapshot_id, symbol: snapshot.canonical_symbol, timeframe,
      analysis_as_of_ms: asOf, channels, formations, patterns,
      diagnostics: { geometry_line_count: geometryLines.length, support_line_count: supports.length,
        resistance_line_count: resistances.length, candidate_pair_count: candidatePairCount,
        channel_count: channels.length, formation_count: formations.length, rejected_pairs: rejected }
    });
  }

  return Object.freeze({ ENGINE_VERSION, TIMEFRAME_MS, analyze, linePrice });
});
