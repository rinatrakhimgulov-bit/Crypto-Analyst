import fs from 'node:fs';import assert from 'node:assert/strict';import {createTiming} from '../b7-timing-1m/timing.mjs';
import {createMinuteGate} from '../b7-joint-timing/minute-gate.mjs';
import {selectTiming} from './bridge.mjs';
const [root,dir,symbol]=process.argv.slice(2),M=60000,F=300000;
const load=(step)=>{const m=new Map();const lines=fs.readFileSync(root+'/'+symbol+'_'+step/M+'.csv','utf8').trim().split(/\r?\n/);assert.equal(lines.shift(),'ts,open,high,low,close');for(const line of lines){const [ts,open,high,low,close]=line.split(',').map(Number);assert.ok(Number.isSafeInteger(ts)&&ts%step===0&&!m.has(ts)&&[open,high,low,close].every(v=>Number.isFinite(v)&&v>0)&&low<=Math.min(open,close)&&high>=Math.max(open,close));m.set(ts,{ts,end:ts+step,open,high,low,close});}return m;};
const five=load(F),one=load(M);
const report=JSON.parse(fs.readFileSync(dir+'/reaction-report-'+symbol+'.json'));
const trace=new Map(fs.readFileSync(dir+'/reaction-'+symbol+'.jsonl','utf8').trim().split('\n').map(l=>{const x=JSON.parse(l);return [x.at,x]}));
const last=Math.max(...[...report.windows].map(w=>w.end));
const result={symbol,originalCount:report.outcomes.length,aggregateChecks:0,cases:[],summary:{}};
function same(a,b){return Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));}
// Verify every five-minute candle in both observation windows against native 1m before comparing.
for(const w of report.windows)for(let t=w.start;t<w.end;t+=F){
 const f=five.get(t),a=Array.from({length:5},(_,i)=>one.get(t+i*M));
 assert.ok(f&&a.every(Boolean),'native 1m coverage gap '+t);
 assert.ok(same(f.open,a[0].open)&&same(f.close,a[4].close)&&same(f.high,Math.max(...a.map(b=>b.high)))&&same(f.low,Math.min(...a.map(b=>b.low))),'OHLC mismatch '+t);result.aggregateChecks++;
}
function evaluate(c,fill,stop){
 const first=one.get(fill);if(!first)return {result:'NO_FILL'};
 const s=c.side==='LONG'?1:-1,entry=first.open,risk=s*(entry-stop),target=entry+2*s*risk;
 if(!(risk>0&&target>0))return {result:'INVALID_AT_OPEN',fill,entry,stop};
 for(let t=fill;;t+=M){const b=one.get(t);if(!b)return {result:'UNRESOLVED_DATA',fill,entry,stop,target};
 const sl=s===1?b.low<=stop:b.high>=stop,tp=s===1?b.high>=target:b.low<=target;
 if(sl||tp){const exit=sl?(s===1?Math.min(b.open,stop):Math.max(b.open,stop)):target,gross=s*(exit-entry)/risk,net=gross-((entry+exit)*.0005+entry*.0005)/risk;return {result:sl?'SL':'TP',fill,entry,stop,target,exit,exitBar:t,gross,net,ambiguous:sl&&tp};}}
}
function context(t){const key=Math.floor((t-1000)/F)*F+1000;return trace.get(key);}
function delayed(c,step,fixed){
 const s=c.side==='LONG'?1:-1,g=s===1?'UP':'DOWN',map=step===M?one:five,engine=createTiming(c.side),w=report.windows.find(w=>c.at>=w.start&&c.at<w.end);
 assert.ok(w);let ready=null;
 // Start at the original executable opening price, not before the original hypothesis.
 for(let t=c.fill;t<w.end;t+=step){
  const ctx=context(t);if(!ctx)return {result:'UNOBSERVED_CONTEXT'};if(ctx.global!==g)return {result:'PARENT_CHANGED'};
  const b=map.get(t);if(!b)return {result:'WAIT_DATA_GAP'};
  if(ready){const stop=fixed?c.stop:ready.stop;return {...evaluate(c,t,stop),ready,delayMinutes:(t-c.fill)/M};}
  // Prior target achieved: the original opportunity is no longer pending.
  if(s===1?b.high>=c.target:b.low<=c.target)return {result:'TARGET_BEFORE_ENTRY'};
  if(fixed&&(s===1?b.low<=c.stop:b.high>=c.stop))return {result:'STOP_BEFORE_ENTRY'};
  const at=b.end+1000;if(at>=w.end)return {result:'WINDOW_END'};
  const current=context(at);if(!current)return {result:'UNOBSERVED_CONTEXT'};if(current.global!==g)return {result:'PARENT_CHANGED'};
  const x=engine.observe(b,at);
  if(x.state==='READY'){
   assert.ok(x.confirmedAt<x.at&&x.at===at);
   const fill=Math.ceil(at/step)*step;
   // Cannot execute at the open that precedes the finality timestamp.
   // Observe no future OHLC during the lag: the next eligible open is scheduled.
   if(fill>=w.end)return {result:'WINDOW_END'};
   const ctx2=context(fill);if(!ctx2||ctx2.global!==g)return {result:'PARENT_CHANGED_OR_UNKNOWN'};
   const stop=fixed?c.stop:x.stop;
   return {...evaluate(c,fill,stop),ready:x,delayMinutes:(fill-c.fill)/M};
  }
 }
 return {result:'WINDOW_END'};
}


