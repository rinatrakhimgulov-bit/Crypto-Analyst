// Integration adapter. Frozen research engines are imported byte-for-byte.
import {B1MtfEngine} from '../../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../../src/app/analysis/b2-policies.mjs';
import {createLargeCore} from './large-core.mjs';
import {interpret} from './interpret.mjs';
import {createObserver} from './observe.mjs';
import {createZoneMemory} from './memory.mjs';
import {analyzeScales,describe} from './scales.mjs';
import {createHierarchy,readLegs} from './hierarchy.mjs';
import {createSeries,frameDynamics,createMemory} from './dynamics.mjs';
import {assembleContext} from './unified.mjs';
import {createReplayCoordinator,dependencies as d} from '../mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../../src/analysis/event-anchored-profile-engine.mjs';
import {handoff} from './handoff.mjs';
import {neutralContext,neutralHandoff} from './neutral-context.mjs';
import {createSmallCore} from './small-core.mjs';
import {createReactionEngine} from './reaction.mjs';
export const M=60000,F=300000,H=3600000,STEP={'1':M,'5':F,'15':15*M,'60':H,'240':4*H,D:24*H};
const TFS=['1d','4h','1h'],CODE={'1d':'D','4h':'240','1h':'60'},keys={day:'1d',h4:'4h',h1:'1h'},N=260;
const check=(x,m)=>{if(!x)throw Error(m)};
export const scopeFor=symbol=>JSON.stringify(['okx-v5-rest','okx','linear_perpetual',symbol.replace('USDT','/USDT')]);
export function dataset(rows,symbol,k,at,offset=0,upper=false){
 const step=STEP[k],last=Math.floor((at-500)/step)*step;
 let a=0,b=rows.length;while(a<b){const m=(a+b)>>1;if(rows[m].closeTs<=last)a=m+1;else b=m}
 const allCandles=rows.slice(a-N,a);
 check(allCandles.length===N&&allCandles.every((c,i)=>c.confirmed===true&&c.ts===last-(N-i)*step&&c.closeTs===c.ts+step),'CLOSED_GRID_'+k);
 return {symbol,interval:k,source:'OKX',provider:{provider_id:'okx-v5-rest',venue:'okx',provider_symbol:symbol.slice(0,-4)+'-USDT-SWAP',host:'www.okx.com',time_source:'provider'},marketType:'Linear Perpetual',hostUsed:'www.okx.com',providerServerTimeMs:at+offset,serverTimeMs:at+offset,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:upper?[]:allCandles,quality:{requestedCount:N,totalFetched:N,responseShortfall:0,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}};
}
export function createUpper(symbol,{researchNeutral=false}={}){
 const scope=scopeFor(symbol),coordinator=createReplayCoordinator(),latest=new Map(),observer=createObserver();
 const zo=Object.fromEntries(TFS.map(tf=>[tf,createZoneMemory(STEP[CODE[tf]])])),lastClosed={},levels={},scaleCache=new Map(),dynamicsCache=new Map(),hierarchy=createHierarchy(),memory=createMemory(),seriesCache=new WeakMap();
 const core=createLargeCore(input=>{const r=coordinator.analyze(input);latest.set(Object.keys(input.canonicalSnapshot.candles_by_timeframe)[0],r);return r;},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
 const getSeries=(rows,step)=>{if(!seriesCache.has(rows))seriesCache.set(rows,createSeries(rows,step));return seriesCache.get(rows)};
 const opts={maxProviderTimeSpreadMs:300,closedCandleCount:N};
 function observe(rows,at){
  const ds=Object.fromEntries(TFS.map((tf,i)=>[tf,dataset(rows[CODE[tf]],symbol,CODE[tf],at,i*100,true)]));
  const m=B1MtfEngine.assemble(ds,at+500,opts);check(m.status==='VALID','B1_'+m.status);
  const b=m.timeframes['1h'].analysis_candles.at(-1);
  latest.clear();
  const h=core(m,{price:b.close,at:b.close_time_ms+500,scope});check(h.status==='VALID','LARGE_'+h.reason);
  const parent={phase:h.phase4h},modules={};
  for(const [k,tf] of Object.entries(keys)){
   parent[k]=h.frames[tf];const r=latest.get(tf),c=r.b2c,reg=r.regime,bar=m.timeframes[tf].analysis_candles.at(-1),atr=reg?.features?.atr;
   modules[k]={at:h.analysis_as_of_ms,closedAt:bar.close_time_ms,state:c.structure_state,regime:reg.regime,bias:reg.directional_bias,atr,transition:c.events.filter(x=>x.transition).at(-1)??null,protected:c.protected_level,protectedDistanceAtr:c.protected_level&&atr?Math.abs(bar.close-c.protected_level.price)/atr:null,modules:{regime:reg.status,b2c:c.status}};
  }
  if(researchNeutral&&h.globalTrend==='UNESTABLISHED'){
   const neutral=neutralContext({scope,at:h.analysis_as_of_ms,global:h.globalTrend,parent,modules});check(neutral.status==='VALID',neutral.reason);return neutral;
  }
  const q=interpret({at:h.analysis_as_of_ms,global:h.globalTrend,parent,modules});check(q.status==='VALID','INTERPRET_'+q.reason);
  const x={...q,price:b.close},o=observer.observe(x);
  for(const tf of TFS){
   const bar=m.timeframes[tf].analysis_candles.at(-1),r=latest.get(tf).projection;
   if(lastClosed[tf]===bar.close_time_ms)continue;
   check(r.status==='VALID','PROJECTION');
   const zones=r.zones.map(z=>{check(z.visible_from_ms===at&&z.evidence_available_at_ms<=at,'ZONE_TIME');return {zoneId:z.id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,firstSeenAt:at}});
   const out=zo[tf].observe({at,bar:{closedAt:bar.close_time_ms,open:bar.open,high:bar.high,low:bar.low,close:bar.close},zones});
   lastClosed[tf]=bar.close_time_ms;levels[Object.keys(keys).find(k=>keys[k]===tf)]={at,closedAt:bar.close_time_ms,events:out.events,episodes:out.episodes};
  }
  const multi={},dynamics={};
  for(const [k,tf] of Object.entries(keys)){
   const e=m.timeframes[tf],closedAt=e.analysis_candles.at(-1).close_time_ms,ck=tf+':'+closedAt;
   if(!scaleCache.has(ck)){for(const old of scaleCache.keys())if(old.startsWith(tf+':'))scaleCache.delete(old);scaleCache.set(ck,analyzeScales(d,{snapshot:e.snapshot,quality:e.quality_report,timeframe:tf,at,base:latest.get(tf)}));}
   const scales=scaleCache.get(ck);check(scales[2].state===q.frames[k].structure,'SCALE_PARITY');
   multi[k]={scales,context:describe(q.global,scales)};
   for(const strength of [2,5,8]){
    const dk=ck+':'+strength,key=k+':'+strength;
    if(!dynamicsCache.has(dk)){for(const old of dynamicsCache.keys())if(old.startsWith(tf+':')&&old.endsWith(':'+strength))dynamicsCache.delete(old);dynamicsCache.set(dk,frameDynamics(getSeries(rows[CODE[tf]],STEP[CODE[tf]]),readLegs(scales[strength].latestPivots,at,STEP[CODE[tf]]),at,closedAt));}
    dynamics[key]={...dynamicsCache.get(dk),context:multi[k].context};
   }
  }
  const hi=hierarchy.observe({...x,multi});memory.observe(at,dynamics);
  const ctx=assembleContext({scope,base:q,multi,hierarchy:hi,dynamics,levels,correction:o});
  check(ctx.status==='VALID','UNIFIED_'+ctx.reason);return ctx;
 }
 return Object.freeze({observe});
}
export function createLower(symbol,{researchCountertrend=false,researchNeutral=false}={}){
 const scope=scopeFor(symbol),small=createSmallCore(),reaction=createReactionEngine();
 let localReaction=createReactionEngine(),localAnchor=null,localGlobal=null;
 function observe(rows,ctx,at){
  const h=researchNeutral&&ctx?.version==='neutral-research-v1'?neutralHandoff(ctx,scope,at):handoff(ctx,scope,at);check(h.status==='VALID','HANDOFF_'+h.reason);
  const local=dataset(rows['15'],symbol,'15',at),five=dataset(rows['5'],symbol,'5',at);
  const q=small.observe({context:h,local15:local,local5:five,at});check(q.status==='VALID','SMALL_'+JSON.stringify(q.details??q.reason));
  const r=reaction.observe({q,context:h,bar5:five.allCandles.at(-1),bar15:local.allCandles.at(-1)});
  check(r.decision==='WAIT','RESEARCH_AUTHORITY');
  // Baseline remains unchanged. Research-only second state machine anchored to the confirmed 1H structure.
  let experimentalCandidates=[];
  if(researchCountertrend||researchNeutral&&h.globalTrend==='UNESTABLISHED'){
   const anchor=ctx.frames?.h1?.structure;
   if(!['UP','DOWN'].includes(anchor)||anchor===h.globalTrend){localReaction=createReactionEngine();localAnchor=null;}
   else {
    if(localAnchor!==anchor||localGlobal!==h.globalTrend){localReaction=createReactionEngine();localAnchor=anchor;localGlobal=h.globalTrend;}
    const localContext={...h,globalTrend:anchor}; // projection for this reaction engine only; real parent context is not rewritten
    const localQ={...q,allowed:anchor==='UP'?'LONG':'SHORT'};
    const lr=localReaction.observe({q:localQ,context:localContext,bar5:five.allCandles.at(-1),bar15:local.allCandles.at(-1)});
    check(lr.decision==='WAIT','COUNTERTREND_RESEARCH_AUTHORITY');
    experimentalCandidates=lr.candidates.map(c=>({...c,route:(h.globalTrend==='UNESTABLISHED'?'NEUTRAL_1H_':'LOCAL_1H_')+c.route,globalContext:h.globalTrend,localAnchor:anchor}));
   }
  }
  return {at,global:h.globalTrend,s15:q.local15.structure,s5:q.local5.structure,eff15:q.local15.move.efficiency,eff5:q.local5.move.efficiency,reason:r.reason,episode:r.episode??null,candidates:r.candidates,...((researchCountertrend||researchNeutral)?{experimentalCandidates}:{}),parentSourceAt:h.sourceAt,parentPhase:h.phase4h};
 }
 return Object.freeze({observe});
}
export function referenceAtOpen(c,bar){
 const fill=Math.ceil(c.at/F)*F;if(!bar||bar.ts!==fill)return null;
 const s=c.side==='LONG'?1:-1,entry=bar.open,risk=s*(entry-c.stop),target=entry+2*s*risk;
 if(!(risk>0&&target>0))return {status:'INVALID_AT_OPEN',fill};
 return {status:'REFERENCE_ONLY',fill,entry,stop:c.stop,target};
}
export function minuteAnatomy(rows,t){const series=createSeries(rows,M);return series.candle(series.closedIndex(t,t+1000))}
