import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {B1MtfEngine} from '../../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../../src/app/analysis/b2-policies.mjs';
import {createFourFrameReading} from '../../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator} from '../mtf_15m_coordinator.mjs';
import EventAnchoredProfileEngine from '../../src/analysis/event-anchored-profile-engine.mjs';
import {createLargeCore} from './large-core.mjs';
import {createReactionEngine} from './reaction.mjs';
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
const makeLarge=()=>createLargeCore(d=>{assert.ok(['D','240','60'].includes(d.interval));return analyzer(d);},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
const result={symbol,windows:[],observations:0,reasons:{},candidates:[],outcomes:[],violations:[]};
let large;
function data5(at){const end=upper(rows['5m'],at-LAG),allCandles=rows['5m'].slice(end-N,end);return {symbol,interval:'5',source:'Bybit',marketType:'Linear Perpetual',hostUsed:'archive-replay',archiveResearch:true,providerServerTimeMs:at,serverTimeMs:at,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:[],quality:{requestedCount:N,totalFetched:allCandles.length,responseShortfall:N-allCandles.length,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}};}
const opts={maxProviderTimeSpreadMs:300,closedCandleCount:N};
function parent(at){
 const ds=datasets(rows,symbol,at),{['15m']:local,...higher}=ds;
 // Same common cutoff as existing four-frame reader (daily provider timestamp).
 const m=B1MtfEngine.assemble(higher,at+500,opts);
 const bar=local.allCandles.at(-1),reference={price:bar.close,at:bar.closeTs+500,scope:JSON.stringify(['bybit-v5-rest','bybit','linear_perpetual',symbol.replace('USDT','/USDT')])};
 const h=large(m,reference);assert.equal(h.status,'VALID',JSON.stringify(h));
 return {h,local:{...local,providerServerTimeMs:at,serverTimeMs:at},five:data5(at)};
}


const windows=[{group:'DEVELOPMENT',start:Date.UTC(2025,2,10),end:Date.UTC(2025,2,17)},{group:'VALIDATION',start:Date.UTC(2025,4,5),end:Date.UTC(2025,4,12)},{group:'VALIDATION',start:Date.UTC(2025,5,16),end:Date.UTC(2025,5,23)},{group:'DEVELOPMENT',start:Date.UTC(2025,6,14),end:Date.UTC(2025,6,21)},{group:'VALIDATION',start:Date.UTC(2025,8,15),end:Date.UTC(2025,8,22)}];
const trace=fs.createWriteStream('reaction-'+symbol+'.jsonl'),STEP5=300000;
function outcome(c){
 const fill=Math.ceil(c.at/STEP5)*STEP5,i=upper(rows['5m'],fill),first=rows['5m'][i];
 if(!first||first.ts!==fill)return {...c,result:'NO_FILL'};
 const entry=first.open,sign=c.side==='LONG'?1:-1,risk=sign*(entry-c.stop);
 if(!(risk>0))return {...c,result:'INVALID_AT_OPEN',entry,fill};
 const target=entry+sign*2*risk;if(!(target>0))return {...c,result:'INVALID_TARGET',entry,fill};
 for(let j=i;j<rows['5m'].length;j++){
  const bar=rows['5m'][j];if(bar.ts!==fill+(j-i)*STEP5)return {...c,result:'UNRESOLVED_GAP',entry,fill,target,risk};
  const stop=sign===1?bar.low<=c.stop:bar.high>=c.stop,take=sign===1?bar.high>=target:bar.low<=target;
  if(!stop&&!take)continue;
  const exit=stop?(sign===1?Math.min(c.stop,bar.open):Math.max(c.stop,bar.open)):target;
  const gross=sign*(exit-entry)/risk,net=gross-((entry+exit)*.0005+entry*.0005)/risk;
  return {...c,result:stop?'SL':'TP',entry,fill,target,risk,exit,exitBar:bar.ts,gross,net,ambiguous:stop&&take};
 }
 return {...c,result:'UNRESOLVED_END',entry,fill,target,risk};
}
try{
 for(const w of windows){
  large=makeLarge();const small=createSmallCore(),reaction=createReactionEngine();let count=0;
  for(let t=w.start;t<w.end;t+=STEP5){
   const at=t+1000,{h,local,five}=parent(at),before=JSON.stringify(h),q=small.observe({context:h,local15:local,local5:five,at});
   assert.equal(q.status,'VALID',JSON.stringify(q.details??q.reason??null).slice(0,2000));
   const r=reaction.observe({q,context:h,bar5:five.allCandles.at(-1),bar15:local.allCandles.at(-1)});
   assert.equal(r.decision,'WAIT');assert.equal(JSON.stringify(h),before);
   result.observations++;count++;result.reasons[r.reason]=(result.reasons[r.reason]??0)+1;
   for(const c of r.candidates){assert.equal(c.side,q.allowed);assert.ok(c.eventAt<=at&&c.episodeAt<at);result.candidates.push(c);}
   trace.write(JSON.stringify({at,global:h.globalTrend,parent:{day:h.frames['1d'],h4:h.frames['4h'],h1:h.frames['1h'],phase:h.phase4h,evidence:h.globalEvidence,quality:h.globalQuality,referenceAt:h.referenceAt,price:h.price},s15:q.local15.structure,s5:q.local5.structure,eff15:q.local15.move.efficiency,eff5:q.local5.move.efficiency,reason:r.reason,episode:r.episode??null,candidates:r.candidates})+'\n');
  }
  assert.equal(count,2016);result.windows.push({...w,count});console.log('REACTION_WINDOW '+symbol+' '+new Date(w.start).toISOString()+' '+count);
 }
 result.outcomes=result.candidates.map(outcome);
 result.summary={};
 for(const route of ['EARLY_5M','CONTROL_15M']){
  const all=result.outcomes.filter(x=>x.route===route),closed=all.filter(x=>['TP','SL'].includes(x.result));
  result.summary[route]={candidates:all.length,counts:Object.fromEntries([...new Set(all.map(x=>x.result))].map(k=>[k,all.filter(x=>x.result===k).length])),closed:closed.length,winRate:closed.length?closed.filter(x=>x.result==='TP').length/closed.length:null,gross:closed.reduce((v,x)=>v+x.gross,0),net:closed.reduce((v,x)=>v+x.net,0),meanNet:closed.length?closed.reduce((v,x)=>v+x.net,0)/closed.length:null};
 }
 assert.equal(result.observations,10080);
}catch(e){result.violations.push({name:e.name,message:String(e.message).slice(0,4000),stack:String(e.stack).slice(0,4000)});throw e;}
finally{trace.end();fs.writeFileSync('reaction-report-'+symbol+'.json',JSON.stringify(result));console.log('REACTION_AUDIT '+JSON.stringify({...result,candidates:undefined,outcomes:undefined}));}
