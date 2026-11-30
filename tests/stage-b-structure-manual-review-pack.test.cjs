'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('blinded structure and trendline review workbench has separate answer key and 64 dual-venue samples', () => {
  const html = fs.readFileSync('stage_b_structure_manual_review_workbench.html', 'utf8');
  const key = JSON.parse(fs.readFileSync('stage_b_structure_manual_review_answer_key.json', 'utf8'));
  const meta = JSON.parse(fs.readFileSync('stage_b_structure_manual_review_metadata.json', 'utf8'));
  assert.equal(meta.sample_count, 64);
  assert.ok(key.samples.every(x => x.statuses.b2h === 'VALID' && Array.isArray(x.b2h.lines)));
  assert.ok(key.samples.every(x => x.engine_versions.b2h));
  assert.ok(key.samples.every(x => x.bar_ohlc.length === 260 && Number.isFinite(x.bar_ohlc[0].low) && Number.isFinite(x.bar_ohlc[0].high)));
  assert.ok(key.samples.every(x => x.b2h.lines.every(line => Number.isFinite(line.anchor_price_1) && Number.isFinite(line.slope_per_bar) && Number.isFinite(line.atr_at_second_anchor))));
  assert.ok(html.includes('rising_support_rays') && html.includes('falling_resistance_rays') && html.includes('falling_support_rays') && html.includes('rising_resistance_rays'));
  assert.ok(!html.includes('channel_types') && !html.includes('geometric_patterns'));
  assert.ok(html.includes('data-source=') && html.includes('cols=["sample_id","source"'));
  assert.equal(key.samples.length, 64);
  assert.equal(key.version, 'stage-b-blind-answer-key-v3');
  assert.equal(meta.version, 'stage-b-blind-structure-review-v3');
  assert.ok(meta.excluded_modules.includes('B2-I geometric patterns deferred from Stage B review'));
  assert.equal(new Set(key.samples.map(x => x.sample_id)).size, 64);
  assert.deepEqual(new Set(key.samples.map(x => x.source)), new Set(['bybit', 'binance']));
  assert.equal(key.samples.filter(x => x.source === 'bybit').length, 32);
  assert.equal(key.samples.filter(x => x.source === 'binance').length, 32);
  assert.ok(html.includes('model outputs hidden'));
  assert.ok(!html.includes('triangle/wedge geometry'));
  assert.ok(html.includes('separate Bybit USDT-M and Binance USD-M archives'));
  assert.ok(html.includes('Export annotations CSV'));
  const scriptStart = html.indexOf('<script>');
  const scriptEnd = html.indexOf('</script>', scriptStart);
  assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, 'workbench inline script must exist');
  assert.doesNotThrow(() => new vm.Script(html.slice(scriptStart + 8, scriptEnd)), 'workbench inline JavaScript must parse');
  assert.ok(!['engine_version', 'engine_versions', 'structure_state', 'pivot_id', 'zone_id',
    'candidate_id', 'lifecycles', 'admission'].some(field => html.includes(field)),
    'model output fields must not leak into the blinded workbench');
  for (const sample of key.samples) {
    assert.ok(sample.sample_id && sample.provenance.synthetic_b1_wrapper === true);
    assert.ok(['BTCUSDT', 'ETHUSDT'].includes(sample.symbol));
    assert.ok(['bybit', 'binance'].includes(sample.source));
    assert.equal(sample.provenance.venue, sample.source);
    assert.ok(['1h', '4h', '1d'].includes(sample.timeframe));
    assert.ok(Number.isSafeInteger(sample.analysis_as_of_ms));
    assert.ok(sample.statuses && sample.statuses.b2d);
  }
  assert.equal(Object.keys(meta.source_metadata).length, 2);
  const bySeries = new Map();
  for (const sample of key.samples) {
    const group = [sample.source, sample.symbol, sample.timeframe].join('|');
    const values = bySeries.get(group) || [];
    values.push(sample.analysis_as_of_ms);
    bySeries.set(group, values);
  }
  assert.equal(bySeries.size, 12);
  for (const [group, cutoffs] of bySeries) {
    cutoffs.sort((a, b) => a - b);
    assert.equal(cutoffs.length, group.endsWith('|1d') ? 4 : 6);
    for (let i = 1; i < cutoffs.length; i++) {
      assert.ok(cutoffs[i] - cutoffs[i - 1] >= 260 * ({ '1h': 3600000, '4h': 14400000, '1d': 86400000 }[group.split('|')[2]]),
        'review windows must not overlap: ' + group);
    }
  }
});
