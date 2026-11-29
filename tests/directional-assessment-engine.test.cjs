'use strict';

const assert = require('node:assert/strict');
const { analyze } = require('../src/analysis/directional-assessment-engine.js');

const STEP = 3600000;
const LAG = 500;
const POLICY = {
  version: 'directional-assessment-v1.1.0-majority',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: 'b1-quality-policy-2026-11-27-v1',
  finality_safety_lag_ms: LAG,
  min_supporting_domains: 2,
  consensus_mode: 'STRICT_NO_OPPOSITION',
  breakout_max_age_bars: 20,
  regime_engine_version: '1.0.0-market-regime',
  regime_policy_version: 'market-regime-policy-v1',
  impulse_engine_version: '1.0.0-market-impulse-event',
  impulse_policy_version: 'market-impulse-event-v1',
  breakout_quality_engine_version: '1.0.0-b2e-breakout-quality',
  breakout_quality_policy_version: 'b2e-breakout-quality-v1'
};

function fixture() {
  const candles = Array.from({ length: 30 }, (_, i) => ({
    open_time_ms: (i + 1) * STEP,
    close_time_ms: (i + 2) * STEP,
    canonical_symbol: 'BTC/USDT',
    market_type: 'linear_perpetual',
    timeframe: '1h',
    open: 100 + i,
    high: 102 + i,
    low: 99 + i,
    close: 101 + i,
    volume_base: 10,
    closed_state: 'CONFIRMED'
  }));
  const asOf = candles[candles.length - 1].close_time_ms + LAG;
  const snapshot = {
    contract_version: '1.1.0',
    snapshot_id: 'fixture:r3:btc:1h',
    canonical_symbol: 'BTC/USDT',
    market_type: 'linear_perpetual',
    analysis_as_of_ms: asOf,
    provider_server_time_ms: asOf,
    provider_metadata: { provider_id: 'bybit-v5-rest', venue: 'bybit', provider_symbol: 'BTCUSDT', host: 'api.bybit.com', time_source: 'provider' },
    candles_by_timeframe: { '1h': candles }
  };
  const quality_report = {
    status: 'VALID',
    validator_version: '1.1.0',
    policy_version: POLICY.b1_quality_policy_version,
    snapshot_id: snapshot.snapshot_id,
    symbol: snapshot.canonical_symbol,
    timeframe: '1h',
    analysis_as_of_ms: asOf,
    checked_at_ms: asOf + 100,
    closed_count: candles.length,
    valid_count: candles.length
  };
  const scope = {
    status: 'VALID',
    admission: { status: 'ADMITTED', snapshot_id: snapshot.snapshot_id },
    snapshot_id: snapshot.snapshot_id,
    symbol: snapshot.canonical_symbol,
    timeframe: '1h',
    analysis_as_of_ms: asOf
  };
  const regime = {
    ...scope, engine_version: POLICY.regime_engine_version, policy_version: POLICY.regime_policy_version,
    directional_bias: 'BULLISH', regime: 'UPTREND', evidence_alignment: 'ALIGNED'
  };
  const impulse = {
    ...scope, engine_version: POLICY.impulse_engine_version, policy_version: POLICY.impulse_policy_version,
    event: { direction: 'BULLISH', classification: 'BULLISH_IMPULSE', metrics: { displacement_atr: 1.4 } }
  };
  const breakout_quality = {
    ...scope, engine_version: POLICY.breakout_quality_engine_version, policy_version: POLICY.breakout_quality_policy_version,
    breakouts: []
  };
  const causal_evidence = {
    ...scope, status: 'VALID', completeness: 'COMPLETE', decision_authority: 'READ_ONLY_NO_SIGNAL',
    module_statuses: {
      regime: { state: 'VALID' },
      impulse: { state: 'VALID' },
      breakout_quality: { state: 'VALID' }
    }
  };
  return { policy: { ...POLICY }, snapshot, quality_report, timeframe: '1h', analysis_as_of_ms: asOf,
    regime, impulse, breakout_quality, causal_evidence };
}

function run(name, fn) {
  try { fn(); process.stdout.write('PASS ' + name + '\\n'); }
  catch (error) { process.stderr.write('FAIL ' + name + ': ' + error.message + '\\n'); process.exitCode = 1; }
}

