'use strict';
const assert = require('assert');
const path = require('path');

const enginePath = path.join(__dirname, '..', 'src', 'analysis', 'technical-vision-engine.js');
require(enginePath);
const TechnicalVisionEngine = global.TechnicalVisionEngine || globalThis.TechnicalVisionEngine;
assert.ok(TechnicalVisionEngine, 'TechnicalVisionEngine global missing');

function baseMeta() {
  return {
    snapshot_id: 'snap-1',
    symbol: 'BTC/USDT',
    timeframe: '4h',
    analysis_as_of_ms: 1_700_000_000_000
  };
}
function validStructure(meta, state = 'UPTREND') {
  return {
    status: 'VALID',
    engine_version: '2.0.0-b2c',
    policy_version: 'p',
    admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id },
    snapshot_id: meta.snapshot_id,
    symbol: meta.symbol,
    timeframe: meta.timeframe,
    analysis_as_of_ms: meta.analysis_as_of_ms,
    structure_state: state,
    events: []
  };
}
function validRegime(meta, bias) {
  return {
    status: 'VALID', engine_version: '1', policy_version: 'p',
    admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id },
    snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
    analysis_as_of_ms: meta.analysis_as_of_ms,
    regime: bias === 'BULLISH' ? 'TREND_UP' : bias === 'BEARISH' ? 'TREND_DOWN' : 'RANGE',
    directional_bias: bias
  };
}
function validImpulse(meta, direction) {
  return {
    status: 'VALID', engine_version: '1', policy_version: 'p',
    admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id },
    snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
    analysis_as_of_ms: meta.analysis_as_of_ms,
    event: { classification: 'IMPULSE', direction }
  };
}
function validSetups(meta, direction) {
  return {
    status: 'VALID', engine_version: '1', policy_version: 'p',
    admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id },
    snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
    analysis_as_of_ms: meta.analysis_as_of_ms,
    setup_candidates: [{
      setup_id: 's1', setup_type: 'BREAKOUT_RETEST', direction, status: 'CONFIRMED',
      available_at_ms: meta.analysis_as_of_ms - 1000,
      invalidation_level: direction === 'LONG' ? 100 : 200
    }]
  };
}
function validShadow(meta, direction, state) {
  return {
    status: 'VALID', engine_version: '1', policy_version: 'p',
    admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id },
    snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
    analysis_as_of_ms: meta.analysis_as_of_ms,
    decisions: [{
      setup_id: 's1', direction, setup_status: 'CONFIRMED', shadow_state: state,
      invalidation_level: direction === 'LONG' ? 100 : 200, reason_codes: []
    }]
  };
}

function run() {
  let passed = 0;
  function test(name, fn) {
    fn();
    passed += 1;
    console.log('PASS', name);
  }

  test('blocks missing input', () => {
    const r = TechnicalVisionEngine.analyze(null);
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.vision_decision, 'WAIT');
  });

  test('blocks without structure', () => {
    const meta = baseMeta();
    const r = TechnicalVisionEngine.analyze({ ...meta });
    assert.strictEqual(r.status, 'BLOCKED');
  });

  test('WAIT when only structure present', () => {
    const meta = baseMeta();
    const r = TechnicalVisionEngine.analyze({ ...meta, structure: validStructure(meta) });
    assert.strictEqual(r.status, 'VALID');
    assert.strictEqual(r.vision_decision, 'WAIT');
    assert.strictEqual(r.decision_authority, 'RESEARCH_ONLY');
    assert.strictEqual(r.production_basic_decision_unchanged, true);
  });

  test('LONG when confluence present', () => {
    const meta = baseMeta();
    const r = TechnicalVisionEngine.analyze({
      ...meta,
      structure: validStructure(meta, 'UPTREND'),
      regime: validRegime(meta, 'BULLISH'),
      impulse: validImpulse(meta, 'BULLISH'),
      setups: validSetups(meta, 'LONG'),
      shadow_decision: validShadow(meta, 'LONG', 'ALIGNED')
    });
    assert.strictEqual(r.status, 'VALID');
    assert.strictEqual(r.vision_decision, 'LONG');
    assert.ok(r.invalidation && r.invalidation.level === 100);
    assert.ok(r.arguments_long.length >= 2);
  });

  test('WAIT on shadow conflict', () => {
    const meta = baseMeta();
    const r = TechnicalVisionEngine.analyze({
      ...meta,
      structure: validStructure(meta, 'UPTREND'),
      regime: validRegime(meta, 'BULLISH'),
      impulse: validImpulse(meta, 'BULLISH'),
      setups: validSetups(meta, 'LONG'),
      shadow_decision: validShadow(meta, 'LONG', 'CONFLICT')
    });
    assert.strictEqual(r.vision_decision, 'WAIT');
    assert.strictEqual(r.decision_reason, 'CONFLICTING_EVIDENCE');
  });

  test('scope mismatch blocked', () => {
    const meta = baseMeta();
    const st = validStructure(meta);
    st.symbol = 'ETH/USDT';
    const r = TechnicalVisionEngine.analyze({ ...meta, structure: st });
    assert.strictEqual(r.status, 'BLOCKED');
  });

  console.log('technical-vision-engine tests:', passed, '/', passed);
}

run();
