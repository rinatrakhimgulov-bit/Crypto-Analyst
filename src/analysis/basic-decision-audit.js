(function attachBasicDecisionAudit(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BasicDecisionAuditEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createBasicDecisionAuditEngine() {
  'use strict';

  const VERSION = '1.0.0-basic-decision-audit';
  const VOLUME_LOOKBACK = 20;
  const IGNORED_CONTEXT = Object.freeze([
    'EMA200 is calculated for display but is not part of the baseline decision rule',
    'B2 swing structure, BOS/CHoCH and confirmed support/resistance zones are not part of the baseline decision rule',
    'Market regime and impulse classifications are not part of the baseline decision rule',
    'B7 setup candidates and Shadow/Entry Readiness states are not part of the baseline decision rule'
  ]);

  function finite(value) { return Number.isFinite(value); }
  function unique(values) { return [...new Set(values.filter(Boolean))]; }

  function audit(input) {
    const dataset = input && input.dataset;
    const analysis = input && input.analysis;
    const threshold = input && finite(input.volume_threshold) ? input.volume_threshold : 1.0;
    const metrics = analysis && analysis.metrics ? analysis.metrics : {};
    const qualityGate = analysis && analysis.qualityGate ? analysis.qualityGate : {};
    const candles = dataset && Array.isArray(dataset.closedCandles) ? dataset.closedCandles : [];
    const ema20 = analysis && Array.isArray(analysis.ema20) ? analysis.ema20 : [];
    const actualDecision = analysis && ['LONG', 'SHORT', 'WAIT'].includes(analysis.decision)
      ? analysis.decision : 'WAIT';
    const reasonCodes = [];
    let expectedDecision = 'WAIT';
    let primaryReason = 'BASELINE_WAIT_UNCLASSIFIED';
    let conditions = {
      quality_gate_valid: false,
      indicators_ready: false,
      price_above_ema20: null,
      price_below_ema20: null,
      ema20_rising: null,
      ema20_falling: null,
      ema20_above_ema50: null,
      ema20_below_ema50: null,
      volume_confirmed: null,
      volume_baseline_count: finite(metrics.volBaselineCount) ? metrics.volBaselineCount : null,
      volume_baseline_complete: finite(metrics.volBaselineCount) ? metrics.volBaselineCount === VOLUME_LOOKBACK : null
    };

    if (qualityGate.blocked === true || qualityGate.status !== 'VALID') {
      reasonCodes.push(...(Array.isArray(qualityGate.reasonCodes) ? qualityGate.reasonCodes : []));
      reasonCodes.push('QUALITY_GATE_BLOCKED');
      primaryReason = 'QUALITY_GATE_BLOCKED';
    } else if (candles.length < 2 || !finite(metrics.lastClosedPrice)) {
      reasonCodes.push('INSUFFICIENT_CLOSED_CANDLES');
      primaryReason = 'INSUFFICIENT_CLOSED_CANDLES';
      conditions.quality_gate_valid = true;
    } else {
      conditions.quality_gate_valid = true;
      const lastIndex = candles.length - 1;
      const lastEma20 = metrics.lastEma20;
      const previousEma20 = ema20[lastIndex - 1];
      const lastEma50 = metrics.lastEma50;
      const lastAtr = metrics.lastAtr;
      const indicatorsReady = finite(lastEma20) && finite(previousEma20) &&
        finite(lastEma50) && finite(lastAtr);
      conditions.indicators_ready = indicatorsReady;

      if (!indicatorsReady) {
        const missing = [];
        if (!finite(lastEma20) || !finite(previousEma20)) missing.push('EMA20');
        if (!finite(lastEma50)) missing.push('EMA50');
        if (!finite(lastAtr)) missing.push('ATR14');
        reasonCodes.push('REQUIRED_INDICATORS_NOT_READY', ...missing.map(x => 'MISSING_' + x));
        primaryReason = 'REQUIRED_INDICATORS_NOT_READY';
      } else {
        const close = metrics.lastClosedPrice;
        const volumeRatio = metrics.volRatio;
        conditions.price_above_ema20 = close > lastEma20;
        conditions.price_below_ema20 = close < lastEma20;
        conditions.ema20_rising = lastEma20 > previousEma20;
        conditions.ema20_falling = lastEma20 < previousEma20;
        conditions.ema20_above_ema50 = lastEma20 > lastEma50;
        conditions.ema20_below_ema50 = lastEma20 < lastEma50;
        conditions.volume_confirmed = finite(volumeRatio) && volumeRatio >= threshold;

        const long = conditions.price_above_ema20 && conditions.ema20_rising &&
          conditions.ema20_above_ema50 && conditions.volume_confirmed;
        const short = conditions.price_below_ema20 && conditions.ema20_falling &&
          conditions.ema20_below_ema50 && conditions.volume_confirmed;

        if (long) {
          expectedDecision = 'LONG';
          primaryReason = 'BASELINE_LONG_CONDITIONS_MET';
          reasonCodes.push(primaryReason);
        } else if (short) {
          expectedDecision = 'SHORT';
          primaryReason = 'BASELINE_SHORT_CONDITIONS_MET';
          reasonCodes.push(primaryReason);
        } else {
          if (!conditions.price_above_ema20 && !conditions.price_below_ema20) reasonCodes.push('PRICE_AT_EMA20');
          else if (conditions.price_above_ema20 && !conditions.ema20_rising) reasonCodes.push('EMA20_NOT_RISING');
          else if (conditions.price_below_ema20 && !conditions.ema20_falling) reasonCodes.push('EMA20_NOT_FALLING');
          if (conditions.price_above_ema20 && !conditions.ema20_above_ema50) reasonCodes.push('EMA20_NOT_ABOVE_EMA50');
          if (conditions.price_below_ema20 && !conditions.ema20_below_ema50) reasonCodes.push('EMA20_NOT_BELOW_EMA50');
          if (!conditions.volume_confirmed) {
            reasonCodes.push(finite(volumeRatio) ? 'VOLUME_BELOW_CONFIRMATION_THRESHOLD' : 'VOLUME_RATIO_UNAVAILABLE');
          }
          if (!reasonCodes.length) reasonCodes.push('BASELINE_CONDITIONS_NOT_MET');
          primaryReason = reasonCodes[0];
        }
      }
    }

    const parity = expectedDecision === actualDecision;
    if (!parity) reasonCodes.push('BASELINE_DECISION_PARITY_MISMATCH');
    const snapshot = dataset && dataset.canonicalSnapshot;
    const qualityReport = dataset && dataset.qualityReport || {};
    const timeframe = dataset && ({ '60': '1h', '240': '4h', D: '1d' })[dataset.interval] || null;
    const lastIndex = candles.length - 1;
    const result = {
      engine_version: VERSION,
      authority: 'DIAGNOSTIC_ONLY',
      baseline_rule: 'EMA20_PRICE_POSITION_AND_SLOPE__EMA20_VS_EMA50__VOLUME_RATIO',
      volume_confirmation_threshold: threshold,
      volume_lookback_bars: VOLUME_LOOKBACK,
      snapshot_id: snapshot && snapshot.snapshot_id || null,
      symbol: dataset && dataset.symbol || snapshot && snapshot.canonical_symbol || null,
      timeframe,
      analysis_as_of_ms: snapshot && Number.isSafeInteger(snapshot.analysis_as_of_ms) ? snapshot.analysis_as_of_ms : null,
      data_quality_status: qualityGate.status || qualityReport.status || 'UNAVAILABLE',
      quality_gate_blocked: qualityGate.blocked === true,
      inputs: {
        last_closed_price: finite(metrics.lastClosedPrice) ? metrics.lastClosedPrice : null,
        ema20: finite(metrics.lastEma20) ? metrics.lastEma20 : null,
        previous_ema20: finite(ema20[lastIndex - 1]) ? ema20[lastIndex - 1] : null,
        ema50: finite(metrics.lastEma50) ? metrics.lastEma50 : null,
        ema200: finite(metrics.lastEma200) ? metrics.lastEma200 : null,
        atr14: finite(metrics.lastAtr) ? metrics.lastAtr : null,
        volume_ratio: finite(metrics.volRatio) ? metrics.volRatio : null,
        volume_baseline_count: finite(metrics.volBaselineCount) ? metrics.volBaselineCount : null,
        volume_confirmation_threshold: threshold,
        last_closed_candle_open_time_ms: Number.isSafeInteger(metrics.lastClosedTs) ? metrics.lastClosedTs : null
      },
      actual_decision: actualDecision,
      reconstructed_baseline_decision: expectedDecision,
      parity_status: parity ? 'MATCH' : 'MISMATCH',
      primary_reason_code: primaryReason,
      reason_codes: unique(reasonCodes),
      conditions,
      calculated_but_not_used: {
        ema200: finite(metrics.lastEma200),
        local_swing_levels: Boolean(analysis && analysis.levels &&
          (finite(analysis.levels.resistance) || finite(analysis.levels.support)))
      },
      ignored_context: IGNORED_CONTEXT.slice()
    };
    return Object.freeze(result);
  }

  return Object.freeze({ VERSION, audit });
});
