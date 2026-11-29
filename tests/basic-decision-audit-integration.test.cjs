const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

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
