'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'CryptoAnalyst_StageA_S6_updated.html'), 'utf8');

for (const filename of ['b2h-trendline-engine.js', 'b2i-chart-pattern-engine.js', 'technical-vision-engine.js']) {
  const source = fs.readFileSync(path.join(root, 'src/analysis', filename), 'utf8').trim();
  assert.ok(html.includes(source), filename + ' must match its browser implementation');
}

console.log('B2-H/B2-I/Technical Vision source-inline parity: 3 / 3 PASS');
