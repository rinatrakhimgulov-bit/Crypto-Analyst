'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const standalone = fs.readFileSync('src/analysis/directional-assessment-engine.js', 'utf8').trim();
const begin = '// BEGIN EMBEDDED DIRECTIONAL ASSESSMENT ENGINE';
const end = '// END EMBEDDED DIRECTIONAL ASSESSMENT ENGINE';
const startAt = html.indexOf(begin);
const endAt = html.indexOf(end, startAt + begin.length);

test('embedded directional assessment source exactly matches standalone module', () => {
  assert.ok(startAt >= 0 && endAt > startAt);
  const embedded = html.slice(startAt + begin.length, endAt)
    .split(/\r?\n/)
    .map(line => line.startsWith('    ') ? line.slice(4) : line)
    .join('\n')
    .trim();
  assert.equal(embedded, standalone);
});

test('all inline application scripts parse with R3 embedded', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length >= 2);
  for (let i = 0; i < scripts.length; i++) {
    assert.doesNotThrow(() => new vm.Script(scripts[i], { filename: 'inline-' + i + '.js' }));
  }
});

test('runB2Analysis attaches directional assessment from the validated evidence packet', () => {
  const start = html.indexOf('function runB2Analysis(dataset)');
  const end = html.indexOf('// 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО', start);
  assert.ok(start >= 0 && end > start);
  const body = html.slice(start, end);
  assert.ok(body.includes('DirectionalAssessmentEngine.analyze'));
  assert.ok(body.includes('causal_evidence: causalEvidence'));
  assert.ok(body.includes('directionalAssessment'));
  assert.ok(body.includes('directionalAssessment,'));
});

test('advanced analytics panel exposes direction as non-signal and no probability', () => {
  const start = html.indexOf('function renderAdvancedAnalyticsPanel(result)');
  const end = html.indexOf('\n    function ', start + 10);
  const body = html.slice(start, end);
  assert.ok(body.includes('Оценка направления (не сигнал)'));
  assert.ok(body.includes('без вероятности'));
});

test('BasicAnalyticsEngine has no dependency on the directional research engine', () => {
  const start = html.indexOf('const BasicAnalyticsEngine =');
  const end = html.indexOf('\n    };', start);
  assert.ok(start >= 0 && end > start);
  const body = html.slice(start, end);
  assert.ok(!body.includes('DirectionalAssessmentEngine'));
  assert.ok(!body.includes('directionalAssessment'));
});
