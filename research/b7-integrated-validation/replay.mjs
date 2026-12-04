import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {handoff} from './handoff.mjs';import {createSmallCore} from './small-core.mjs';import {createReactionEngine} from './reaction.mjs';
import {createSeries} from './dynamics.mjs';
const [upperDir,lowerDir,symbol,week]=process.argv.slice(2),H=3600000,F=300000,M=60000,N=260,LAG=500;
const start=Date.parse(week+'T00:00:00Z'),end=start+7*24*H,scope=JSON.stringify(['okx-v5-rest','okx','linear_perpetual',symbol.replace('USDT','/USDT')]);
const parentFile=JSON.parse(fs.readFileSync(path.join(upperDir,'unified-OKX-'+symbol+'.json')));
assert.equal(parentFile.summary.hours,672);assert.equal(parentFile.summary.blocked,0);
const parents=new Map(parentFile.unified.map(x=>[x.context.at,x.context]));
const parse=(dir,code,step)=>fs.readFileSync(path.join(dir,symbol+'_'+code+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{
 const [ts,open,high,low,close,volume,turnover]=l.split(',').map(Number);
 assert.ok(Number.isSafeInteger(ts)&&ts%step===0&&[open,high,low,close].every(v=>Number.isFinite(v)&&v>0)&&low<=Math.min(open,close)&&high>=Math.max(open,close)&&[volume,turnover].every(v=>Number.isFinite(v)&&v>=0));
 return {ts,end:ts+step,closeTs:ts+step,open,high,low,close,volume,turnover,confirmed:true};
});
const rows={15:parse(lowerDir,'15',15*M),5:parse(lowerDir,'5',F),1:parse(lowerDir,'1',M)},upper=JSON.parse(fs.readFileSync(path.join(upperDir,'upper-manifest.json')));
const hourly=parse(upperDir,'60',H);
const maps=Object.fromEntries(Object.entries(rows).map(([k,a])=>[k,new Map(a.map(b=>[b.ts,b]))]));
for(const [k,a] of Object.entries(rows))assert.ok(a.every((b,i)=>!i||b.ts-a[i-1].ts===Number(k)*M));
const hm=new Map(hourly.map(b=>[b.ts,b]));
const same=(a,b)=>Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
let aggregateChecks=0,volumeMismatch=0,turnoverMismatch=0;
for(const [step,source,childStep,child] of [[F,maps[5],M,maps[1]],[15*M,maps[15],F,maps[5]],[H,hm,15*M,maps[15]]]){
 for(let t=start;t<end;t+=step){const p=source.get(t),a=Array.from({length:step/childStep},(_,i)=>child.get(t+i*childStep));assert.ok(p&&a.every(Boolean),'AGGREGATE_COVERAGE');assert.ok(same(p.open,a[0].open)&&same(p.close,a.at(-1).close)&&same(p.high,Math.max(...a.map(b=>b.high)))&&same(p.low,Math.min(...a.map(b=>b.low))),'OHLC_AGGREGATE');aggregateChecks++;if(!same(p.volume,a.reduce((s,b)=>s+b.volume,0)))volumeMismatch++;if(!same(p.turnover,a.reduce((s,b)=>s+b.turnover,0)))turnoverMismatch++;}
}
function data(k,at){const a=rows[k],step=k*M,last=Math.floor((at-LAG)/step)*step,idx=(last-a[0].ts)/step,allCandles=a.slice(idx-N,idx);assert.equal(allCandles.length,N);assert.equal(allCandles.at(-1).closeTs,last);return {symbol,interval:String(k),source:'OKX',provider:{provider_id:'okx-v5-rest',venue:'okx',provider_symbol:symbol.slice(0,-4)+'-USDT-SWAP',host:'www.okx.com',time_source:'provider'},marketType:'Linear Perpetual',hostUsed:'www.okx.com',providerServerTimeMs:at,serverTimeMs:at,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:allCandles,quality:{requestedCount:N,totalFetched:N,responseShortfall:0,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}};}
const small=createSmallCore(),reaction=createReactionEngine(),minuteSeries=createSeries(rows[1],M),trace=[],minuteTrace=[],candidates=[],counts={},regime={},rejected=[];
let latest=null;
const bump=(obj,k)=>obj[k]=(obj[k]??0)+1;
for(let t=start;t<end;t+=M){
 const at=t+1000,ctx=parents.get(Math.floor(t/H)*H+1000),h=handoff(ctx,scope,at);
 assert.equal(h.status,'VALID',JSON.stringify(h));
 const i=minuteSeries.closedIndex(t,at),minute=minuteSeries.candle(i);assert.ok(minute);
 if(t%F===0){
  const before=JSON.stringify(h),local=data(15,at),five=data(5,at),q=small.observe({context:h,local15:local,local5:five,at});
  assert.equal(q.status,'VALID',JSON.stringify(q.details??q.reason??null).slice(0,2000));
  assert.equal(q.local15.scope,scope);assert.equal(q.local5.scope,scope);
  assert.equal(JSON.stringify(h),before);
  const r=reaction.observe({q,context:h,bar5:five.allCandles.at(-1),bar15:local.allCandles.at(-1)});
  assert.equal(r.decision,'WAIT');assert.equal(JSON.stringify(h),before);
  for(const c of r.candidates){assert.equal(c.side,q.allowed);assert.ok(c.eventAt<=at&&c.episodeAt<at);candidates.push({...c,parentSourceAt:h.sourceAt,parentPhase:h.phase4h});}
  bump(counts,r.reason);bump(regime,'15m:'+q.local15.regime.status);bump(regime,'5m:'+q.local5.regime.status);
  latest={at,global:h.globalTrend,s15:q.local15.structure,s5:q.local5.structure,eff15:q.local15.move.efficiency,eff5:q.local5.move.efficiency,reason:r.reason,episode:r.episode??null,candidates:r.candidates,parentSourceAt:h.sourceAt,parentPhase:h.phase4h};
  trace.push(latest);
 }
 assert.ok(latest&&latest.at<=at&&at-latest.at<F);
 minuteTrace.push({at,parentSourceAt:h.sourceAt,localSourceAt:latest.at,global:h.globalTrend,local15:latest.s15,local5:latest.s5,candle:minute,decision:'WAIT'});
}
assert.equal(trace.length,2016);assert.equal(minuteTrace.length,10080);
const outcomes=[];
for(const c of candidates){const fill=Math.ceil(c.at/F)*F,b=maps[1].get(fill);if(!b){rejected.push({...c,reason:'NO_FILL_DATA'});continue;}const sign=c.side==='LONG'?1:-1,entry=b.open,risk=sign*(entry-c.stop),target=entry+2*sign*risk;if(!(risk>0&&target>0)){rejected.push({...c,reason:'INVALID_AT_OPEN'});continue;}outcomes.push({...c,fill,entry,target});}
assert.ok(['2026-10-05','2026-10-12','2026-10-19','2026-10-26'].includes(week));
const windows=[{group:'OKX_INTEGRATION',start,end}];
fs.writeFileSync('reaction-report-'+symbol+'.json',JSON.stringify({symbol,windows,candidates,outcomes,rejected}));
fs.writeFileSync('reaction-'+symbol+'.jsonl',trace.map(x=>JSON.stringify(x)).join('\n')+'\n');
fs.writeFileSync('minute-'+symbol+'.jsonl',minuteTrace.map(x=>JSON.stringify(x)).join('\n')+'\n');
const summary={symbol,week,scope,observations5:trace.length,observations1:minuteTrace.length,aggregateChecks,volumeMismatch,turnoverMismatch,candidates:candidates.length,executableHypotheses:outcomes.length,rejected:rejected.length,reasons:counts,regime};
fs.writeFileSync('integrated-'+symbol+'.json',JSON.stringify(summary));console.log('INTEGRATED_AUDIT '+JSON.stringify(summary));
