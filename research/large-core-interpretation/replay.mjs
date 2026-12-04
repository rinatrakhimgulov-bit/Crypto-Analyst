import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {interpret} from './interpret.mjs';
const [parentDir,moduleDir,symbol]=process.argv.slice(2);
const p=JSON.parse(fs.readFileSync(path.join(parentDir,'frozen','reaction-report-'+symbol+'.json')));
const trace=fs.readFileSync(path.join(parentDir,'frozen','reaction-'+symbol+'.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const m=JSON.parse(fs.readFileSync(path.join(moduleDir,'module-audit-'+symbol+'.json')));
const index=new Map(m.results.map(x=>[x.tf+':'+x.closedAt,x]));
const keys={day:'1d',h4:'4h',h1:'1h'},rows=[],byAt=new Map(),groups={},outcomes=[];
assert.equal(trace.length,10080);assert.equal(index.size,1085);
for(const x of trace){
 const q=interpret({at:x.at,global:x.global,parent:x.parent,modules:Object.fromEntries(Object.entries(keys).map(([k,tf])=>[k,index.get(tf+':'+x.parent[k].closedAt)]))});
 assert.equal(q.status,'VALID',JSON.stringify({at:x.at,q}));assert.equal(q.global,x.global);
 const w=p.windows.find(w=>w.start<=x.at&&x.at<w.end);assert.ok(w);
 const row={...q,window:new Date(w.start).toISOString().slice(0,10),group:w.group,price:x.parent.h1.close};
 rows.push(row);byAt.set(x.at,row);
}
for(const c of p.outcomes){
 const row=byAt.get(c.at);assert.ok(row);
 outcomes.push({at:c.at,window:row.window,group:row.group,phase:row.phase,local:row.local,legacyPhase:row.legacyPhase,result:c.result,net:c.net??null});
}
function count(a,k){const out={};for(const x of a)out[x[k]]=(out[x[k]]??0)+1;return out;}
const hours=rows.filter(r=>(r.at-1000)%3600000===0);
assert.equal(hours.length,840);
for(const group of ['ALL','DEVELOPMENT','VALIDATION','2025-09-15']){
 const includes=r=>group==='ALL'||r.group===group||r.window===group;
 const a=hours.filter(includes),c=outcomes.filter(includes),byPhase={};
 for(const phase of new Set(a.map(r=>r.phase))){
  const h=a.filter(r=>r.phase===phase),tr=c.filter(r=>r.phase===phase&&['TP','SL'].includes(r.result));
  const ret={};for(const n of [4,24]){
   // Independent evaluation only: future prices never enter interpret().
   const eligible=h.flatMap(r=>{const end=byAt.get(r.at+n*3600000);return end&&end.window===r.window?[ (r.global==='UP'?1:-1)*(end.price/r.price-1) ]:[]});
   ret[n]={covered:eligible.length,positive:eligible.filter(x=>x>0).length,meanPct:eligible.length?100*eligible.reduce((a,b)=>a+b,0)/eligible.length:null};
  }
  byPhase[phase]={hours:h.length,closed:tr.length,tp:tr.filter(x=>x.result==='TP').length,net:tr.reduce((s,x)=>s+x.net,0),ret};
 }
 groups[group]={hours:a.length,legacy:count(a,'legacyPhase'),phase:count(a,'phase'),local:count(a,'local'),byPhase};
}
fs.writeFileSync('interpretation-'+symbol+'.json',JSON.stringify({symbol,groups,rows,outcomes}));
console.log('INTERPRET_AUDIT '+JSON.stringify({symbol,groups}));
