import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {B1MtfEngine} from '../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../src/app/analysis/b2-policies.mjs';
import {createFourFrameReading} from '../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator} from './mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../src/analysis/event-anchored-profile-engine.mjs';
const TFS=['1d','4h','1h','15m'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000},FILE={'1d':'D','4h':'240','1h':'60','15m':'15'},N=260,LAG=500;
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
const frames={},read=createFourFrameReading(dataset=>{const x=createReplayCoordinator().analyze(dataset);frames[dataset.interval]=x;return x;},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
const result={symbol,cutoffs:0,valid:0,violations:[],modules:{},transitions:[],daily:[],crossFrameOHLC:{checks:0,mismatches:[]},eventChecks:0,pivotChecks:0};
const add=(type,data)=>result.violations.push({type,...data});
const start=Date.UTC(2024,9,1),end=Date.UTC(2025,9,1);let prior=null;
const keys=['b2a','b2b','b2c','b2d','b2e','trendlines','projection','regime','zoneContext','breakoutQuality','impulse','zoneRelevance','multiScaleSwings','levelHeatmap','anchoredVwap','avwap','technicalVision','causalEvidence'];
for(let t=start;t<end;t+=STEP['4h']){
 const at=t+1000;result.cutoffs++;
 const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
 if(m.status!=='VALID'){add('B1_BLOCKED',{at,reasons:m.reasons});continue;}
 const h=read(m);if(h.status!=='VALID'){add('CONTEXT_BLOCKED',{at,reason:h.reason});continue;}result.valid++;
 for(const tf of TFS){
  const x=frames[FILE[tf]],bars=m.timeframes[tf].analysis_candles,byClose=new Map(bars.map(b=>[b.close_time_ms,b])),byOpen=new Map(bars.map(b=>[b.open_time_ms,b]));
  for(const key of keys){const status=x[key]?.status??'NO_STATUS';const k=tf+':'+key;result.modules[k]??={};result.modules[k][status]=(result.modules[k][status]??0)+1;}
  if(x.status!=='VALID')add('COORDINATOR_STATUS',{at,tf,status:x.status});
  const c=x.b2c,raw=c.raw_pivots??[],pivots=new Map(raw.map(p=>[p.pivot_id,p]));
  for(const p of raw){result.pivotChecks++;const b=byOpen.get(p.source_time_ms);if(!b||p.price!==(p.type==='SWING_HIGH'?b.high:b.low)||p.available_at_ms>at||p.available_at_ms!==p.confirmed_at_ms+500||p.source_time_ms>=p.confirmed_at_ms)add('PIVOT_CONTRACT',{at,tf,p});}
  for(const e of c.events){result.eventChecks++;const b=byClose.get(e.breaking_candle_close_time_ms),p=pivots.get(e.source_pivot_id);const sweep=e.event_type.endsWith('_SWEEP'),up=e.direction==='BULLISH';if(!b||b.close!==e.breaking_candle_close||e.available_at_ms>at||e.available_at_ms!==e.breaking_candle_close_time_ms+500)add('EVENT_CANDLE_CAUSALITY',{at,tf,e});
   if(e.direction!=='NONE'&&(!p||p.price!==e.level_price||p.available_at_ms>=e.breaking_candle_close_time_ms||(sweep?(up?!(b.high>p.price&&b.close<=p.price):!(b.low<p.price&&b.close>=p.price)):(up?!(b.close>p.price):!(b.close<p.price)))))add('EVENT_PRICE_OR_PIVOT',{at,tf,e});
  }
 }
 const day=h.frames['1d'].closedAt,c=frames.D.b2c;const transition=c.events.filter(e=>e.transition).at(-1);
 if(prior&&prior.global!==h.globalTrend){
  if(day===prior.day||!transition||!transition.event_type.endsWith('_CHOCH')||transition.breaking_candle_close_time_ms!==day)add('DAILY_TRANSITION',{at,prior,global:h.globalTrend,transition});
  result.transitions.push({at,day,from:prior.global,to:h.globalTrend,event:transition});
 }
 if(!prior||prior.day!==day)result.daily.push({day,global:h.globalTrend,price:h.frames['1d'].close,protected:c.protected_level,transition});
 prior={day,global:h.globalTrend};
 // Independent aggregation from original 15m candles to each higher TF, without future data.
 for(const tf of ['1d','4h','1h']){
  const b=rows[tf][upper(rows[tf],at-LAG)-1],stop=upper(rows['15m'],b.closeTs),slice=rows['15m'].slice(stop-STEP[tf]/STEP['15m'],stop);
  if(slice.length!==STEP[tf]/STEP['15m']||slice[0].ts!==b.ts||slice.at(-1).closeTs!==b.closeTs||slice.some((x,i)=>x.ts!==b.ts+i*STEP['15m'])){add('AGGREGATE_COVERAGE',{at,tf});continue;}
  const got=[slice[0].open,Math.max(...slice.map(v=>v.high)),Math.min(...slice.map(v=>v.low)),slice.at(-1).close],want=[b.open,b.high,b.low,b.close];result.crossFrameOHLC.checks++;
  if(got.some((v,i)=>Math.abs(v-want[i])>1e-8))result.crossFrameOHLC.mismatches.push({at,tf,got,want});
 }
}
fs.writeFileSync('core-audit-'+symbol+'.json',JSON.stringify(result));console.log('CORE_AUDIT '+JSON.stringify({...result,daily:undefined,violations:result.violations.slice(0,10),violationCount:result.violations.length,crossFrameOHLC:{checks:result.crossFrameOHLC.checks,count:result.crossFrameOHLC.mismatches.length,examples:result.crossFrameOHLC.mismatches.slice(0,5)}}));if(result.violations.length||result.crossFrameOHLC.mismatches.length)process.exitCode=1;
