import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const [base,upperDir,symbol]=process.argv.slice(2),M=60000,F=300000,H=3600000;
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const weeks=['2026-10-05','2026-10-12','2026-10-19','2026-10-26'];
const horizons=[1,4,12,24,48,72],modes=['baseline','frozen_5m','independent_1m','strict_5m','cadence_1m','bridge_1m','bridge_gate'];
const manifest=read(path.join(base,'lower',symbol+'-manifest.json'));
const files={};
for(const r of manifest.files){
 const code={'15m':'15','5m':'5','1m':'1'}[r.bar],p=path.join(base,'lower',symbol+'_'+code+'.csv');
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),r.sha256);
 files[code]=p;
}
const minute=new Map();
for(const l of fs.readFileSync(files['1'],'utf8').trim().split(/\r?\n/).slice(1)){
 const [t,o,h,lw,c,v,q]=l.split(',').map(Number);
 assert.ok(Number.isSafeInteger(t)&&t%M===0&&!minute.has(t)&&[o,h,lw,c].every(x=>Number.isFinite(x)&&x>0)&&lw<=Math.min(o,c)&&h>=Math.max(o,c)&&v>=0&&q>=0);
 minute.set(t,{t,o,h,l:lw,c});
}
const times=[...minute.keys()];assert.ok(times.every((t,i)=>!i||t-times[i-1]===M));
const upper=read(path.join(upperDir,'frozen','unified-OKX-'+symbol+'.json'));
assert.equal(upper.summary.hours,672);assert.equal(upper.summary.blocked,0);
const parents=new Map(upper.unified.map(x=>[x.context.at,x.context]));
const all=read(path.join(base,'results','validation-'+symbol+'.json'));
const stats={},cases=[],controls=[];
function context(at){
 const p=parents.get(Math.floor((at-1000)/H)*H+1000);
 assert.ok(p&&p.at<=at&&p.frames.h1.closedAt+500<=p.at&&p.frames.day.closedAt+500<=p.at&&p.frames.h4.closedAt+500<=p.at);
 return p;
}
function direction(side){assert.ok(side==='LONG'||side==='SHORT');return side==='LONG'?1:-1}
function forward(fill,entry,s){
 return Object.fromEntries(horizons.map(h=>{
 const b=minute.get(fill+h*H-M);return [h,b?s*(b.c-entry)/entry:null];
 }));
}
function excursion(fill,entry,stop,target,s,hours){
 let max=-Infinity,min=Infinity,firstSL=null,firstTP=null,dual=false,firstTouch=null;
 const risk=s*(entry-stop);assert.ok(risk>0&&s*(target-entry)>0);
 let count=0;
 for(let t=fill;t<fill+hours*H;t+=M){
  const b=minute.get(t);if(!b)break;count++;
  const favorable=s===1?b.h-entry:entry-b.l,adverse=s===1?b.l-entry:entry-b.h;
  max=Math.max(max,favorable/risk);min=Math.min(min,adverse/risk);
  const sl=s===1?b.l<=stop:b.h>=stop,tp=s===1?b.h>=target:b.l<=target;
  if(sl&&firstSL===null)firstSL=t;
  if(tp&&firstTP===null)firstTP=t;
  if(firstTouch===null&&(sl||tp)){firstTouch=sl?'SL':'TP';dual=sl&&tp;}
 }
 return {coverage:count===hours*60,firstSL,firstTP,firstTouch,dual,maxR:Number.isFinite(max)?max:null,minR:Number.isFinite(min)?min:null};
}
function tag(p){return {global:p.global,phase:p.phase??'UNKNOWN',local:p.local??'UNKNOWN',correction:p.correction?.state??'UNKNOWN',h4:p.frames.h4.relation??'UNKNOWN',h1:p.frames.h1.relation??'UNKNOWN',scale4:[2,5,8].map(n=>p.frames.h4.multiscale.scales[n].state).join('/'),scale1:[2,5,8].map(n=>p.frames.h1.multiscale.scales[n].state).join('/')}}
function key(v){return typeof v==='string'?v:JSON.stringify(v)}
for(const week of weeks){
 const dir=path.join(base,'results',week),report=read(path.join(dir,'reaction-report-'+symbol+'.json')),timing=read(path.join(dir,'bridge-'+symbol+'.json'));
 assert.equal(timing.cases.length,report.outcomes.length);
 const trace=fs.readFileSync(path.join(dir,'reaction-'+symbol+'.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(trace.length,2016);
 for(const row of trace){
  const p=context(row.at);assert.equal(row.global,p.global);assert.equal(row.parentSourceAt,p.at);
  const fill=Math.ceil(row.at/F)*F,b=minute.get(fill);
  if(!b)continue;
  const s=p.global==='UP'?1:-1;
  controls.push({week,at:row.at,...tag(p),direction:forward(fill,b.o,s)});
 }
 for(let i=0;i<timing.cases.length;i++){
  const c=timing.cases[i],o=report.outcomes[i],a=c.original,b=c.baseline;
  assert.equal(a.at,o.at);assert.equal(a.side,o.side);assert.equal(a.route,o.route);assert.equal(a.stop,o.stop);assert.equal(a.entry,o.entry);
  assert.ok(['SL','TP'].includes(b.result));assert.equal(b.fill,o.fill);assert.equal(b.entry,minute.get(b.fill).o);
  const p=context(a.at),s=direction(a.side);assert.equal(a.side,p.global==='UP'?'LONG':'SHORT');assert.equal(o.parentSourceAt,p.at);
  const ex=excursion(b.fill,b.entry,b.stop,b.target,s,72);
  assert.ok(ex.coverage);
  if(b.exitBar<b.fill+72*H){assert.equal(ex.firstTouch,b.result);assert.equal(b.exitBar,b.result==='SL'?ex.firstSL:ex.firstTP)}
  const after=b.result==='SL'?excursion(b.exitBar+M,b.entry,b.stop,b.target,s,72):null;
  cases.push({week,at:a.at,side:a.side,route:a.route,...tag(p),direction:forward(b.fill,b.entry,s),excursion72:ex,afterSL72:after,modes:Object.fromEntries(modes.map(m=>[m,c[m]]))});
 }
}
assert.equal(cases.length,all.all.baseline.candidates);assert.equal(controls.length,8064);
function forwardStats(rows){
 const out={};
 for(const h of horizons){
  const a=rows.map(r=>r.direction[h]).filter(x=>x!==null);out[h]={n:a.length,positive:a.filter(x=>x>0).length,flat:a.filter(x=>x===0).length,mean:a.length?a.reduce((s,x)=>s+x,0)/a.length:null};
 }
 return out;
}
function summarize(rows){
 const modesOut={};
 for(const m of modes){const a=rows.map(r=>r.modes[m]),closed=a.filter(x=>['TP','SL'].includes(x.result));modesOut[m]={closed:closed.length,tp:closed.filter(x=>x.result==='TP').length,sl:closed.filter(x=>x.result==='SL').length,net:closed.reduce((s,x)=>s+x.net,0)}}
 const stopped=rows.filter(x=>x.modes.baseline.result==='SL'),after=stopped.filter(x=>x.afterSL72?.coverage);
 return {n:rows.length,direction:forwardStats(rows),targetTouched72:rows.filter(r=>r.excursion72.firstTP!==null).length,stopThenTarget72:rows.filter(r=>r.excursion72.firstSL!==null&&r.excursion72.firstTP!==null&&r.excursion72.firstSL<r.excursion72.firstTP).length,slFollowupCovered:after.length,afterSLTarget72:after.filter(r=>r.afterSL72.firstTP!==null).length,ambiguousFirstTouches:rows.filter(r=>r.excursion72.dual).length,modes:modesOut};
}
const groups={};
for(const field of ['week','side','route','global','phase','local','correction','h4','h1','scale4','scale1']){
 const g={};for(const r of cases)(g[key(r[field])]??=[]).push(r);
 groups[field]=Object.fromEntries(Object.entries(g).map(([k,a])=>[k,summarize(a)]));
}
const matched=cases.filter(r=>['TP','SL'].includes(r.modes.cadence_1m.result));
const result={symbol,scope:cases[0]?.global?'OKX':'UNKNOWN',all:summarize(cases),additional:summarize(cases.filter(r=>r.week!=='2026-10-12')),control:{n:controls.length,direction:forwardStats(controls),weekly:Object.fromEntries(weeks.map(w=>[w,forwardStats(controls.filter(r=>r.week===w))]))},matchedCadence:summarize(matched),groups,cases};
assert.equal(result.all.modes.baseline.tp,all.all.baseline.counts.TP);assert.equal(result.all.modes.cadence_1m.tp,all.all.cadence_1m.counts.TP);
fs.writeFileSync('failure-audit-'+symbol+'.json',JSON.stringify(result));console.log('FAILURE_AUDIT '+JSON.stringify({...result,cases:undefined,groups:Object.fromEntries(Object.entries(groups).filter(([k])=>['week','side','route','phase','correction','h4','h1'].includes(k)).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([a,b])=>[a,{n:b.n,direction24:b.direction[24],direction72:b.direction[72],afterSLTarget72:b.afterSLTarget72,slFollowupCovered:b.slFollowupCovered,baseline:b.modes.baseline,cadence:b.modes.cadence_1m}]))]))}));
