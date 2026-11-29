'use strict';

// B2-H parallel channels: read-only geometry derived from a confirmed B2-H ray
// plus two causally available opposite-side swing pivots.
(function attachB2HChannels(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.B2HParallelChannelEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createB2HParallelChannelEngine() {
  const ENGINE_VERSION = '1.0.0-b2h-channel';
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const CLOSED_STATES = new Set(['CONFIRMED', 'TIME_DERIVED']);
  const USABLE_RAY_STATES = new Set(['ACTIVE', 'THIRD_TOUCH_CONFIRMED']);

  const freezeDeep = value => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    Object.keys(value).forEach(key => freezeDeep(value[key]));
    return value;
  };
  const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const blocked = (code, meta = {}) => freezeDeep({
    engine_version: ENGINE_VERSION, policy_version: meta.policyVersion || null, status: 'INVALID',
    admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
    snapshot_id: meta.snapshotId || null, symbol: meta.symbol || null,
    timeframe: meta.timeframe || null, analysis_as_of_ms: meta.asOf ?? null,
    channels: [], candidate_channels: [], diagnostics: { pivot_count: 0, candidate_count: 0, rejected_count: 0, rejections: {} }
  });

  function validatePolicy(p) {
    if (!isObject(p) || typeof p.version !== 'string' || !p.version.trim()) return 'POLICY_VERSION_INVALID';
    for (const key of ['b1_contract_version','b1_validator_version','b1_quality_policy_version','b2a_engine_version','b2a_policy_version','b2b_engine_version','b2b_policy_version','b2h_engine_version','b2h_policy_version']) {
      if (typeof p[key] !== 'string' || !p[key].trim()) return 'POLICY_BINDING_MISSING_' + key.toUpperCase();
    }
    const ints = ['atr_period','min_boundary_pivot_separation_bars','max_boundary_pivot_separation_bars','max_channel_age_bars','max_active_channels_per_side','max_channel_lifetime_bars'];
    for (const key of ints) if (!Number.isSafeInteger(p[key]) || p[key] < 1) return 'POLICY_INVALID_' + key.toUpperCase();
    if (!Number.isSafeInteger(p.finality_safety_lag_ms) || p.finality_safety_lag_ms < 0) return 'POLICY_INVALID_FINALITY_SAFETY_LAG_MS';
    for (const key of ['min_channel_width_atr','max_channel_width_atr','max_width_spread_atr','boundary_touch_tolerance_atr','break_buffer_atr','near_boundary_atr']) {
      if (!Number.isFinite(p[key]) || p[key] <= 0) return 'POLICY_INVALID_' + key.toUpperCase();
    }
    if (p.min_channel_width_atr >= p.max_channel_width_atr) return 'POLICY_WIDTH_RANGE_INVALID';
    if (p.min_boundary_pivot_separation_bars >= p.max_boundary_pivot_separation_bars) return 'POLICY_PIVOT_SEPARATION_RANGE_INVALID';
    return null;
  }

  function trueRange(c, prevClose) {
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  }
  function atrAt(candles, index, period) {
    const start = index - period + 1;
    if (start < 1) return null;
    let sum = 0;
    for (let i = start; i <= index; i++) sum += trueRange(candles[i], candles[i - 1].close);
    const value = sum / period;
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  function linePrice(line, index) {
    return line.anchor_price_1 + line.slope_per_bar * (index - line.anchor_index_1);
  }
  function channelId(baseLine, a, b, policyVersion) {
    return ['B2HCH', policyVersion, baseLine.line_id, a.pivot_id, b.pivot_id].join(':');
  }
  function event(type, candle, availableAt, lag, extra = {}) {
    return Object.freeze({ type, candle_time_ms: candle.close_time_ms, available_at_ms: candle.close_time_ms + lag, source_time_ms: candle.open_time_ms, channel_available_at_ms: availableAt, ...extra });
  }

  function analyze({ policy, snapshot, quality_report, b2a_result, b2b_result, b2h_result, timeframe, analysis_as_of_ms }) {
    const asOf = analysis_as_of_ms;
    const meta = { policyVersion: policy?.version, snapshotId: snapshot?.snapshot_id, symbol: snapshot?.canonical_symbol, timeframe, asOf };
    const policyError = validatePolicy(policy);
    if (policyError) return blocked(policyError, meta);
    if (!isObject(snapshot) || !isObject(quality_report) || !isObject(b2a_result) || !isObject(b2b_result) || !isObject(b2h_result)) return blocked('INPUT_MISSING', meta);
    if (!Number.isSafeInteger(asOf) || asOf !== snapshot.analysis_as_of_ms || snapshot.provider_server_time_ms !== asOf) return blocked('ANALYSIS_CUTOFF_MISMATCH', meta);
    if (!TIMEFRAME_MS[timeframe] || quality_report.status !== 'VALID' || quality_report.snapshot_id !== snapshot.snapshot_id) return blocked('B1_QUALITY_OR_TIMEFRAME_INVALID', meta);
    if (quality_report.validator_version !== policy.b1_validator_version || quality_report.policy_version !== policy.b1_quality_policy_version || quality_report.symbol !== snapshot.canonical_symbol || quality_report.timeframe !== timeframe) return blocked('B1_QUALITY_BINDING_MISMATCH', meta);
    if (snapshot.contract_version !== policy.b1_contract_version || snapshot.market_type !== 'linear_perpetual') return blocked('B1_SNAPSHOT_CONTRACT_MISMATCH', meta);
    if (b2a_result.status !== 'VALID' || b2a_result.snapshot_id !== snapshot.snapshot_id || b2a_result.engine_version !== policy.b2a_engine_version || b2a_result.policy_version !== policy.b2a_policy_version) return blocked('B2A_IDENTITY_MISMATCH', meta);
    if (b2b_result.status !== 'VALID' || b2b_result.snapshot_id !== snapshot.snapshot_id || b2b_result.engine_version !== policy.b2b_engine_version || b2b_result.policy_version !== policy.b2b_policy_version) return blocked('B2B_IDENTITY_MISMATCH', meta);
    if (b2h_result.status !== 'VALID' || b2h_result.snapshot_id !== snapshot.snapshot_id || b2h_result.engine_version !== policy.b2h_engine_version || b2h_result.policy_version !== policy.b2h_policy_version || b2h_result.symbol !== snapshot.canonical_symbol || b2h_result.timeframe !== timeframe || b2h_result.analysis_as_of_ms !== asOf) return blocked('B2H_IDENTITY_MISMATCH', meta);
    if (b2h_result.admission?.b2b_engine_version !== b2b_result.engine_version || b2h_result.admission?.b2b_policy_version !== b2b_result.policy_version) return blocked('B2H_UPSTREAM_BINDING_MISMATCH', meta);

    const candles = snapshot.candles_by_timeframe?.[timeframe];
    if (!Array.isArray(candles) || candles.length < policy.atr_period + 3) return blocked('CANDLES_INSUFFICIENT', meta);
    const step = TIMEFRAME_MS[timeframe], candleIndex = new Map();
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (!isObject(c) || !Number.isSafeInteger(c.open_time_ms) || !Number.isSafeInteger(c.close_time_ms) || c.close_time_ms !== c.open_time_ms + step) return blocked('CANDLE_TIME_INVALID', meta);
      if (i && c.open_time_ms - candles[i - 1].open_time_ms !== step) return blocked('CANDLE_GAP_OR_OVERLAP', meta);
      if (!CLOSED_STATES.has(c.closed_state) || c.close_time_ms + policy.finality_safety_lag_ms > asOf) return blocked('CANDLE_NOT_FINAL', meta);
      if (![c.open,c.high,c.low,c.close,c.volume_base,c.volume_quote].every(Number.isFinite) || c.open <= 0 || c.low <= 0 || c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high) || c.volume_base < 0 || c.volume_quote < 0) return blocked('CANDLE_OHLCV_INVALID', meta);
      candleIndex.set(c.open_time_ms, i);
    }
    const atrValues = candles.map((_, i) => atrAt(candles, i, policy.atr_period));
    const sequence = b2b_result.sequence_history;
    if (!Array.isArray(sequence)) return blocked('B2B_SEQUENCE_HISTORY_MISSING', meta);
    const pivots = [];
    let priorAvailability = -Infinity;
    for (const p of sequence) {
      if (!isObject(p) || !Number.isSafeInteger(p.source_time_ms) || !Number.isSafeInteger(p.available_at_ms) || !Number.isSafeInteger(p.confirmed_at_ms)) return blocked('B2B_SEQUENCE_PIVOT_INVALID', meta);
      if (p.available_at_ms < priorAvailability) return blocked('B2B_SEQUENCE_ORDER_INVALID', meta);
      priorAvailability = p.available_at_ms;
      if (p.available_at_ms > asOf || p.sequence_status !== 'ACCEPTED_AT_AVAILABILITY') continue;
      const idx = candleIndex.get(p.source_time_ms);
      if (!Number.isInteger(idx)) return blocked('PIVOT_SOURCE_CANDLE_MISSING', meta);
      const c = candles[idx], expected = p.type === 'SWING_HIGH' ? c.high : p.type === 'SWING_LOW' ? c.low : NaN;
      if (!Number.isFinite(expected) || p.price !== expected || p.available_at_ms !== p.confirmed_at_ms + policy.finality_safety_lag_ms) return blocked('PIVOT_PROVENANCE_MISMATCH', meta);
      pivots.push({ ...p, index: idx });
    }

    const baseLines = b2h_result.lines.filter(line => line.type === 'RISING_SUPPORT' || line.type === 'FALLING_RESISTANCE');
    const candidates = [], rejected = [];
    for (const base of baseLines) {
      const rising = base.type === 'RISING_SUPPORT';
      const oppositeType = rising ? 'SWING_HIGH' : 'SWING_LOW';
      const baseStart = base.anchor_index_1;
      const opposite = pivots.filter(p => p.type === oppositeType && p.index >= baseStart && p.index <= candles.length - 1 && candles.length - 1 - p.index <= policy.max_channel_age_bars && p.available_at_ms >= base.anchor_available_times_ms[0]);
      for (let i = 0; i < opposite.length; i++) for (let j = i + 1; j < opposite.length; j++) {
        const a = opposite[i], b = opposite[j], separation = b.index - a.index;
        if (separation < policy.min_boundary_pivot_separation_bars || separation > policy.max_boundary_pivot_separation_bars) continue;
        const atrA = atrValues[a.index], atrB = atrValues[b.index];
        if (!atrA || !atrB) continue;
        const baseA = linePrice(base, a.index), baseB = linePrice(base, b.index);
        const offsetA = rising ? a.price - baseA : baseA - a.price;
        const offsetB = rising ? b.price - baseB : baseB - b.price;
        if (offsetA <= 0 || offsetB <= 0) { rejected.push('BOUNDARY_WRONG_SIDE'); continue; }
        const width = (offsetA + offsetB) / 2;
        const meanAtr = (atrA + atrB) / 2;
        const widthAtr = width / meanAtr;
        if (widthAtr < policy.min_channel_width_atr || widthAtr > policy.max_channel_width_atr) { rejected.push('CHANNEL_WIDTH_OUT_OF_RANGE'); continue; }
        const spreadAtr = Math.abs(offsetA - offsetB) / meanAtr;
        if (spreadAtr > policy.max_width_spread_atr) { rejected.push('PARALLEL_BOUNDARY_FIT_FAILED'); continue; }
        if (Math.abs(offsetA - width) > atrA * policy.boundary_touch_tolerance_atr || Math.abs(offsetB - width) > atrB * policy.boundary_touch_tolerance_atr) { rejected.push('BOUNDARY_TOUCH_TOLERANCE_FAILED'); continue; }
        const available = Math.max(base.available_at_ms, a.available_at_ms, b.available_at_ms);
        if (available > asOf) continue;
        const baseTerminal = (base.events || []).filter(e => e.type === 'CLOSE_THROUGH' || e.type === 'EXPIRED').sort((x,y)=>x.available_at_ms-y.available_at_ms)[0] || null;
        if (baseTerminal && baseTerminal.available_at_ms <= available) { rejected.push('BASE_RAY_TERMINAL_BEFORE_CHANNEL_AVAILABLE'); continue; }
        const baseExpiryAt = baseTerminal?.type === 'EXPIRED' ? baseTerminal.available_at_ms : null;
        const availableIndex = candles.findIndex(c => c.close_time_ms + policy.finality_safety_lag_ms >= available);
        if (availableIndex < 0) continue;
        const upperOffset = rising ? width : 0;
        const lowerOffset = rising ? 0 : -width;
        let outsideCloses = 0, insideBars = 0;
        for (let k = Math.min(a.index,b.index); k <= Math.max(a.index,b.index); k++) {
          const c = candles[k], basePrice = linePrice(base,k), lower = basePrice + lowerOffset, upper = basePrice + upperOffset;
          const buffer = (atrValues[k] || meanAtr) * policy.break_buffer_atr;
          if (c.close < lower - buffer || c.close > upper + buffer) outsideCloses++;
          else insideBars++;
        }
        if (outsideCloses > 0) { rejected.push('CHANNEL_INTERIOR_CLOSE_VIOLATION'); continue; }
        const widthPrice = width;
        const id = channelId(base,a,b,policy.version);
        candidates.push({
          channel_id:id, geometry_kind:'PARALLEL_CHANNEL', equation_version:'PARALLEL_BOUNDARIES_V1',
          type:rising?'RISING_PARALLEL_CHANNEL':'FALLING_PARALLEL_CHANNEL', orientation:rising?'RISING':'FALLING',
          base_line_id:base.line_id, base_line_type:base.type, base_line_state:base.state,
          boundary_pivot_ids:[a.pivot_id,b.pivot_id], boundary_source_times_ms:[a.source_time_ms,b.source_time_ms],
          boundary_available_times_ms:[a.available_at_ms,b.available_at_ms],
          anchor_index_1:base.anchor_index_1, anchor_index_2:base.anchor_index_2,
          slope_per_bar:base.slope_per_bar, lower_intercept:linePrice(base,0)+lowerOffset, upper_intercept:linePrice(base,0)+upperOffset,
          width_price:widthPrice, width_atr:Number(widthAtr.toFixed(6)), boundary_fit_spread_atr:Number(spreadAtr.toFixed(6)),
          boundary_pivot_separation_bars:separation, interior_fit_ratio:Number((insideBars/Math.max(1,insideBars+outsideCloses)).toFixed(6)),
          available_at_ms:available, visible_from_available_at_ms:available, available_index:availableIndex, base_expiry_at_ms:baseExpiryAt,
          input_snapshot_id:snapshot.snapshot_id, symbol:snapshot.canonical_symbol,timeframe,policy_version:policy.version,
          state:'ACTIVE', events:[]
        });
      }
    }
    candidates.sort((a,b)=>a.boundary_fit_spread_atr-b.boundary_fit_spread_atr || b.boundary_pivot_separation_bars-a.boundary_pivot_separation_bars || b.available_at_ms-a.available_at_ms || a.channel_id.localeCompare(b.channel_id));
    const evaluated = candidates.map(candidate => {
      const events = [], expiryIndex = candidate.available_index + policy.max_channel_lifetime_bars;
      const ownExpiryTime = candles[expiryIndex] ? candles[expiryIndex].close_time_ms + policy.finality_safety_lag_ms : null;
      const expiryTime = candidate.base_expiry_at_ms && ownExpiryTime ? Math.min(candidate.base_expiry_at_ms,ownExpiryTime) : candidate.base_expiry_at_ms || ownExpiryTime;
      let state = 'ACTIVE', firstBreak = null, lastTouchUpper = -Infinity, lastTouchLower = -Infinity;
      const rising = candidate.orientation === 'RISING';
      for (let i = candidate.available_index; i < candles.length; i++) {
        const c = candles[i], basePrice = linePrice({anchor_price_1:candidate.lower_intercept,anchor_index_1:0,slope_per_bar:candidate.slope_per_bar},i);
        const lower = basePrice, upper = basePrice + candidate.width_price, atr = atrValues[i] || candidate.width_price / candidate.width_atr;
        const buffer = atr * policy.break_buffer_atr, tolerance = atr * policy.boundary_touch_tolerance_atr;
        const upperTouch = c.high >= upper - tolerance && c.low <= upper + tolerance;
        const lowerTouch = c.low <= lower + tolerance && c.high >= lower - tolerance;
        if (upperTouch && i-lastTouchUpper >= policy.min_boundary_pivot_separation_bars) { events.push(event('UPPER_BOUNDARY_TOUCH',c,candidate.available_at_ms,policy.finality_safety_lag_ms)); lastTouchUpper=i; }
        if (lowerTouch && i-lastTouchLower >= policy.min_boundary_pivot_separation_bars) { events.push(event('LOWER_BOUNDARY_TOUCH',c,candidate.available_at_ms,policy.finality_safety_lag_ms)); lastTouchLower=i; }
        const above = c.close > upper + buffer, below = c.close < lower - buffer;
        if (state === 'ACTIVE' && (above || below)) {
          state = above?'BROKEN_UP':'BROKEN_DOWN'; firstBreak=i;
          events.push(event(above?'CHANNEL_BREAKOUT_UP':'CHANNEL_BREAKDOWN',c,candidate.available_at_ms,policy.finality_safety_lag_ms,{boundary_price:above?upper:lower,close:c.close}));
          events.push(event('CHANNEL_INVALIDATED',c,candidate.available_at_ms,policy.finality_safety_lag_ms,{direction:state}));
        } else if ((state === 'BROKEN_UP' || state === 'BROKEN_DOWN') && c.close <= upper-buffer && c.close >= lower+buffer) {
          const previousState=state;state='RECLAIMED';events.push(event('CHANNEL_RECLAIM',c,candidate.available_at_ms,policy.finality_safety_lag_ms,{previous_state:previousState}));
        } else if (state === 'RECLAIMED' && (above || below)) {
          state=above?'BROKEN_AGAIN_UP':'BROKEN_AGAIN_DOWN';events.push(event('CHANNEL_BROKEN_AGAIN',c,candidate.available_at_ms,policy.finality_safety_lag_ms,{direction:state}));
        } else if (state === 'ACTIVE' && (upperTouch || lowerTouch) && c.close >= lower-buffer && c.close <= upper+buffer) {
          events.push(event('CHANNEL_HOLD',c,candidate.available_at_ms,policy.finality_safety_lag_ms));
        }
        if (expiryTime && c.close_time_ms + policy.finality_safety_lag_ms >= expiryTime && state === 'ACTIVE') {
          state='EXPIRED';events.push(event('CHANNEL_EXPIRED',c,candidate.available_at_ms,policy.finality_safety_lag_ms));break;
        }
      }
      return { ...candidate, state, first_break_index:firstBreak, events };
    });
    const selected = [];
    for (const orientation of ['RISING','FALLING']) {
      selected.push(...evaluated.filter(c=>c.orientation===orientation && c.state!=='EXPIRED').slice(0,policy.max_active_channels_per_side));
    }
    const selectedIds = new Set(selected.map(c=>c.channel_id));
    const candidateChannels = evaluated.map(c=>({...c,selection_status:selectedIds.has(c.channel_id)?'SELECTED':'NOT_SELECTED'}));
    const channels = candidateChannels.filter(c=>c.selection_status==='SELECTED');
    return freezeDeep({
      engine_version:ENGINE_VERSION,policy_version:policy.version,status:'VALID',
      admission:{status:'ADMITTED',snapshot_id:snapshot.snapshot_id,b2h_engine_version:b2h_result.engine_version,b2h_policy_version:b2h_result.policy_version},
      snapshot_id:snapshot.snapshot_id,symbol:snapshot.canonical_symbol,timeframe,analysis_as_of_ms:asOf,
      channels,candidate_channels:candidateChannels,
      diagnostics:{base_line_count:baseLines.length,opposite_pivot_count:pivots.length,candidate_count:candidates.length,selected_channel_count:channels.length,rejected_count:rejected.length,rejections:rejected.reduce((o,k)=>(o[k]=(o[k]||0)+1,o),{})}
    });
  }
  return Object.freeze({ENGINE_VERSION,TIMEFRAME_MS,analyze});
});
