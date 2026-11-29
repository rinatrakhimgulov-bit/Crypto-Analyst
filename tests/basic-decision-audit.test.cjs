const assert = require('node:assert/strict');
const { audit, VERSION } = require('../src/analysis/basic-decision-audit.js');

function fixture(overrides = {}) {
  const candles = Array.from({ length: 220 }, (_, i) => ({
    ts: i, close: 100 + i, volume: 100
  }));
  const analysis = {
    decision: 'LONG',
    ema20: Array.from({ length: 220 }, (_, i) => i < 219 ? 100 + i : 319),
    ema50: [],
    ema200: [],
    atr14: [],
    levels: { resistance: 400, support: 250 },
    qualityGate: { blocked: false, status: 'VALID', reasonCodes: [] },
    metrics: {
      lastClosedPrice: 330, lastEma20: 319, lastEma50: 310,
      lastEma200: 300, lastAtr: 5, volRatio: 1.2, volBaselineCount: 20
    }
  };
  return {
    dataset: {
      symbol: 'BTCUSDT', interval: '240',
      canonicalSnapshot: { snapshot_id: 'snapshot-1', canonical_symbol: 'BTCUSDT', analysis_as_of_ms: 123456 },
      closedCandles: candles
    },
    analysis: { ...analysis, ...overrides.analysis, metrics: { ...analysis.metrics, ...(overrides.analysis && overrides.analysis.metrics) } },
    volume_threshold: 1.0
  };
}

function run(name, fn) {
  fn();
  process.stdout.write('PASS ' + name + '\n');
}

run('versioned diagnostic only', () => {
  const result = audit(fixture());
  assert.equal(VERSION, '1.0.0-basic-decision-audit');
  assert.equal(result.authority, 'DIAGNOSTIC_ONLY');
  assert.equal(result.parity_status, 'MATCH');
  assert.equal(result.reconstructed_baseline_decision, 'LONG');
  assert.equal(result.calculated_but_not_used.ema200, true);
  assert.equal(result.inputs.last_closed_price, 330);
  assert.equal(result.inputs.ema20, 319);
  assert.equal(result.inputs.previous_ema20, 318);
  assert.equal(result.inputs.volume_ratio, 1.2);
  assert.equal(result.analysis_as_of_ms, 123456);
});

run('short mirrors the baseline rule', () => {
  const f = fixture({
    analysis: {
      decision: 'SHORT',
      ema20: Array.from({ length: 220 }, (_, i) => i < 219 ? 330 - i : 110),
      metrics: { lastClosedPrice: 100, lastEma20: 110, lastEma50: 120, volRatio: 1.4 }
    }
  });
  const result = audit(f);
  assert.equal(result.reconstructed_baseline_decision, 'SHORT');
  assert.equal(result.parity_status, 'MATCH');
});

run('low volume produces a specific WAIT reason', () => {
  const f = fixture({
    analysis: {
      decision: 'WAIT',
      metrics: { volRatio: 0.4 }
    }
  });
  const result = audit(f);
  assert.equal(result.reconstructed_baseline_decision, 'WAIT');
  assert.ok(result.reason_codes.includes('VOLUME_BELOW_CONFIRMATION_THRESHOLD'));
});

run('range or EMA disagreement produces WAIT', () => {
  const f = fixture({
    analysis: {
      decision: 'WAIT',
      ema20: Array.from({ length: 220 }, (_, i) => i < 219 ? 319 : 319),
      metrics: { lastClosedPrice: 319, lastEma20: 319, lastEma50: 310, volRatio: 1.5 }
    }
  });
  const result = audit(f);
  assert.equal(result.reconstructed_baseline_decision, 'WAIT');
  assert.ok(result.reason_codes.includes('PRICE_AT_EMA20'));
});

run('quality gate blocks direction', () => {
  const f = fixture({
    analysis: {
      decision: 'WAIT',
      qualityGate: { blocked: true, status: 'STALE', reasonCodes: ['REST_REFRESH_FAILED'] }
    }
  });
  const result = audit(f);
  assert.equal(result.reconstructed_baseline_decision, 'WAIT');
  assert.ok(result.reason_codes.includes('REST_REFRESH_FAILED'));
  assert.ok(result.reason_codes.includes('QUALITY_GATE_BLOCKED'));
});

run('missing EMA input is explicit', () => {
  const f = fixture({
    analysis: {
      decision: 'WAIT',
      ema20: [],
      metrics: { lastEma20: null }
    }
  });
  const result = audit(f);
  assert.ok(result.reason_codes.includes('REQUIRED_INDICATORS_NOT_READY'));
  assert.ok(result.reason_codes.includes('MISSING_EMA20'));
});

run('volume threshold boundary is inclusive', () => {
  const f = fixture({ analysis: { decision: 'LONG', metrics: { volRatio: 1.0 } } });
  assert.equal(audit(f).reconstructed_baseline_decision, 'LONG');
});

run('baseline mismatch is surfaced, not hidden', () => {
  const f = fixture({ analysis: { decision: 'WAIT' } });
  const result = audit(f);
  assert.equal(result.parity_status, 'MISMATCH');
  assert.ok(result.reason_codes.includes('BASELINE_DECISION_PARITY_MISMATCH'));
});

run('diagnostic does not mutate input', () => {
  const f = fixture();
  const before = JSON.stringify(f);
  audit(f);
  assert.equal(JSON.stringify(f), before);
});

run('incomplete volume lookback is reported without changing baseline rule', () => {
  const f = fixture({ analysis: { metrics: { volBaselineCount: 7, volRatio: 1.2 } } });
  const result = audit(f);
  assert.equal(result.reconstructed_baseline_decision, 'LONG');
  assert.equal(result.conditions.volume_baseline_complete, false);
});
