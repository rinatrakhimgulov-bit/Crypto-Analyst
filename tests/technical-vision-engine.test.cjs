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
function validPatterns(meta) {
  return {
    status: 'VALID', engine_version: '1.0.0-b2i', policy_version: 'b2i-geometric-patterns-v1',
    admission: { status: 'ADMITTED', snapshot_id: meta.snapshot_id },
    snapshot_id: meta.snapshot_id, symbol: meta.symbol, timeframe: meta.timeframe,
    analysis_as_of_ms: meta.analysis_as_of_ms,
    channels: [{ pattern_id: 'p1', pattern_type: 'RISING_CHANNEL', current_state: 'INSIDE',
      width_atr: 8, visible_at_ms: meta.analysis_as_of_ms, evidence_available_at_ms: meta.analysis_as_of_ms - 1000 }],
    formations: [{ pattern_id: 'p2', pattern_type: 'SYMMETRICAL_TRIANGLE', current_state: 'INSIDE',
      width_atr: 3, bars_to_projected_apex: 12, visible_at_ms: meta.analysis_as_of_ms,
      evidence_available_at_ms: meta.analysis_as_of_ms - 1000 }]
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
      available_at_ms: meta.analysis_as_of_ms - 1000,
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

  test('B2-I geometric patterns are exposed as descriptive context without changing direction scores', () => {
    const meta = baseMeta();
    const base = {
      ...meta, structure: validStructure(meta, 'UPTREND'),
      regime: validRegime(meta, 'BULLISH'), impulse: validImpulse(meta, 'BULLISH'),
      setups: validSetups(meta, 'LONG'), shadow_decision: validShadow(meta, 'LONG', 'ALIGNED')
    };
    const noPatterns = validPatterns(meta);
    noPatterns.channels = [];
    noPatterns.formations = [];
    const withoutPatterns = TechnicalVisionEngine.analyze({ ...base, patterns: noPatterns });
    const withPatterns = TechnicalVisionEngine.analyze({ ...base, patterns: validPatterns(meta) });
    assert.equal(withPatterns.status, 'VALID');
    assert.equal(withPatterns.geometric_patterns.available, true);
    assert.equal(withPatterns.geometric_patterns.channel_count, 1);
    assert.equal(withPatterns.geometric_patterns.formation_count, 1);
    assert.equal(withPatterns.vision_decision, withoutPatterns.vision_decision);
    assert.deepStrictEqual(withPatterns.scores, withoutPatterns.scores);
  });

  test('blocks future B2-I geometric pattern evidence', () => {
    const meta = baseMeta();
    const patterns = validPatterns(meta);
    patterns.channels[0].evidence_available_at_ms = meta.analysis_as_of_ms + 1;
    const r = TechnicalVisionEngine.analyze({ ...meta, structure: validStructure(meta), patterns });
    assert.equal(r.status, 'BLOCKED');
    assert.equal(r.admission.reasons[0].code, 'FUTURE_EVIDENCE_AFTER_CUTOFF');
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

  test('blocks future nested structure evidence', () => {
    const meta = baseMeta();
    const structure = validStructure(meta);
    structure.events.push({ event_type: 'BREAK_OF_STRUCTURE', available_at_ms: meta.analysis_as_of_ms + 1 });
    const r = TechnicalVisionEngine.analyze({ ...meta, structure });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'FUTURE_EVIDENCE_AFTER_CUTOFF');
  });

  test('blocks future B7 setup availability', () => {
    const meta = baseMeta();
    const setups = validSetups(meta, 'LONG');
    setups.setup_candidates[0].available_at_ms = meta.analysis_as_of_ms + 10;
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), setups
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'FUTURE_EVIDENCE_AFTER_CUTOFF');
  });

  test('blocks Shadow confirmation attached to a foreign setup_id', () => {
    const meta = baseMeta();
    const shadow = validShadow(meta, 'LONG', 'ALIGNED');
    shadow.decisions[0].setup_id = 'foreign-setup';
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), setups: validSetups(meta, 'LONG'),
      shadow_decision: shadow
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'TV_SHADOW_SETUP_BINDING_INVALID');
  });

  test('selects one latest confirmed B7 scenario and its own invalidation', () => {
    const meta = baseMeta();
    const setups = validSetups(meta, 'LONG');
    setups.setup_candidates.push({
      setup_id: 's2', setup_type: 'FALSE_BREAKOUT_RECLAIM', direction: 'LONG',
      status: 'CONFIRMED', available_at_ms: meta.analysis_as_of_ms - 100,
      invalidation_level: 90
    });
    const shadow = validShadow(meta, 'LONG', 'ALIGNED');
    shadow.decisions.push({
      setup_id: 's2', direction: 'LONG', setup_status: 'CONFIRMED',
      shadow_state: 'ALIGNED', available_at_ms: meta.analysis_as_of_ms - 100,
      invalidation_level: 90, reason_codes: []
    });
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta, 'UPTREND'),
      regime: validRegime(meta, 'BULLISH'), impulse: validImpulse(meta, 'BULLISH'),
      setups, shadow_decision: shadow
    });
    assert.strictEqual(r.vision_decision, 'LONG');
    assert.strictEqual(r.selected_setup_id, 's2');
    assert.deepStrictEqual(r.invalidation, { source: 'B7_SETUP', level: 90, setup_id: 's2' });
  });

  test('WAIT when selected setup has Shadow WATCH rather than ALIGNED', () => {
    const meta = baseMeta();
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta, 'UPTREND'),
      regime: validRegime(meta, 'BULLISH'), impulse: validImpulse(meta, 'BULLISH'),
      setups: validSetups(meta, 'LONG'),
      shadow_decision: validShadow(meta, 'LONG', 'WATCH')
    });
    assert.strictEqual(r.status, 'VALID');
    assert.strictEqual(r.vision_decision, 'WAIT');
    assert.strictEqual(r.selected_setup_id, null);
  });

  test('blocks B7 and Shadow availability timestamp mismatch', () => {
    const meta = baseMeta();
    const shadow = validShadow(meta, 'LONG', 'ALIGNED');
    shadow.decisions[0].available_at_ms -= 1;
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), setups: validSetups(meta, 'LONG'),
      shadow_decision: shadow
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'TV_SHADOW_SETUP_BINDING_INVALID');
  });

  test('blocks duplicate B7 setup IDs', () => {
    const meta = baseMeta();
    const setups = validSetups(meta, 'LONG');
    setups.setup_candidates.push({ ...setups.setup_candidates[0] });
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), setups
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'TV_B7_SETUP_CANDIDATE_INVALID');
  });

  test('blocks missing Shadow availability timestamp', () => {
    const meta = baseMeta();
    const shadow = validShadow(meta, 'LONG', 'ALIGNED');
    delete shadow.decisions[0].available_at_ms;
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), setups: validSetups(meta, 'LONG'),
      shadow_decision: shadow
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'TV_SHADOW_SETUP_BINDING_INVALID');
  });

  test('WAIT when aligned B7 and Shadow pair has no usable invalidation', () => {
    const meta = baseMeta();
    const setups = validSetups(meta, 'LONG');
    setups.setup_candidates[0].invalidation_level = null;
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta, 'UPTREND'),
      regime: validRegime(meta, 'BULLISH'), impulse: validImpulse(meta, 'BULLISH'),
      setups, shadow_decision: validShadow(meta, 'LONG', 'ALIGNED')
    });
    assert.strictEqual(r.status, 'VALID');
    assert.strictEqual(r.vision_decision, 'WAIT');
    assert.strictEqual(r.selected_setup_id, null);
    assert.strictEqual(r.invalidation, null);
  });

  test('blocks incomplete Shadow coverage of B7 setup candidates', () => {
    const meta = baseMeta();
    const setups = validSetups(meta, 'LONG');
    setups.setup_candidates.push({
      setup_id: 's2', setup_type: 'BREAKOUT_RETEST', direction: 'LONG',
      status: 'CONFIRMED', available_at_ms: meta.analysis_as_of_ms - 100,
      invalidation_level: 90
    });
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), setups,
      shadow_decision: validShadow(meta, 'LONG', 'ALIGNED')
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'TV_SHADOW_SETUP_COVERAGE_INVALID');
  });

  test('reads selected B2-H lines using the production schema', () => {
    const meta = baseMeta();
    const trendlines = {
      status: 'VALID', snapshot_id: meta.snapshot_id, symbol: meta.symbol,
      timeframe: meta.timeframe, analysis_as_of_ms: meta.analysis_as_of_ms,
      lines: [
        { line_id: 'ray-1', state: 'THIRD_TOUCH_CONFIRMED', available_at_ms: meta.analysis_as_of_ms },
        { line_id: 'ray-2', state: 'BROKEN', available_at_ms: meta.analysis_as_of_ms },
        { line_id: 'ray-3', state: 'ACTIVE', available_at_ms: meta.analysis_as_of_ms }
      ]
    };
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), trendlines
    });
    assert.strictEqual(r.status, 'VALID');
    assert.strictEqual(r.trendlines.ray_count, 3);
    assert.strictEqual(r.trendlines.confirmed_touch_count, 1);
    assert.strictEqual(r.trendlines.broken_count, 1);
  });

  test('blocks future B2-H ray events even when the line itself is available', () => {
    const meta = baseMeta();
    const trendlines = {
      status: 'VALID', snapshot_id: meta.snapshot_id, symbol: meta.symbol,
      timeframe: meta.timeframe, analysis_as_of_ms: meta.analysis_as_of_ms,
      lines: [{
        line_id: 'ray-future-event', state: 'ACTIVE',
        available_at_ms: meta.analysis_as_of_ms - 100,
        events: [{ type: 'THIRD_TOUCH_CONFIRMED', available_at_ms: meta.analysis_as_of_ms + 1 }]
      }]
    };
    const r = TechnicalVisionEngine.analyze({
      ...meta, structure: validStructure(meta), trendlines
    });
    assert.strictEqual(r.status, 'BLOCKED');
    assert.strictEqual(r.admission.reasons[0].code, 'FUTURE_EVIDENCE_AFTER_CUTOFF');
  });

  console.log('technical-vision-engine tests:', passed, '/', passed);
}

run();