run('two agreeing domains produce an upward directional lean without probability', () => {
  const result = analyze(fixture());
  assert.equal(result.status, 'VALID');
  assert.equal(result.bias, 'UP');
  assert.equal(result.diagnostics.supporting_up_domains, 2);
  assert.equal(result.probability, null);
  assert.equal(result.calibration_status, 'NOT_CALIBRATED');
});

run('majority policy allows two domains to outweigh one opposing domain', () => {
  const input = fixture();
  input.policy.consensus_mode = 'MAJORITY_2_OF_3';
  input.impulse.event.direction = 'BEARISH';
  input.impulse.event.classification = 'BEARISH_IMPULSE';
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [{
    direction: 'BULLISH',
    breakout_candle_close_time_ms: last.close_time_ms - STEP,
    retest_status: 'RETEST_SUCCESSFUL',
    quality_status: 'STRONG_EVIDENCE'
  }];
  const result = analyze(input);
  assert.equal(result.bias, 'UP');
  assert.ok(result.reasons.includes('TWO_DOMAINS_OUTVOTE_ONE_OPPOSING_DOMAIN_UP'));
});

run('majority policy permits two countertrend domains to outweigh regime', () => {
  const input = fixture();
  input.policy.consensus_mode = 'MAJORITY_2_OF_3';
  input.regime.directional_bias = 'BULLISH';
  input.impulse.event.direction = 'BEARISH';
  input.impulse.event.classification = 'BEARISH_IMPULSE';
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [{
    direction: 'BULLISH',
    breakout_candle_close_time_ms: last.close_time_ms - STEP,
    retest_status: 'RETEST_FAILED',
    quality_status: 'STRONG_EVIDENCE'
  }];
  const result = analyze(input);
  assert.equal(result.bias, 'DOWN');
  assert.ok(result.reasons.includes('TWO_DOMAINS_OUTVOTE_ONE_OPPOSING_DOMAIN_DOWN'));
});

run('opposing trend and impulse do not manufacture a direction', () => {
  const input = fixture();
  input.impulse.event.direction = 'BEARISH';
  input.impulse.event.classification = 'BEARISH_IMPULSE';
  const result = analyze(input);
  assert.equal(result.bias, 'NO_CLEAR_EDGE');
  assert.ok(result.reasons.includes('DIRECTIONAL_EVIDENCE_CONFLICT'));
});

run('a failed bullish breakout contributes bearish evidence only when fresh', () => {
  const input = fixture();
  input.regime.directional_bias = 'NEUTRAL';
  input.impulse.event.direction = 'NEUTRAL';
  input.impulse.event.classification = 'NO_IMPULSE';
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [{
    direction: 'BULLISH',
    breakout_candle_close_time_ms: last.close_time_ms - STEP,
    retest_status: 'RETEST_FAILED',
    quality_status: 'STRONG_EVIDENCE'
  }];
  const result = analyze(input);
  assert.equal(result.bias, 'NO_CLEAR_EDGE');
  assert.equal(result.evidence_domains.breakout_retest.direction, 'BEARISH');
});

run('trend and failed bullish breakout agree on a downward lean', () => {
  const input = fixture();
  input.regime.directional_bias = 'BEARISH';
  input.impulse.event.direction = 'NEUTRAL';
  input.impulse.event.classification = 'NO_IMPULSE';
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [{
    direction: 'BULLISH',
    breakout_candle_close_time_ms: last.close_time_ms - STEP,
    retest_status: 'RETEST_FAILED',
    quality_status: 'STRONG_EVIDENCE'
  }];
  assert.equal(analyze(input).bias, 'DOWN');
});

