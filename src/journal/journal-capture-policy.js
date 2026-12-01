(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.JournalCapturePolicy=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='closed-candle-events-v1', MIN_EVENT_MS=15*60*1000;
  function lastClosed(record){
    if(Number.isSafeInteger(record?.capturePolicy?.closedTs))return record.capturePolicy.closedTs;
    const c=(record?.candleWindow||[]).filter(x=>x.finality==='closed').at(-1);
    return c?.closeTs??null;
  }
  function decide(records,symbol,interval,closedTs,now,signature){
    if(!Number.isSafeInteger(closedTs)||closedTs>now)return null;
    const list=records.filter(r=>r.market?.symbol===symbol&&r.market?.interval===interval);
    const latest=list.reduce((a,b)=>!a||b.capturedAtMs>a.capturedAtMs?b:a,null);
    const maxClosed=list.reduce((a,b)=>Math.max(a,lastClosed(b)??-Infinity),-Infinity);
    if(closedTs>maxClosed)return list.length?'CANDLE_CLOSED':'INITIAL_BASELINE';
    if(closedTs<maxClosed||!latest||now-latest.capturedAtMs<MIN_EVENT_MS)return null;
    // Legacy records lack a comparable signature; do not generate a duplicate on migration.
    const previous=latest.capturePolicy?.signature;
    return previous&&previous!==signature?'SIGNIFICANT_CHANGE':null;
  }
  const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o&&Object.prototype.hasOwnProperty.call(o,k)).map(k=>[k,o[k]]));
  const meta=['engine_version','policy_version','status','snapshot_id','symbol','timeframe','analysis_as_of_ms','admission'];
  function packet(o,keys){return o?pick(o,[...meta,...keys]):null;}
  function compact(b){
    if(!b||b.status!=='VALID')return pick(b||{status:'UNAVAILABLE'},['status','stage','reasons']);
    const c=b.b2c,d=b.b2d,e=b.b2e,h=b.trendlines;
    return {status:b.status,timeframe:b.timeframe,asOf:b.asOf,thresholds:b.thresholds,archive_policy:VERSION,
      b2a:packet(b.b2a,['diagnostics']),
      b2b:packet(b.b2b,['diagnostics']),
      b2c:{...packet(c,['structure_state','protected_level','continuation_level','diagnostics']),events:(c?.events||[]).slice(-12),pivots:(c?.pivots||[]).slice(-12)},
      b2d:{...packet(d,['diagnostics']),zones:(d?.zones||[]).map(z=>pick(z,['zone_id','role','lower_bound','upper_bound','representative_price','available_at_ms','pivot_ids','touch_count']))},
      b2e:{...packet(e,['diagnostics','retest_policy']),lifecycles:(e?.lifecycles||[]).slice(-12)},
      trendlines:{...packet(h,['diagnostics','current_selection_policy']),current_lines:(h?.current_lines||h?.lines||[]).map(x=>({...pick(x,['line_id','type','state','anchor_price_1','anchor_price_2','anchor_source_times_ms','slope_per_bar','available_at_ms','independent_touch_count']),events:(x.events||[]).slice(-6)}))},
      setups:packet(b.setups,['summary','setup_candidates','latest_candle_features','diagnostics']),
      regime:packet(b.regime,['regime','directional_bias','structure_state','features','reasons']),
      zoneContext:packet(b.zoneContext,['active_zone_selection','diagnostics']),
      breakoutQuality:{...packet(b.breakoutQuality,['diagnostics']),breakouts:(b.breakoutQuality?.breakouts||[]).slice(-12)},
      impulse:packet(b.impulse,['event','diagnostics']),
      shadowDecision:packet(b.shadowDecision,['summary','decision','diagnostics','candidates','setup_assessments']),
      entryReadiness:packet(b.entryReadiness,['summary','diagnostics']),
      causalEvidence:packet(b.causalEvidence,['diagnostics']),
      technicalVision:b.technicalVision||null};
  }
  function signature(analysis,report,b){
    const c=b?.b2c, v=b?.technicalVision;
    const event=(c?.events||[]).filter(e=>/BOS|CHOCH|INITIAL/.test(e.event_type||'')).at(-1);
    const setups=(b?.setups?.setup_candidates||[]).filter(x=>x.status==='CONFIRMED').map(x=>[x.setup_id,x.direction]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    return JSON.stringify([report.status,analysis.decision,!!analysis.qualityGate?.blocked,c?.structure_state||null,
      event?[event.event_type,event.breaking_candle_close_time_ms,event.source_pivot_id]:null,
      b?.regime?.regime||null,b?.impulse?.event?.classification||null,v?.vision_decision||null,v?.selected_setup_id||null,setups,
      (b?.b2e?.lifecycles||[]).slice(-8).map(x=>[x.lifecycle_id,x.status])]);
  }
  return Object.freeze({VERSION,MIN_EVENT_MS,decide,compact,signature,lastClosed});
});
