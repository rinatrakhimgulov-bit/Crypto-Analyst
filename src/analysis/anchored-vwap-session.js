(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./anchored-vwap-orchestrator.js'),require('./anchored-vwap-engine.js'));else if(root)root.AnchoredVwapSession=factory(root.AnchoredVwapOrchestrator,root.AnchoredVwapEngine);})(typeof globalThis!=='undefined'?globalThis:this,function createSession(O,E){
 'use strict';
 const VERSION='0.2.0-avwap-chart-session',steps={'1h':3600000,'4h':14400000,'1d':86400000},lag=500;
 function create(){
  let state=null;
  const fail=reason=>({status:'BLOCKED',reason,engine_version:VERSION});
  function reset(){state=null;}
  const clone=x=>JSON.parse(JSON.stringify(x));
  const scopeKey=(s,tf)=>JSON.stringify([s.provider_metadata?.provider_id,s.provider_metadata?.venue,s.market_type,s.canonical_symbol,tf]);
  const candleKeys=['open','high','low','close','volume_base','volume_quote','close_time_ms','canonical_symbol','timeframe','market_type','closed_state'];
  function checkpoint(){if(!state)return null;return clone({schema:'avwap-checkpoint-v1',engine:E.VERSION,orchestrator:O.VERSION,key:state.key,now:state.now,rows:state.rows,anchors:state.anchors,records:state.records,bootstrap_at:state.result.bootstrap_at,bootstrap_reason:state.result.bootstrap_reason});}
  function restore(input,saved){
   if(state)return fail('SESSION_ALREADY_ACTIVE');
   const s=input?.snapshot,tf=input?.timeframe,step=steps[tf],rows=s?.candles_by_timeframe?.[tf],p=saved;
   if(!s||!step||!Array.isArray(rows)||!rows.length||input.quality_report?.status!=='VALID')return fail('NO_VALID_SNAPSHOT');
   if(!p||p.schema!=='avwap-checkpoint-v1'||p.engine!==E.VERSION||p.orchestrator!==O.VERSION||p.key!==scopeKey(s,tf)||!Number.isSafeInteger(p.now)||!Number.isSafeInteger(p.bootstrap_at)||p.bootstrap_at>p.now||!Array.isArray(p.rows)||!p.rows.length||p.rows.length>=2000||!Array.isArray(p.anchors)||!Array.isArray(p.records)||p.anchors.length>8000||p.records.length>2000)return fail('CHECKPOINT_SCOPE');
   const now=rows.at(-1).close_time_ms+lag;
   if(now<p.now||now>p.now+step||p.rows.at(-1).close_time_ms+lag!==p.now)return fail('CHECKPOINT_GAP_OR_FUTURE');
   const old=new Map(p.rows.map(c=>[c.open_time_ms,c]));let overlap=0;
   for(const c of rows){const x=old.get(c.open_time_ms);if(!x)continue;overlap++;if(candleKeys.some(k=>x[k]!==c[k]))return fail('CHECKPOINT_CANDLE_REVISION');}
   if(overlap<100)return fail('CHECKPOINT_OVERLAP');
   if(p.rows.some((c,i)=>!c||c.canonical_symbol!==s.canonical_symbol||c.timeframe!==tf||c.market_type!==s.market_type||!['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||c.close_time_ms-c.open_time_ms!==step||i>0&&c.open_time_ms-p.rows[i-1].open_time_ms!==step))return fail('CHECKPOINT_ROWS');
   if(p.records.some(r=>!r||r.symbol!==s.canonical_symbol||r.timeframe!==tf||r.venue!==s.provider_metadata.venue||r.marketType!==s.market_type||r.breakAt>p.now))return fail('CHECKPOINT_RECORD_SCOPE');
   if(p.records.length||p.anchors.some(a=>a&&['ZONE_BREAK','ZONE_RETEST'].includes(a.type))){
    const error=O.validateCheckpointLedger({records:p.records,anchors:p.anchors,rows:p.rows,now:p.now,step,scope:{symbol:s.canonical_symbol,timeframe:tf,venue:s.provider_metadata.venue,marketType:s.market_type}});
    if(error)return fail(error);
   }
   const copy=clone(p),v=E.analyze({candles:copy.rows.map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag})),anchors:copy.anchors,cutoff:copy.now,intervalMs:step,symbol:s.canonical_symbol,timeframe:tf,snapshotId:s.snapshot_id,qualityStatus:'VALID'});
   if(!['VALID','PARTIAL'].includes(v.status))return fail('CHECKPOINT_ENGINE_'+v.reason);
   state={key:copy.key,now:copy.now,rows:copy.rows,anchors:copy.anchors,records:copy.records,result:{...v,bootstrap_at:copy.bootstrap_at,bootstrap_reason:copy.bootstrap_reason,session_mode:'RESEARCH_RESTORED_LOCAL',limitations:[...v.limitations,'Restored local checkpoint: not cryptographically authenticated; chart context only']}};
   const r=update(input);if(!['VALID','PARTIAL'].includes(r.status)){state=null;return r;}return {...r,session_mode:'RESEARCH_RESTORED_LOCAL'};
  }
  function update(input){
   const s=input?.snapshot,tf=input?.timeframe,step=steps[tf],rows=s?.candles_by_timeframe?.[tf];
   if(!s||!step||!Array.isArray(rows)||!rows.length||input.quality_report?.status!=='VALID'){reset();return fail('NO_VALID_SNAPSHOT');}
   const key=scopeKey(s,tf),now=rows.at(-1).close_time_ms+lag;
   let bootstrap=!state||state.key!==key,reason=bootstrap?'SESSION_START':null;
   if(!bootstrap){
    if(now<state.now)return fail('OUT_OF_ORDER_SNAPSHOT');
    const old=new Map(state.rows.map(c=>[c.open_time_ms,c]));
    for(const c of rows){const x=old.get(c.open_time_ms);if(x&&['open','high','low','close','volume_base','volume_quote','close_time_ms'].some(k=>x[k]!==c[k])){reset();return fail('CLOSED_CANDLE_REVISION');}}
    if(now>state.now+step||state.rows.length>=2000){bootstrap=true;reason=now>state.now+step?'GAP_REBOOTSTRAP':'BOUNDED_HISTORY_REBOOTSTRAP';}
   }
   const prior=bootstrap?null:state, repeated=prior&&now===prior.now;
   const r=O.collect({...input,bootstrapStructure:bootstrap,captureCurrentBar:!repeated,priorZoneRecords:prior?.records||[]});
   if(r.status!=='VALID')return fail(r.reason||'COLLECT_BLOCKED');
   if(repeated)return {...prior.result,snapshot_id:s.snapshot_id,context:r.context};
   const retained=prior?prior.rows.concat(rows.filter(c=>c.close_time_ms+lag>prior.now)):rows.slice();
   const anchors=[...(prior?.anchors||[]),...r.anchors],records=[...(prior?.records||[]),...r.zoneRecords];
   const v=E.analyze({candles:retained.map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag})),anchors,cutoff:s.analysis_as_of_ms,intervalMs:step,symbol:s.canonical_symbol,timeframe:tf,snapshotId:s.snapshot_id,qualityStatus:'VALID'});
   if(!['VALID','PARTIAL'].includes(v.status))return fail(v.reason||'VWAP_BLOCKED');
   const result={...v,context:r.context,session_mode:prior?.result.session_mode==='RESEARCH_RESTORED_LOCAL'?'RESEARCH_RESTORED_LOCAL':'RESEARCH_SESSION_ONLY',bootstrap_reason:reason||prior.result.bootstrap_reason,bootstrap_at:bootstrap?now:prior.result.bootstrap_at,limitations:[...v.limitations,'Initial structure reconstructed from current accepted B2-C history; earlier zone lifecycles not reconstructed','Session resets on symbol/timeframe change or gaps; checkpoint is local and unauthenticated','Current selection is not a historical as-of chart replay']};
   state={key,now,rows:retained,anchors,records,result};return result;
  }
  return {update,reset,checkpoint,restore};
 }
 return Object.freeze({VERSION,create});
});
