(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.StageBZoneRelevance=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='stage-b-zone-relevance-v1',STEP={'1h':3600000,'4h':14400000,'1d':86400000};
  const POLICY=Object.freeze({min_touch_separation_bars:3,max_distance_atr:5,max_age_bars:20,top_per_role:2,dedup_gap_atr:0.15});
  const roles=['SUPPORT','RESISTANCE'];
  function analyze(context,snapshot,lag=500){
    const fail=reason=>({status:'BLOCKED',version:VERSION,authority:'DISPLAY_ONLY',reason,selected:[],evaluated:[]});
    const tf=context?.timeframe,step=STEP[tf],asOf=context?.analysis_as_of_ms,atr=context?.atr,close=context?.current_close;
    const candles=snapshot?.candles_by_timeframe?.[tf];
    if(context?.status!=='VALID'||context.engine_version!=='1.0.0-b2d-zone-context'||context.policy_version!=='b2d-zone-context-v1'||!step||
      context.snapshot_id!==snapshot?.snapshot_id||context.symbol!==snapshot?.canonical_symbol||asOf!==snapshot?.analysis_as_of_ms||
      !Number.isSafeInteger(asOf)||!Number.isSafeInteger(lag)||lag<0||!(atr>0)||!Number.isFinite(atr)||
      !Array.isArray(candles)||!candles.length||!Array.isArray(context.zones)||!Number.isFinite(close)||close!==candles.at(-1).close)return fail('ZONE_CONTEXT_IDENTITY_INVALID');
    for(let i=0;i<candles.length;i++){
      const c=candles[i];
      if(!Number.isSafeInteger(c.open_time_ms)||c.close_time_ms!==c.open_time_ms+step||c.close_time_ms+lag>asOf||
        !Number.isFinite(c.close)||c.close<=0||!['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||
        (i&&c.open_time_ms!==candles[i-1].open_time_ms+step))return fail('CANDLE_CUTOFF_OR_GRID_INVALID');
    }
    const ids=new Set(),evaluated=[];
    for(const z of context.zones){
      if(!z||typeof z.zone_id!=='string'||ids.has(z.zone_id)||!roles.includes(z.role)||
        !Number.isFinite(z.lower_bound)||!Number.isFinite(z.upper_bound)||z.lower_bound<=0||z.upper_bound<z.lower_bound||
        !Number.isSafeInteger(z.available_at_ms)||!Number.isSafeInteger(z.first_visible_at_ms)||z.available_at_ms>z.first_visible_at_ms||z.first_visible_at_ms>asOf||
        z.projection_visible_from_ms!==asOf||!Array.isArray(z.touches)||z.touches.length<2)return fail('ZONE_EVIDENCE_INVALID');
      ids.add(z.zone_id);
      const touches=z.touches.slice().sort((a,b)=>a.source_time_ms-b.source_time_ms);
      let independent=0,last=-Infinity;const sourceTimes=new Set();
      for(const t of touches){
        if(!Number.isSafeInteger(t.source_time_ms)||!Number.isSafeInteger(t.available_at_ms)||t.source_time_ms>t.available_at_ms||t.available_at_ms>z.available_at_ms||sourceTimes.has(t.source_time_ms))return fail('TOUCH_TIME_INVALID');
        sourceTimes.add(t.source_time_ms);
        if(t.source_time_ms-last>=POLICY.min_touch_separation_bars*step){independent++;last=t.source_time_ms;}
      }
      const age=Math.floor((candles.at(-1).open_time_ms-touches.at(-1).source_time_ms)/step);
      if(age<0)return fail('TOUCH_AFTER_LAST_CANDLE');
      const support=z.role==='SUPPORT',inside=close>=z.lower_bound&&close<=z.upper_bound;
      const correctSide=support?close>z.upper_bound:close<z.lower_bound;
      const distance=inside?0:(close>z.upper_bound?close-z.upper_bound:z.lower_bound-close)/atr;
      // Reconstructed membership visibility is not an immutable historical zone event.
      // Only count close-through after that conservative evidence threshold, never before it.
      const closeThrough=candles.some(c=>c.close_time_ms+lag>z.first_visible_at_ms&&(support?c.close<z.lower_bound:c.close>z.upper_bound));
      const reasons=[];
      if(!correctSide)reasons.push(inside?'PRICE_INSIDE_ZONE':'WRONG_SIDE');
      if(age>POLICY.max_age_bars)reasons.push('OLD_TOUCH');
      if(distance>POLICY.max_distance_atr)reasons.push('TOO_FAR');
      if(independent<2)reasons.push('TOUCH_EPISODES_INSUFFICIENT');
      if(closeThrough)reasons.push('CLOSE_THROUGH_SINCE_RECONSTRUCTED_VISIBILITY');
      const score=2*Math.min(independent,4)-distance-age/POLICY.max_age_bars;
      evaluated.push({zone_id:z.zone_id,role:z.role,lower_bound:z.lower_bound,upper_bound:z.upper_bound,
        distance_atr:distance,age_bars:age,independent_touches:independent,score,eligible:reasons.length===0,reasons,
        available_at_ms:z.available_at_ms,first_visible_at_ms:z.first_visible_at_ms,projection_visible_from_ms:asOf});
    }
    const selected=[];
    for(const role of roles){
      const picks=[];
      const ranked=evaluated.filter(z=>z.eligible&&z.role===role).sort((a,b)=>b.score-a.score||a.distance_atr-b.distance_atr||a.zone_id.localeCompare(b.zone_id));
      for(const z of ranked){
        if(picks.some(p=>Math.max(0,z.lower_bound-p.upper_bound,p.lower_bound-z.upper_bound)<=POLICY.dedup_gap_atr*atr)){z.reasons.push('NEAR_DUPLICATE_DISPLAY');continue;}
        if(picks.length>=POLICY.top_per_role)break;
        picks.push(z);
      }
      selected.push(...picks);
    }
    return {status:'VALID',version:VERSION,authority:'DISPLAY_ONLY',policy:POLICY,analysis_as_of_ms:asOf,snapshot_id:snapshot.snapshot_id,
      symbol:context.symbol,timeframe:tf,selected,evaluated};
  }
  return Object.freeze({analyze,VERSION,POLICY});
});
