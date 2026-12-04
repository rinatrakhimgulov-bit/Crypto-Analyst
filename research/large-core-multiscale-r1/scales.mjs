// Independent analytical scales. No voting, no trading authority.
const scales=[2,5,8];
export function analyzeScales(d,{snapshot,quality,timeframe,at,base}){
 const result={};
 const candles=snapshot.candles_by_timeframe[timeframe];
 const byOpen=new Map(candles.map(b=>[b.open_time_ms,b])),byClose=new Map(candles.map(b=>[b.close_time_ms,b]));
 const check=(v,msg)=>{if(!v)throw Error(timeframe+':'+msg)};
 for(const strength of scales){
  const a=strength===2?base.b2a:d.B2CausalSwingEngine.analyze({snapshot,quality_report:quality,timeframe,analysis_as_of_ms:at,policy:{...d.B2_POLICY_A,left_strength:strength,right_strength:strength}});
  check(a.status==='VALID'&&a.snapshot_id===snapshot.snapshot_id&&a.analysis_as_of_ms===at&&a.parameters.left_strength===strength&&a.parameters.right_strength===strength,'SWING_BIND');
  const b=strength===2?base.b2b:d.B2BSwingSequenceEngine.analyze({b2a_result:a,policy:d.B2_POLICY_B});
  check(b.status==='VALID','SEQUENCE');
  const c=strength===2?base.b2c:d.B2CSwingStructureEngine.analyze({policy:d.B2_POLICY_C,snapshot,quality_report:quality,b2a_result:a,b2b_result:b,analysis_as_of_ms:at,timeframe});
  check(c.status==='VALID'&&c.snapshot_id===snapshot.snapshot_id&&c.analysis_as_of_ms===at,'STRUCTURE_BIND');
  check(['UP','DOWN','UNESTABLISHED'].includes(c.structure_state),'STATE');
  for(const p of a.pivots){
   const bar=byOpen.get(p.source_time_ms);
   check(bar&&p.price===(p.type==='SWING_HIGH'?bar.high:bar.low)&&p.source_time_ms<=p.confirmed_at_ms&&p.confirmed_at_ms+500===p.available_at_ms&&p.available_at_ms<=at,'PIVOT');
  }
  for(const e of c.events){
   const bar=byClose.get(e.breaking_candle_close_time_ms);
   check(bar&&bar.close===e.breaking_candle_close&&e.available_at_ms<=at&&(!e.source_pivot_id||e.pivot_available_at_ms<e.breaking_candle_close_time_ms),'EVENT_CAUSALITY');
   if(e.event_type.endsWith('_CHOCH')||e.event_type.endsWith('_BOS')||e.event_type.startsWith('INITIAL_'))check(e.direction==='BULLISH'?bar.close>e.level_price:bar.close<e.level_price,'BREAK');
  }
  const transition=c.events.filter(x=>x.transition===true).at(-1)??null;
  result[strength]={state:c.structure_state,pivotCount:a.pivots.length,protected:c.protected_level??null,transition:transition?{id:transition.event_id,availableAt:transition.available_at_ms,level:transition.level_price,closedAt:transition.breaking_candle_close_time_ms}:null,latestPivots:a.pivots.slice(-8).map(p=>({id:p.pivot_id,type:p.type,price:p.price,sourceAt:p.source_time_ms,availableAt:p.available_at_ms}))};
 }
 return result;
}
export function describe(global,s){
 if(!['UP','DOWN'].includes(global))return 'UNKNOWN_GLOBAL';
 const states=scales.map(k=>s[k]?.state);
 if(states.some(x=>!['UP','DOWN'].includes(x)))return 'UNESTABLISHED_SCALE';
 const [l,i,m]=states.map(x=>x===global);
 if(l&&i&&m)return 'ALL_WITH';
 if(!l&&!i&&!m)return 'ALL_AGAINST';
 if(!l&&i&&m)return 'LOCAL_AGAINST';
 if(l&&!i&&!m)return 'LOCAL_WITH_LARGER_AGAINST';
 if(!l&&!i&&m)return 'LOCAL_INTERMEDIATE_AGAINST';
 if(l&&i&&!m)return 'LOCAL_INTERMEDIATE_WITH';
 return 'MIXED';
}
