import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createContextHypothesisEngine} from './b7-r1-daily-engine.mjs';
import {B1MtfEngine} from '../src/data/b1-mtf-engine.mjs';
import {MARKET_REGIME_POLICY} from '../src/app/analysis/b2-policies.mjs';
import {createFourFrameReading} from '../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator} from './mtf_15m_coordinator.mjs';
const TFS=['1d','4h','1h','15m'],STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000},FILE={'1d':'D','4h':'240','1h':'60','15m':'15'},N=260,LAG=500;
}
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

const [archive,artifacts,symbol]=process.argv.slice(2);assert.ok(archive&&artifacts&&['BTCUSDT','ETHUSDT'].includes(symbol));
const START=Date.UTC(2024,9,1),END=Date.UTC(2025,9,1),M=300000,Q=900000,SLIP=.0005,FEE=.0005,FUND=.0005;
const rows=Object.fromEntries(TFS.map(tf=>[tf,load(archive,symbol,tf)]));
const lines=fs.readFileSync(path.join(archive,symbol+'_5.csv'),'utf8').trim().split(/\r?\n/);assert.equal(lines.shift(),'ts,open,high,low,close');
const bars=lines.map(l=>{const [ts,open,high,low,close]=l.split(',').map(Number);assert.ok(Number.isSafeInteger(ts)&&ts%M===0&&[open,high,low,close].every(v=>Number.isFinite(v)&&v>0)&&low<=Math.min(open,close)&&high>=Math.max(open,close));return {ts,open,high,low,close};});
const index=new Map(bars.map((b,i)=>[b.ts,i]));assert.equal(index.size,bars.length);assert.ok(bars.every((b,i)=>!i||b.ts>bars[i-1].ts));
const parents=new Map(rows['15m'].map(b=>[b.ts,b])),ok=new Map(),same=(a,b)=>Math.abs(a-b)<1e-8;
function matched(t){t=Math.floor(t/Q)*Q;if(ok.has(t))return ok.get(t);const p=parents.get(t),w=[0,1,2].map(i=>bars[index.get(t+i*M)]);const yes=Boolean(p&&w.every(Boolean)&&same(p.open,w[0].open)&&same(p.close,w[2].close)&&same(p.high,Math.max(...w.map(x=>x.high)))&&same(p.low,Math.min(...w.map(x=>x.low))));ok.set(t,yes);return yes;}
let matchedCount=0;for(let t=START;t<END;t+=Q)matchedCount+=+matched(t);
assert.equal(matchedCount,35040,'native 5m/15m archive coverage');
const root=path.join(artifacts,'b7-r2-daily-trend-'+symbol);
const saved=fs.readFileSync(path.join(root,'f-b7-r2-daily-decisions.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);assert.equal(saved.length,35040);
const daily=new Map(saved.map(x=>[x.at,x.global]));
const dailyAt=t=>daily.get(Math.floor((t-1001)/Q)*Q+1000);
const allowed=side=>side==='LONG'?'UP':'DOWN';
function result(o){
 const d=o.side==='LONG'?1:-1,begin=index.get(o.entryAt),entry=o.entry,stop=o.stop,target=o.target;
 if(begin===undefined||!same(bars[begin].open,entry))return {...o,kind:'UNSCORED_ENTRY'};
 const risk=d*(entry-stop);if(!(risk>0&&target>0&&d*(target-entry)>0))return {...o,kind:'INVALID_BARRIERS'};
 const ent=entry*(1+d*SLIP),st=stop*(1-d*SLIP),tg=target*(1-d*SLIP),fund=Math.max(ent,st,tg)*FUND,riskNet=d*(ent-st)+(ent+st)*FEE+fund;
 for(let i=begin;i<bars.length;i++){
  const b=bars[i];if(b.ts!==o.entryAt+(i-begin)*M||!matched(b.ts))return {...o,kind:'UNSCORED_ARCHIVE_GAP',observedUntil:b.ts};
  const hitS=d===1?b.low<=stop:b.high>=stop,hitT=d===1?b.high>=target:b.low<=target;let kind=null,raw=null,ambiguous=false;
  if(d*(b.open-stop)<=0){kind='STOP_GAP';raw=b.open;}else if(d*(b.open-target)>=0){kind='TARGET';raw=target;}else if(hitS){kind='STOP';raw=stop;ambiguous=hitT;}else if(hitT){kind='TARGET';raw=target;}
  if(kind){const ex=raw*(1-d*SLIP);return {...o,kind,exitAt:b.ts+M,ambiguous,grossR:d*(raw-entry)/risk,netR_fixed_reserve:(d*(ex-ent)-(ent+ex)*FEE-fund)/riskNet};}
 }
 return {...o,kind:'OPEN_AT_ARCHIVE_END',observedUntil:bars.at(-1).ts+M};
}
function initial(h){
 const entryAt=Math.ceil(h.triggerAt/Q)*Q,d=h.side==='LONG'?1:-1,b=bars[index.get(entryAt)];
 const base={id:h.id,symbol,side:h.side,family:h.route,signalAt:h.triggerAt,pattern:h.triggerPattern,context:h.triggerContext,hypothesis:h};
 if(entryAt>=END)return {...base,kind:'NO_ENTRY_AFTER_WINDOW'};
 if(dailyAt(entryAt)!==allowed(h.side))return {...base,kind:'DAILY_CHANGED_BEFORE_ENTRY'};
 if(!b||!matched(entryAt))return {...base,kind:'UNSCORED_ENTRY'};
 const risk=d*(b.open-h.stop);if(!(risk>0&&b.open+d*2*risk>0))return {...base,kind:'INVALID_BARRIERS'};
 return {...base,entryAt,entry:b.open,stop:h.stop,target:b.open+d*2*risk};
}
// Exact V26 timing window and frozen initial barriers, plus separate exact 2R target after delayed fill.
// The 12-bar limit is BEFORE ENTRY only. No time-based exits on open positions.
function delay(o,recompute){
 if(o.kind)return o;
 const d=o.side==='LONG'?1:-1,touch=b=>d===1?b.low<=o.stop||b.high>=o.target:b.high>=o.stop||b.low<=o.target;
 for(let i=0;i<12;i++){
  const t=o.entryAt+i*M,b=bars[index.get(t)],prev=bars[index.get(t-M)];
  if(!b||!matched(t))return {...o,kind:'WAIT_ARCHIVE'};
  if(t+M>=END)return {...o,kind:'NO_ENTRY_AFTER_WINDOW'};
  if(touch(b))return {...o,kind:'WAIT_BARRIER_TOUCHED'};
  if(i<1||!(d===1?b.close>prev.high:b.close<prev.low))continue;
  const wait=bars[index.get(t+M)],fill=bars[index.get(t+2*M)],entryAt=t+2*M;
  if(!wait||!fill||!matched(t+M)||!matched(entryAt))return {...o,kind:'WAIT_ARCHIVE'};
  if(touch(wait))return {...o,kind:'WAIT_BARRIER_DURING_DELAY'};
  if(entryAt>=END)return {...o,kind:'NO_ENTRY_AFTER_WINDOW'};
  if(dailyAt(entryAt)!==allowed(o.side))return {...o,kind:'DAILY_CHANGED_BEFORE_ENTRY'};
  const risk=d*(fill.open-o.stop),target=recompute?fill.open+d*2*risk:o.target;
  if(!(risk>0&&target>0&&d*(target-fill.open)>0))return {...o,kind:'INVALID_BARRIERS'};
  return {...o,originalEntry:o.entry,originalTarget:o.target,entryAt,entry:fill.open,target,confirmationAt:t+M+1000};
 }
 return {...o,kind:'WAIT_NO_CONFIRMATION'};
}
const engine=createContextHypothesisEngine();let res={};
const read=createFourFrameReading(d=>{const x=createReplayCoordinator().analyze(d);res[d.interval]=x;return x;},undefined,MARKET_REGIME_POLICY);
const triggers=[];let valid=0,blocked=0,seeded=0;
for(let t=START;t<END;t+=Q){
 const at=t+1000;res={};
 const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N}),h=read(m);
 if(h.status!=='VALID'){blocked++;engine.observe({scope:symbol,at,status:'BLOCKED'});continue;}
 valid++;assert.equal(h.globalTrend,saved[(t-START)/Q].global,'global trend parity');
 const r=res['15'],bar=m.timeframes['15m'].analysis_candles.at(-1);
 const x=engine.observe({scope:symbol,at,status:'VALID',bar,views:h.frames,global:h.globalTrend,phase:h.phase4h,range:h.rangeContext4h?.active??h.range4h??null,events:r.b2c.events,candleFeatures:r.setups?.latest_candle_features,atr:r.regime?.features?.atr,impulse:r.impulse?.event,avwap:r.anchoredVwap?.anchors??[]});
 seeded+=x.born.length;for(const z of [...x.born,...x.triggered,...x.active])assert.equal(allowed(z.side),h.globalTrend);
 triggers.push(...x.triggered);
}
const evaluate=o=>o.kind?o:result(o);
const initialTrades=triggers.map(initial);
const r1=initialTrades.map(evaluate),v26fixed=initialTrades.map(o=>evaluate(delay(o,false))),v26exact=initialTrades.map(o=>evaluate(delay(o,true)));
const cases=fs.readFileSync(path.join(root,'f-b7-r2-cases.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
const r2=cases.filter(x=>x.kind==='FIRST_SELECTION'&&x.outcome.status==='EVALUATED').map(c=>{const o=c.outcome,h=c.hypothesis;return result({id:h.id,symbol,side:h.side,family:h.family,signalAt:h.reported_at,entryAt:o.entryAt,entry:o.entry,stop:o.stop,target:o.target});});
assert.equal(r2.length,symbol==='BTCUSDT'?41:57);
function summary(arr){
 const closed=arr.filter(x=>['STOP','STOP_GAP','TARGET'].includes(x.kind)),n=closed.length,win=closed.filter(x=>x.kind==='TARGET').length;
 return {candidates:arr.length,closed:n,tp:win,sl:n-win,positive:closed.filter(x=>x.netR_fixed_reserve>0).length,winRate:n?win/n:null,exits:arr.reduce((a,x)=>(a[x.kind]=(a[x.kind]??0)+1,a),{}),grossR:closed.reduce((a,x)=>a+x.grossR,0),netR_fixed_reserve:closed.reduce((a,x)=>a+x.netR_fixed_reserve,0),meanNetR:n?closed.reduce((a,x)=>a+x.netR_fixed_reserve,0)/n:null,ambiguous:closed.filter(x=>x.ambiguous).length};
}
const routes=['PULLBACK','RANGE_REJECTION','RANGE_BREAK_HOLD','LOCAL_REVERSAL'];
const groups=a=>({all:summary(a),bySide:Object.fromEntries(['LONG','SHORT'].map(s=>[s,summary(a.filter(x=>x.side===s))])),byRoute:Object.fromEntries(routes.map(r=>[r,summary(a.filter(x=>x.family===r))])),byPattern:Object.fromEntries(['WITH','AGAINST','NONE','UNKNOWN'].map(p=>[p,summary(a.filter(x=>x.pattern===p))]))});
const report={protocol:'R1_DAILY_YEAR_SL_TP_V1',symbol,valid,blocked,matchedCount,seeded,triggered:triggers.length,lifecycle:engine.summary(),summary:{r1:groups(r1),v26fixed:groups(v26fixed),v26exact:groups(v26exact),r2:groups(r2)},limitations:['R1 frozen four routes except daily direction gating; opposite seeds not computed','12-bar 5m timing window is pre-entry only, no timeout after entry','V26 fixed original target does not necessarily preserve 2R after delay; exact 2R separately','fixed reserve not actual funding; historical overlapping event study','same Bybit archived periods, not independent validation'],trades:{r1,v26fixed,v26exact,r2}};
fs.writeFileSync('r1-year-'+symbol+'.json',JSON.stringify(report));console.log('R1_YEAR '+JSON.stringify({...report,trades:undefined,lifecycle:{...report.lifecycle,active:undefined}}));
