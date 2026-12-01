'use strict';

// B2-H: causal trendline/ray geometry. This module is deliberately read-only:
// it describes price geometry and never emits LONG/SHORT or profitability scores.
(function attachB2H(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.B2HTrendlineEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createB2HTrendlineEngine() {
  const ENGINE_VERSION = '1.1.0-b2h';
  const TIMEFRAME_MS = Object.freeze({ '1h': 3600000, '4h': 14400000, '1d': 86400000 });
  const CLOSED_STATES = new Set(['CONFIRMED', 'TIME_DERIVED']);

  const freezeDeep = value => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    Object.keys(value).forEach(key => freezeDeep(value[key]));
    return value;
  };
  const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const blocked = (status, code, meta = {}) => freezeDeep({
    engine_version: ENGINE_VERSION, policy_version: meta.policyVersion || null, status,
    admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
    snapshot_id: meta.snapshotId || null, symbol: meta.symbol || null,
    timeframe: meta.timeframe || null, analysis_as_of_ms: meta.asOf ?? null,
    lines: [], current_lines: [], candidate_lines: [], current_selection_policy: 'LIFECYCLE_FIRST_V1', diagnostics: { pivot_count: 0, candidate_count: 0, rejected_count: 0 }
  });

  function validatePolicy(p) {
    if (!isObject(p) || typeof p.version !== 'string' || !p.version.trim()) return 'POLICY_VERSION_INVALID';
    for (const key of ['b1_contract_version','b1_validator_version','b1_quality_policy_version','b2a_engine_version','b2a_policy_version','b2b_engine_version','b2b_policy_version']) {
      if (typeof p[key] !== 'string' || !p[key].trim()) return 'POLICY_BINDING_MISSING_' + key.toUpperCase();
    }
    const ints = ['atr_period','max_pivots_per_side','min_anchor_separation_bars','max_anchor_age_bars','max_active_lines_per_side','min_touch_episode_bars','max_line_lifetime_bars'];
    for (const key of ints) if (!Number.isSafeInteger(p[key]) || p[key] < 1) return 'POLICY_INVALID_' + key.toUpperCase();
    if (!Number.isSafeInteger(p.min_inter_anchor_touch_episodes) || p.min_inter_anchor_touch_episodes < 0) return 'POLICY_INVALID_MIN_INTER_ANCHOR_TOUCH_EPISODES';
    if (!Number.isSafeInteger(p.finality_safety_lag_ms) || p.finality_safety_lag_ms < 0) return 'POLICY_INVALID_FINALITY_SAFETY_LAG_MS';
    for (const key of ['max_slope_atr_per_bar','touch_tolerance_atr','break_buffer_atr','near_line_atr']) {
      if (!Number.isFinite(p[key]) || p[key] <= 0) return 'POLICY_INVALID_' + key.toUpperCase();
    }
    return null;
  }

  function trueRange(c, prevClose) {
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  }
  function atrAt(candles, index, period) {
    const start = index - period + 1;
    if (start < 1) return null;
    const ranges = [];
    for (let i = start; i <= index; i++) ranges.push(trueRange(candles[i], candles[i - 1].close));
    const value = ranges.reduce((a,b) => a + b, 0) / ranges.length;
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  function linePrice(line, index) {
    return line.anchor_price_1 + line.slope_per_bar * (index - line.anchor_index_1);
  }
  function lineId(type, a, b, policyVersion) {
    return ['B2H', policyVersion, type, a.pivot_id, b.pivot_id].join(':');
  }

  function analyze(input) {
    const policy = input && input.policy;
    const policyError = validatePolicy(policy);
    if (policyError) return blocked('INVALID', policyError, { policyVersion: policy && policy.version });
    const snapshot = input && input.snapshot;
    const quality = input && input.quality_report;
    const b2a = input && input.b2a_result;
    const b2b = input && input.b2b_result;
    const asOf = input && input.analysis_as_of_ms;
    const tf = input && input.timeframe;
    const meta = { policyVersion: policy.version, snapshotId: snapshot && snapshot.snapshot_id,
      symbol: snapshot && snapshot.canonical_symbol, timeframe: tf, asOf };
    if (!isObject(snapshot) || !isObject(quality) || !isObject(b2a) || !isObject(b2b)) return blocked('INVALID','INPUTS_MISSING',meta);
    if (!Number.isSafeInteger(asOf) || asOf <= 0 || snapshot.analysis_as_of_ms !== asOf ||
        snapshot.contract_version !== policy.b1_contract_version ||
        snapshot.provider_server_time_ms !== asOf || !snapshot.provider_metadata ||
        snapshot.provider_metadata.time_source !== 'provider') return blocked('INVALID','SNAPSHOT_CUTOFF_OR_CONTRACT_INVALID',meta);
    if (quality.status !== 'VALID' || quality.snapshot_id !== snapshot.snapshot_id ||
        quality.validator_version !== policy.b1_validator_version ||
        quality.policy_version !== policy.b1_quality_policy_version || !Number.isSafeInteger(quality.checked_at_ms) || quality.checked_at_ms < 0) return blocked('BLOCKED','B1_QUALITY_NOT_ADMITTED',meta);
    if (b2a.status !== 'VALID' || b2a.snapshot_id !== snapshot.snapshot_id ||
        b2a.symbol !== snapshot.canonical_symbol || b2a.timeframe !== tf || b2a.analysis_as_of_ms !== asOf ||
        b2a.engine_version !== policy.b2a_engine_version || b2a.policy_version !== policy.b2a_policy_version ||
        !isObject(b2a.admission) || b2a.admission.status !== 'ADMITTED' || b2a.admission.snapshot_id !== snapshot.snapshot_id) {
      return blocked('BLOCKED','B2A_IDENTITY_OR_STATUS_INVALID',meta);
    }
    if (b2b.status !== 'VALID' || b2b.snapshot_id !== snapshot.snapshot_id ||
        b2b.symbol !== snapshot.canonical_symbol || b2b.timeframe !== tf ||
        b2b.analysis_as_of_ms !== asOf || b2b.engine_version !== policy.b2b_engine_version ||
        b2b.policy_version !== policy.b2b_policy_version || !isObject(b2b.admission) || b2b.admission.status !== 'ADMITTED' ||
        b2b.admission.snapshot_id !== snapshot.snapshot_id ||
        b2b.admission.b2a_engine_version !== policy.b2a_engine_version ||
        b2b.admission.b2a_policy_version !== policy.b2a_policy_version || !Array.isArray(b2b.raw_pivots) || !Array.isArray(b2b.sequence_history) || !Array.isArray(b2a.pivots)) {
      return blocked('BLOCKED','B2B_IDENTITY_OR_STATUS_INVALID',meta);
    }
    const step = TIMEFRAME_MS[tf];
    const candles = snapshot.candles_by_timeframe && snapshot.candles_by_timeframe[tf];
    if (!step || !Array.isArray(candles) || candles.length <= policy.atr_period + 2) return blocked('INVALID','CANDLE_SERIES_INVALID',meta);
    let previousCloseTime = -1;
    for (const c of candles) {
      if (!isObject(c) || !Number.isSafeInteger(c.open_time_ms) || !Number.isSafeInteger(c.close_time_ms) ||
          c.close_time_ms - c.open_time_ms !== step || c.open_time_ms % step !== 0 ||
          c.close_time_ms + policy.finality_safety_lag_ms > asOf ||
          !CLOSED_STATES.has(c.closed_state) || c.canonical_symbol !== snapshot.canonical_symbol ||
          c.market_type !== snapshot.market_type || c.timeframe !== tf ||
          !['open','high','low','close'].every(k => Number.isFinite(c[k]) && c[k] > 0) ||
          c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high) ||
          c.open_time_ms < previousCloseTime) return blocked('INVALID','CANDLE_FINALITY_OR_PROVENANCE_INVALID',meta);
      if (previousCloseTime >= 0 && c.open_time_ms !== previousCloseTime) return blocked('INVALID','CANDLE_GAP_OR_OVERLAP',meta);
      previousCloseTime = c.close_time_ms;
    }
    // Cache ATR once per candle. Candidate-pair loops reuse these values; recalculating
    // a 14-bar ATR for every pair was needlessly multiplying historical replay cost.
    const atrValues = candles.map((_, index) => atrAt(candles, index, policy.atr_period));
    const candleIndex = new Map(candles.map((c,i) => [c.open_time_ms,i]));
    const candleByClose = new Map(candles.map((c,i) => [c.close_time_ms,i]));
    const sourcePivots = new Map();
    for (const p of b2a.pivots) {
      if (!p || typeof p.pivot_id !== 'string' || sourcePivots.has(p.pivot_id) ||
          !Number.isSafeInteger(p.source_time_ms) || !Number.isSafeInteger(p.available_at_ms) ||
          !Number.isSafeInteger(p.confirmed_at_ms) || p.source_time_ms > p.confirmed_at_ms ||
          p.confirmed_at_ms > p.available_at_ms || !Number.isFinite(p.price) ||
          (p.type !== 'SWING_HIGH' && p.type !== 'SWING_LOW')) return blocked('INVALID','B2A_PIVOT_PROVENANCE_INVALID',meta);
      if (p.confirmed_at_ms > asOf || p.available_at_ms > asOf ||
          p.available_at_ms !== p.confirmed_at_ms + policy.finality_safety_lag_ms) return blocked('INVALID','B2A_PIVOT_AVAILABLE_AFTER_CUTOFF',meta);
      const sourceIndex=candleIndex.get(p.source_time_ms);
      if (sourceIndex===undefined) return blocked('INVALID','B2A_PIVOT_SOURCE_CANDLE_MISSING',meta);
      const confirmationIndex=candleByClose.get(p.confirmed_at_ms);
      if (confirmationIndex===undefined) return blocked('INVALID','B2A_PIVOT_CONFIRMATION_CANDLE_MISSING',meta);
      const sourceCandle=candles[sourceIndex];
      if (sourceCandle[p.type==='SWING_HIGH'?'high':'low']!==p.price) return blocked('INVALID','B2A_PIVOT_PRICE_MISMATCH',meta);
      sourcePivots.set(p.pivot_id,p);
    }
    const rawIds = new Set();
    for (const p of b2b.raw_pivots) {
      const source = p && sourcePivots.get(p.pivot_id);
      if (!source || rawIds.has(p.pivot_id) || p.type !== source.type || p.price !== source.price ||
          p.source_time_ms !== source.source_time_ms || p.available_at_ms !== source.available_at_ms ||
          p.confirmed_at_ms !== source.confirmed_at_ms) return blocked('INVALID','B2B_RAW_PIVOT_MISMATCH',meta);
      rawIds.add(p.pivot_id);
    }
    if (rawIds.size !== sourcePivots.size) return blocked('INVALID','B2B_RAW_PIVOT_SET_INCOMPLETE',meta);
    let priorPivotAvailability = -1;
    const sequenceHistoryIds = new Set();
    for (const p of b2b.sequence_history) {
      if (!p || typeof p.pivot_id !== 'string' || sequenceHistoryIds.has(p.pivot_id) ||
          !Number.isSafeInteger(p.available_at_ms) || p.available_at_ms < priorPivotAvailability ||
          !Number.isSafeInteger(p.source_time_ms) || p.source_time_ms > p.available_at_ms ||
          !Number.isSafeInteger(p.confirmed_at_ms) || p.confirmed_at_ms < p.source_time_ms ||
          p.confirmed_at_ms > p.available_at_ms) return blocked('INVALID','B2B_PIVOT_CAUSAL_ORDER_INVALID',meta);
      sequenceHistoryIds.add(p.pivot_id);
      if (p.available_at_ms <= asOf) {
        if (p.sequence_status !== 'ACCEPTED_AT_AVAILABILITY') return blocked('INVALID','B2B_SEQUENCE_HISTORY_STATUS_INVALID',meta);
        const source = sourcePivots.get(p.pivot_id);
        if (!source || source.type !== p.type || source.price !== p.price ||
            source.source_time_ms !== p.source_time_ms || source.available_at_ms !== p.available_at_ms ||
            source.confirmed_at_ms !== p.confirmed_at_ms) return blocked('INVALID','B2B_SEQUENCE_HISTORY_PIVOT_MISMATCH',meta);
      }
      priorPivotAvailability = p.available_at_ms;
    }
    for (const p of b2b.raw_pivots) {
      if (p.sequence_status === 'ACCEPTED' && p.available_at_ms <= asOf && !sequenceHistoryIds.has(p.pivot_id)) {
        return blocked('INVALID','B2B_SEQUENCE_HISTORY_INCOMPLETE',meta);
      }
    }
    const pivots = b2b.sequence_history.filter(p => {
      if (!p || p.sequence_status !== 'ACCEPTED_AT_AVAILABILITY' || p.available_at_ms > asOf ||
          !candleIndex.has(p.source_time_ms) || !Number.isFinite(p.price) || p.price <= 0 ||
          (p.type !== 'SWING_HIGH' && p.type !== 'SWING_LOW')) return false;
      const sourceCandle = candles[candleIndex.get(p.source_time_ms)];
      return sourceCandle[p.type === 'SWING_HIGH' ? 'high' : 'low'] === p.price;
    });
    const bySide = {
      SWING_LOW: pivots.filter(p => p.type === 'SWING_LOW').slice(-policy.max_pivots_per_side),
      SWING_HIGH: pivots.filter(p => p.type === 'SWING_HIGH').slice(-policy.max_pivots_per_side)
    };
    const candidates = [], rejected = [];
    for (const [type, side] of Object.entries(bySide)) {
      for (let i=0; i<side.length; i++) for (let j=i+1; j<side.length; j++) {
        const a=side[i], b=side[j], ai=candleIndex.get(a.source_time_ms), bi=candleIndex.get(b.source_time_ms);
        const separation=bi-ai;
        if (separation < policy.min_anchor_separation_bars) { rejected.push('ANCHOR_SEPARATION'); continue; }
        if (separation > policy.max_anchor_age_bars) { rejected.push('ANCHOR_AGE'); continue; }
        const rising = b.price > a.price;
        const falling = b.price < a.price;
        if (!rising && !falling) { rejected.push('DIRECTION'); continue; }
        const slope=(b.price-a.price)/separation;
        const lineType = type === 'SWING_LOW'
          ? (rising ? 'RISING_SUPPORT' : 'FALLING_SUPPORT')
          : (rising ? 'RISING_RESISTANCE' : 'FALLING_RESISTANCE');
        const atr=atrValues[bi];
        if (!atr || Math.abs(slope)/atr > policy.max_slope_atr_per_bar) { rejected.push('SLOPE_OR_ATR'); continue; }
        let fitBars=0, closeViolations=0, interAnchorTouches=0, interAnchorTouchEpisodes=0, lastInterAnchorTouch=-Infinity, clearanceSumAtr=0;
        for(let k=ai+1;k<bi;k++){
          const ak=atrValues[k]; if(!ak) continue;
          fitBars++;
          const y=a.price+slope*(k-ai), c=candles[k], buffer=ak*policy.break_buffer_atr;
          const violates=type==='SWING_LOW' ? c.close<y-buffer : c.close>y+buffer;
          if(violates) closeViolations++;
          const band=ak*policy.touch_tolerance_atr;
          const intersects=c.low<=y+band && c.high>=y-band;
          if(intersects){interAnchorTouches++;if(k-lastInterAnchorTouch>=policy.min_touch_episode_bars)interAnchorTouchEpisodes++;lastInterAnchorTouch=k;}
          const clearance=type==='SWING_LOW' ? (c.close-y)/ak : (y-c.close)/ak;
          clearanceSumAtr+=clearance;
        }
        if(!fitBars || closeViolations>0){rejected.push('INTER_ANCHOR_CLOSE_VIOLATION');continue;}
        if(interAnchorTouchEpisodes<policy.min_inter_anchor_touch_episodes){rejected.push('INTER_ANCHOR_TOUCHES_INSUFFICIENT');continue;}
        const available=Math.max(a.available_at_ms,b.available_at_ms);
        candidates.push({
          line_id: lineId(type,a,b,policy.version), equation_version:'PRICE_PER_CANDLE_INDEX_V1', geometry_kind:'RAY',
          type: lineType,
          anchor_pivot_ids:[a.pivot_id,b.pivot_id], anchor_source_times_ms:[a.source_time_ms,b.source_time_ms],
          anchor_available_times_ms:[a.available_at_ms,b.available_at_ms],
          anchor_index_1:ai, anchor_index_2:bi, anchor_price_1:a.price, anchor_price_2:b.price,
          slope_per_bar:slope, slope_atr_per_bar:slope/atr, atr_at_second_anchor:atr,
          anchor_separation_bars:separation, inter_anchor_fit_ratio:Number((1-closeViolations/fitBars).toFixed(6)),
          inter_anchor_touch_count:interAnchorTouches, inter_anchor_touch_episodes:interAnchorTouchEpisodes,
          mean_inter_anchor_clearance_atr:Number((clearanceSumAtr/fitBars).toFixed(6)),
          ray_origin_index:bi, visible_from_available_at_ms:available, available_at_ms:available, input_snapshot_id:snapshot.snapshot_id,
          symbol:snapshot.canonical_symbol,timeframe:tf,policy_version:policy.version
        });
      }
    }
    candidates.sort((a,b)=>b.inter_anchor_touch_episodes-a.inter_anchor_touch_episodes || b.inter_anchor_touch_count-a.inter_anchor_touch_count || a.mean_inter_anchor_clearance_atr-b.mean_inter_anchor_clearance_atr || b.available_at_ms-a.available_at_ms || a.line_id.localeCompare(b.line_id));
    const rankedCandidates=candidates.map(line=>({...line,selection_status:'NOT_SELECTED'}));
    for (const sideName of ['SUPPORT','RESISTANCE']) {
      const side=rankedCandidates.filter(x=>x.type.endsWith('_'+sideName)).slice(0,policy.max_active_lines_per_side);
      side.forEach(x=>{x.selection_status='SELECTED';});
    }
    const evaluatedCandidates=rankedCandidates.map(line=>{
      let touches=2+line.inter_anchor_touch_episodes, postAnchorTouches=0;
      let inTouchEpisode=false, lastTouch=line.anchor_index_2, inNearEpisode=false;
      let state=touches>=3?'THIRD_TOUCH_CONFIRMED':'ACTIVE', brokenAt=null, lastEventAt=line.available_at_ms;
      const events=[];
      if(state==='THIRD_TOUCH_CONFIRMED') events.push({type:'THIRD_TOUCH_CONFIRMED',candle_time_ms:line.anchor_source_times_ms[1],available_at_ms:line.available_at_ms,independent_touch_count:touches,confirmation_basis:'TWO_ANCHORS_PLUS_INTER_ANCHOR_CONTACTS'});
      const lastIndex=Math.min(candles.length-1,line.anchor_index_2+policy.max_line_lifetime_bars);
      for(let i=line.anchor_index_2+1;i<=lastIndex;i++){
        const c=candles[i], candleAvailable=c.close_time_ms+policy.finality_safety_lag_ms;
        if(candleAvailable>asOf || candleAvailable<line.available_at_ms) continue;
        const atr=atrValues[i]; if(!atr) continue;
        const y=linePrice(line,i), tolerance=atr*policy.touch_tolerance_atr, buffer=atr*policy.break_buffer_atr;
        const bandLow=y-tolerance, bandHigh=y+tolerance;
        const intersects=c.low<=bandHigh && c.high>=bandLow;
        const distance=intersects?0:(c.high<bandLow?(bandLow-c.high)/atr:(c.low-bandHigh)/atr);
        const near=distance<=policy.near_line_atr;
        if(near && !intersects && !inNearEpisode){
          events.push({type:'NEAR_LINE',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,distance_price:distance*atr,distance_atr:distance,line_price:y});
          lastEventAt=candleAvailable;
        }
        if(!near || intersects) inNearEpisode=false;
        if(near && !intersects) inNearEpisode=true;
        const bodyLow=Math.min(c.open,c.close),bodyHigh=Math.max(c.open,c.close);
        const isSupport=line.type.endsWith('_SUPPORT');
        const wickOnly=isSupport ? c.low<=bandHigh && bodyLow>bandHigh : c.high>=bandLow && bodyHigh<bandLow;
        const closeThrough=isSupport ? c.close<y-buffer : c.close>y+buffer;
        const closeHold=isSupport ? c.close>=y : c.close<=y;
        const reclaim=isSupport ? c.close>y+buffer : c.close<y-buffer;
        if(intersects && !inTouchEpisode && i-lastTouch>=policy.min_touch_episode_bars){
          touches++; postAnchorTouches++; lastTouch=i;
          events.push({type:wickOnly?'WICK_TOUCH':'LINE_CONTACT',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,
            distance_price:0,distance_atr:0,line_price:y});
          lastEventAt=candleAvailable;
          if(touches===3 && state==='ACTIVE'){
            state='THIRD_TOUCH_CONFIRMED';
            events.push({type:'THIRD_TOUCH_CONFIRMED',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,independent_touch_count:touches});
          }
          inTouchEpisode=true;
        } else if(!intersects) inTouchEpisode=false;
        if(intersects && closeHold){
          events.push({type:'CLOSE_HOLD',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,close:c.close,line_price:y});
          lastEventAt=candleAvailable;
        }
        if(closeThrough && state==='RECLAIMED'){
          state='BROKEN_AGAIN';
          events.push({type:'CLOSE_THROUGH',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,close:c.close,line_price:y,buffer_atr:buffer/atr,after_reclaim:true});
          events.push({type:'INVALIDATED',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,reason:'CLOSE_THROUGH_AFTER_RECLAIM'});
          lastEventAt=candleAvailable;
        } else if(closeThrough && state!=='BROKEN' && state!=='BROKEN_AGAIN'){
          state='BROKEN'; brokenAt=candleAvailable;
          events.push({type:'CLOSE_THROUGH',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,close:c.close,line_price:y,buffer_atr:buffer/atr});
          events.push({type:'INVALIDATED',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,reason:'CLOSE_THROUGH_CONFIRMED'});
          lastEventAt=candleAvailable;
        } else if(state==='BROKEN' && reclaim){
          state='RECLAIMED';
          events.push({type:'RECLAIM',candle_time_ms:c.open_time_ms,available_at_ms:candleAvailable,close:c.close,line_price:y,after_break_available_at_ms:brokenAt});
          lastEventAt=candleAvailable;
        }
      }
      const expiryIndex=line.anchor_index_2+policy.max_line_lifetime_bars;
      const expiryTime=candles[expiryIndex] ? candles[expiryIndex].close_time_ms+policy.finality_safety_lag_ms : null;
      if(expiryTime!==null && asOf>=expiryTime && !['BROKEN','BROKEN_AGAIN'].includes(state)){
        state='EXPIRED';
        events.push({type:'EXPIRED',available_at_ms:expiryTime,reason:'MAX_LINE_LIFETIME'});
        lastEventAt=expiryTime;
      }
      return {...line,state,state_reason:state==='EXPIRED'?'MAX_LINE_LIFETIME':state==='BROKEN'?'CLOSE_THROUGH_CONFIRMED':state==='BROKEN_AGAIN'?'CLOSE_THROUGH_AFTER_RECLAIM':state==='RECLAIMED'?'CLOSE_THROUGH_THEN_RECLAIMED':state==='THIRD_TOUCH_CONFIRMED'?'THIRD_INDEPENDENT_CONTACT':'ACTIVE',independent_touch_count:touches,post_anchor_touch_count:postAnchorTouches,last_event_available_at_ms:lastEventAt,events};
    });
    const lines=evaluatedCandidates.filter(x=>x.selection_status==='SELECTED');
    // Keep legacy selected lines and full history for existing consumers.
    // Current chart eligibility is evaluated AFTER the complete causal lifecycle.
    const currentStates=new Set(['ACTIVE','THIRD_TOUCH_CONFIRMED','RECLAIMED']);
    const currentLines=['SUPPORT','RESISTANCE'].flatMap(side=>evaluatedCandidates
      .filter(x=>x.type.endsWith('_'+side)&&currentStates.has(x.state))
      .slice(0,policy.max_active_lines_per_side));
    const currentIds=new Set(currentLines.map(x=>x.line_id));
    const annotatedCandidates=evaluatedCandidates.map(x=>({...x,current_selection_status:currentIds.has(x.line_id)?'SELECTED':currentStates.has(x.state)?'NOT_SELECTED':'INELIGIBLE_STATE'}));
    const byId=new Map(annotatedCandidates.map(x=>[x.line_id,x]));
    return freezeDeep({
      engine_version:ENGINE_VERSION,policy_version:policy.version,status:'VALID',
      admission:{status:'ADMITTED',snapshot_id:snapshot.snapshot_id,b2b_engine_version:b2b.engine_version,b2b_policy_version:b2b.policy_version,
        quality_report:{snapshot_id:quality.snapshot_id,validator_version:quality.validator_version,policy_version:quality.policy_version,checked_at_ms:quality.checked_at_ms}},
      snapshot_id:snapshot.snapshot_id,symbol:snapshot.canonical_symbol,timeframe:tf,analysis_as_of_ms:asOf,
      lines,current_lines:currentLines.map(x=>byId.get(x.line_id)),current_selection_policy:'LIFECYCLE_FIRST_V1',candidate_lines:annotatedCandidates,diagnostics:{pivot_count:pivots.length,candidate_count:candidates.length,selected_line_count:lines.length,current_line_count:currentLines.length,
        rejected_count:rejected.length,rejections:rejected.reduce((o,k)=>(o[k]=(o[k]||0)+1,o),{})}
    });
  }
  return Object.freeze({ENGINE_VERSION,TIMEFRAME_MS,analyze});
});
