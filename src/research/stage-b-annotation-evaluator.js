'use strict';

function parseIndices(value, maxIndex = 259) {
  if (value == null || String(value).trim() === '') return [];
  const values = String(value).split(',').map(part => part.trim());
  const result = values.map(part => {
    if (!/^\d+$/.test(part)) throw new Error('STAGE_B_ANNOTATION_INDEX_INVALID:' + part);
    const number = Number(part);
    if (!Number.isSafeInteger(number) || number < 0 || number > maxIndex) {
      throw new Error('STAGE_B_ANNOTATION_INDEX_OUT_OF_RANGE:' + part);
    }
    return number;
  });
  return [...new Set(result)].sort((a, b) => a - b);
}

function parseZones(value) {
  if (value == null || String(value).trim() === '') return [];
  return String(value).split(';').map(part => {
    const match = part.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*-\s*([0-9]+(?:\.[0-9]+)?)$/);
    if (!match) throw new Error('STAGE_B_ANNOTATION_ZONE_INVALID:' + part);
    const lower = Number(match[1]), upper = Number(match[2]);
    if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower <= 0 || upper < lower) {
      throw new Error('STAGE_B_ANNOTATION_ZONE_RANGE_INVALID:' + part);
    }
    return { lower_bound: lower, upper_bound: upper };
  });
}

function reviewArray(value, parser, maxIndex) {
  const raw = value == null ? '' : String(value).trim().toUpperCase();
  if (!raw) return { status: 'UNREVIEWED', values: null };
  if (['UNCLEAR', 'AMBIGUOUS', 'UNSCORABLE'].includes(raw)) {
    return { status: 'UNCLEAR', values: null };
  }
  if (raw === 'NONE') return { status: 'REVIEWED', values: [] };
  return { status: 'REVIEWED', values: parser(value, maxIndex) };
}
function isAnswered(value) {
  return value != null && String(value).trim() !== '';
}
function isUnscoredCategory(value) {
  return ['UNCLEAR', 'AMBIGUOUS', 'UNSCORABLE'].includes(String(value || '').trim().toUpperCase());
}
function validAnnotatedIndex(value, maxIndex) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return false;
  const number = Number(raw);
  return Number.isSafeInteger(number) && number >= 0 && number <= maxIndex;
}

function parseCategorySet(value, allowed, code) {
  if (value == null || String(value).trim() === '') return { ignored: true, values: [] };
  const raw = String(value).split(';').map(part => part.trim().toUpperCase()).filter(Boolean);
  if (!raw.length) return { ignored: true, values: [] };
  const unscored = raw.filter(value => ['UNCLEAR', 'OTHER', 'AMBIGUOUS', 'UNSCORABLE'].includes(value));
  if (unscored.length) {
    if (raw.length !== 1) throw new Error(code + '_UNSCORABLE_MIXED_WITH_LABELS');
    return { ignored: true, values: [] };
  }
  if (raw.includes('NONE')) {
    if (raw.length !== 1) throw new Error(code + '_NONE_MIXED_WITH_LABELS');
    return { ignored: false, values: [] };
  }
  const invalid = raw.filter(value => !allowed.has(value));
  if (invalid.length) throw new Error(code + '_INVALID:' + invalid.join(','));
  return { ignored: false, values: [...new Set(raw)] };
}

function matchCategorySets(predicted, annotated) {
  const p = [...new Set(predicted)], a = [...new Set(annotated)];
  const actualSet = new Set(a), predictedSet = new Set(p);
  const matched = p.filter(value => actualSet.has(value));
  const tp = matched.length, fp = p.length - tp, fn = a.length - tp;
  const precision = tp + fp ? tp / (tp + fp) : (fn === 0 ? 1 : 0);
  const recall = tp + fn ? tp / (tp + fn) : (fp === 0 ? 1 : 0);
  return { predicted_types: p, annotated_types: a, matched_types: matched,
    predicted_count: p.length, annotated_count: a.length,
    true_positive: tp, false_positive: fp, false_negative: fn,
    precision, recall, f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 };
}

