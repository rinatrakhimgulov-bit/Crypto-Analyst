import A15 from '../../src/analysis/b2-causal-swing-engine.mjs';
import B from '../../src/analysis/b2b-swing-sequence-engine.mjs';
import C15 from '../../src/analysis/b2c-swing-structure-engine.mjs';
import D15 from '../../src/analysis/b2d-support-resistance-engine.mjs';
import R15 from '../../src/analysis/market-regime-engine.mjs';
import A5 from './b2-causal-swing-engine.mjs';
import C5 from './b2c-swing-structure-engine.mjs';
import D5 from './b2d-support-resistance-engine.mjs';
import R5 from './market-regime-engine.mjs';
import {B2_POLICY_A,B2_POLICY_B,B2_POLICY_C,B2_POLICY_D,MARKET_REGIME_POLICY,medianB2} from '../../src/app/analysis/b2-policies.mjs';
import {B1DataContract as ArchiveContract} from './b1-archive-contract.mjs';
import {B1DataContract} from '../../src/data/b1-data-contract.mjs';
import {B1QualityValidator,B1_QUALITY_POLICY} from '../../src/data/b1-quality-validator.mjs';
const STEP={'15m':900000,'5m':300000},LAG=500,N=260;
const blocked=(reason,details)=>({status:'BLOCKED',reason,details,decision:'WAIT',decision_authority:'NONE'});
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
function frame(dataset,tf,at){
 const step=STEP[tf];
 if(!dataset||dataset.interval!==(tf==='5m'?'5':'15')||dataset.providerServerTimeMs!==at)return blocked('LOCAL_SCOPE_OR_TIME');
 const contract=tf==='5m'?ArchiveContract:B1DataContract;
 const snapshot=contract.toSnapshot(dataset),quality=B1QualityValidator.validate(snapshot,B1_QUALITY_POLICY,at+500).report;
 const candles=snapshot.candles_by_timeframe[tf],last=Math.floor((at-LAG)/step)*step;
 if(quality.status!=='VALID'||candles.length!==N||candles.some((c,i)=>c.open_time_ms!==last-(N-i)*step||c.close_time_ms!==c.open_time_ms+step||c.close_time_ms+LAG>at))return blocked('LOCAL_QUALITY',{tf,status:quality.status,reasons:quality.reasons});
 const [A,C,D,R]=tf==='5m'?[A5,C5,D5,R5]:[A15,C15,D15,R15];
 const input={snapshot,quality_report:quality,timeframe:tf,analysis_as_of_ms:at};
 const a=A.analyze({...input,policy:B2_POLICY_A});if(a.status!=='VALID')return blocked('B2A',a.admission);
 const b=B.analyze({b2a_result:a,policy:B2_POLICY_B});if(b.status!=='VALID')return blocked('B2B',b.admission);
 const c=C.analyze({...input,policy:B2_POLICY_C,b2a_result:a,b2b_result:b});if(c.status!=='VALID')return blocked('B2C',c.admission);
 const zonePolicy={version:'b2d-absolute-span-v1',instrument_symbol:snapshot.canonical_symbol,timeframe:tf,cluster_method:'MAX_TOTAL_SPAN_V1',max_cluster_span_price:medianB2(candles.map(x=>x.close))*.001,min_independent_touches:2};
 const d=D.analyze({...input,policy:B2_POLICY_D,zone_policy:zonePolicy,b2c_result:c});if(d.status!=='VALID')return blocked('B2D',d.admission);
 const regime=R.analyze({...input,policy:MARKET_REGIME_POLICY,structure_result:c});
 const tail=candles.slice(-21),net=tail.at(-1).close-tail[0].close,path=tail.slice(1).reduce((n,x,i)=>n+Math.abs(x.close-tail[i].close),0);
 const move={net,efficiency:path?Math.abs(net)/path:0,direction:net>0?'UP':net<0?'DOWN':'FLAT',lookback:20,volumeAvailable:candles.every(x=>Number.isFinite(x.volume_base)),calibrated:false};
 const scope=JSON.stringify([snapshot.provider_metadata.provider_id,snapshot.provider_metadata.venue,snapshot.market_type,snapshot.canonical_symbol]);
 return {status:'VALID',scope,tf,at,closedAt:last,structure:c.structure_state,move,a,b,c,d,regime};
}
export function createSmallCore(){
 const states=new Map();
 function observe({context,local15,local5,at}){
  if(!context||context.status!=='VALID'||context.analysis_as_of_ms!==at)return blocked('PARENT_INVALID');
  let x,y;try{x=frame(local15,'15m',at);y=frame(local5,'5m',at);}catch(error){return blocked('LOCAL_RUNTIME',String(error.message));}
  if(x.status!=='VALID'||y.status!=='VALID')return blocked('LOCAL_FRAME',{x:x.status==='VALID'?null:x,y:y.status==='VALID'?null:y});
  if(x.scope!==context.scope||y.scope!==context.scope)return blocked('CROSS_SCOPE');
  const old=states.get(context.scope);if(old&&at<=old.at)return blocked('NON_MONOTONIC');
  const sequence={previous15:old?.structure15??null,previous5:old?.structure5??null,changed15:old?old.structure15!==x.structure:null,changed5:old?old.structure5!==y.structure:null,gap:old?at-old.at!==STEP['5m']:null};
  states.set(context.scope,{at,structure15:x.structure,structure5:y.structure});
  return freeze({status:'VALID',scope:context.scope,at,local15:x,local5:y,sequence,allowed:context.globalTrend==='UP'?'LONG':context.globalTrend==='DOWN'?'SHORT':null,decision:'WAIT',decision_authority:'NONE'});
 }
 return Object.freeze({observe});
}
