'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'CryptoAnalyst_StageA_S6_updated.html'), 'utf8');

function sourceBody(file, marker) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const start = source.indexOf(marker);
  assert.ok(start >= 0, file + ' source marker missing');
  return source.slice(start).trim();
}
function inlineBody(marker, endMarker) {
  const start = html.indexOf(marker);
  const end = html.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, marker + ' inline boundaries missing');
  return html.slice(start, end).trim();
}

const b2hEnd = '(function attachB2I(root, factory) {';
const b2iEnd = 'function runB2Analysis(dataset) {';
const tvStart = '(function attachTechnicalVisionEngine(root, factory) {';
const b2hStart = '// B2-H: causal trendline/ray geometry.';
const b2iStart = '// B2-I: descriptive channel and geometric-formation detection.';

assert.equal(
  inlineBody(b2hStart, b2hEnd),
  sourceBody('src/analysis/b2h-trendline-engine.js', b2hStart),
  'B2-H browser implementation must match tested source'
);
assert.equal(
  inlineBody(b2iStart, b2iEnd),
  sourceBody('src/analysis/b2i-chart-pattern-engine.js', b2iStart),
  'B2-I browser implementation must match tested source'
);

const tvSource = fs.readFileSync(path.join(root, 'src/analysis/technical-vision-engine.js'), 'utf8').trim();
const tvInlineStart = html.indexOf(tvStart);
const b2hInlineStart = html.indexOf(b2hStart, tvInlineStart);
const tvInlineEnd = html.lastIndexOf('\n});', b2hInlineStart);
assert.ok(tvInlineStart >= 0 && b2hInlineStart > tvInlineStart && tvInlineEnd > tvInlineStart);
assert.equal(html.slice(tvInlineStart, tvInlineEnd + 4).trim(), tvSource,
  'Technical Vision browser implementation must match tested source');

console.log('B2-H/B2-I/Technical Vision source-inline parity: 3 / 3 PASS');
