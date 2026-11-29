const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { audit } = require('../src/analysis/basic-decision-audit.js');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const source = fs.readFileSync('src/analysis/basic-decision-audit.js', 'utf8');

assert.ok(html.includes(source), 'embedded diagnostic engine must match standalone source byte-for-byte');
assert.ok(html.includes('analysis.decisionAudit = BasicDecisionAuditEngine.audit({'), 'diagnostic must run for each rendered analysis');
assert.ok(html.includes('audit.parity_status'), 'diagnostic parity must be surfaced in the existing decision explanation');

const engineStart = html.indexOf('const BasicAnalyticsEngine = {');
const engineEnd = html.indexOf('// 3. ВИЗУАЛИЗАЦИЯ НА CANVAS', engineStart);
assert.ok(engineStart >= 0 && engineEnd > engineStart, 'baseline engine block must be present');
const baselineBlock = html.slice(engineStart, engineEnd);
for (const invariant of [
  'volConfirmationThreshold: 1.0',
  'const closedAbove20 = lastClosedPrice > lastEma20;',
  'const ema20Rising = lastEma20 > prevEma20;',
  'const ema50Bullish = lastEma20 > lastEma50;',
  'const volConfirmed = Number.isFinite(volRatio) && volRatio >= this.volConfirmationThreshold;',
  'if (closedAbove20 && ema20Rising && ema50Bullish && volConfirmed)',
  'else if (closedBelow20 && ema20Falling && ema50Bearish && volConfirmed)'
]) assert.ok(baselineBlock.includes(invariant), 'baseline rule changed or missing: ' + invariant);
assert.ok(!baselineBlock.includes('BasicDecisionAuditEngine'), 'diagnostic must remain outside the production decision engine');

let scriptCount = 0;
for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  const script = match[1].trim();
  if (!script) continue;
  new vm.Script(script, { filename: 'inline-script-' + (++scriptCount) + '.js' });
}
assert.ok(scriptCount >= 1, 'expected inline JavaScript blocks to compile');
process.stdout.write('PASS standalone/embedded parity, read-only integration, baseline invariants, and ' + scriptCount + ' inline script syntax checks\n');

const sandbox = {
  B1QualityValidator: { VERSION: '1.1.0' },
  B1_QUALITY_POLICY: { version: 'b1-quality-policy-2026-11-27-v1' },
  fmtPrice: value => String(value)
};
vm.createContext(sandbox);
const executableBaseline = baselineBlock.replace('const BasicAnalyticsEngine = {', 'globalThis.BasicAnalyticsEngine = {');
new vm.Script(executableBaseline, { filename: 'production-basic-analytics-engine.js' }).runInContext(sandbox);
const productionEngine = sandbox.BasicAnalyticsEngine;
assert.ok(productionEngine && typeof productionEngine.analyze === 'function', 'production baseline engine must execute in isolated harness');

function makeDataset(direction, finalVolumeMultiplier = 2) {
  const step = 14400000;
  const closedCandles = [];
  const canonicalCandles = [];
  for (let i = 0; i < 220; i++) {
    const close = direction === 'SHORT' ? 300 - i * 0.5 : direction === 'FLAT' ? 200 : 100 + i * 0.5;
    const open = direction === 'SHORT' ? close + 0.1 : close - 0.1;
    const high = Math.max(open, close) + 0.3;
    const low = Math.min(open, close) - 0.3;
    const volume = i === 219 ? 100 * finalVolumeMultiplier : 100;
    const turnover = volume * close;
    const ts = i * step;
    const closeTs = ts + step;
    closedCandles.push({ ts, closeTs, open, high, low, close, volume, turnover });
    canonicalCandles.push({
      open_time_ms: ts, close_time_ms: closeTs, open, high, low, close,
      volume_base: volume, volume_quote: turnover
    });
  }
  const last = closedCandles[closedCandles.length - 1];
  const snapshotId = 'audit-fixture-' + direction + '-' + finalVolumeMultiplier;
  return {
    symbol: 'BTCUSDT',
    interval: '240',
    closedCandles,
    canonicalSnapshot: {
      snapshot_id: snapshotId,
      canonical_symbol: 'BTC/USDT',
      analysis_as_of_ms: last.closeTs + 500,
      candles_by_timeframe: { '4h': canonicalCandles }
    },
    qualityReport: {
      status: 'VALID',
      validator_version: '1.1.0',
      policy_version: 'b1-quality-policy-2026-11-27-v1',
      snapshot_id: snapshotId,
      reasons: []
    },
    prices: {
      lastClosedPrice: last.close,
      formingClosePrice: null,
      tickerLastPrice: last.close,
      currentMarketPrice: last.close,
      currentPriceSource: 'fixture',
      priceWarning: null
    },
    interval: '240'
  };
}

for (const fixture of [
  { direction: 'LONG', multiplier: 2, expected: 'LONG' },
  { direction: 'SHORT', multiplier: 2, expected: 'SHORT' },
  { direction: 'LONG', multiplier: 0.5, expected: 'WAIT' },
  { direction: 'FLAT', multiplier: 2, expected: 'WAIT' }
]) {
  const dataset = makeDataset(fixture.direction, fixture.multiplier);
  const production = productionEngine.analyze(dataset);
  const diagnostic = audit({
    dataset,
    analysis: production,
    volume_threshold: productionEngine.volConfirmationThreshold
  });
  assert.equal(production.decision, fixture.expected, 'production baseline fixture decision');
  assert.equal(diagnostic.reconstructed_baseline_decision, production.decision, 'audit reconstruction parity');
  assert.equal(diagnostic.parity_status, 'MATCH', 'diagnostic must match actual production decision');
  assert.equal(diagnostic.snapshot_id, dataset.canonicalSnapshot.snapshot_id);
}
process.stdout.write('PASS actual production BasicAnalyticsEngine execution and 4 decision/audit parity fixtures\\n');
