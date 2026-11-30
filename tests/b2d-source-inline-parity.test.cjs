'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const modules = [
  ['src/analysis/b2d-support-resistance-engine.js', 'function attachB2DSupportResistanceEngine', 'function attachB2EBreakoutRetestEngine'],
  ['src/analysis/b2e-breakout-retest-engine.js', 'function attachB2EBreakoutRetestEngine', 'function attachB2FMtfStructureConfluenceEngine'],
  ['src/analysis/b7-explainable-setup-engine.js', 'function attachB7ExplainableSetupEngine', 'function attachB2GChartProjectionEngine'],
  ['src/analysis/b2g-chart-projection-engine.js', 'function attachB2GChartProjectionEngine', 'function attachB2DZoneContextEngine'],
  ['src/analysis/b2d-zone-context-engine.js', 'function attachB2DZoneContextEngine', 'function attachB2EBreakoutQualityEngine']
];

for (const [sourcePath, startMarker, endMarker] of modules) {
  test(sourcePath + ' is byte-equivalent to the embedded browser module', () => {
    const source = fs.readFileSync(sourcePath, 'utf8').trim();
    const start = html.indexOf(startMarker);
    const end = html.indexOf(endMarker, start);
    assert.ok(start >= 0 && end > start, 'module markers must exist in the HTML');
    const lineStart = html.lastIndexOf('\n', start - 1) + 1;
    const lineEnd = html.lastIndexOf('\n', end - 1) + 1;
    const embedded = html.slice(lineStart, lineEnd).trim();
    assert.equal(embedded, source);
  });
}
