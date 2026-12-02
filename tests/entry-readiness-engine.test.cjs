'use strict';

const assert = require('node:assert/strict');
const { analyze } = require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/entry-readiness-engine.mjs', '../src/analysis/entry-readiness-engine.js', 'EntryReadinessEngine');

const STEP = 3600000;
const LAG = 500;
function fixture(options = {}) {
  const candles = Array.from({ length: 3 }, (_, i) => ({
    open_time_ms: (i + 1) * STEP,
    close_time_ms: (i + 2) * STEP,
    canonical_symbol: 'BTCUSDT',
    market_type: 'linear_perpetual',
    timeframe: '1h',
    open: 106 + i,
    high: 109 + i,
    low: 105 + i,
    close: 108 + i,
    closed_state: 'CONFIRMED'
  }));
  const asOf = candles[2].close_time_ms + LAG;
  const snapshot = {
    snapshot_id: 'fixture:entry:btc:1h',
    canonical_symbol: 'BTCUSDT',
    market_type: 'linear_perpetual',
    analysis_as_of_ms: asOf,
    provider_server_time_ms: asOf,
    candles_by_timeframe: { '1h': candles }
  };
  const scope = {
    status: 'VALID',
    snapshot_id: snapshot.snapshot_id,
    symbol: snapshot.canonical_symbol,
    timeframe: '1h',
    analysis_as_of_ms: asOf,
    admission: { status: 'ADMITTED', snapshot_id: snapshot.snapshot_id }
  };
  const candidate = {
    setup_id: 'setup-1',
    setup_type: 'BREAKOUT_RETEST',
    direction: 'LONG',
    status: 'CONFIRMED',
    available_at_ms: candles[1].close_time_ms + LAG,
    invalidation_level: 104,
    evidence: {
      confirmation: {
        candle_close: 107,
        candle_close_time_ms: candles[1].close_time_ms,
        available_at_ms: candles[1].close_time_ms + LAG
      }
    }
  };
  const setups = { ...scope, engine_version: '1.0.0-b7', setup_candidates: [candidate] };
  const shadow = {
    ...scope, engine_version: '1.1.0-shadow-context',
    decisions: [{
      setup_id: candidate.setup_id, direction: candidate.direction,
      setup_status: candidate.status, shadow_state: 'ALIGNED'
    }]
  };
  const zone = {
    ...scope, engine_version: '1.0.0-b2d-zone-context', atr: 2, current_close: candles[2].close,
    active_zone_selection: {
      nearest_resistance: { zone_id: 'res-1', lower_bound: 112, upper_bound: 114 },
      nearest_support: { zone_id: 'sup-1', lower_bound: 100, upper_bound: 102 }
    }
  };
  if (options.candidate) Object.assign(candidate, options.candidate);
  shadow.decisions[0].setup_status = candidate.status;
  shadow.decisions[0].direction = candidate.direction;
  if (options.shadowState) shadow.decisions[0].shadow_state = options.shadowState;
  if (options.zone) Object.assign(zone.active_zone_selection, options.zone);
  if (options.scopeMismatch) zone.snapshot_id = 'other-snapshot';
  return {
    snapshot, setups, shadow_decision: shadow,
    zone_context: options.zoneContext === null ? null : zone,
    analysis_as_of_ms: asOf, timeframe: '1h'
  };
}
function run(name, fn) {
  try { fn(); process.stdout.write('PASS ' + name + '\n'); }
  catch (error) { process.stderr.write('FAIL ' + name + ': ' + error.message + '\n'); process.exitCode = 1; }
}

run('aligned confirmed setup receives structural manual-review assessment', () => {
  const result = analyze(fixture());
  assert.equal(result.status, 'VALID');
  assert.equal(result.assessments[0].status, 'MANUAL_REVIEW');
  assert.equal(result.assessments[0].structural_invalidation_level, 104);
  assert.equal(result.assessments[0].risk_distance_price, 6);
  assert.equal(result.assessments[0].room_distance_price, 2);
  assert.equal(result.assessments[0].structural_reward_risk, Number((1 / 3).toFixed(5)));
  assert.equal(result.assessments[0].confirmation_age_bars, 1);
  assert.equal(result.assessments[0].confirmation_extension_atr, 1.5);
  assert.equal(result.assessments[0].entry_price, null);
  assert.equal(result.assessments[0].stop_loss, null);
  assert.equal(result.assessments[0].take_profit, null);
  assert.equal(result.diagnostics.entry_policy_calibrated, false);
});
run('pending setup is held at WAIT', () => {
  const result = analyze(fixture({ candidate: { status: 'PENDING' } }));
  assert.equal(result.assessments[0].status, 'WAIT');
  assert.ok(result.assessments[0].reason_codes.includes('SETUP_PENDING_CONFIRMATION'));
});
run('non-aligned shadow state is held at WAIT', () => {
  const result = analyze(fixture({ shadowState: 'WATCH' }));
  assert.equal(result.assessments[0].status, 'WAIT');
  assert.ok(result.assessments[0].reason_codes.includes('SHADOW_CONTEXT_NOT_ALIGNED'));
});
run('current price beyond structural invalidation is rejected', () => {
  const result = analyze(fixture({ candidate: { invalidation_level: 111 } }));
  assert.equal(result.assessments[0].status, 'INVALIDATED');
});
run('price at or inside the opposing zone is held at WAIT', () => {
  const result = analyze(fixture({ zone: {
    nearest_resistance: { zone_id: 'res-1', lower_bound: 109, upper_bound: 111 }
  } }));
  assert.equal(result.assessments[0].status, 'WAIT');
  assert.ok(result.assessments[0].reason_codes.includes('PRICE_AT_OR_INSIDE_OPPOSING_ZONE'));
});
run('missing opposing-zone context does not invent a target', () => {
  const result = analyze(fixture({ zoneContext: null }));
  assert.equal(result.assessments[0].status, 'WAIT');
  assert.equal(result.assessments[0].room_distance_price, undefined);
});
run('scope mismatch fails closed', () => {
  const result = analyze(fixture({ scopeMismatch: true }));
  assert.equal(result.status, 'BLOCKED');
});
run('short-side structural room and risk are measured in the correct direction', () => {
  const input = fixture();
  const candidate = input.setups.setup_candidates[0];
  candidate.direction = 'SHORT';
  candidate.invalidation_level = 114;
  input.shadow_decision.decisions[0].direction = 'SHORT';
  input.zone_context.active_zone_selection.nearest_support = {
    zone_id: 'sup-2', lower_bound: 100, upper_bound: 102
  };
  const result = analyze(input);
  assert.equal(result.assessments[0].status, 'MANUAL_REVIEW');
  assert.equal(result.assessments[0].risk_distance_price, 4);
  assert.equal(result.assessments[0].room_distance_price, 8);
});
run('output is immutable and deterministic', () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const first = analyze(input);
  const second = analyze(input);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(first, second);
  assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first.assessments));
});
if (process.exitCode) process.exit(process.exitCode);