function parseRayPairs(value, maxIndex = 259) {
  if (value == null || String(value).trim() === '') return [];
  return String(value).split(';').map(part => {
    const match = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
    if (!match) throw new Error('STAGE_B_ANNOTATION_RAY_INVALID:' + part);
    const first = Number(match[1]), second = Number(match[2]);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(second) ||
        first < 0 || second <= first || second > maxIndex) {
      throw new Error('STAGE_B_ANNOTATION_RAY_RANGE_INVALID:' + part);
    }
    return { anchor_index_1: first, anchor_index_2: second };
  });
}

function matchRayPairs(predicted, annotated, toleranceBars = 2, options = {}) {
  if (!Number.isSafeInteger(toleranceBars) || toleranceBars < 0) {
    throw new Error('STAGE_B_RAY_TOLERANCE_INVALID');
  }
  const candidates = [];
  predicted.forEach((p, pi) => annotated.forEach((a, ai) => {
    const error1 = Math.abs(p.anchor_index_1 - a.anchor_index_1);
    const error2 = Math.abs(p.anchor_index_2 - a.anchor_index_2);
    if (error1 <= toleranceBars && error2 <= toleranceBars) {
      candidates.push({ predicted_index: pi, annotated_index: ai, error1, error2,
        mean_anchor_error_bars: (error1 + error2) / 2 });
    }
  }));
  candidates.sort((a, b) => a.mean_anchor_error_bars - b.mean_anchor_error_bars ||
    a.predicted_index - b.predicted_index || a.annotated_index - b.annotated_index);
  const usedPredicted = new Set(), usedAnnotated = new Set(), pairs = [];
  for (const candidate of candidates) {
    if (usedPredicted.has(candidate.predicted_index) || usedAnnotated.has(candidate.annotated_index)) continue;
    usedPredicted.add(candidate.predicted_index);
    usedAnnotated.add(candidate.annotated_index);
    pairs.push(candidate);
  }
  const tp = pairs.length, fp = predicted.length - tp, fn = annotated.length - tp;
  const barOhlc = Array.isArray(options.barOhlc) ? options.barOhlc : [];
  const enrichedPairs = pairs.map(pair => {
    const line = predicted[pair.predicted_index];
    const manual = annotated[pair.annotated_index];
    if (!Number.isFinite(line.anchor_price_1) || !Number.isFinite(line.slope_per_bar) ||
        !Number.isFinite(line.atr_at_second_anchor) || line.atr_at_second_anchor <= 0 ||
        !barOhlc.length) return pair;
    const field = line.type.endsWith('_SUPPORT') ? 'low' : 'high';
    const indices = [manual.anchor_index_1, manual.anchor_index_2];
    const errors = indices.map(index => {
      const candle = barOhlc[index];
      const actual = candle && candle[field];
      const projected = line.anchor_price_1 + line.slope_per_bar * (index - line.anchor_index_1);
      if (!Number.isFinite(actual) || actual <= 0 || !Number.isFinite(projected)) return null;
      return { absolute_price_error: Math.abs(projected - actual),
        relative_error_pct: Math.abs(projected - actual) / actual * 100,
        error_atr: Math.abs(projected - actual) / line.atr_at_second_anchor };
    });
    if (errors.some(error => !error)) return pair;
    return { ...pair,
      mean_anchor_price_error_pct: errors.reduce((sum, error) => sum + error.relative_error_pct, 0) / errors.length,
      mean_anchor_price_error_atr: errors.reduce((sum, error) => sum + error.error_atr, 0) / errors.length,
      anchor_price_errors: errors
    };
  });
  const pricePct = enrichedPairs.map(pair => pair.mean_anchor_price_error_pct).filter(Number.isFinite);
  const priceAtr = enrichedPairs.map(pair => pair.mean_anchor_price_error_atr).filter(Number.isFinite);
  const precision = tp + fp ? tp / (tp + fp) : (fn === 0 ? 1 : 0);
  const recall = tp + fn ? tp / (tp + fn) : (fp === 0 ? 1 : 0);
  return { predicted_count: predicted.length, annotated_count: annotated.length,
    true_positive: tp, false_positive: fp, false_negative: fn,
    precision, recall, f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0,
    mean_anchor_error_bars: tp ? enrichedPairs.reduce((sum, pair) => sum + pair.mean_anchor_error_bars, 0) / tp : null,
    mean_anchor_price_error_pct: pricePct.length ? pricePct.reduce((a,b)=>a+b,0)/pricePct.length : null,
    mean_anchor_price_error_atr: priceAtr.length ? priceAtr.reduce((a,b)=>a+b,0)/priceAtr.length : null,
    matched_pairs: enrichedPairs };
}

