'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/analysis/b2h-trendline-engine.js'), 'utf8').trim();
const html = fs.readFileSync(path.join(root, 'CryptoAnalyst_StageA_S6_updated.html'), 'utf8');
const begin = '/* B2H_TRENDLINE_ENGINE_BEGIN */';
const end = '/* B2H_TRENDLINE_ENGINE_END */';
const startAt = html.indexOf(begin);
const endAt = html.indexOf(end, startAt + begin.length);
assert.ok(startAt >= 0 && endAt > startAt, 'B2H inline source markers must exist');
const inline = html.slice(startAt + begin.length, endAt).trim();
assert.equal(inline, source, 'embedded B2H source must exactly match src/analysis/b2h-trendline-engine.js');
assert.ok(html.includes('B2HTrendlineEngine.analyze('), 'application must invoke B2H');
assert.ok(html.includes('chart.setTrendlineStructure('), 'application must pass B2H output to chart');
assert.ok(html.includes('data-chart-layer="trendlines"'), 'trendline layer toggle must exist');
process.stdout.write('B2H source/inline parity: PASS\n');
