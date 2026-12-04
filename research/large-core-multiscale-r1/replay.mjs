import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {B1MtfEngine} from '../../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../../src/app/analysis/b2-policies.mjs';
import {createLargeCore} from './large-core.mjs';
import {interpret} from './interpret.mjs';
import {createObserver} from './observe.mjs';
import {analyzeScales,describe} from './scales.mjs';
import {createReplayCoordinator,dependencies as d} from '../mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../../src/analysis/event-anchored-profile-engine.mjs';
const TFS=['1d','4h','1h'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000},FILE={'1d':'D','4h':'240','1h':'60','15m':'15'},N=260,LAG=500;
function load(dir,symbol,tf){
 const rows=fs.readFileSync(path.join(dir,symbol+'_'+FILE[tf]+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{
 const [ts,open,high,low,close,volume,turnover]=l.split(',').slice(0,7).map(Number);
 assert.ok(Number.isSafeInteger(ts)&&ts%STEP[tf]===0&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,low,close)&&low<=Math.min(open,high,close)&&Number.isFinite(volume)&&volume>=0&&Number.isFinite(turnover)&&turnover>=0,'bad archived candle '+symbol+tf);
 return {ts,closeTs:ts+STEP[tf],open,high,low,close,volume,turnover};});
 for(let i=1;i<rows.length;i++)assert.ok(rows[i].ts>rows[i-1].ts,'duplicate or disorder '+symbol+tf);
 return rows;
}
function upper(rows,t){let a=0,b=rows.length;while(a<b){const m=(a+b)>>1;if(rows[m].closeTs<=t)a=m+1;else b=m;}return a;}
function datasets(rows,symbol,at){return Object.fromEntries(TFS.map((tf,i)=>{
 const end=upper(rows[tf],at-LAG),allCandles=rows[tf].slice(Math.max(0,end-N),end);
 return [tf,{symbol,source:'Bybit',marketType:'Linear Perpetual',interval:FILE[tf],hostUsed:'archive-replay',providerServerTimeMs:at+i*100,serverTimeMs:at+i*100,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:[],quality:{requestedCount:N,totalFetched:allCandles.length,responseShortfall:N-allCandles.length,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}}];
 }));}


const [dir,symbol]=process.argv.slice(2);assert.ok(dir&&['BTCUSDT','ETHUSDT'].includes(symbol));
const rows=Object.fromEntries(TFS.map(tf=>[tf,load(dir,symbol,tf)]));