function expectedTrendlineStatus(sample) {
  const lines = sample.b2h && Array.isArray(sample.b2h.lines) ? sample.b2h.lines : [];
  if (!lines.length) return 'NONE';
  const activeLines = lines.filter(line =>
    line.state === 'ACTIVE' || line.state === 'THIRD_TOUCH_CONFIRMED');
  if (activeLines.length) {
    const hasConfirmedContact = activeLines.some(line =>
      (line.events || []).some(event =>
        ['LINE_CONTACT', 'CLOSE_HOLD', 'THIRD_TOUCH_CONFIRMED'].includes(event.type)));
    const hasWickTouch = activeLines.some(line =>
      (line.events || []).some(event => event.type === 'WICK_TOUCH'));
    if (hasWickTouch && !hasConfirmedContact) return 'WICK_ONLY_TEST';
    const hasSupport = activeLines.some(line => line.type.endsWith('_SUPPORT'));
    const hasResistance = activeLines.some(line => line.type.endsWith('_RESISTANCE'));
    if (hasSupport && hasResistance) return 'BOTH';
    if (hasSupport) return 'VALID_SUPPORT';
    if (hasResistance) return 'VALID_RESISTANCE';
  }
  if (lines.some(line => line.state === 'RECLAIMED')) return 'RECLAIMED';
  if (lines.some(line => line.state === 'BROKEN' || line.state === 'BROKEN_AGAIN')) return 'CLOSE_BREAK';
  return 'NONE';
}

function matchIndices(predicted, annotated, toleranceBars = 2) {
  if (!Number.isSafeInteger(toleranceBars) || toleranceBars < 0) {
    throw new Error('STAGE_B_INDEX_TOLERANCE_INVALID');
  }
  const p = [...new Set(predicted)].sort((a, b) => a - b);
  const a = [...new Set(annotated)].sort((x, y) => x - y);
  const pairs = [];
  const used = new Set();
  for (const prediction of p) {
    let best = -1, distance = Infinity;
    for (let i = 0; i < a.length; i++) {
      if (used.has(i)) continue;
      const delta = Math.abs(prediction - a[i]);
      if (delta <= toleranceBars && delta < distance) {
        best = i;
        distance = delta;
      }
    }
    if (best >= 0) {
      used.add(best);
      pairs.push({ predicted_index: prediction, annotated_index: a[best], absolute_error_bars: distance });
    }
  }
  const tp = pairs.length, fp = p.length - tp, fn = a.length - tp;
  const precision = tp + fp ? tp / (tp + fp) : (fn === 0 ? 1 : 0);
  const recall = tp + fn ? tp / (tp + fn) : (fp === 0 ? 1 : 0);
  return {
    predicted_count: p.length, annotated_count: a.length, true_positive: tp,
    false_positive: fp, false_negative: fn, precision, recall,
    f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0,
    mean_absolute_index_error_bars: tp
      ? pairs.reduce((sum, pair) => sum + pair.absolute_error_bars, 0) / tp : null,
    matched_pairs: pairs
  };
}

