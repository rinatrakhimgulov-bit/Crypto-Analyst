(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.StageBLevelHeatmap=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='stage-b-pivot-density-v1',STEP={'1h':3600000,'4h':14400000,'1d':86400000};
  const POLICY=Object.freeze({width_atr:0.5,bins_per_side:12,lookback_bars:120,min_episode_gap_bars:3,min_episodes:2});
  function episodes(times,step){
    let n=0,last=-Infinity;
    for(const t of [...new Set(times)].sort((a,b)=>a-b)){
      if(t-last>=POLICY.min_episode_gap_bars*step){n++;last=t;}
    }
    return n;
  }
  function analyze(snapshot,pivots,context,lag=500){
    const fail=reason=>({status:'BLOCKED',version:VERSION,authority:'DISPLAY_ONLY',reason,bins:[],strongest:[],nearest:[]});
    const tf=pivots?.timeframe,step=STEP[tf],asOf=snapshot?.analysis_as_of_ms,atr=context?.atr,close=context?.current_close;
    const candles=snapshot?.candles_by_timeframe?.[tf];
    if(!step||!Number.isSafeInteger(asOf)||!Number.isSafeInteger(lag)||lag<0||
      pivots?.status!=='VALID'||pivots.engine_version!=='2.0.0-b2a'||pivots.admission?.status!=='ADMITTED'||
      pivots.snapshot_id!==snapshot?.snapshot_id||pivots.symbol!==snapshot?.canonical_symbol||pivots.analysis_as_of_ms!==asOf||
      context?.status!=='VALID'||context.engine_version!=='1.0.0-b2d-zone-context'||context.snapshot_id!==snapshot?.snapshot_id||
      context.symbol!==snapshot?.canonical_symbol||context.timeframe!==tf||context.analysis_as_of_ms!==asOf||
      !Number.isFinite(atr)||atr<=0||!Number.isFinite(close)||close<=0||!Array.isArray(candles)||!candles.length||
      close!==candles.at(-1).close||!Array.isArray(pivots.pivots))return fail('INPUT_IDENTITY_OR_QUALITY');
    const byTime=new Map();
    for(let i=0;i<candles.length;i++){
      const c=candles[i];
      if(!Number.isSafeInteger(c.open_time_ms)||c.close_time_ms!==c.open_time_ms+step||c.close_time_ms+lag>asOf||
        !['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||c.canonical_symbol!==snapshot.canonical_symbol||
        c.timeframe!==tf||!Number.isFinite(c.high)||!Number.isFinite(c.low)||c.high<c.low||c.low<=0||
        (i&&c.open_time_ms!==candles[i-1].open_time_ms+step))return fail('CANDLE_PROVENANCE');
      byTime.set(c.open_time_ms,c);
    }
    const width=atr*POLICY.width_atr,groups=new Map(),ids=new Set(),sourceKeys=new Set();
    if(!(width>0)||!Number.isFinite(width)||close+width===close)return fail('PRICE_GRID_INVALID');
    const minTime=candles.at(-1).open_time_ms-(POLICY.lookback_bars-1)*step;
    for(const p of pivots.pivots){
      const c=byTime.get(p?.source_time_ms),key=p?.type+':'+p?.source_time_ms;
      if(!p||typeof p.pivot_id!=='string'||ids.has(p.pivot_id)||sourceKeys.has(key)||
        !['SWING_HIGH','SWING_LOW'].includes(p.type)||!c||p.price!==(p.type==='SWING_HIGH'?c.high:c.low)||
        !Number.isSafeInteger(p.confirmed_at_ms)||!Number.isSafeInteger(p.available_at_ms)||
        p.confirmed_at_ms<c.close_time_ms||p.available_at_ms!==p.confirmed_at_ms+lag||p.available_at_ms>asOf)return fail('PIVOT_PROVENANCE');
      ids.add(p.pivot_id);sourceKeys.add(key);
      if(p.source_time_ms<minTime)continue;
      const idx=Math.floor((p.price-close)/width);
      if(idx< -POLICY.bins_per_side||idx>=POLICY.bins_per_side)continue;
      if(!groups.has(idx))groups.set(idx,[]);
      groups.get(idx).push(p);
    }
    const bins=[];
    for(const [idx,ps] of groups){
      const lower=close+idx*width,upper=close+(idx+1)*width;
      if(lower<=0||upper<=lower)continue;
      const side=idx<0?'BELOW':'ABOVE',role=side==='BELOW'?'SUPPORT':'RESISTANCE',type=side==='BELOW'?'SWING_LOW':'SWING_HIGH';
      const n=episodes(ps.map(p=>p.source_time_ms),step);
      const roleEpisodes=episodes(ps.filter(p=>p.type===type).map(p=>p.source_time_ms),step);
      bins.push({index:idx,lower_bound:lower,upper_bound:upper,side,role,episodes:n,role_episodes:roleEpisodes,
        highs:ps.filter(p=>p.type==='SWING_HIGH').length,lows:ps.filter(p=>p.type==='SWING_LOW').length,
        source_pivot_ids:ps.map(p=>p.pivot_id).sort(),distance_atr:Math.abs(idx+0.5)*POLICY.width_atr,
        visible_at_ms:asOf,eligible:roleEpisodes>=POLICY.min_episodes});
    }
    bins.sort((a,b)=>b.index-a.index);
    const strongest=[],nearest=[];
    for(const role of ['SUPPORT','RESISTANCE']){
      const pool=bins.filter(b=>b.eligible&&b.role===role);
      if(!pool.length)continue;
      strongest.push(pool.slice().sort((a,b)=>b.role_episodes-a.role_episodes||a.distance_atr-b.distance_atr)[0]);
      nearest.push(pool.slice().sort((a,b)=>a.distance_atr-b.distance_atr)[0]);
    }
    return {status:'VALID',version:VERSION,authority:'DISPLAY_ONLY',policy:POLICY,snapshot_id:snapshot.snapshot_id,
      analysis_as_of_ms:asOf,symbol:snapshot.canonical_symbol,timeframe:tf,close,atr,bins,strongest,nearest};
  }
  return Object.freeze({analyze,VERSION,POLICY});
});
