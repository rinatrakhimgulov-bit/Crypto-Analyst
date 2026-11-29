'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const standalone = fs.readFileSync('src/analysis/causal-evidence-pipeline.js', 'utf8').trim();
const begin = '// BEGIN EMBEDDED CAUSAL EVIDENCE PIPELINE';
const end = '// END EMBEDDED CAUSAL EVIDENCE PIPELINE';
const startAt = html.indexOf(begin);
const endAt = html.indexOf(end, startAt + begin.length);

test('embedded pipeline source exactly matches the standalone module', () => {
  assert.ok(startAt >= 0 && endAt > startAt, 'embedded pipeline markers must exist');
  const embedded = html.slice(startAt + begin.length, endAt)
    .split(/\r?\n/)
    .map(line => line.startsWith('    ') ? line.slice(4) : line)
    .join('\n')
    .trim();
  assert.equal(embedded, standalone);
});

test('all inline application scripts parse with the R2 pipeline embedded', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length >= 2);
  for (let i = 0; i < scripts.length; i++) {
    assert.doesNotThrow(() => new vm.Script(scripts[i], { filename: 'inline-' + i + '.js' }));
  }
});

test('runB2Analysis attaches the read-only evidence packet without changing the legacy decision engine', () => {
  const runStart = html.indexOf('function runB2Analysis(dataset)');
  const runEnd = html.indexOf('// 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО', runStart);
  assert.ok(runStart >= 0 && runEnd > runStart);
  const runB2 = html.slice(runStart, runEnd);
  assert.ok(runB2.includes('CausalEvidencePipeline.analyze'));
  assert.ok(runB2.includes('entry_readiness: null'));
  assert.ok(runB2.includes('causalEvidence'));
  const decisionStart = html.indexOf('const BasicAnalyticsEngine =');
  const decisionEnd = html.indexOf('\n    };', decisionStart);
  assert.ok(decisionStart >= 0 && decisionEnd > decisionStart, 'could not isolate BasicAnalyticsEngine');
  const legacyDecision = html.slice(decisionStart, decisionEnd);
  assert.ok(!legacyDecision.includes('CausalEvidencePipeline'));
  assert.ok(!legacyDecision.includes('causalEvidence'));
});