function intervalIoU(a, b) {
  const intersection = Math.max(0, Math.min(a.upper_bound, b.upper_bound) -
    Math.max(a.lower_bound, b.lower_bound));
  const union = Math.max(a.upper_bound, b.upper_bound) - Math.min(a.lower_bound, b.lower_bound);
  if (union === 0) return a.lower_bound === b.lower_bound ? 1 : 0;
  return intersection / union;
}

function matchZones(predicted, annotated, threshold = 0.5) {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error('STAGE_B_ZONE_IOU_THRESHOLD_INVALID');
  }
  const candidates = [];
  predicted.forEach((p, pi) => annotated.forEach((a, ai) => {
    const iou = intervalIoU(p, a);
    if (iou >= threshold) candidates.push({ predicted_index: pi, annotated_index: ai, iou });
  }));
  candidates.sort((a, b) => b.iou - a.iou || a.predicted_index - b.predicted_index ||
    a.annotated_index - b.annotated_index);
  const usedPredicted = new Set(), usedAnnotated = new Set(), pairs = [];
  for (const candidate of candidates) {
    if (usedPredicted.has(candidate.predicted_index) || usedAnnotated.has(candidate.annotated_index)) continue;
    usedPredicted.add(candidate.predicted_index);
    usedAnnotated.add(candidate.annotated_index);
    pairs.push(candidate);
  }
  const tp = pairs.length, fp = predicted.length - tp, fn = annotated.length - tp;
  const precision = tp + fp ? tp / (tp + fp) : (fn === 0 ? 1 : 0);
  const recall = tp + fn ? tp / (tp + fn) : (fp === 0 ? 1 : 0);
  return {
    predicted_count: predicted.length, annotated_count: annotated.length,
    true_positive: tp, false_positive: fp, false_negative: fn,
    precision, recall, f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0,
    mean_iou: tp ? pairs.reduce((sum, pair) => sum + pair.iou, 0) / tp : null,
    matched_pairs: pairs
  };
}

function categoryMetrics(pairs) {
  const confusion = {};
  let correct = 0;
  for (const pair of pairs) {
    confusion[pair.actual] ||= {};
    confusion[pair.actual][pair.predicted] = (confusion[pair.actual][pair.predicted] || 0) + 1;
    if (pair.actual === pair.predicted) correct++;
  }
  return { n: pairs.length, correct, accuracy: pairs.length ? correct / pairs.length : null, confusion };
}

function eventIndex(event, barTimes, finalityLagMs = 500) {
  if (!Number.isSafeInteger(event.available_at_ms)) return null;
  const targetClose = event.available_at_ms - finalityLagMs;
  const index = barTimes.findIndex(bar => bar.close_time_ms === targetClose);
  return index >= 0 ? index : null;
}

function expectedBreakoutLabel(sample) {
  const b2e = sample.b2e || {};
  const lifecycles = Array.isArray(b2e.lifecycles) ? b2e.lifecycles : [];
  const unmatched = Array.isArray(b2e.unmatched_breakouts) ? b2e.unmatched_breakouts : [];
  const events = [
    ...lifecycles.map(item => ({
      kind: 'LIFECYCLE', item,
      time: item.confirmation && item.confirmation.available_at_ms || item.breakout_available_at_ms || 0
    })),
    ...unmatched.map(item => ({
      kind: 'UNMATCHED', item,
      time: item.break_close_time_ms || 0
    }))
  ].sort((a, b) => b.time - a.time);
  const latest = events[0];
  if (!latest) return 'NONE';
  if (latest.kind === 'LIFECYCLE') {
    const item = latest.item;
    if (item.status === 'RETEST_SUCCESSFUL') return 'SUCCESSFUL_RETEST';
    if (item.status === 'RETEST_FAILED') return item.touch ? 'FAILED_RETEST' : 'FALSE_BREAKOUT';
    if (item.status === 'WAITING_RETEST' || item.status === 'RETEST_PENDING_CONFIRMATION') return 'WAITING_RETEST';
    if (item.status === 'RETEST_EXPIRED' || item.status === 'RETEST_UNRESOLVED') return 'UNCLEAR';
  }
  const eventType = latest.item.event_type;
  if (eventType === 'INITIAL_BULLISH_BREAK' || eventType === 'BULLISH_BOS' || eventType === 'BULLISH_CHOCH') return 'BULLISH_BREAKOUT';
  if (eventType === 'INITIAL_BEARISH_BREAK' || eventType === 'BEARISH_BOS' || eventType === 'BEARISH_CHOCH') return 'BEARISH_BREAKOUT';
  return 'NONE';
}

