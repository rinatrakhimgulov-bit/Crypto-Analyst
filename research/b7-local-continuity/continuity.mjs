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
const makeLarge=()=>createLargeCore(d=>{assert.ok(['D','240','60'].includes(d.interval));return analyzer(d);},EventAnchoredProfileEngine,MARKET_REGIME_POLICY);
const result={symbol,windows:[],cutoffs:0,valid:0,continuous:0,closed15Repeats:0,closed15Changes:0,closed5Changes:0,opposingLocalDirections:0,globalUnchangedOnLocalChange:0,pivotChecks:0,eventChecks:0,qualityRejections:0,regimeStatuses:{},violations:[]};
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

const windows=[{start:Date.UTC(2025,1,3),end:Date.UTC(2025,1,5)},{start:Date.UTC(2025,7,4),end:Date.UTC(2025,7,6)}];
const trace=fs.createWriteStream('local-continuity-'+symbol+'.jsonl');
function checkFrame(f,at,tf,ds){
 assert.equal(f.tf,tf);assert.equal(f.status,'VALID');assert.equal(f.closedAt,Math.floor((at-500)/(tf==='5m'?300000:900000))*(tf==='5m'?300000:900000));
 assert.ok(f.move.efficiency>=0&&f.move.efficiency<=1+1e-12);
 const bars=new Map(ds.allCandles.map(b=>[b.ts,b])),closes=new Map(ds.allCandles.map(b=>[b.closeTs,b]));
 for(const p of f.a.pivots){const b=bars.get(p.source_time_ms);assert.ok(b&&p.available_at_ms<=at&&p.source_time_ms<p.confirmed_at_ms&&p.available_at_ms===p.confirmed_at_ms+500);assert.equal(p.price,p.type==='SWING_HIGH'?b.high:b.low);result.pivotChecks++;}
 for(const e of f.c.events){const b=closes.get(e.breaking_candle_close_time_ms);assert.ok(b&&e.available_at_ms<=at&&e.available_at_ms===e.breaking_candle_close_time_ms+500);assert.equal(e.breaking_candle_close,b.close);result.eventChecks++;}
 const k=tf+':'+f.regime.status;result.regimeStatuses[k]=(result.regimeStatuses[k]??0)+1;
}
try{
 for(const w of windows){
  large=makeLarge();const small=createSmallCore();let prior=null;let count=0;
  for(let t=w.start;t<w.end;t+=300000){
   const at=t+1000;result.cutoffs++;const {h,local,five}=parent(at);const before=JSON.stringify(h);
   const q=small.observe({context:h,local15:local,local5:five,at});assert.equal(q.status,'VALID',JSON.stringify(q.details??q.reason??null).slice(0,2000));assert.equal(q.decision,'WAIT');
   assert.equal(JSON.stringify(h),before);assert.ok(Object.isFrozen(h.frames)&&Object.isFrozen(q.local5));
   checkFrame(q.local15,at,'15m',local);checkFrame(q.local5,at,'5m',five);
   if(prior){
    assert.equal(q.sequence.gap,false);assert.equal(q.sequence.previous15,prior.s15);assert.equal(q.sequence.previous5,prior.s5);
    assert.equal(q.sequence.changed15,prior.s15!==q.local15.structure);assert.equal(q.sequence.changed5,prior.s5!==q.local5.structure);result.continuous++;
    if(q.local15.closedAt===prior.close15){assert.equal(q.local15.structure,prior.s15);assert.deepEqual(q.local15.c.events.map(e=>e.event_id),prior.events15);result.closed15Repeats++;}
    if(h.frames['1d'].closedAt===prior.day){assert.equal(h.globalTrend,prior.global);if(q.sequence.changed15||q.sequence.changed5)result.globalUnchangedOnLocalChange++;}
    result.closed15Changes+=Number(q.sequence.changed15);result.closed5Changes+=Number(q.sequence.changed5);
   }else{assert.equal(q.sequence.gap,null);}
   if(['UP','DOWN'].includes(q.local15.structure)&&['UP','DOWN'].includes(q.local5.structure)&&q.local15.structure!==q.local5.structure)result.opposingLocalDirections++;
   if(count===0||count===287){
    for(const bad of [{context:h,local15:local,local5:null,at},{context:h,local15:local,local5:local,at},{context:{...h,scope:'wrong'},local15:local,local5:five,at},{context:h,local15:local,local5:five,at}]){
     const x=small.observe(bad);assert.equal(x.status,'BLOCKED');assert.equal(x.decision,'WAIT');assert.equal(JSON.stringify(h),before);result.qualityRejections++;
    }
   }
   prior={s15:q.local15.structure,s5:q.local5.structure,close15:q.local15.closedAt,events15:q.local15.c.events.map(e=>e.event_id),day:h.frames['1d'].closedAt,global:h.globalTrend};
   trace.write(JSON.stringify({at,global:h.globalTrend,s15:prior.s15,s5:prior.s5,close15:prior.close15,close5:q.local5.closedAt,eff15:q.local15.move.efficiency,eff5:q.local5.move.efficiency,regime15:q.local15.regime.regime??null,regime5:q.local5.regime.regime??null,sequence:q.sequence})+'\n');
   count++;result.valid++;
  }
  assert.equal(count,576);result.windows.push({...w,count});
  console.log('WINDOW_COMPLETE '+symbol+' '+new Date(w.start).toISOString()+' '+count);
 }
 assert.equal(result.valid,1152);assert.equal(result.continuous,1150);assert.equal(result.qualityRejections,16);
}catch(e){result.violations.push({name:e.name,message:String(e.message).slice(0,4000),stack:String(e.stack).slice(0,4000)});throw e;}
finally{trace.end();fs.writeFileSync('continuity-'+symbol+'.json',JSON.stringify(result));console.log('CONTINUITY_AUDIT '+JSON.stringify(result));}
