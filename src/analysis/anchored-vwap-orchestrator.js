(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./anchored-vwap-engine.js'),require('./stage-b-context-adapter.js'),require('./frozen-zone-retest-engine.js'));else if(root)root.AnchoredVwapOrchestrator=factory(root.AnchoredVwapEngine,root.StageBContextAdapter,root.FrozenZoneRetest);})(typeof globalThis!=='undefined'?globalThis:this,function createOrchestrator(E,A,F){
 'use strict';
 const VERSION='0.2.0-vwap-orchestrator',lag=500,steps={'1h':3600000,'4h':14400000,'1d':86400000};
 const fail=reason=>({status:'BLOCKED',reason,engine_version:VERSION});
 const types=new Set(['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
 // Compare only observed, still in-window frozen records against the rolling reconstruction.
 // Historical-only entries are not evidence of a live observation or a mismatch.
 function compareRetests(records,frozen,lifecycles){
  const byId=new Map(records.map(r=>[r.lifecycleId,r])),byEvent=new Map();
  for(const l of lifecycles){const group=byEvent.get(l.breakout_event_id)||[];group.push(l);byEvent.set(l.breakout_event_id,group);}
  const observedEvents=new Set(),entries=[];
  for(const v of frozen){
   const r=byId.get(v.lifecycleId);if(!r)continue;
   observedEvents.add(r.eventId);
   const group=byEvent.get(r.eventId)||[],l=group.find(x=>x.lifecycle_id===r.lifecycleId);
   let comparison;
   if(!group.length)comparison='NOT_IN_ROLLING_WINDOW';
   else if(group.length!==1||!l)comparison='MEMBERSHIP_CHANGED';
   else if(l.historical_zone?.lower_bound!==r.lower||l.historical_zone?.upper_bound!==r.upper||
    l.touch_tolerance_price!==r.touchTolerance||l.success_buffer_price!==r.successBuffer||
    l.failure_buffer_price!==r.failureBuffer||l.retest_window_bars!==r.retestWindow||
    l.confirmation_window_bars!==r.confirmationWindow)comparison='GEOMETRY_OR_POLICY_CHANGED';
   else if(l.status!==v.state||(['RETEST_SUCCESSFUL','RETEST_FAILED'].includes(v.state)&&l.confirmation?.available_at_ms!==v.availableAt))comparison='STATE_OR_TIME_CHANGED';
   else comparison='MATCH';
   entries.push({eventId:r.eventId,lifecycleId:r.lifecycleId,frozenState:v.state,frozenAvailableAt:v.availableAt,rollingState:l?.status??null,comparison});
  }
  return {scope:'OBSERVED_IN_ACTIVE_FROZEN_WINDOW',observed:entries.length,matched:entries.filter(e=>e.comparison==='MATCH').length,
   changed:entries.filter(e=>!['MATCH','NOT_IN_ROLLING_WINDOW'].includes(e.comparison)).length,
   absent:entries.filter(e=>e.comparison==='NOT_IN_ROLLING_WINDOW').length,
   reconstructedOnly:lifecycles.filter(l=>!observedEvents.has(l.breakout_event_id)).length,entries};
 }
 // Only current-bar arrivals; the caller must retain prior immutable anchors and original zone records.
 function collect(input){
  const checked=A.analyze(input);
  if(checked.status!=='VALID')return fail('UPSTREAM_'+checked.reason);
  const s=input.snapshot,tf=input.timeframe,c=input.structure,t=s.analysis_as_of_ms,step=steps[tf],rows=s.candles_by_timeframe[tf],last=rows.at(-1),now=last.close_time_ms+lag;
  const byOpen=new Map(rows.map(x=>[x.open_time_ms,x])),byClose=new Map(rows.map(x=>[x.close_time_ms,x])),anchors=[],zoneRecords=[],excluded=[];
  const base=(type,module,id,sourceAt,availableAt,price,direction,sourceClose)=>({anchorId:JSON.stringify([s.provider_metadata.venue,s.market_type,s.canonical_symbol,tf,type,id]),type,sourceModule:module,sourceId:id,symbol:s.canonical_symbol,timeframe:tf,sourceAt,availableAt,referencePrice:price,direction,sourceClose});
  for(const p of c.sequence_history){if(!input.bootstrapStructure&&p.available_at_ms!==now)continue;const bar=byOpen.get(p.source_time_ms);if(!bar)return fail('PIVOT_SOURCE');anchors.push(base('SIGNIFICANT_SWING','B2B',p.pivot_id,bar.close_time_ms+lag,p.available_at_ms,p.price,p.type==='SWING_LOW'?'BULLISH':'BEARISH',bar.close));}
  const breaks=c.events.filter(e=>types.has(e.event_type)),byId=new Map(breaks.map(e=>[e.event_id,e]));
  for(const e of breaks){if(!input.bootstrapStructure&&e.available_at_ms!==now)continue;anchors.push(base('STRUCTURAL_BREAK','B2C',e.event_id,e.available_at_ms,e.available_at_ms,e.level_price,e.direction,e.breaking_candle_close));}
  const z=input.zone_lifecycles;
  if(z!==undefined){
   if(z.status!=='VALID'||z.engine_version!=='2.0.0-b2e'||z.policy_version!=='b2e-retest-engine-v1'||z.snapshot_id!==s.snapshot_id||z.symbol!==s.canonical_symbol||z.timeframe!==tf||z.analysis_as_of_ms!==t||z.admission?.snapshot_id!==s.snapshot_id||!Array.isArray(z.lifecycles))return fail('ZONE_SCOPE');
   for(const l of z.lifecycles){
    if(input.captureCurrentBar===false||l.breakout_available_at_ms!==now)continue;
    const e=byId.get(l.breakout_event_id),h=l.historical_zone;
    if(!e||!h||l.direction!==e.direction||l.breakout_available_at_ms!==e.available_at_ms||l.breakout_candle_close_time_ms!==e.breaking_candle_close_time_ms||!Number.isFinite(h.lower_bound)||!Number.isFinite(h.upper_bound)||h.lower_bound>h.upper_bound||!h.pivot_ids?.includes(e.source_pivot_id)||l.lifecycle_id!==['B2E',e.event_id,h.historical_zone_id].join(':'))return fail('ZONE_EVENT_PROVENANCE');
    const bull=e.direction==='BULLISH',boundary=bull?h.upper_bound:h.lower_bound;
    if(bull?e.breaking_candle_close<=boundary:e.breaking_candle_close>=boundary)return fail('ZONE_BOUNDARY');
    const record=Object.freeze({lifecycleId:l.lifecycle_id,eventId:e.event_id,zoneId:h.historical_zone_id,symbol:s.canonical_symbol,timeframe:tf,venue:s.provider_metadata.venue,marketType:s.market_type,direction:e.direction,lower:h.lower_bound,upper:h.upper_bound,breakAt:e.available_at_ms,breakClose:e.breaking_candle_close,touchTolerance:l.touch_tolerance_price,successBuffer:l.success_buffer_price,failureBuffer:l.failure_buffer_price,retestWindow:l.retest_window_bars,confirmationWindow:l.confirmation_window_bars});
    const scope={symbol:s.canonical_symbol,timeframe:tf,venue:s.provider_metadata.venue,marketType:s.market_type};
    if(F.evaluate(record,rows,now,step,scope).status!=='VALID')return fail('ZONE_RECORD_INVALID');
    zoneRecords.push(record);anchors.push(base('ZONE_BREAK','B2E',l.lifecycle_id,now,now,boundary,e.direction,e.breaking_candle_close));
   }
  }
  const scope={symbol:s.canonical_symbol,timeframe:tf,venue:s.provider_metadata.venue,marketType:s.market_type};
  const seenRecords=new Map(),frozenRetests=[];
  for(const record of [...(input.priorZoneRecords||[]),...zoneRecords]){
   if(!record||typeof record.lifecycleId!=='string')return fail('ZONE_LEDGER_INVALID');
   const key=record.lifecycleId,serialized=JSON.stringify(record);
   if(seenRecords.has(key)){if(seenRecords.get(key)!==serialized)return fail('ZONE_LEDGER_CONFLICT');continue;}
   seenRecords.set(key,serialized);
   const v=F.evaluate(record,rows,now,step,scope);
   if(v.status==='INVALID')return fail('FROZEN_RETEST_'+v.reason);
   if(v.status==='OUTSIDE_WINDOW')continue;
   frozenRetests.push({lifecycleId:key,...v});
   if(v.state==='RETEST_SUCCESSFUL'&&v.availableAt===now){const boundary=record.direction==='BULLISH'?record.upper:record.lower;anchors.push(base('ZONE_RETEST','B2E',key,v.touchAt,now,boundary,record.direction,v.touchClose));}
  }
  // Context is read-only. Report the volume on the actual event candle rather than today's volume.
  const rel=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b:null;
  const median=a=>{const x=a.slice().sort((a,b)=>a-b),i=Math.floor(x.length/2);return x.length%2?x[i]:(x[i-1]+x[i])/2;};
  const activityAt=at=>{
   const i=rows.findIndex(c=>c.close_time_ms+lag===at);
   if(i<20)return null;
   const bar=rows[i],prior=rows.slice(i-20,i);
   return {at,base_ratio:rel(bar.volume_base,median(prior.map(c=>c.volume_base))),quote_ratio:rel(bar.volume_quote,median(prior.map(c=>c.volume_quote)))};
  };
  const lastBreak=breaks.slice().sort((a,b)=>b.available_at_ms-a.available_at_ms)[0];
  const latestRetest=frozenRetests.filter(r=>r.state==='RETEST_SUCCESSFUL').sort((a,b)=>b.availableAt-a.availableAt)[0];
  let retestVolume=null;
  if(latestRetest){
   const rec=[...(input.priorZoneRecords||[]),...zoneRecords].find(r=>r.lifecycleId===latestRetest.lifecycleId);
   const get=at=>rows.find(c=>c.close_time_ms+lag===at);
   const b=get(rec.breakAt),t=get(latestRetest.touchAt),c=get(latestRetest.availableAt);
   if(b&&t&&c)retestVolume={lifecycleId:rec.lifecycleId,breakAt:rec.breakAt,touchAt:latestRetest.touchAt,confirmedAt:latestRetest.availableAt,touch_base_ratio:rel(t.volume_base,b.volume_base),touch_quote_ratio:rel(t.volume_quote,b.volume_quote),confirm_base_ratio:rel(c.volume_base,b.volume_base),confirm_quote_ratio:rel(c.volume_quote,b.volume_quote)};
  }
  const context={squeeze:checked.modules.squeeze,volume:checked.modules.volume,profile:checked.modules.profile,latest_break_volume:lastBreak?{event_id:lastBreak.event_id,event_type:lastBreak.event_type,metrics:activityAt(lastBreak.available_at_ms)}:null,retest_volume:retestVolume,retest_consistency:z?compareRetests([...(input.priorZoneRecords||[]),...zoneRecords],frozenRetests,z.lifecycles):null};
  return {status:'VALID',engine_version:VERSION,anchors,zoneRecords,excluded,frozenRetests,context,available_at:now,limitations:['Default: only newly available events; explicit bootstrap reconstructs verified structural anchors, not historical zones','Swing candidate means B2B accepted pivot, significance threshold not calibrated','Retests replay only original frozen zone geometry and buffers; trusted ledger required','Caller must use genuine upstream outputs']};
 }
 function replay(input){
  const r=collect(input);if(r.status!=='VALID')return r;
  const s=input.snapshot,tf=input.timeframe,t=s.analysis_as_of_ms,rows=input.retainedCandles||s.candles_by_timeframe[tf],step=steps[tf];
  if(!Array.isArray(rows)||!rows.length)return fail('RETAINED_HISTORY');
  const actual=s.candles_by_timeframe[tf],byOpen=new Map(rows.map(c=>[c.open_time_ms,c]));
  for(const c of actual){const x=byOpen.get(c.open_time_ms);if(!x||['open_time_ms','close_time_ms','open','high','low','close','volume_base','volume_quote','canonical_symbol','timeframe','market_type','closed_state'].some(k=>x[k]!==c[k]))return fail('RETAINED_OVERLAP');}
  if(rows.some(c=>c.canonical_symbol!==s.canonical_symbol||c.timeframe!==tf||c.market_type!==s.market_type||!['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||c.close_time_ms+lag>t||c.close_time_ms-c.open_time_ms!==step||c.open_time_ms%step))return fail('RETAINED_SCOPE');
  const result=E.analyze({candles:rows.map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag})),anchors:[...(input.priorAnchors||[]),...r.anchors],cutoff:t,intervalMs:step,symbol:s.canonical_symbol,timeframe:tf,snapshotId:s.snapshot_id,qualityStatus:'VALID',policy:input.vwapPolicy});
  return {status:result.status,engine_version:VERSION,collection:r,vwap:result};
 }
 // Local checkpoints are not authenticated; require internal consistency of frozen zone evidence.
 function validateCheckpointLedger({records,anchors,rows,now,step,scope}){
  const ids=new Map(),byTime=new Map(rows.map(c=>[c.close_time_ms+lag,c]));
  for(const r of records){
   if(!r||ids.has(r.lifecycleId)||!byTime.has(r.breakAt))return 'CHECKPOINT_RECORD_ID_OR_TIME';
   const prefix=rows.filter(c=>c.close_time_ms+lag<=r.breakAt);
   if(F.evaluate(r,prefix,r.breakAt,step,scope).status!=='VALID')return 'CHECKPOINT_RECORD_GEOMETRY';
   ids.set(r.lifecycleId,r);
  }
  const breaks=new Set(),retests=new Set();
  for(const a of anchors){
   if(!a||!['ZONE_BREAK','ZONE_RETEST'].includes(a.type))continue;
   const r=ids.get(a.sourceId),seen=a.type==='ZONE_BREAK'?breaks:retests;
   if(!r||seen.has(a.sourceId)||a.sourceModule!=='B2E'||a.direction!==r.direction||a.referencePrice!==(r.direction==='BULLISH'?r.upper:r.lower)||a.anchorId!==JSON.stringify([scope.venue,scope.marketType,scope.symbol,scope.timeframe,a.type,a.sourceId]))return 'CHECKPOINT_ZONE_ANCHOR_LINK';
   if(a.type==='ZONE_BREAK'){
    if(a.sourceAt!==r.breakAt||a.availableAt!==r.breakAt||a.sourceClose!==r.breakClose)return 'CHECKPOINT_ZONE_BREAK_LINK';
   }else{
    if(!Number.isSafeInteger(a.availableAt)||a.availableAt>now)return 'CHECKPOINT_ZONE_RETEST_TIME';
    const v=F.evaluate(r,rows,a.availableAt,step,scope);
    if(v.status!=='VALID'||v.state!=='RETEST_SUCCESSFUL'||v.availableAt!==a.availableAt||v.touchAt!==a.sourceAt||v.touchClose!==a.sourceClose)return 'CHECKPOINT_ZONE_RETEST_LINK';
   }
   seen.add(a.sourceId);
  }
  if(breaks.size!==ids.size)return 'CHECKPOINT_ZONE_BREAK_MISSING';
  return null;
 }
 return Object.freeze({VERSION,collect,replay,validateCheckpointLedger,compareRetests});
});
