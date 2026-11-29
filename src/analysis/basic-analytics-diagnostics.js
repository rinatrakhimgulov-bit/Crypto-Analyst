(function attachBasicAnalyticsDiagnostics(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BasicAnalyticsDiagnostics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createBasicAnalyticsDiagnostics() {
  'use strict';

  const ENGINE_VERSION = '1.0.0-basic-decision-diagnostics';

  function finite(value) {
    return Number.isFinite(value);
  }

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }

  function state(value) {
    return value === true ? 'PASS' : value === false ? 'FAIL' : 'UNAVAILABLE';
  }

  function build(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return Object.freeze({
        engine_version: ENGINE_VERSION,
        status: 'BLOCKED',
        decision: 'WAIT',
        primary_reason: 'DIAGNOSTIC_INPUT_INVALID',
        reason_codes: ['DIAGNOSTIC_INPUT_INVALID']
      });
    }

    const quality = input.quality_gate || {};
    const threshold = finite(input.volume_threshold) ? input.volume_threshold : null;
    const checksAvailable = finite(input.last_ema20) &&
      finite(input.previous_ema20) && finite(input.last_ema50) &&
      finite(input.last_atr);

    const closeAbove20 = finite(input.last_closed_price) && finite(input.last_ema20)
      ? input.last_closed_price > input.last_ema20 : null;
    const closeBelow20 = finite(input.last_closed_price) && finite(input.last_ema20)
      ? input.last_closed_price < input.last_ema20 : null;
    const ema20Rising = finite(input.last_ema20) && finite(input.previous_ema20)
      ? input.last_ema20 > input.previous_ema20 : null;
    const ema20Falling = finite(input.last_ema20) && finite(input.previous_ema20)
      ? input.last_ema20 < input.previous_ema20 : null;
    const ema20Above50 = finite(input.last_ema20) && finite(input.last_ema50)
      ? input.last_ema20 > input.last_ema50 : null;
    const ema20Below50 = finite(input.last_ema20) && finite(input.last_ema50)
      ? input.last_ema20 < input.last_ema50 : null;
    const volumeConfirmed = finite(input.volume_ratio) && threshold !== null
      ? input.volume_ratio >= threshold : null;

    const longChecks = {
      close_above_ema20: closeAbove20,
      ema20_rising: ema20Rising,
      ema20_above_ema50: ema20Above50,
      volume_confirmed: volumeConfirmed
    };
    const shortChecks = {
      close_below_ema20: closeBelow20,
      ema20_falling: ema20Falling,
      ema20_below_ema50: ema20Below50,
      volume_confirmed: volumeConfirmed
    };
    const longReady = Object.values(longChecks).every(value => value === true);
    const shortReady = Object.values(shortChecks).every(value => value === true);

    const missingInputs = [];
    if (!finite(input.last_closed_price)) missingInputs.push('LAST_CLOSED_PRICE');
    if (!finite(input.last_ema20)) missingInputs.push('EMA20');
    if (!finite(input.previous_ema20)) missingInputs.push('PREVIOUS_EMA20');
    if (!finite(input.last_ema50)) missingInputs.push('EMA50');
    if (!finite(input.last_atr)) missingInputs.push('ATR14');
    if (!finite(input.volume_ratio)) missingInputs.push('VOLUME_RATIO');
    if (threshold === null) missingInputs.push('VOLUME_THRESHOLD');

    const reasonCodes = [];
    let primaryReason = null;
    let status = 'VALID';

    if (quality.blocked === true || quality.status === 'INVALID' || quality.status === 'BLOCKED') {
      status = 'BLOCKED';
      primaryReason = 'QUALITY_GATE_BLOCKED';
      reasonCodes.push(primaryReason);
      for (const code of Array.isArray(quality.reason_codes) ? quality.reason_codes : []) {
        if (typeof code === 'string' && code) reasonCodes.push(code);
      }
    } else if (input.insufficient_candles === true) {
      status = 'INCOMPLETE';
      primaryReason = 'INSUFFICIENT_CLOSED_CANDLES';
      reasonCodes.push(primaryReason);
    } else if (!checksAvailable) {
      status = 'INCOMPLETE';
      primaryReason = 'REQUIRED_INDICATORS_UNAVAILABLE';
      reasonCodes.push(primaryReason);
    } else if (input.decision === 'WAIT') {
      if (!finite(input.volume_ratio)) {
        primaryReason = 'VOLUME_RATIO_UNAVAILABLE';
      } else if (closeAbove20 === true) {
        primaryReason = 'LONG_TRIGGER_INCOMPLETE';
      } else if (closeBelow20 === true) {
        primaryReason = 'SHORT_TRIGGER_INCOMPLETE';
      } else {
        primaryReason = 'NO_CLEAR_EMA20_SIDE';
      }
      reasonCodes.push(primaryReason);
      for (const [key, value] of Object.entries(longChecks)) {
        if (value === false) reasonCodes.push('LONG_' + key.toUpperCase() + '_FAIL');
        else if (value === null) reasonCodes.push('LONG_' + key.toUpperCase() + '_UNAVAILABLE');
      }
      for (const [key, value] of Object.entries(shortChecks)) {
        if (value === false) reasonCodes.push('SHORT_' + key.toUpperCase() + '_FAIL');
        else if (value === null) reasonCodes.push('SHORT_' + key.toUpperCase() + '_UNAVAILABLE');
      }
    } else if (input.decision === 'LONG' && !longReady) {
      status = 'MISMATCH';
      primaryReason = 'LEGACY_LONG_DECISION_DIAGNOSTIC_MISMATCH';
      reasonCodes.push(primaryReason);
    } else if (input.decision === 'SHORT' && !shortReady) {
      status = 'MISMATCH';
      primaryReason = 'LEGACY_SHORT_DECISION_DIAGNOSTIC_MISMATCH';
      reasonCodes.push(primaryReason);
    }

    const result = {
      engine_version: ENGINE_VERSION,
      status,
      decision: ['LONG', 'SHORT', 'WAIT'].includes(input.decision) ? input.decision : 'WAIT',
      primary_reason: primaryReason,
      reason_codes: [...new Set(reasonCodes)],
      scope: {
        timeframe: input.timeframe || null,
        last_closed_ts: finite(input.last_closed_ts) ? input.last_closed_ts : null,
        closed_candle_count: Number.isSafeInteger(input.candle_count) ? input.candle_count : null
      },
      quality_gate: {
        blocked: quality.blocked === true,
        status: quality.status || 'UNAVAILABLE',
        reason_codes: Array.isArray(quality.reason_codes) ? quality.reason_codes.slice() : []
      },
      inputs: {
        last_closed_price: finite(input.last_closed_price) ? input.last_closed_price : null,
        ema20: finite(input.last_ema20) ? input.last_ema20 : null,
        previous_ema20: finite(input.previous_ema20) ? input.previous_ema20 : null,
        ema50: finite(input.last_ema50) ? input.last_ema50 : null,
        ema200: finite(input.last_ema200) ? input.last_ema200 : null,
        atr14: finite(input.last_atr) ? input.last_atr : null,
        volume_ratio: finite(input.volume_ratio) ? input.volume_ratio : null,
        volume_threshold: threshold,
        volume_baseline_count: Number.isSafeInteger(input.volume_baseline_count) ? input.volume_baseline_count : null,
        nearest_resistance: finite(input.nearest_resistance) ? input.nearest_resistance : null,
        nearest_support: finite(input.nearest_support) ? input.nearest_support : null
      },
      checks: {
        long: Object.fromEntries(Object.entries(longChecks).map(([key, value]) => [key, state(value)])),
        short: Object.fromEntries(Object.entries(shortChecks).map(([key, value]) => [key, state(value)])),
        long_trigger_satisfied: longReady,
        short_trigger_satisfied: shortReady
      },
      missing_inputs: missingInputs,
      legacy_rule: {
        ema200_used_for_direction: false,
        swing_levels_used_as_entry_or_risk_gate: false,
        regime_used_for_direction: false,
        structure_used_for_direction: false,
        fixed_volume_threshold: threshold
      },
      limitations: [
        'This object explains the existing EMA20/EMA50/volume rule; it does not estimate market direction independently.',
        'EMA200, swing levels, regime and market structure are observational only in the legacy decision path.',
        'PASS/FAIL describes rule conditions, not probability, expected return or trade quality.'
      ]
    };

    return freezeDeep(result);
  }

  return Object.freeze({ ENGINE_VERSION, build });
});
