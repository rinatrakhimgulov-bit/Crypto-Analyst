'use strict';
const assert=require('node:assert/strict');
const {parseRows,validateRows,choose,svg,makeHtml,STEP}=require('../tools/range-manual-review-pack.cjs');
const csv=[
 'timestamp,open,high,low,close,volume,turnover,timestamp_string',
 '3600000,100,102,99,101,10,1010,',
 '7200000,101,103,100,102,11,1122,',
 '10800000,102,104,101,103,12,1236,'
].join('\n');
const rows=parseRows(csv,'1h');
assert.equal(rows.length,3);
assert.equal(rows[0].close_time_ms,3600000+STEP['1h']);
assert.deepEqual(validateRows(rows,'1h'),{invalid:0,duplicates:0,gaps:0,off_grid:0});
assert.equal(choose([{snapshot_id:'b'},{snapshot_id:'a'},{snapshot_id:'c'}],2).length,2);
const chart=svg(rows);
assert.ok(chart.startsWith('<svg'));
assert.ok(chart.includes('aria-label="Candlestick chart ending at decision cutoff"'));
const html=makeHtml([{sample_id:'S123',symbol:'BTCUSDT',timeframe:'1h',candle_open_utc:'2025-01-01T00:00:00.000Z',close:100,bars:rows}]);
assert.ok(html.includes('Blinded manual review'));
assert.ok(html.includes('TREND_UP'));
assert.ok(html.includes('range_manual_annotations.csv'));
assert.ok(!html.includes('PREDICTED_RANGE'));
assert.ok(!html.includes('model_v2_label'));
process.stdout.write('Blinded RANGE review pack unit tests PASS\n');
