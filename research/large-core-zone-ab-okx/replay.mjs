import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {B1MtfEngine} from '../../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../../src/app/analysis/b2-policies.mjs';
import {createLargeCore} from './large-core.mjs';
import {interpret} from './interpret.mjs';
import {createObserver} from './observe.mjs';
import {createZoneMemory} from './memory.mjs';
import {compareRetests} from './compare.mjs';
import {createReplayCoordinator,dependencies as d} from '../mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../../src/analysis/event-anchored-profile-engine.mjs';
const TFS=['1d','4h','1h'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000},FILE={'1d':'D','4h':'240','1h':'60','15m':'15'},N=260,LAG=500;
function load(dir,symbol,tf){
 const rows=fs.readFileSync(path.join(dir,symbol+'_'+FILE[tf]+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{
 const [ts,open,high,low,close,volume,turnover]=l.split(',').slice(0,7).map(Number);
 assert.ok(Number.isSafeInteger(ts)&&ts%STEP[tf]===0&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,low,close)&&low<=Math.min(open,high,close)&&Number.isFinite(volume)&&volume>=0&&Number.isFinite(turnover)&&turnover>=0,'bad archived candle '+symbol+tf);
 return {ts,closeTs:ts+STEP[tf],open,high,low,close,volume,turnover,confirmed:true};});
 for(let i=1;i<rows.length;i++)assert.ok(rows[i].ts>rows[i-1].ts,'duplicate or disorder '+symbol+tf);
 return rows;
}
function upper(rows,t){let a=0,b=rows.length;while(a<b){const m=(a+b)>>1;if(rows[m].closeTs<=t)a=m+1;else b=m;}return a;}
function datasets(rows,symbol,at){return Object.fromEntries(TFS.map((tf,i)=>{
 const end=upper(rows[tf],at-LAG),allCandles=rows[tf].slice(Math.max(0,end-N),end);
 return [tf,{symbol,source:'OKX',provider:{provider_id:'okx-v5-rest',venue:'okx',provider_symbol:symbol.slice(0,-4)+'-USDT-SWAP',host:'www.okx.com',time_source:'provider'},marketType:'Linear Perpetual',interval:FILE[tf],hostUsed:'www.okx.com',providerServerTimeMs:at+i*100,serverTimeMs:at+i*100,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:[],quality:{requestedCount:N,totalFetched:allCandles.length,responseShortfall:N-allCandles.length,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}}];
 }));}


const [dir,symbol]=process.argv.slice(2);assert.ok(dir&&['BTCUSDT','ETHUSDT'].includes(symbol));
const rows=Object.fromEntries(TFS.map(tf=>[tf,load(dir,symbol,tf)]));


const H=3600000,keys={day:'1d',h4:'4h',h1:'1h'};
const windows=[['2026-10-05','2026-11-02']].map(([a,b])=>({start:Date.parse(a+'T00:00:00Z'),end:Date.parse(b+'T00:00:00Z'),name:a}));
const opts={maxProviderTimeSpreadMs:300,closedCandleCount:N};
const output=[],events=[],blocked=[],zoneEvents=[],zoneRows=[];
for(const w of windows){
 const coordinator=createReplayCoordinator(),latest=new Map(),observer=createObserver();
 const zo=Object.fromEntries(TFS.map(tf=>[tf,[createZoneMemory(STEP[tf]),createZoneMemory(STEP[tf],{retainDetached:false})]])),lastClosed={};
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
  output.push({window:w.name,...x,observation:o,raw:{hour:{open:b.open,high:b.high,low:b.low,close:b.close},atr:modules.h1.atr,nearestSupport:h.frames['1h'].nearestSupport,nearestResistance:h.frames['1h'].nearestResistance,protected1h:modules.h1.protected,protected4h:modules.h4.protected}});
  events.push(...o.events.map(e=>({...e,window:w.name})));
  for(const tf of TFS){
   const b=m.timeframes[tf].analysis_candles.at(-1),r=latest.get(tf).projection;
   if(lastClosed[tf]===b.close_time_ms)continue;
   assert.equal(r.status,'VALID');
   const zones=r.zones.map(z=>{
    assert.equal(z.visible_from_ms,at);assert.ok(z.evidence_available_at_ms<=at);
    return {zoneId:z.id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,firstSeenAt:at};
   });
   const args={at,bar:{closedAt:b.close_time_ms,open:b.open,high:b.high,low:b.low,close:b.close},zones};
   const outs=zo[tf].map(o=>o.observe(args));
   lastClosed[tf]=b.close_time_ms;
   zoneRows.push({window:w.name,tf,at,closedAt:b.close_time_ms,bar:args.bar,zones,episodes:outs.map(o=>o.episodes.length)});
   for(let i=0;i<2;i++)zoneEvents.push(...outs[i].events.map(e=>({...e,window:w.name,tf,arm:i===0?'MEMORY':'NO_MEMORY'})));
  }
 }
 const end=observer.finish();if(end)events.push({...end,window:w.name});
 for(const tf of TFS)for(let i=0;i<2;i++)zoneEvents.push(...zo[tf][i].finish().map(e=>({...e,window:w.name,tf,arm:i===0?'MEMORY':'NO_MEMORY'})));
}
assert.equal(output.length+blocked.length,672);
assert.equal(blocked.length,0,JSON.stringify(blocked.slice(0,5)));
const summary={};
for(const tf of TFS){
 const e=zoneEvents.filter(x=>x.tf===tf),r=zoneRows.filter(x=>x.tf===tf);
 summary[tf]=compareRetests(e,r,STEP[tf]);
}
fs.writeFileSync('okx-zone-ab-'+symbol+'.json',JSON.stringify({symbol,summary,zoneRows,zoneEvents,blocked}));
console.log('OKX_ZONE_AB '+JSON.stringify({symbol,summary}));
