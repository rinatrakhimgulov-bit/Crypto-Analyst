'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const diagnosticsSource = require('../src/analysis/basic-analytics-diagnostics.js');
const { build, ENGINE_VERSION } = diagnosticsSource;
const html = fs.readFileSync(path.join(__dirname, '..', 'CryptoAnalyst_StageA_S6_updated.html'), 'utf8');
const embedded = html.slice(html.indexOf('(function attachBasicAnalyticsDiagnostics'), html.indexOf('const BasicAnalyticsEngine = {'));
const standalone = fs.readFileSync(path.join(__dirname, '..', 'src/analysis/basic-analytics-diagnostics.js'), 'utf8').trim();

function base(overrides = {}) {
  return {
    decision: 'WAIT',
    timeframe: '1h',
    candle_count: 300,
    last_closed_ts: 1700000000000,
    quality_gate: { blocked: false, status: 'VALID', reason_codes: [] },
    last_closed_price: 110,
    last_ema20: 108,
    previous_ema20: 107,
    last_ema50: 105,
    last_ema200: 100,
    last_atr: 2,
    volume_ratio: 1.2,
    volume_threshold: 1,
    volume_baseline_count: 20,
    nearest_resistance: 115,
    nearest_support: 104,
    ...overrides
  };
}

test('invalid diagnostic input also returns a deeply immutable result', () => {
  const result = build(null);
  assert.equal(result.status, 'BLOCKED');
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.reason_codes));
});

test('diagnostic helper version is explicit and deterministic', () => {
  assert.equal(ENGINE_VERSION, '1.0.0-basic-decision-diagnostics');
  assert.deepEqual(build(base()), build(base()));
});

test('legacy LONG conditions are reported without changing decision', () => {
  const result = build(base({ decision: 'LONG' }));
  assert.equal(result.decision, 'LONG');
  assert.equal(result.checks.long_trigger_satisfied, true);
  assert.equal(result.checks.short_trigger_satisfied, false);
  assert.equal(result.status, 'VALID');
});

test('legacy SHORT conditions are reported without changing decision', () => {
  const result = build(base({
    decision: 'SHORT',
    last_closed_price: 90,
    last_ema20: 92,
    previous_ema20: 93,
    last_ema50: 95
  }));
  assert.equal(result.decision, 'SHORT');
  assert.equal(result.checks.short_trigger_satisfied, true);
  assert.equal(result.checks.long_trigger_satisfied, false);
});

test('WAIT exposes failed long and short conditions', () => {
  const result = build(base({ volume_ratio: 0.6 }));
  assert.equal(result.decision, 'WAIT');
  assert.equal(result.primary_reason, 'LONG_TRIGGER_INCOMPLETE');
  assert.ok(result.reason_codes.includes('LONG_VOLUME_CONFIRMED_FAIL'));
  assert.ok(result.reason_codes.includes('SHORT_CLOSE_BELOW_EMA20_FAIL'));
});

test('quality gate failure is distinguished from analytical WAIT', () => {
  const result = build(base({
    quality_gate: { blocked: true, status: 'INVALID', reason_codes: ['SNAPSHOT_MISMATCH'] }
  }));
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.primary_reason, 'QUALITY_GATE_BLOCKED');
  assert.ok(result.reason_codes.includes('SNAPSHOT_MISMATCH'));
});

test('insufficient candles and missing indicators are explicit', () => {
  const shortHistory = build(base({ insufficient_candles: true, candle_count: 12 }));
  assert.equal(shortHistory.primary_reason, 'INSUFFICIENT_CLOSED_CANDLES');
  const missing = build(base({ last_ema50: null }));
  assert.equal(missing.primary_reason, 'REQUIRED_INDICATORS_UNAVAILABLE');
  assert.ok(missing.missing_inputs.includes('EMA50'));
});

test('EMA200, swing levels, regime and structure are explicitly not used by legacy direction', () => {
  const result = build(base());
  assert.equal(result.legacy_rule.ema200_used_for_direction, false);
  assert.equal(result.legacy_rule.swing_levels_used_as_entry_or_risk_gate, false);
  assert.equal(result.legacy_rule.regime_used_for_direction, false);
  assert.equal(result.legacy_rule.structure_used_for_direction, false);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.inputs));
  assert.ok(Object.isFrozen(result.reason_codes));
});

test('standalone source is embedded byte-for-byte in the production HTML', () => {
  const normalizedEmbedded = embedded.split('\n').map(line => line.replace(/^    /, '')).join('\n').trim();
  assert.equal(normalizedEmbedded, standalone);
  assert.ok(html.includes('decisionDiagnostics: window.BasicAnalyticsDiagnostics.build'));
});
