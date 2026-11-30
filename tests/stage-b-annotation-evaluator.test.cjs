'use strict';

const assert = require('node:assert/strict');
const {
  parseIndices, parseZones, parseRayPairs, parseCategorySet, matchCategorySets, matchIndices, matchZones, matchRayPairs, evaluateStageBAnnotations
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

assert.deepEqual(parseRayPairs('2-7; 10-18'), [
  { anchor_index_1: 2, anchor_index_2: 7 },
  { anchor_index_1: 10, anchor_index_2: 18 }
]);
assert.throws(() => parseRayPairs('7-2'), /STAGE_B_ANNOTATION_RAY_RANGE_INVALID/);
const rayMetric = matchRayPairs(
  [{ anchor_index_1: 3, anchor_index_2: 8 }],
  [{ anchor_index_1: 2, anchor_index_2: 7 }],
  1
);
assert.equal(rayMetric.f1, 1);
assert.equal(rayMetric.mean_anchor_error_bars, 1);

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
  bar_ohlc: Array.from({ length: 10 }, () => ({ open: 105, high: 110, low: 100, close: 105 })),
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
  b2e: { lifecycles: [{ status: 'RETEST_SUCCESSFUL', breakout_available_at_ms: 4 * 3600000 + 500 }] },
  b2i: { channels: [{ pattern_type: 'RISING_CHANNEL' }], formations: [{ pattern_type: 'SYMMETRICAL_TRIANGLE' }] },
  b2h: { lines: [
    { type: 'RISING_SUPPORT', anchor_index_1: 2, anchor_index_2: 7, anchor_price_1: 100, slope_per_bar: 0, atr_at_second_anchor: 2, state: 'THIRD_TOUCH_CONFIRMED' },
    { type: 'FALLING_RESISTANCE', anchor_index_1: 1, anchor_index_2: 8, anchor_price_1: 110, slope_per_bar: 0, atr_at_second_anchor: 2, state: 'ACTIVE' },
  { type: 'FALLING_SUPPORT', anchor_index_1: 3, anchor_index_2: 6, anchor_price_1: 100, slope_per_bar: 0, atr_at_second_anchor: 2, state: 'ACTIVE' },
  { type: 'RISING_RESISTANCE', anchor_index_1: 4, anchor_index_2: 9, anchor_price_1: 110, slope_per_bar: 0, atr_at_second_anchor: 2, state: 'ACTIVE' }
  ] }
}] };
const annotations = [{
  sample_id: 'S1', structure: 'UP', confidence: '5', reviewer: 'R',
  swing_high_indices: '3', swing_low_indices: '5',
  structure_event: 'BULLISH_BOS', structure_event_index: '4',
  support_zones: '98-100', resistance_zones: '105-108',
  rising_support_rays: '2-7', falling_resistance_rays: '1-8',
  channel_types: 'RISING_CHANNEL', geometric_patterns: 'SYMMETRICAL_TRIANGLE',
  falling_support_rays: '3-6', rising_resistance_rays: '4-9',
  trendline_status: 'BOTH', trendline_confidence: '5',
  breakout_retest: 'SUCCESSFUL_RETEST', breakout_retest_index: '4'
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
assert.equal(result.rising_support_rays.f1, 1);
assert.equal(result.rising_support_rays.mean_anchor_error_bars, 0);
assert.equal(result.rising_support_rays.mean_anchor_price_error_atr, 0);
assert.equal(result.falling_resistance_rays.mean_anchor_price_error_pct, 0);
assert.equal(result.falling_resistance_rays.f1, 1);
assert.equal(result.falling_support_rays.f1, 1);
assert.equal(result.rising_resistance_rays.f1, 1);
assert.equal(result.falling_support_rays.mean_anchor_price_error_atr, 0);
assert.equal(result.rising_resistance_rays.mean_anchor_price_error_pct, 0);
assert.equal(result.channel_types.f1, 1);
assert.equal(result.geometric_patterns.f1, 1);
assert.equal(result.trendline_status.accuracy, 1);
const wickKey = structuredClone(answerKey);
wickKey.samples[0].b2h.lines = [{
  type: 'RISING_SUPPORT', anchor_index_1: 2, anchor_index_2: 7,
  state: 'ACTIVE', events: [{ type: 'WICK_TOUCH', available_at_ms: 8 * 3600000 }]
}];
const wickAnnotation = [{ ...annotations[0], rising_support_rays: '2-7', falling_support_rays: '', rising_resistance_rays: '', falling_resistance_rays: '', trendline_status: 'WICK_ONLY_TEST' }];
const wickResult = evaluateStageBAnnotations(wickKey, wickAnnotation);
assert.equal(wickResult.trendline_status.accuracy, 1);
assert.deepEqual(parseCategorySet('RISING_CHANNEL; RANGE_CHANNEL',
  new Set(['RISING_CHANNEL', 'FALLING_CHANNEL', 'RANGE_CHANNEL']), 'TEST'), {
    ignored: false, values: ['RISING_CHANNEL', 'RANGE_CHANNEL']
  });
assert.deepEqual(matchCategorySets(['RISING_CHANNEL', 'RANGE_CHANNEL'], ['RISING_CHANNEL']), {
  predicted_types: ['RISING_CHANNEL', 'RANGE_CHANNEL'], annotated_types: ['RISING_CHANNEL'],
  matched_types: ['RISING_CHANNEL'], predicted_count: 2, annotated_count: 1,
  true_positive: 1, false_positive: 1, false_negative: 0,
  precision: 0.5, recall: 1, f1: 2 / 3
});

const incompleteResult = evaluateStageBAnnotations(answerKey, [{ sample_id: 'S1', reviewer: 'R' }]);
assert.equal(incompleteResult.reviewed_sample_count, 0);
assert.equal(incompleteResult.incomplete_sample_count, 1);
assert.equal(incompleteResult.missing_sample_count, 0);

const blankPivotAnnotation = [{ ...annotations[0], swing_high_indices: '', swing_low_indices: '' }];
const blankPivotResult = evaluateStageBAnnotations(answerKey, blankPivotAnnotation);
assert.equal(blankPivotResult.swing_highs.precision, null);
assert.equal(blankPivotResult.swing_lows.precision, null);
assert.equal(blankPivotResult.incomplete_sample_count, 1);

const noneAnnotation = [{
  ...annotations[0],
  swing_high_indices: 'NONE', swing_low_indices: 'NONE',
  support_zones: 'NONE', resistance_zones: 'NONE',
  rising_support_rays: 'NONE', falling_support_rays: 'NONE',
  rising_resistance_rays: 'NONE', falling_resistance_rays: 'NONE',
  channel_types: 'NONE', geometric_patterns: 'NONE',
  structure_event: 'NONE', structure_event_index: '',
  breakout_retest: 'NONE', breakout_retest_index: ''
}];
const noneResult = evaluateStageBAnnotations(answerKey, noneAnnotation);
assert.equal(noneResult.reviewed_sample_count, 1);
assert.equal(noneResult.swing_highs.false_positive, 1);
assert.equal(noneResult.channel_types.false_positive, 1);

const unclearAnnotation = [{
  ...annotations[0],
  swing_high_indices: 'UNCLEAR', swing_low_indices: 'UNCLEAR',
  channel_types: 'UNCLEAR', geometric_patterns: 'UNCLEAR',
  structure_event: 'UNCLEAR', structure_event_index: '',
  breakout_retest: 'UNCLEAR', breakout_retest_index: ''
}];
const unclearResult = evaluateStageBAnnotations(answerKey, unclearAnnotation);
assert.equal(unclearResult.reviewed_sample_count, 1);
assert.equal(unclearResult.swing_highs.precision, null);
assert.equal(unclearResult.channel_types.precision, null);

assert.throws(() => evaluateStageBAnnotations(answerKey, [...annotations, annotations[0]]),
  /STAGE_B_ANNOTATION_DUPLICATE_SAMPLE/);
console.log('Stage B blinded annotation evaluator: deterministic assertions PASS');
