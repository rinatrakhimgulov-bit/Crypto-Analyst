// Stage F preregistered exploratory comparison, NOT production B7 or trade advice.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { B1MtfEngine } from '../src/data/b1-mtf-engine.mjs';
import { B2_POLICY_A,B2_POLICY_B,B2_POLICY_C } from '../src/app/analysis/b2-policies.mjs';
import A from '../src/analysis/b2-causal-swing-engine.mjs';
import B from '../src/analysis/b2b-swing-sequence-engine.mjs';
import C from '../src/analysis/b2c-swing-structure-engine.mjs';
import {createTrendContext,selftest} from './f_trend_context.mjs';
const TFS=['1d','4h','1h','15m'], STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000}, FILE={'1d':'D','4h':'240','1h':'60','15m':'15'};
const N=260,LAG=500,H=16,FEE=.001;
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
function structures(m){const out={};for(const tf of TFS){
 const e=m.timeframes[tf],snapshot=e.snapshot,quality_report=e.quality_report,analysis_as_of_ms=m.analysis_as_of_ms;
 const a=A.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,policy:B2_POLICY_A});assert.equal(a.status,'VALID','A '+tf);
 const b=B.analyze({b2a_result:a,policy:B2_POLICY_B});assert.equal(b.status,'VALID','B '+tf);
 const c=C.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,b2a_result:a,b2b_result:b,policy:B2_POLICY_C});assert.equal(c.status,'VALID','C '+tf);
 assert.ok(c.events.every(e=>e.available_at_ms<=analysis_as_of_ms));out[tf]={b2c:c};
 }return out;}
const recent=(r,at,tf,dir)=>r.b2c.events.some(e=>e.available_at_ms>at-STEP['1h']&&e.available_at_ms<=at&&e.direction===(dir==='UP'?'BULLISH':'BEARISH')&&['BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH'].includes(e.event_type));
function outcome(rows,at,dir,end){
 const idx=upper(rows,at-LAG),history=rows.slice(idx-15,idx);
 if(history.length!==15)return null;
 const atr=history.slice(1).reduce((s,c,i)=>s+Math.max(c.high-c.low,Math.abs(c.high-history[i].close),Math.abs(c.low-history[i].close)),0)/14;
 let i=idx;while(i<rows.length&&rows[i].ts<at)i++;
 if(!Number.isFinite(atr)||atr<=0||i+H>rows.length||rows[i+H-1].closeTs>end||rows[i].ts!==Math.ceil(at/STEP['15m'])*STEP['15m'])return null;
 const entry=rows[i].open,sign=dir==='UP'?1:-1,sl=entry-sign*atr,tp=entry+sign*2*atr;
 if(sl<=0||tp<=0)return null;
 let exit=rows[i+H-1].close,kind='TIME',exitAt=rows[i+H-1].closeTs;
 for(let j=i;j<i+H;j++){
 const c=rows[j];if(j>i&&c.ts!==rows[j-1].closeTs)return null;
 const hitS=sign===1?c.low<=sl:c.high>=sl,hitT=sign===1?c.high>=tp:c.low<=tp;
 if(hitS||hitT){kind=hitS&&hitT?'AMBIGUOUS_STOP':hitS?'SL':'TP';exit=hitS?(sign===1?Math.min(c.open,sl):Math.max(c.open,sl)):tp;exitAt=c.closeTs;break;}
 }
 return {kind,exitAt,r:(sign*(exit-entry)-FEE*(entry+exit)/2)/atr};
}
const stats=()=>({candidates:0,overlap:0,unscored:0,scored:0,positive:0,totalR:0,outcomes:{},next:0});
function add(s,dir,rows,at,end){if(!dir)return;s.candidates++;if(at<s.next){s.overlap++;return;}const o=outcome(rows,at,dir,end);if(!o){s.unscored++;return;}s.next=o.exitAt;s.scored++;s.positive+=+(o.r>0);s.totalR+=o.r;s.outcomes[o.kind]=(s.outcomes[o.kind]||0)+1;}
function summary(s){const {next,...v}=s;return {...v,meanR:s.scored?s.totalR/s.scored:null,positiveRate:s.scored?s.positive/s.scored:null};}
function study(rows,symbol){
 const memory=createTrendContext(),start=Date.UTC(2024,0,1),mid=Date.UTC(2024,1,15),end=Date.UTC(2024,3,1);
 const windows=[{label:'exploration',start,end:mid},{label:'later-period',start:mid,end}].map(w=>({...w,cutoffs:0,admitted:0,blocked:{},trendChanges:0,rawChanges:0,divergence:0,phases:{},baseline:stats(),hierarchy:stats(),hierarchyWithout15m:stats()}));
 let prev=null,raw=null;
 for(let t=start;t<end;t+=STEP['1h']){
  const w=t<mid?windows[0]:windows[1],at=t+1000;w.cutoffs++;
  const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
  if(m.status!=='VALID'){const reason='B1:'+m.reasons.map(x=>x.code).join(',');w.blocked[reason]=(w.blocked[reason]||0)+1;continue;}
  const r=structures(m),ctx=memory.analyze(m,r);
  if(ctx.status!=='VALID'){w.blocked[ctx.reason]=(w.blocked[ctx.reason]||0)+1;continue;}
  w.admitted++;
  const daily=r['1d'].b2c.structure_state,h4=r['4h'].b2c.structure_state,h1=r['1h'].b2c.structure_state,m15=r['15m'].b2c.structure_state,global=ctx.globalTrend;
  if(prev&&prev!==global)w.trendChanges++;if(raw&&raw!==daily)w.rawChanges++;prev=global;raw=daily;
  w.divergence+=+(global!==daily);w.phases[ctx.phase4h]=(w.phases[ctx.phase4h]||0)+1;
  const established=x=>x==='UP'||x==='DOWN';
  // Strict three-frame baseline PROXY; no claim to reproduce production B7/Shadow.
  const baseline=established(daily)&&daily===h4&&h4===h1&&recent(r['1h'],at,'1h',h1)?daily:null;
  // Same-side continuation after a local structural event; countertrend trades not admitted in this v1 study.
  const eligible=established(global)&&!ctx.pendingReversal&&global===h4&&h1===global;
  const hierarchy=eligible&&m15===global&&recent(r['15m'],at,'15m',global)?global:null;
  const no15=eligible&&recent(r['1h'],at,'1h',global)?global:null;
  add(w.baseline,baseline,rows['15m'],at,w.end);add(w.hierarchy,hierarchy,rows['15m'],at,w.end);add(w.hierarchyWithout15m,no15,rows['15m'],at,w.end);
 }
 return {symbol,windows:windows.map(w=>({...w,baseline:summary(w.baseline),hierarchy:summary(w.hierarchy),hierarchyWithout15m:summary(w.hierarchyWithout15m)}))};
}
assert.equal(selftest(),15);
const dir=process.argv[2];if(!dir)throw Error('archive directory required');
const results=['BTCUSDT','ETHUSDT'].map(s=>study(Object.fromEntries(TFS.map(tf=>[tf,load(dir,s,tf)])),s));
console.log(JSON.stringify({protocol:'F_CONTEXT_HOURLY_V1',archive:'Bybit public third-party pinned archive, historical transport simulated',limitations:['hourly sampling, not every 15m close','baseline is strict structure proxy, not production scenario engine','later-period is chronological comparison, not untouched holdout','no countertrend strategy','simple 14-bar true-range mean; 1R stop/2R target; 4h maximum; 0.1% round-trip model; no funding or slippage beyond stop gaps; ambiguous same-bar stop first','no decision authority'],results},null,2));
