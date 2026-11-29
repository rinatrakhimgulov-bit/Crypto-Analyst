'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html', 'utf8');
const standalone = fs.readFileSync('src/analysis/shadow-decision-engine.js', 'utf8').trim();
const marker = '// Embedded research engine: src/analysis/shadow-decision-engine.js';
const markerAt = html.indexOf(marker);
const startAt = html.indexOf('\\n', markerAt) + 1;
const endAt = html.indexOf('\\n    const MARKET_REGIME_POLICY', startAt);

test('embedded Shadow Decision Engine exactly matches its standalone source', () => {
  assert.ok(markerAt >= 0 && startAt > markerAt && endAt > startAt, 'embedded Shadow module boundaries must exist');
  const embedded = html.slice(startAt, endAt)
    .split(/\\r?\\n/)
    .map((line, index) => line.startsWith(index === 0 ? '        ' : '    ')
      ? line.slice(index === 0 ? 8 : 4) : line)
    .join('\\n')
    .trim();
  assert.equal(embedded, standalone);
});

test('all inline application scripts parse with Shadow Decision Engine embedded', () => {
  const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)]
    .map(match => match[1]).filter(source => source.trim());
  assert.ok(scripts.length >= 2);
  for (let i = 0; i < scripts.length; i++) {
    assert.doesNotThrow(() => new vm.Script(scripts[i], { filename: 'inline-' + i + '.js' }));
  }
});
