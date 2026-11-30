'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/analysis/b2h-trendline-engine.js'), 'utf8').trim();
const html = fs.readFileSync(path.join(root, 'CryptoAnalyst_StageA_S6_updated.html'), 'utf8');
assert.ok(html.includes(source), 'embedded B2H must match the tested source');
assert.ok(html.includes('B2HTrendlineEngine.analyze('), 'application must invoke B2H');
assert.ok(html.includes('chart.setTrendlineStructure('), 'application must pass B2H output to chart');
assert.ok(html.includes('data-chart-layer="trendlines"'), 'trendline layer toggle must exist');
process.stdout.write('B2H source/inline parity: PASS\n');