function bridge(c,mode){
 const s=c.side==='LONG'?1:-1,g=s===1?'UP':'DOWN',w=report.windows.find(w=>c.at>=w.start&&c.at<w.end);
 assert.ok(w);
 const engine=createTiming(c.side),minute=createMinuteGate(c.side),events=[];
 let level=null,levelAt=null,ready=false,pending=null;
 const finish=(result,extra={})=>({result,events,...extra});
 // At timestamp t the opening price is available; previous candle's closed OHLC
 // is admitted only at t+1000. A previously scheduled fill is processed first.
 for(let t=c.fill;t<w.end;t+=M){
  const before=context(t);if(!before||before.global!==g)return finish('PARENT_CHANGED_OR_UNKNOWN');
  const current=one.get(t);if(!current)return finish('WAIT_DATA_GAP');
  if(pending&&pending.fill===t){
   assert.ok(pending.at<t);
   if(s*(current.open-c.stop)<=0)return finish('STOP_AT_OPEN');
   if(s*(current.open-c.target)>=0)return finish('TARGET_AT_OPEN');
   const out=evaluate(c,t,c.stop);
   return {...out,events,timing:pending,delayMinutes:(t-c.fill)/M};
  }
  if(t===c.fill)continue;
  const b=one.get(t-M);if(!b||b.end!==t)return finish('WAIT_DATA_GAP');
  const at=t+1000;if(at>=w.end)return finish('WINDOW_END');
  const now=context(at);if(!now||now.global!==g)return finish('PARENT_CHANGED_OR_UNKNOWN');
  if(s===1?b.low<=c.stop:b.high>=c.stop)return finish('STOP_BEFORE_ENTRY');
  if(s===1?b.high>=c.target:b.low<=c.target)return finish('TARGET_BEFORE_ENTRY');
  const gate=minute.observe(b,at);
  if(t%F===0&&!ready){
   const f=five.get(t-F);if(!f||f.end!==t)return finish('WAIT_DATA_GAP');
   const x=engine.observe(f,at);
   if(x.state==='READY'){
    ready=true;level=x.level;levelAt=x.confirmedAt;assert.ok(levelAt<at);
    events.push({at,type:'5M_READY',level,levelAt});
   }else if(x.state==='WATCH_BREAK'&&Number.isFinite(x.level)&&x.level!==level){
    level=x.level;levelAt=at;events.push({at,type:'5M_LEVEL_AVAILABLE',level});
   }
  }
  if(!pending){
   const next=selectTiming({mode,at,side:c.side,minuteClose:b.close,level,levelAt,ready,gateState:gate.state});
   if(next){pending=next;events.push({at,type:'SCHEDULE',...next});}
  }
 }
 return finish('WINDOW_END');
}
const modes=['baseline','frozen_5m','strict_5m','cadence_1m','bridge_1m','bridge_gate'];
for(const c of report.outcomes){
 const w=report.windows.find(w=>c.at>=w.start&&c.at<w.end);
 const baseline=evaluate(c,c.fill,c.stop);
 assert.ok(!baseline.entry||same(baseline.entry,c.entry));
 result.cases.push({original:{route:c.route,side:c.side,at:c.at,fill:c.fill,entry:c.entry,stop:c.stop,target:c.target,result:c.result,net:c.net,group:w.group},baseline,frozen_5m:delayed(c,F,true),strict_5m:bridge(c,'STRICT_5M'),cadence_1m:bridge(c,'CADENCE_1M'),bridge_1m:bridge(c,'BRIDGE'),bridge_gate:bridge(c,'BRIDGE_GATE')});
}
for(const group of ['DEVELOPMENT','VALIDATION','ALL']){
 const subset=result.cases.filter(c=>group==='ALL'||c.original.group===group);
 result.summary[group]={};
 for(const mode of modes){
  const a=subset.map(c=>c[mode]),closed=a.filter(x=>['TP','SL'].includes(x.result)),counts={};
  for(const x of a)counts[x.result]=(counts[x.result]??0)+1;
  const early=closed.filter(x=>x.timing?.reason==='MINUTE_BREAK_OF_KNOWN_5M_LEVEL');
  result.summary[group][mode]={original:a.length,counts,closed:closed.length,winRate:closed.length?closed.filter(x=>x.result==='TP').length/closed.length:null,net:closed.reduce((v,x)=>v+x.net,0),meanNet:closed.length?closed.reduce((v,x)=>v+x.net,0)/closed.length:null,early:early.length,earlyTP:early.filter(x=>x.result==='TP').length,earlyNet:early.reduce((v,x)=>v+x.net,0)};
 }
 const transitions={};
 for(const mode of ['cadence_1m','bridge_1m','bridge_gate']){
  const comp={};
  for(const c of subset){const k=c.strict_5m.result+'->'+c[mode].result;comp[k]=(comp[k]??0)+1;}
  transitions[mode]=comp;
 }
 result.summary[group].transitions=transitions;
}
const expected=symbol==='BTCUSDT'?{n:60,closed:33,tp:12,net:-4.462063145997654}:{n:55,closed:34,tp:21,net:25.258097424871195};
const frozen=result.summary.DEVELOPMENT.frozen_5m;
assert.equal(frozen.original,expected.n);assert.equal(frozen.closed,expected.closed);assert.equal(frozen.counts.TP,expected.tp);assert.ok(Math.abs(frozen.net-expected.net)<1e-8,'frozen baseline changed');
assert.equal(result.aggregateChecks,10080);
fs.writeFileSync('bridge-'+symbol+'.json',JSON.stringify(result));console.log('BRIDGE_AUDIT '+JSON.stringify({symbol,originalCount:result.originalCount,aggregateChecks:result.aggregateChecks,summary:result.summary}));
