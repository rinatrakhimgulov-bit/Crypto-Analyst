import fs from 'node:fs';import assert from 'node:assert/strict';import {createTiming} from './timing.mjs';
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
for(const c of report.outcomes){
 assert.ok(c.side==='LONG'||c.side==='SHORT');
 const baseline=evaluate(c,c.fill,c.stop);
 assert.ok(!baseline.entry||same(baseline.entry,c.entry),'baseline entry mismatch');
 result.cases.push({original:{route:c.route,side:c.side,at:c.at,fill:c.fill,stop:c.stop,target:c.target,result:c.result,net:c.net},baseline_1m:baseline,timing_5m_fixed:delayed(c,F,true),timing_1m_fixed:delayed(c,M,true),timing_5m_flexible:delayed(c,F,false),timing_1m_flexible:delayed(c,M,false)});
}
for(const mode of ['baseline_1m','timing_5m_fixed','timing_1m_fixed','timing_5m_flexible','timing_1m_flexible']){
 result.summary[mode]={};
 for(const route of ['ALL','EARLY_5M','CONTROL_15M'])for(const side of ['ALL','LONG','SHORT']){
 const a=result.cases.filter(x=>(route==='ALL'||x.original.route===route)&&(side==='ALL'||x.original.side===side)).map(x=>x[mode]),closed=a.filter(x=>['TP','SL'].includes(x.result));
 const counts={};for(const x of a)counts[x.result]=(counts[x.result]??0)+1;
 result.summary[mode][route+'_'+side]={original:a.length,counts,closed:closed.length,winRate:closed.length?closed.filter(x=>x.result==='TP').length/closed.length:null,net:closed.reduce((v,x)=>v+x.net,0),meanNet:closed.length?closed.reduce((v,x)=>v+x.net,0)/closed.length:null};
 }
}
fs.writeFileSync('timing-'+symbol+'.json',JSON.stringify(result));console.log('TIMING_AUDIT '+JSON.stringify({symbol,originalCount:result.originalCount,aggregateChecks:result.aggregateChecks,summary:result.summary}));
