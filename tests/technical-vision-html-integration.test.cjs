'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '..', 'CryptoAnalyst_StageA_S6_updated.html');
const html = fs.readFileSync(htmlPath, 'utf8');

function test(name, fn) {
  fn();
  console.log('PASS', name);
}

test('Technical Vision and B2-H are active; B2-I engine is preserved but dormant', () => {
  assert.match(html, /ENGINE_VERSION = '1\\.0\\.3-technical-vision'/);
  assert.match(html, /function createB2HTrendlineEngine\\(\\)/);
  assert.match(html, /function createB2IChartPatternEngine\\(\\)/);
  assert.match(html, /const B2_POLICY_H =/);
  assert.doesNotMatch(html, /B2IChartPatternEngine\.analyze\(/);
  assert.doesNotMatch(html, /const B2_POLICY_I =/);
  assert.match(html, /TechnicalVisionEngine\\.analyze\\(/);
});

test('runB2Analysis attaches the research result to its own snapshot', () => {
  const start = html.indexOf('function runB2Analysis(dataset)');
  const end = html.indexOf('// 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО', start);
  assert.ok(start >= 0 && end > start);
  const fn = html.slice(start, end);
  assert.match(fn, /snapshot_id: snapshot\.snapshot_id/);
  assert.match(fn, /analysis_as_of_ms: asOf/);
  assert.match(fn, /shadow_decision: shadowDecision/);
  assert.match(fn, /const technicalVision = TechnicalVisionEngine\.analyze/);
  assert.doesNotMatch(fn, /patterns|B2I/);
  assert.match(fn, /entryReadiness, causalEvidence, technicalVision/);
});

test('Technical Vision card and renderer are connected to the render lifecycle', () => {
  assert.match(html, /id="technicalVisionCard"/);
  assert.match(html, /id="technicalVisionStatus"/);
  assert.match(html, /id="technicalVisionList"/);
  assert.match(html, /function renderTechnicalVisionPanel\(result\)/);
  assert.match(html, /renderTechnicalVisionPanel\(b2Result\)/);
  assert.doesNotMatch(html, /Каналы и формации B2-I/);
  const b2RendererStart = html.indexOf('function renderB2Panel(result)');
  const b7RendererStart = html.indexOf('function renderB7Panel(result)', b2RendererStart);
  assert.ok(b2RendererStart >= 0 && b7RendererStart > b2RendererStart);
  assert.match(html.slice(b2RendererStart, b7RendererStart), /renderTechnicalVisionPanel\(result\)/);
  assert.match(html, /resetTechnicalVisionPanel\(message\)/);
  assert.match(html, /TechnicalVisionEngine, renderTechnicalVisionPanel/);
});

test('Technical Vision is not referenced by the production BasicAnalyticsEngine', () => {
  const start = html.indexOf('const BasicAnalyticsEngine =');
  const end = html.indexOf('// 3.', start);
  assert.ok(start >= 0 && end > start);
  const basic = html.slice(start, end);
  assert.doesNotMatch(basic, /TechnicalVision|technicalVision/);
});

test('all inline JavaScript blocks parse', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0);
  scripts.forEach((match, index) => {
    if (match[1].trim()) {
      try { new Function(match[1]); }
      catch (error) { throw new Error('Inline script ' + index + ' syntax error: ' + error.message); }
    }
  });
});

console.log('technical-vision-html-integration tests: 5 / 5');
