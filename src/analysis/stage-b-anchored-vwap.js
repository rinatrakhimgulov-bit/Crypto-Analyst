(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.StageBAnchoredVwap=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='stage-b-anchored-vwap-v1',STEP={'1h':3600000,'4h':14400000,'1d':86400000};
  const POLICY=Object.freeze({volume_lookback:20,volume_spike_ratio:2,max_anchor_age_bars:160,quote_ratio_tolerance:0.000001});
  const breaks=new Set(['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
  function analyze(snapshot,quality,multi,structure,lag=500){
    const fail=reason=>({version:VERSION,status:'BLOCKED',authority:'DISPLAY_ONLY',reason,anchors:[],excluded:[]});
    const tf=quality?.timeframe,step=STEP[tf],asOf=snapshot?.analysis_as_of_ms,candles=snapshot?.candles_by_timeframe?.[tf];
    const matches=r=>r?.snapshot_id===snapshot?.snapshot_id&&r?.analysis_as_of_ms===asOf&&r?.timeframe===tf;
    if(!step||!Number.isSafeInteger(asOf)||!Number.isSafeInteger(lag)||lag<0||snapshot?.provider_server_time_ms!==asOf||
      snapshot?.provider_metadata?.time_source!=='provider'||snapshot.market_type!=='linear_perpetual'||snapshot.contract_version!=='1.1.0'||
      quality?.status!=='VALID'||quality.validator_version!=='1.1.0'||quality.policy_version!=='b1-quality-policy-2026-11-27-v1'||
      quality.symbol!==snapshot.canonical_symbol||!matches(quality)||!Array.isArray(candles)||!candles.length||
      quality.closed_count!==candles.length||quality.valid_count<candles.length||quality.insufficient_history===true||
      multi?.status!=='VALID'||multi.version!=='stage-b-multiscale-swings-v1'||!matches(multi)||!Array.isArray(multi.pivots)||
      structure?.status!=='VALID'||structure.engine_version!=='2.1.0-b2c'||structure.admission?.status!=='ADMITTED'||
      structure.symbol!==snapshot.canonical_symbol||!matches(structure)||!Array.isArray(structure.events))return fail('INPUT_IDENTITY_OR_QUALITY');
    const indices=new Map();
    for(let i=0;i<candles.length;i++){
      const c=candles[i];
      if(!Number.isSafeInteger(c.open_time_ms)||c.close_time_ms!==c.open_time_ms+step||c.close_time_ms+lag>asOf||
        !['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||c.canonical_symbol!==snapshot.canonical_symbol||
        c.market_type!==snapshot.market_type||c.timeframe!==tf||
        !['open','high','low','close'].every(k=>Number.isFinite(c[k])&&c[k]>0)||
        c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close)||
        !Number.isFinite(c.volume_base)||c.volume_base<0||
        (i&&c.open_time_ms!==candles[i-1].open_time_ms+step))return fail('CANDLE_PROVENANCE');
      indices.set(c.open_time_ms,i);
    }
    const candidates=[],excluded=[];
    for(const type of ['SWING_HIGH','SWING_LOW']){
      const p=multi.pivots.filter(x=>x.type===type&&x.classification==='MAJOR').sort((a,b)=>b.source_time_ms-a.source_time_ms)[0];
      if(!p)continue;
      const i=indices.get(p.source_time_ms),c=candles[i],confirmation=p.confirmations?.find(x=>x.scale===8);
      if(!c||p.price!==(type==='SWING_HIGH'?c.high:c.low)||!confirmation||
        confirmation.available_at_ms!==p.classification_available_at_ms||
        !Number.isSafeInteger(confirmation.confirmed_at_ms)||confirmation.confirmed_at_ms<c.close_time_ms||
        confirmation.available_at_ms!==confirmation.confirmed_at_ms+lag||confirmation.available_at_ms>asOf)return fail('SWING_ANCHOR_PROVENANCE');
      candidates.push({kind:'MAJOR_'+type,id:p.pivot_id,index:i,known_at_ms:confirmation.available_at_ms});
    }
    const e=structure.events.filter(x=>breaks.has(x.event_type)).sort((a,b)=>b.available_at_ms-a.available_at_ms)[0];
    if(e){
      const i=indices.get(e.breaking_candle_open_time_ms),c=candles[i];
      if(!c||typeof e.event_id!=='string'||e.wick_only===true||e.breaking_candle_close_time_ms!==c.close_time_ms||
        e.breaking_candle_close!==c.close||e.available_at_ms!==c.close_time_ms+lag||e.available_at_ms>asOf||
        !Number.isFinite(e.level_price)||!['BULLISH','BEARISH'].includes(e.direction)||
        (e.direction==='BULLISH'?c.close<=e.level_price:c.close>=e.level_price))return fail('BREAK_ANCHOR_PROVENANCE');
      candidates.push({kind:e.event_type,id:e.event_id,index:i,known_at_ms:e.available_at_ms});
    }
    for(let i=candles.length-1;i>=POLICY.volume_lookback;i--){
      const mean=candles.slice(i-POLICY.volume_lookback,i).reduce((s,c)=>s+c.volume_base,0)/POLICY.volume_lookback;
      if(mean>0&&candles[i].volume_base/mean>=POLICY.volume_spike_ratio){
        candidates.push({kind:'VOLUME_SPIKE',id:'VOLUME:'+tf+':'+candles[i].open_time_ms,index:i,known_at_ms:candles[i].close_time_ms+lag,volume_ratio:candles[i].volume_base/mean});break;
      }
    }
    const anchors=[],seen=new Set();
    for(const a of candidates){
      const source=candles[a.index],age=candles.length-1-a.index;
      if(age>POLICY.max_anchor_age_bars){excluded.push({kind:a.kind,reason:'ANCHOR_TOO_OLD'});continue;}
      // Multiple reasons on one candle describe the same anchored average.
      if(seen.has(a.index)){
        const prior=anchors.find(x=>x.anchor_open_time_ms===source.open_time_ms);
        if(prior)prior.reasons.push({kind:a.kind,id:a.id,known_at_ms:a.known_at_ms});
        else excluded.push({kind:a.kind,reason:'SHARED_UNAVAILABLE_ANCHOR'});
        continue;
      }
      seen.add(a.index);
      let base=0,quote=0,typical=0,invalid=false;
      for(const c of candles.slice(a.index)){
        const v=c.volume_base,q=c.volume_quote;
        if(!Number.isFinite(q)||q<0||(v===0&&q!==0)){invalid=true;break;}
        if(v>0){
          const price=q/v,tol=POLICY.quote_ratio_tolerance*Math.max(c.high,1);
          if(!Number.isFinite(price)||price<c.low-tol||price>c.high+tol){invalid=true;break;}
        }
        base+=v;quote+=q;typical+=(c.high+c.low+c.close)/3*v;
      }
      if(invalid||!(base>0)||!Number.isFinite(quote)||!Number.isFinite(base)){
        excluded.push({kind:a.kind,reason:invalid?'QUOTE_VOLUME_INCONSISTENT_OR_MISSING':'ZERO_OR_INVALID_TOTAL_VOLUME'});continue;
      }
      const value=quote/base,last=candles.at(-1).close;
      anchors.push({anchor_open_time_ms:source.open_time_ms,anchor_known_at_ms:a.known_at_ms,
        visible_at_ms:asOf,age_bars:age,kind:a.kind,id:a.id,reasons:[{kind:a.kind,id:a.id,known_at_ms:a.known_at_ms}],
        method:'QUOTE_TURNOVER_DIV_BASE_VOLUME',value,typical_price_comparator:typical/base,
        close_distance_pct:(last/value-1)*100,position:last>value?'ABOVE':last<value?'BELOW':'AT',
        total_base_volume:base,bar_count:age+1,volume_ratio:a.volume_ratio??null});
    }
    return {version:VERSION,status:'VALID',authority:'DISPLAY_ONLY',snapshot_id:snapshot.snapshot_id,symbol:snapshot.canonical_symbol,
      timeframe:tf,analysis_as_of_ms:asOf,policy:POLICY,anchors,excluded};
  }
  return Object.freeze({analyze,VERSION,POLICY});
});
