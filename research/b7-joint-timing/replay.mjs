import fs from 'node:fs';import assert from 'node:assert/strict';import {createTiming} from '../b7-timing-1m/timing.mjs';
import {createMinuteGate} from './minute-gate.mjs';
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

function joint(c,mode,keepTarget=false){
 const s=c.side==='LONG'?1:-1,g=s===1?'UP':'DOWN',w=report.windows.find(w=>c.at>=w.start&&c.at<w.end);
 const engine=createTiming(c.side),minute=createMinuteGate(c.side),useGate=mode==='JOINT',cadence=mode==='STRICT_5M'?F:M;
 let ready=null,active=false,pending=null,gate=null,waited=0,traceLog=[];
 const end=(result,extra={})=>({result,waitedMinutes:waited,trace:traceLog,...extra});
 function exitAt(fill){
  const first=one.get(fill);if(!first)return end('NO_FILL');
  if(s*(first.open-c.stop)<=0)return end('STOP_AT_OPEN');
  if(s*(first.open-c.target)>=0)return end('TARGET_AT_OPEN');
  const risk=s*(first.open-c.stop),target=keepTarget?c.target:first.open+2*s*risk;
  if(!(target>0&&risk>0&&s*(target-first.open)>0))return end('INVALID_AT_OPEN');
  for(let t=fill;;t+=M){
   const b=one.get(t);if(!b)return end('UNRESOLVED_DATA',{fill,entry:first.open,stop:c.stop,target});
   const sl=s===1?b.low<=c.stop:b.high>=c.stop,tp=s===1?b.high>=target:b.low<=target;
   if(sl||tp){const exit=sl?(s===1?Math.min(b.open,c.stop):Math.max(b.open,c.stop)):target,gross=s*(exit-first.open)/risk,net=gross-((first.open+exit)*.0005+first.open*.0005)/risk;
    return end(sl?'SL':'TP',{fill,entry:first.open,stop:c.stop,target,risk,rr:s*(target-first.open)/risk,exit,exitBar:t,gross,net,ambiguous:sl&&tp,delayMinutes:(fill-c.fill)/M,readyAt:ready.at});}
  }
 }
 // Iterate observation timestamps in causal order. At a minute open, no OHLC of the minute just ended has yet become available.
 for(let t=c.fill;t<w.end;t+=M){
  const before=context(t);if(!before)return end('UNOBSERVED_CONTEXT');if(before.global!==g)return end('PARENT_CHANGED');
  const b=one.get(t);if(!b)return end('WAIT_DATA_GAP');
  if(pending===t){assert.ok(ready&&pending>ready.at);return exitAt(t);}
  const at=b.end+1000;if(at>=w.end)return end('WINDOW_END');
  const now=context(at);if(!now||now.global!==g)return end('PARENT_CHANGED_OR_UNKNOWN');
  if(s===1?b.low<=c.stop:b.high>=c.stop)return end('STOP_BEFORE_ENTRY');
  if(s===1?b.high>=c.target:b.low<=c.target)return end('TARGET_BEFORE_ENTRY');
  gate=minute.observe(b,at);
  if(b.end%F===0){
   const f=five.get(b.end-F);if(!f||f.end!==b.end)return end('WAIT_DATA_GAP');
   if(!ready){const x=engine.observe(f,at);if(x.state==='READY'){ready=x;active=true;traceLog.push({at,type:'5M_READY',level:x.level});}}
   else if(useGate){const next=s*(f.close-ready.level)>0;if(next!==active){active=next;traceLog.push({at,type:next?'5M_RESTORED':'5M_LOST'});}}
  }
  if(ready&&active&&pending===null){
   if(useGate&&gate.state==='ADVERSE'){waited++;if(traceLog.at(-1)?.type!=='1M_WAIT')traceLog.push({at,type:'1M_WAIT',level:gate.level});}
   else{pending=Math.ceil(at/cadence)*cadence;assert.ok(pending>at);traceLog.push({at,type:'SCHEDULE',fill:pending,minuteState:gate.state});}
  }
 }
 return end('WINDOW_END');
}

for(const c of report.outcomes){
 assert.ok(c.side==='LONG'||c.side==='SHORT');
 const baseline=evaluate(c,c.fill,c.stop);
 assert.ok(!baseline.entry||same(baseline.entry,c.entry),'baseline entry mismatch');
 result.cases.push({original:{route:c.route,side:c.side,at:c.at,fill:c.fill,stop:c.stop,target:c.target,result:c.result,net:c.net},baseline_1m:baseline,timing_5m_fixed:delayed(c,F,true),timing_1m_fixed:delayed(c,M,true),timing_5m_flexible:delayed(c,F,false),timing_1m_flexible:delayed(c,M,false),strict_5m:joint(c,'STRICT_5M'),cadence_1m:joint(c,'CADENCE_1M'),joint_5m_1m:joint(c,'JOINT'),joint_original_target:joint(c,'JOINT',true),strict_5m_original_target:joint(c,'STRICT_5M',true),cadence_1m_original_target:joint(c,'CADENCE_1M',true)});
}
for(const mode of ['baseline_1m','timing_5m_fixed','timing_1m_fixed','timing_5m_flexible','timing_1m_flexible','strict_5m','cadence_1m','joint_5m_1m','joint_original_target','strict_5m_original_target','cadence_1m_original_target']){
 result.summary[mode]={};
 for(const route of ['ALL','EARLY_5M','CONTROL_15M'])for(const side of ['ALL','LONG','SHORT']){
 const a=result.cases.filter(x=>(route==='ALL'||x.original.route===route)&&(side==='ALL'||x.original.side===side)).map(x=>x[mode]),closed=a.filter(x=>['TP','SL'].includes(x.result));
 const counts={};for(const x of a)counts[x.result]=(counts[x.result]??0)+1;
 result.summary[mode][route+'_'+side]={original:a.length,counts,closed:closed.length,winRate:closed.length?closed.filter(x=>x.result==='TP').length/closed.length:null,net:closed.reduce((v,x)=>v+x.net,0),meanNet:closed.length?closed.reduce((v,x)=>v+x.net,0)/closed.length:null};
 }
}

const comparisons={};
for(const mode of ['strict_5m','cadence_1m','joint_5m_1m','joint_original_target','strict_5m_original_target','cadence_1m_original_target']){
 const m={};
 for(const c of result.cases){const a=c.baseline_1m.result,b=c[mode].result,k=a+'->'+b;m[k]=(m[k]??0)+1;}
 comparisons[mode]=m;
}
result.comparisons=comparisons;
const frozenExpected=symbol==='BTCUSDT'?{n:33,tp:12,net:-4.462063145997654}:{n:34,tp:21,net:25.258097424871195};
const frozen=result.summary.timing_5m_fixed.ALL_ALL;
assert.equal(frozen.closed,frozenExpected.n);assert.equal(frozen.counts.TP,frozenExpected.tp);assert.ok(Math.abs(frozen.net-frozenExpected.net)<1e-8,'frozen baseline changed');
fs.writeFileSync('joint-'+symbol+'.json',JSON.stringify(result));
console.log('JOINT_AUDIT '+JSON.stringify({symbol,originalCount:result.originalCount,aggregateChecks:result.aggregateChecks,summary:Object.fromEntries(Object.entries(result.summary).map(([k,v])=>[k,v.ALL_ALL])),comparisons}));

