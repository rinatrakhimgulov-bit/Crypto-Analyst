import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createObserver} from './observe.mjs';
const [dir,symbol]=process.argv.slice(2),H=3600000;
const data=JSON.parse(fs.readFileSync(path.join(dir,'interpretation-'+symbol+'.json')));
const rows=data.rows.filter(q=>(q.at-1000)%H===0);
assert.equal(rows.length,840);
const o=createObserver(),trace=[],events=[],byAt=new Map(rows.map(q=>[q.at,q]));
for(const q of rows){const a=o.observe(q);assert.equal(a.global,q.global);assert.equal(a.decision_authority,'NONE');trace.push({...a,window:q.window,group:q.group});events.push(...a.events.map(e=>({...e,window:q.window,group:q.group})))}
const end=o.finish();if(end)events.push({...end,window:rows.at(-1).window,group:rows.at(-1).group});
function counts(a,key){const x={};for(const r of a)x[r[key]]=(x[r[key]]??0)+1;return x}
const recoveries=[];
for(const e of events.filter(e=>e.type==='LOCAL_RECOVERY')){
 const source=byAt.get(e.at),g=e.episode.global==='UP'?1:-1,r={...e,horizons:{}};
 // All evaluation uses future closed-hour prices only after observer is run. No exits or TP/SL.
 for(const n of [4,12,24,48]){
  const future=Array.from({length:n},(_,i)=>byAt.get(e.at+(i+1)*H));
  const ok=future.every(q=>q&&q.window===source.window);
  if(!ok){r.horizons[n]={covered:false};continue}
  const a=future.map(q=>g*(q.price/e.price-1));
  r.horizons[n]={covered:true,signedReturn:a.at(-1),newAdverseClose:future.some(q=>g*(q.price-e.episode.extreme)<0),returnedPreCorrectionClose:e.episode.preCorrectionClose==null?null:future.some(q=>g*(q.price-e.episode.preCorrectionClose)>=0),realigned4h:future.some(q=>q.frames.h4.relation==='WITH'&&q.frames.h4.regime!=='TRANSITION'),dailyChanged:future.some(q=>q.global!==source.global)};
 }
 recoveries.push(r);
}
const summary={};
for(const group of ['ALL','DEVELOPMENT','VALIDATION','2025-09-15']){
 const includes=x=>group==='ALL'||x.group===group||x.window===group;
 const a=trace.filter(includes),ev=events.filter(includes),rr=recoveries.filter(includes),start=ev.filter(x=>x.type==='START'),closed=ev.filter(x=>['STRUCTURAL_REALIGNMENT','DAILY_STRUCTURE_CHANGED','CENSORED_GAP','CENSORED_END'].includes(x.type));
 const horizon={};
 for(const n of [4,12,24,48]){
  const p=rr.map(x=>x.horizons[n]).filter(x=>x.covered),known=p.filter(x=>x.returnedPreCorrectionClose!==null);
  horizon[n]={covered:p.length,positive:p.filter(x=>x.signedReturn>0).length,newAdverseClose:p.filter(x=>x.newAdverseClose).length,preCorrectionKnown:known.length,returnedPreCorrectionClose:known.filter(x=>x.returnedPreCorrectionClose).length,realigned4h:p.filter(x=>x.realigned4h).length,dailyChanged:p.filter(x=>x.dailyChanged).length};
 }
 summary[group]={hours:a.length,states:counts(a,'state'),events:counts(ev,'type'),leftCensoredStarts:start.filter(x=>x.episode.leftCensored).length,ends:counts(closed,'type'),recoveries:rr.length,horizon};
}
fs.writeFileSync('lifecycle-'+symbol+'.json',JSON.stringify({symbol,summary,trace,events,recoveries}));
console.log('LIFECYCLE_AUDIT '+JSON.stringify({symbol,summary}));