function evaluateStageBAnnotations(answerKey, annotations, options = {}) {
  if (!answerKey || !Array.isArray(answerKey.samples) || !Array.isArray(annotations)) {
    throw new Error('STAGE_B_ANNOTATION_INPUT_INVALID');
  }
  const toleranceBars = options.pivotToleranceBars == null ? 2 : options.pivotToleranceBars;
  const zoneIouThreshold = options.zoneIouThreshold == null ? 0.5 : options.zoneIouThreshold;
  const byId = new Map();
  for (const row of annotations) {
    if (!row || typeof row.sample_id !== 'string' || !row.sample_id) throw new Error('STAGE_B_ANNOTATION_SAMPLE_ID_INVALID');
    if (byId.has(row.sample_id)) throw new Error('STAGE_B_ANNOTATION_DUPLICATE_SAMPLE:' + row.sample_id);
    byId.set(row.sample_id, row);
  }
  const knownIds = new Set(answerKey.samples.map(sample => sample.sample_id));
  for (const id of byId.keys()) if (!knownIds.has(id)) throw new Error('STAGE_B_ANNOTATION_UNKNOWN_SAMPLE:' + id);

  const pivotHigh = [], pivotLow = [], structure = [], events = [], support = [], resistance = [],
    risingRays = [], fallingSupportRays = [], risingResistanceRays = [], fallingResistanceRays = [], trendlineStatus = [], breakout = [],
    channelTypes = [], geometricPatterns = [];
  const sampleResults = [];
  let reviewed = 0, missing = 0, incomplete = 0;
  for (const sample of answerKey.samples) {
    const annotation = byId.get(sample.sample_id);
    if (!annotation) { missing++; continue; }
    const maxIndex = Array.isArray(sample.bar_times) ? sample.bar_times.length - 1 : 259;
    const requiredReviewFields = [
      'structure', 'confidence', 'reviewer', 'swing_high_indices', 'swing_low_indices',
      'structure_event', 'support_zones', 'resistance_zones',
      'rising_support_rays', 'falling_support_rays', 'rising_resistance_rays', 'falling_resistance_rays',
      'trendline_status', 'trendline_confidence', 'channel_types', 'geometric_patterns', 'breakout_retest'
    ];
    const requiredAnswered = requiredReviewFields.every(key => isAnswered(annotation[key]));
    const structureIndexComplete = isUnscoredCategory(annotation.structure_event) ||
      String(annotation.structure_event || '').trim().toUpperCase() === 'NONE' ||
      validAnnotatedIndex(annotation.structure_event_index, maxIndex);
    const breakoutIndexComplete = isUnscoredCategory(annotation.breakout_retest) ||
      String(annotation.breakout_retest || '').trim().toUpperCase() === 'NONE' ||
      validAnnotatedIndex(annotation.breakout_retest_index, maxIndex);
    if (requiredAnswered && structureIndexComplete && breakoutIndexComplete) reviewed++;
    else incomplete++;

    const highReview = reviewArray(annotation.swing_high_indices, parseIndices, maxIndex);
    const lowReview = reviewArray(annotation.swing_low_indices, parseIndices, maxIndex);
    const annotatedHighs = highReview.values;
    const annotatedLows = lowReview.values;
    const predictedHighs = (sample.b2a && sample.b2a.pivots || [])
      .filter(p => p.type === 'SWING_HIGH').map(p => p.source_index);
    const predictedLows = (sample.b2a && sample.b2a.pivots || [])
      .filter(p => p.type === 'SWING_LOW').map(p => p.source_index);
    const highMetric = highReview.status === 'REVIEWED'
      ? matchIndices(predictedHighs, annotatedHighs, toleranceBars) : null;
    const lowMetric = lowReview.status === 'REVIEWED'
      ? matchIndices(predictedLows, annotatedLows, toleranceBars) : null;
    if (highMetric) pivotHigh.push(highMetric);
    if (lowMetric) pivotLow.push(lowMetric);

    const engineState = sample.b2c && sample.b2c.structure_state || 'UNKNOWN';
    if (annotation.structure && annotation.structure !== 'UNCLEAR') {
      structure.push({ actual: annotation.structure, predicted:
        engineState === 'UP' || engineState === 'DOWN' || engineState === 'RANGE' ||
        engineState === 'UNESTABLISHED' ? engineState : 'UNKNOWN' });
    }

    const predictedEvents = (sample.b2c && sample.b2c.events || []).map(event => ({
      type: event.event_type, index: eventIndex(event, sample.bar_times || [], options.finalityLagMs == null ? 500 : options.finalityLagMs)
    })).filter(event => event.index != null);
    const humanEvent = annotation.structure_event || '';
    if (humanEvent && humanEvent !== 'UNCLEAR') {
      const annotatedEventIndex = annotation.structure_event_index == null ||
        String(annotation.structure_event_index).trim() === '' ? null : Number(annotation.structure_event_index);
      const nearestEvent = annotatedEventIndex != null && Number.isSafeInteger(annotatedEventIndex)
        ? predictedEvents.slice().sort((a, b) =>
            Math.abs(a.index - annotatedEventIndex) - Math.abs(b.index - annotatedEventIndex))[0] || null
        : predictedEvents.slice().sort((a, b) => b.index - a.index)[0] || null;
      events.push({ actual: humanEvent, predicted: nearestEvent ? nearestEvent.type : 'NONE',
        index_error_bars: nearestEvent && annotatedEventIndex != null
          ? Math.abs(nearestEvent.index - annotatedEventIndex) : null });
    }

    const predictedSupport = (sample.b2d && sample.b2d.zones || [])
      .filter(zone => zone.role === 'SUPPORT').map(zone => ({
        lower_bound: zone.lower_bound, upper_bound: zone.upper_bound
      }));
    const predictedResistance = (sample.b2d && sample.b2d.zones || [])
      .filter(zone => zone.role === 'RESISTANCE').map(zone => ({
        lower_bound: zone.lower_bound, upper_bound: zone.upper_bound
      }));
    const supportReview = reviewArray(annotation.support_zones, parseZones);
    const resistanceReview = reviewArray(annotation.resistance_zones, parseZones);
    const annotatedSupport = supportReview.values;
    const annotatedResistance = resistanceReview.values;
    const supportMetric = supportReview.status === 'REVIEWED'
      ? matchZones(predictedSupport, annotatedSupport, zoneIouThreshold) : null;
    const resistanceMetric = resistanceReview.status === 'REVIEWED'
      ? matchZones(predictedResistance, annotatedResistance, zoneIouThreshold) : null;
    if (supportMetric) support.push(supportMetric);
    if (resistanceMetric) resistance.push(resistanceMetric);

    const predictedLines = sample.b2h && Array.isArray(sample.b2h.lines) ? sample.b2h.lines : [];
    const predictedRisingSupport = predictedLines.filter(line => line.type === 'RISING_SUPPORT');
    const predictedFallingSupport = predictedLines.filter(line => line.type === 'FALLING_SUPPORT');
    const predictedRisingResistance = predictedLines.filter(line => line.type === 'RISING_RESISTANCE');
    const predictedFallingResistance = predictedLines.filter(line => line.type === 'FALLING_RESISTANCE');
    const risingSupportReview = reviewArray(annotation.rising_support_rays, parseRayPairs, maxIndex);
    const fallingSupportReview = reviewArray(annotation.falling_support_rays, parseRayPairs, maxIndex);
    const risingResistanceReview = reviewArray(annotation.rising_resistance_rays, parseRayPairs, maxIndex);
    const fallingResistanceReview = reviewArray(annotation.falling_resistance_rays, parseRayPairs, maxIndex);
    const risingSupportMetric = risingSupportReview.status === 'REVIEWED'
      ? matchRayPairs(predictedRisingSupport, risingSupportReview.values, toleranceBars, { barOhlc: sample.bar_ohlc }) : null;
    const fallingSupportMetric = fallingSupportReview.status === 'REVIEWED'
      ? matchRayPairs(predictedFallingSupport, fallingSupportReview.values, toleranceBars, { barOhlc: sample.bar_ohlc }) : null;
    const risingResistanceMetric = risingResistanceReview.status === 'REVIEWED'
      ? matchRayPairs(predictedRisingResistance, risingResistanceReview.values, toleranceBars, { barOhlc: sample.bar_ohlc }) : null;
    const fallingResistanceMetric = fallingResistanceReview.status === 'REVIEWED'
      ? matchRayPairs(predictedFallingResistance, fallingResistanceReview.values, toleranceBars, { barOhlc: sample.bar_ohlc }) : null;
    if (risingSupportMetric) risingRays.push(risingSupportMetric);
    if (fallingSupportMetric) fallingSupportRays.push(fallingSupportMetric);
    if (risingResistanceMetric) risingResistanceRays.push(risingResistanceMetric);
    if (fallingResistanceMetric) fallingResistanceRays.push(fallingResistanceMetric);
    const predictedChannels = (sample.b2i && sample.b2i.channels || []).map(item => item.pattern_type);
    const predictedFormations = (sample.b2i && sample.b2i.formations || []).map(item => item.pattern_type);
    const channelLabels = parseCategorySet(annotation.channel_types,
      new Set(['RISING_CHANNEL', 'FALLING_CHANNEL', 'RANGE_CHANNEL']), 'STAGE_B_CHANNEL_TYPE');
    const formationLabels = parseCategorySet(annotation.geometric_patterns,
      new Set(['SYMMETRICAL_TRIANGLE', 'ASCENDING_TRIANGLE', 'DESCENDING_TRIANGLE', 'RISING_WEDGE', 'FALLING_WEDGE']), 'STAGE_B_GEOMETRIC_PATTERN');
    const channelMetric = channelLabels.ignored ? null : matchCategorySets(predictedChannels, channelLabels.values);
    const formationMetric = formationLabels.ignored ? null : matchCategorySets(predictedFormations, formationLabels.values);
    if (channelMetric) channelTypes.push(channelMetric);
    if (formationMetric) geometricPatterns.push(formationMetric);

    const humanTrendlineStatus = annotation.trendline_status || '';
    if (humanTrendlineStatus && humanTrendlineStatus !== 'UNCLEAR') {
      trendlineStatus.push({ actual: humanTrendlineStatus, predicted: expectedTrendlineStatus(sample) });
    }

    const humanBreakout = annotation.breakout_retest || '';
    if (humanBreakout && humanBreakout !== 'UNCLEAR') {
      breakout.push({ actual: humanBreakout, predicted: expectedBreakoutLabel(sample) });
    }
    sampleResults.push({
      sample_id: sample.sample_id, symbol: sample.symbol, timeframe: sample.timeframe,
      swing_highs: highMetric, swing_lows: lowMetric,
      structure_state: { human: annotation.structure || null, engine: engineState },
      predicted_structure_events: predictedEvents,
      zone_metrics: { support: supportMetric, resistance: resistanceMetric },
      trendlines: { rising_support: risingSupportMetric, falling_support: fallingSupportMetric,
        rising_resistance: risingResistanceMetric, falling_resistance: fallingResistanceMetric,
        human_status: humanTrendlineStatus || null, engine_status: expectedTrendlineStatus(sample) },
      geometric_patterns: { channels: channelMetric, formations: formationMetric,
        engine_channels: predictedChannels, engine_formations: predictedFormations },
      breakout_retest: { human: humanBreakout || null, engine: expectedBreakoutLabel(sample) }
    });
  }
  const aggregate = metrics => {
    if (!metrics.length) return { tp: 0, fp: 0, fn: 0, precision: null, recall: null, f1: null,
      mean_anchor_error_bars: null, mean_anchor_price_error_pct: null,
      mean_anchor_price_error_atr: null, mean_absolute_index_error_bars: null, mean_iou: null };
    const total = metrics.reduce((acc, metric) => ({
      tp: acc.tp + metric.true_positive, fp: acc.fp + metric.false_positive,
      fn: acc.fn + metric.false_negative
    }), { tp: 0, fp: 0, fn: 0 });
    const precision = total.tp + total.fp ? total.tp / (total.tp + total.fp) : (total.fn === 0 ? 1 : 0);
    const recall = total.tp + total.fn ? total.tp / (total.tp + total.fn) : (total.fp === 0 ? 1 : 0);
    const weightedMean = key => total.tp ? metrics.reduce((sum, metric) =>
      sum + (Number.isFinite(metric[key]) ? metric[key] * metric.true_positive : 0), 0) / total.tp : null;
    return { ...total, precision, recall,
      f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0,
      mean_anchor_error_bars: weightedMean('mean_anchor_error_bars'),
      mean_anchor_price_error_pct: weightedMean('mean_anchor_price_error_pct'),
      mean_anchor_price_error_atr: weightedMean('mean_anchor_price_error_atr'),
      mean_absolute_index_error_bars: weightedMean('mean_absolute_index_error_bars'),
      mean_iou: weightedMean('mean_iou') };
  };
  return {
    version: 'stage-b-annotation-evaluation-v2',
    annotation_count: annotations.length, expected_sample_count: answerKey.samples.length,
    reviewed_sample_count: reviewed, incomplete_sample_count: incomplete, missing_sample_count: missing,
    swing_highs: aggregate(pivotHigh), swing_lows: aggregate(pivotLow),
    structure_state: categoryMetrics(structure), structure_events: categoryMetrics(events),
    structure_event_timing: (() => { const values = events.map(x => x.index_error_bars).filter(Number.isFinite); return { n: values.length, mean_absolute_error_bars: values.length ? values.reduce((a,b)=>a+b,0)/values.length : null, within_tolerance_count: values.filter(x=>x<=toleranceBars).length, within_tolerance_rate: values.length ? values.filter(x=>x<=toleranceBars).length/values.length : null }; })(),
    support_zones: aggregate(support), resistance_zones: aggregate(resistance),
    rising_support_rays: aggregate(risingRays), falling_support_rays: aggregate(fallingSupportRays),
    rising_resistance_rays: aggregate(risingResistanceRays), falling_resistance_rays: aggregate(fallingResistanceRays),
    channel_types: aggregate(channelTypes), geometric_patterns: aggregate(geometricPatterns),
    trendline_status: categoryMetrics(trendlineStatus),
    breakout_retest: categoryMetrics(breakout), samples: sampleResults,
    limitations: [
      'The answer key is an engine output, not human ground truth; this report measures agreement with the engine only.',
      'Pivot matching uses a fixed bar tolerance and does not score price-distance error.',
      'Zone matching uses interval intersection-over-union, not a volatility-normalized price-distance metric.',
      'B2-H ray matching scores anchor-index pairs within the configured bar tolerance and anchor-price deviation against the annotated candle low/high, normalized by the model ATR; it does not score full-ray slope error.',
      'Blank fields are unreviewed; NONE is an explicit negative label; UNCLEAR/AMBIGUOUS/UNSCORABLE fields are excluded from agreement metrics.'
    ]
  };
}

module.exports = { parseIndices, parseZones, parseRayPairs, parseCategorySet, matchCategorySets, matchIndices, matchZones, matchRayPairs, evaluateStageBAnnotations };