run('rejected and unconfirmed breakout lifecycles remain neutral', () => {
  const input = fixture();
  input.regime.directional_bias = 'NEUTRAL';
  input.impulse.event.direction = 'NEUTRAL';
  input.impulse.event.classification = 'NO_IMPULSE';
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [{
    direction: 'BEARISH',
    breakout_candle_close_time_ms: last.close_time_ms - STEP,
    retest_status: 'REJECTED',
    quality_status: 'STRONG_EVIDENCE'
  }];
  const result = analyze(input);
  assert.equal(result.bias, 'NO_CLEAR_EDGE');
  assert.equal(result.evidence_domains.breakout_retest.state, 'NEUTRAL');
});
run('stale breakout is neutral rather than persistent directional evidence', () => {
  const input = fixture();
  input.regime.directional_bias = 'NEUTRAL';
  input.impulse.event.direction = 'NEUTRAL';
  input.impulse.event.classification = 'NO_IMPULSE';
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [{
    direction: 'BEARISH',
    breakout_candle_close_time_ms: last.close_time_ms - 21 * STEP,
    retest_status: 'RETEST_SUCCESSFUL',
    quality_status: 'STRONG_EVIDENCE'
  }];
  const result = analyze(input);
  assert.equal(result.bias, 'NO_CLEAR_EDGE');
  assert.equal(result.evidence_domains.breakout_retest.reason, 'LATEST_BREAKOUT_STALE');
});

run('future breakout is excluded without blocking a causal directional assessment', () => {
  const input = fixture();
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.regime.directional_bias = 'NEUTRAL';
  input.impulse.event.direction = 'NEUTRAL';
  input.impulse.event.classification = 'NO_IMPULSE';
  input.breakout_quality.breakouts = [{
    direction: 'BULLISH',
    breakout_candle_close_time_ms: last.close_time_ms + STEP,
    retest_status: 'RETEST_SUCCESSFUL',
    quality_status: 'STRONG_EVIDENCE'
  }];
  const result = analyze(input);
  assert.equal(result.status, 'VALID');
  assert.equal(result.bias, 'NO_CLEAR_EDGE');
  assert.equal(result.evidence_domains.breakout_retest.reason, 'FUTURE_BREAKOUTS_EXCLUDED');
});

run('breakout ordering is not mutated by directional assessment', () => {
  const input = fixture();
  const series = input.snapshot.candles_by_timeframe['1h'];
  const last = series[series.length - 1];
  input.breakout_quality.breakouts = [
    { direction: 'BULLISH', breakout_candle_close_time_ms: last.close_time_ms - STEP,
      retest_status: 'RETEST_SUCCESSFUL', quality_status: 'STRONG_EVIDENCE' },
    { direction: 'BEARISH', breakout_candle_close_time_ms: last.close_time_ms - 2 * STEP,
      retest_status: 'RETEST_FAILED', quality_status: 'MIXED_EVIDENCE' }
  ];
  const before = JSON.stringify(input.breakout_quality.breakouts);
  analyze(input);
  assert.equal(JSON.stringify(input.breakout_quality.breakouts), before);
});

run('one available domain is insufficient for a directional conclusion', () => {
  const input = fixture();
  input.impulse.status = 'BLOCKED';
  input.breakout_quality.status = 'BLOCKED';
  input.causal_evidence.completeness = 'PARTIAL';
  input.causal_evidence.module_statuses.impulse.state = 'BLOCKED';
  input.causal_evidence.module_statuses.breakout_quality.state = 'BLOCKED';
  const result = analyze(input);
  assert.equal(result.bias, 'NO_CLEAR_EDGE');
  assert.equal(result.completeness, 'PARTIAL');
});

run('module identity mismatch blocks the assessment', () => {
  const input = fixture();
  input.regime.snapshot_id = 'another-snapshot';
  assert.equal(analyze(input).status, 'BLOCKED');
});

run('bad quality report blocks the assessment', () => {
  const input = fixture();
  input.quality_report.status = 'STALE';
  assert.equal(analyze(input).status, 'BLOCKED');
});


run('R2 module-status disagreement blocks the directional assessment', () => {
  const input = fixture();
  input.causal_evidence.module_statuses.regime.state = 'UNAVAILABLE';
  assert.equal(analyze(input).status, 'BLOCKED');
});
run('input remains unchanged and output is immutable', () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const result = analyze(input);
  assert.equal(JSON.stringify(input), before);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.evidence_domains));
});

run('directional assessment never becomes a production signal or probability', () => {
  const result = analyze(fixture());
  assert.equal(result.decision_authority, 'READ_ONLY_NO_SIGNAL');
  assert.equal(result.production_decision_changed, false);
  assert.equal(result.probability, null);
});
