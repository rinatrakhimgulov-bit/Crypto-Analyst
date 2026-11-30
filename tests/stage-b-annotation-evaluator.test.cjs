'use strict';

const assert = require('node:assert/strict');
const {
  parseIndices, parseZones, matchIndices, matchZones, evaluateStageBAnnotations
} = require('../src/research/stage-b-annotation-evaluator.js');

assert.deepEqual(parseIndices('2, 4,4, 7'), [2, 4, 7]);
assert.deepEqual(parseIndices(''), []);
assert.throws(() => parseIndices('1,x'), /STAGE_B_ANNOTATION_INDEX_INVALID/);
assert.throws(() => parseIndices('260', 259), /STAGE_B_ANNOTATION_INDEX_OUT_OF_RANGE/);
assert.deepEqual(parseZones('100-105; 110.5-112'), [
  { lower_bound: 100, upper_bound: 105 },
  { lower_bound: 110.5, upper_bound: 112 }
]);
assert.throws(() => parseZones('105-100'), /STAGE_B_ANNOTATION_ZONE_RANGE_INVALID/);

const pivots = matchIndices([10, 30, 50], [11, 31, 80], 2);
assert.equal(pivots.true_positive, 2);
assert.equal(pivots.false_positive, 1);
assert.equal(pivots.false_negative, 1);
assert.equal(pivots.f1, 2 / 3);

const zones = matchZones(
  [{ lower_bound: 100, upper_bound: 110 }, { lower_bound: 120, upper_bound: 130 }],
  [{ lower_bound: 101, upper_bound: 109 }, { lower_bound: 125, upper_bound: 135 }],
  0.5
);
assert.equal(zones.true_positive, 1);
assert.equal(zones.false_positive, 1);
assert.equal(zones.false_negative, 1);

const answerKey = { samples: [{
  sample_id: 'S1', symbol: 'BTCUSDT', timeframe: '1h',
  bar_times: Array.from({ length: 10 }, (_, i) => ({ open_time_ms: i * 3600000, close_time_ms: (i + 1) * 3600000 })),
  b2a: { pivots: [
    { type: 'SWING_HIGH', source_index: 3 }, { type: 'SWING_LOW', source_index: 5 }
  ] },
  b2c: { structure_state: 'UP', events: [{
    event_type: 'BULLISH_BOS', available_at_ms: 5 * 3600000 + 500
  }] },
  b2d: { zones: [
    { role: 'SUPPORT', lower_bound: 98, upper_bound: 100 },
    { role: 'RESISTANCE', lower_bound: 105, upper_bound: 108 }
  ] },
  b2e: { lifecycles: [{ status: 'RETEST_SUCCESSFUL', breakout_available_at_ms: 4 * 3600000 + 500 }] }
}] };
const annotations = [{
  sample_id: 'S1', structure: 'UP', reviewer: 'R',
  swing_high_indices: '3', swing_low_indices: '5',
  structure_event: 'BULLISH_BOS', structure_event_index: '4',
  support_zones: '98-100', resistance_zones: '105-108',
  breakout_retest: 'SUCCESSFUL_RETEST'
}];
const result = evaluateStageBAnnotations(answerKey, annotations, { pivotToleranceBars: 1, zoneIouThreshold: 0.8 });
assert.equal(result.reviewed_sample_count, 1);
assert.equal(result.swing_highs.f1, 1);
assert.equal(result.swing_lows.f1, 1);
assert.equal(result.structure_state.accuracy, 1);
assert.equal(result.structure_events.accuracy, 1);
assert.equal(result.support_zones.f1, 1);
assert.equal(result.resistance_zones.f1, 1);
assert.equal(result.breakout_retest.accuracy, 1);
assert.throws(() => evaluateStageBAnnotations(answerKey, [...annotations, annotations[0]]),
  /STAGE_B_ANNOTATION_DUPLICATE_SAMPLE/);
console.log('Stage B blinded annotation evaluator: deterministic assertions PASS');