const H=3600000,keys={day:'1d',h4:'4h',h1:'1h'};
const windows=[['2025-01-06','2025-02-03'],['2025-08-11','2025-09-08'],['2026-01-05','2026-02-02'],['2026-06-01','2026-06-29'],['2026-11-02','2026-11-30']].map(([a,b])=>({start:Date.parse(a+'T00:00:00Z'),end:Date.parse(b+'T00:00:00Z'),name:a}));
const opts={maxProviderTimeSpreadMs:300,closedCandleCount:N};
const output=[],events=[],blocked=[],scaleCache=new Map();
for(const w of windows){
 scaleCache.clear();
 const coordinator=createReplayCoordinator(),latest=new Map(),observer=createObserver();
 const core=createLargeCore(input=>{const r=coordinator.analyze(input);latest.set(Object.keys(input.canonicalSnapshot.candles_by_timeframe)[0],r);return r;},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
 for(let t=w.start;t<w.end;t+=H){
  const at=t+1000,ds=datasets(rows,symbol,at),m=B1MtfEngine.assemble(ds,at+500,opts);
  if(m.status!=='VALID'){blocked.push({at,stage:'B1',reason:m.status});continue;}
  const e=m.timeframes['1h'],s=e.snapshot,p=s.provider_metadata,b=e.analysis_candles.at(-1),scope=JSON.stringify([p.provider_id,p.venue,s.market_type,s.canonical_symbol]);
  latest.clear();
  const h=core(m,{price:b.close,at:b.close_time_ms+500,scope});
  if(h.status!=='VALID'){blocked.push({at,stage:'LARGE',reason:h.reason});continue;}
  const parent={phase:h.phase4h},modules={};
  for(const [k,tf] of Object.entries(keys)){
   parent[k]=h.frames[tf];const r=latest.get(tf),c=r.b2c,reg=r.regime,bar=m.timeframes[tf].analysis_candles.at(-1),atr=reg?.features?.atr;
   modules[k]={at:h.analysis_as_of_ms,closedAt:bar.close_time_ms,state:c.structure_state,regime:reg.regime,bias:reg.directional_bias,atr,transition:c.events.filter(x=>x.transition).at(-1)??null,protected:c.protected_level,protectedDistanceAtr:c.protected_level&&atr?Math.abs(bar.close-c.protected_level.price)/atr:null,modules:{regime:reg.status,b2c:c.status}};
  }
  const q=interpret({at:h.analysis_as_of_ms,global:h.globalTrend,parent,modules});
  if(q.status!=='VALID'){blocked.push({at,stage:'INTERPRET',reason:q.reason});continue;}
  assert.equal(q.at,at);assert.equal(q.global,h.globalTrend);assert.equal(b.close_time_ms,t);
  const x={...q,price:b.close},o=observer.observe(x);
  const multi={};
  for(const [k,tf] of Object.entries(keys)){
   const e=m.timeframes[tf],closedAt=e.analysis_candles.at(-1).close_time_ms,cacheKey=tf+':'+closedAt;
   if(!scaleCache.has(cacheKey))scaleCache.set(cacheKey,analyzeScales(d,{snapshot:e.snapshot,quality:e.quality_report,timeframe:tf,at,base:latest.get(tf)}));
   const scales=scaleCache.get(cacheKey);
   assert.equal(scales[2].state,q.frames[k].structure);
   multi[k]={scales,context:describe(q.global,scales)};
  }
  output.push({window:w.name,...x,observation:o,multi,raw:{hour:{open:b.open,high:b.high,low:b.low,close:b.close},atr:modules.h1.atr,nearestSupport:h.frames['1h'].nearestSupport,nearestResistance:h.frames['1h'].nearestResistance,protected1h:modules.h1.protected,protected4h:modules.h4.protected}});
  events.push(...o.events.map(e=>({...e,window:w.name})));
 }
 const end=observer.finish();if(end)events.push({...end,window:w.name});
}
const byAt=new Map(output.map(x=>[x.window+':'+x.at,x]));
const count=(a,key)=>{const r={};for(const x of a)r[x[key]]=(r[x[key]]??0)+1;return r};
const sign=s=>s==='UP'?1:s==='DOWN'?-1:0;
const report={hours:output.length,blocked:blocked.length,blockedReasons:count(blocked,'reason'),states:count(output.map(x=>x.observation),'state'),events:count(events,'type'),daily:count(output,'global'),windows:{}};
for(const w of windows){
 const a=output.filter(x=>x.window===w.name),ev=events.filter(x=>x.window===w.name),recoveries=ev.filter(x=>x.type==='LOCAL_RECOVERY');
 const res={hours:a.length,events:count(ev,'type'),states:count(a.map(x=>x.observation),'state'),horizons:{}};
 for(const n of [4,12,24,48]){
  const observations=a.flatMap(x=>{const end=byAt.get(w.name+':'+(x.at+n*H));return end?[{x,actual:Math.sign(end.price-x.price)}]:[]});
  const local=recoveries.flatMap(e=>{const x=byAt.get(w.name+':'+e.at),future=Array.from({length:n},(_,i)=>byAt.get(w.name+':'+(e.at+(i+1)*H)));if(!x||!future.every(Boolean))return [];const g=sign(x.global);return [{positive:g*(future.at(-1).price-x.price)>0,newAdverseClose:future.some(y=>g*(y.price-e.episode.extreme)<0),newAdverseWick:future.some(y=>g*((g===1?y.raw.hour.low:y.raw.hour.high)-e.episode.extreme)<0),known:e.episode.preCorrectionClose!=null,reached:e.episode.preCorrectionClose!=null&&future.some(y=>g*(y.price-e.episode.preCorrectionClose)>=0)}]});
  res.horizons[n]={n:observations.length,directions:Object.fromEntries(Object.keys(keys).map(k=>[k,observations.filter(({x,actual})=>sign(x.frames[k].structure)===actual).length])),recoveries:{covered:local.length,positive:local.filter(x=>x.positive).length,newAdverseClose:local.filter(x=>x.newAdverseClose).length,newAdverseWick:local.filter(x=>x.newAdverseWick).length,known:local.filter(x=>x.known).length,reached:local.filter(x=>x.reached).length}};
 }
 report.windows[w.name]=res;
}
assert.equal(output.length+blocked.length,3360);

// Preserve every observation. Evaluate future only after the causal replay is complete.
const summary={};
for(const year of ['2025','2026']){
 const sample=output.filter(x=>x.window.startsWith(year)),recoveries=events.filter(e=>e.type==='LOCAL_RECOVERY'&&e.window.startsWith(year));
 const stat={hours:sample.length,scales:{},recoveryContext:{},recoveryHorizons:{}};
 for(const k of Object.keys(keys)){
  const distinct=[...new Map(sample.map(x=>[x.window+':'+x.frames[k].closedAt,x])).values()];
  stat.scales[k]={bars:distinct.length,context:count(distinct.map(x=>({context:x.multi[k].context})),'context'),variants:{}};
  for(const strength of [2,5,8]){
   let changes=0,previous=null;
   for(const x of distinct){if(previous&&previous.window===x.window&&previous.multi[k].scales[strength].state!==x.multi[k].scales[strength].state)changes++;previous=x}
   stat.scales[k].variants[strength]={changes,disagreesWithLocal:distinct.filter(x=>x.multi[k].scales[strength].state!==x.multi[k].scales[2].state).length,unestablished:distinct.filter(x=>x.multi[k].scales[strength].state==='UNESTABLISHED').length,meanPivotCount:distinct.reduce((s,x)=>s+x.multi[k].scales[strength].pivotCount,0)/distinct.length};
  }
 }
 for(const n of [4,12,24,48]){
  const groups={};
  for(const e of recoveries){
   const x=byAt.get(e.window+':'+e.at),future=Array.from({length:n},(_,i)=>byAt.get(e.window+':'+(e.at+(i+1)*H)));
   if(!x||!future.every(Boolean))continue;
   const g=sign(x.global),positive=g*(future.at(-1).price-x.price)>0,adverse=future.some(y=>g*(y.price-e.episode.extreme)<0);
   // No chosen filter: record the full contingency table.
   for(const label of ['ALL','1H:'+x.multi.h1.context,'4H:'+x.multi.h4.context]){
    const v=groups[label]??={covered:0,positive:0,newAdverseClose:0};v.covered++;v.positive+=Number(positive);v.newAdverseClose+=Number(adverse);
   }
  }
  stat.recoveryHorizons[n]=groups;
 }
 for(const e of recoveries){const x=byAt.get(e.window+':'+e.at);if(!x)continue;const label=x.multi.h1.context+' | '+x.multi.h4.context;stat.recoveryContext[label]=(stat.recoveryContext[label]??0)+1;}
 summary[year]=stat;
}
fs.writeFileSync('multiscale-'+symbol+'.json',JSON.stringify({symbol,report,summary,output,events,blocked}));
console.log('MULTISCALE_AUDIT '+JSON.stringify({symbol,summary}));

