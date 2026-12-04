import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {B1MtfEngine} from '../../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../../src/app/analysis/b2-policies.mjs';
import {createFourFrameReading} from '../../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator} from '../mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../../src/analysis/event-anchored-profile-engine.mjs';
import {createLargeCore} from './large-core.mjs';
import {createSmallCore} from './small-core.mjs';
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
const five=fs.readFileSync(path.join(dir,symbol+'_5.csv'),'utf8').trim().split(/\r?\n/);assert.equal(five.shift(),'ts,open,high,low,close');
rows['5m']=five.map(l=>{const [ts,open,high,low,close]=l.split(',').map(Number);assert.ok(Number.isSafeInteger(ts)&&ts%300000===0&&[open,high,low,close].every(v=>Number.isFinite(v)&&v>0)&&low<=Math.min(open,close)&&high>=Math.max(open,close));return {ts,closeTs:ts+300000,open,high,low,close,volume:null,turnover:null};});
assert.ok(rows['5m'].every((x,i)=>!i||x.ts>rows['5m'][i-1].ts));
const analyzer=d=>createReplayCoordinator().analyze(d);
let oldLocal=null;
const old=createFourFrameReading(d=>{const a=analyzer(d);if(d.interval==='15')oldLocal=a;return a;},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
const large=createLargeCore(d=>{assert.ok(['D','240','60'].includes(d.interval),'lower frame passed into large core');return analyzer(d);},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
const small=createSmallCore(),START=Date.UTC(2024,9,1),END=Date.UTC(2025,9,1);
const result={symbol,parity:0,local:0,localModules:{},local15Parity:0,isolation:0,aggregateChecks:0,aggregateMismatch:0,pivotChecks:0,eventChecks:0,changes:{'15m':0,'5m':0},violations:[]};
function data5(at){const end=upper(rows['5m'],at-LAG),allCandles=rows['5m'].slice(end-N,end);return {symbol,interval:'5',source:'Bybit',marketType:'Linear Perpetual',hostUsed:'archive-replay',archiveResearch:true,providerServerTimeMs:at,serverTimeMs:at,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:[],quality:{requestedCount:N,totalFetched:allCandles.length,responseShortfall:N-allCandles.length,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}};}
const opts={maxProviderTimeSpreadMs:300,closedCandleCount:N};
function parent(at,compare){
 const ds=datasets(rows,symbol,at),{['15m']:local,...higher}=ds;
 // Same common cutoff as existing four-frame reader (daily provider timestamp).
 const m=B1MtfEngine.assemble(higher,at+500,opts);
 const bar=local.allCandles.at(-1),reference={price:bar.close,at:bar.closeTs+500,scope:JSON.stringify(['bybit-v5-rest','bybit','linear_perpetual',symbol.replace('USDT','/USDT')])};
 const h=large(m,reference);assert.equal(h.status,'VALID',JSON.stringify(h));
 if(compare){const prev=old(B1MtfEngine.assemble(ds,at+500,{...opts,include15m:true}));assert.equal(prev.status,'VALID',JSON.stringify(prev));for(const k of ['globalTrend','globalEvidence','globalQuality','phase4h','range4h','rangeCandidate4h','rangeContext4h','profiles','price'])assert.deepEqual(h[k],prev[k],k);for(const tf of ['1d','4h','1h'])assert.deepEqual(h.frames[tf],prev.frames[tf],tf);result.parity++;}
 return {h,local:{...local,providerServerTimeMs:at,serverTimeMs:at},five:data5(at)};
}
function audit(at,compare){
 const {h,local,five}=parent(at,compare),before=JSON.stringify(h);
 const q=small.observe({context:h,local15:local,local5:five,at});assert.equal(q.status,'VALID',JSON.stringify(q.details??q.reason??null).slice(0,2000));assert.equal(q.decision,'WAIT');assert.equal(JSON.stringify(h),before);assert.ok(Object.isFrozen(h.frames));result.local++;
 if(compare){assert.ok(oldLocal);for(const [a,b] of [['a','b2a'],['b','b2b'],['c','b2c'],['d','b2d'],['regime','regime']])assert.deepEqual(q.local15[a],oldLocal[b],'15m '+a);result.local15Parity++;}
 if(compare&&result.parity===1)console.log('FIRST_CUTOFF_VALID '+symbol+' '+at);
 for(const f of [q.local15,q.local5]){
  for(const k of ['a','b','c','d','regime']){const key=f.tf+':'+k,status=f[k]?.status??'UNKNOWN';result.localModules[key]??={};result.localModules[key][status]=(result.localModules[key][status]??0)+1;}
  for(const p of f.a.pivots){assert.ok(p.available_at_ms<=at&&p.source_time_ms<p.confirmed_at_ms);result.pivotChecks++;}
  for(const e of f.c.events){assert.ok(e.available_at_ms<=at&&e.breaking_candle_close_time_ms+500===e.available_at_ms);result.eventChecks++;}
 }
 result.changes['15m']+=+Boolean(q.sequence.changed15);result.changes['5m']+=+Boolean(q.sequence.changed5);
 const bad=small.observe({context:h,local15:local,local5:null,at});assert.equal(bad.status,'BLOCKED');assert.equal(JSON.stringify(h),before);result.isolation++;
}
// 4H cadence across the year for parity, independent local observations.
// Cross-check all native 5m OHLC against original 15m archive over the evaluation year.
for(const b of rows['15m']){if(b.ts<START||b.ts>=END)continue;const i=upper(rows['5m'],b.closeTs),v=rows['5m'].slice(i-3,i);result.aggregateChecks++;if(v.length!==3||v.some((x,j)=>x.ts!==b.ts+j*300000)||[v[0].open,Math.max(...v.map(x=>x.high)),Math.min(...v.map(x=>x.low)),v[2].close].some((x,j)=>Math.abs(x-[b.open,b.high,b.low,b.close][j])>1e-8))result.aggregateMismatch++;}
assert.equal(result.aggregateChecks,35040);assert.equal(result.aggregateMismatch,0);
try{for(let t=START;t<END;t+=14400000){audit(t+1000,true);if(result.parity%365===0)console.log('PARITY_PROGRESS '+symbol+' '+result.parity);}assert.equal(result.parity,2190);assert.equal(result.local15Parity,2190);assert.equal(result.isolation,2190);}
catch(e){result.violations.push({name:e.name,message:String(e.message).slice(0,4000),stack:String(e.stack).slice(0,4000)});throw e;}
finally{fs.writeFileSync('split-'+symbol+'.json',JSON.stringify(result));console.log('SPLIT_AUDIT '+JSON.stringify(result));}
