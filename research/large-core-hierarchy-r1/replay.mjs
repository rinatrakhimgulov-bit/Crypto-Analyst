import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHierarchy} from './hierarchy.mjs';
const [dir,symbol]=process.argv.slice(2),H=3600000;
const input=JSON.parse(fs.readFileSync(path.join(dir,'multiscale-'+symbol+'.json')));
assert.equal(input.output.length,3360);
const rows=[],events=[],priorLinks=new Map();let o=createHierarchy(),window=null;
for(const x of input.output){
 if(x.window!==window){o=createHierarchy();window=x.window}
 const a=o.observe(x);assert.equal(a.global,x.global);assert.equal(a.decision_authority,'NONE');
 for(const e of a.events){assert.ok(e.childAvailableAt<=e.observedAt&&e.parentAvailableAt<=e.observedAt&&e.availableAt<=e.observedAt);events.push({...e,window});}
 for(const [k,v] of Object.entries(a.links))for(const [s,l] of Object.entries(v.parents)){
  if(l.kind==='CONFIRMED_PARENT'){assert.ok(l.parentStart<=v.child.start&&v.child.end<=l.parentEnd)}
  const key=window+':'+k+':'+s;
  const old=priorLinks.get(key);
  // A changing relation is a fresh observation, not an edit of older snapshots.
  if(old&&old.childId===v.child?.id&&old.kind==='CONFIRMED_PARENT'&&l.kind==='CONFIRMED_PARENT'&&old.parentId!==l.parentId)events.push({type:'PARENT_REASSIGNMENT',window,observedAt:x.at,childFrame:k,scale:s,childId:v.child.id,oldParent:old.parentId,newParent:l.parentId});
  priorLinks.set(key,{childId:v.child?.id,kind:l.kind,parentId:l.parentId});
 }
 rows.push({window,at:x.at,global:x.global,price:x.price,links:a.links});
}
const byAt=new Map(rows.map(r=>[r.window+':'+r.at,r]));
const summary={};
for(const year of ['2025','2026']){
 const sample=rows.filter(r=>r.window.startsWith(year)),es=events.filter(e=>e.window.startsWith(year)),recovery=input.events.filter(e=>e.type==='LOCAL_RECOVERY'&&e.window.startsWith(year)),stat={hours:sample.length,links:{},events:es.length,reassignments:es.filter(e=>e.type==='PARENT_REASSIGNMENT').length,recoveries:{}};
 for(const k of ['h1','h4'])for(const s of [2,5,8]){
  const counts={},unique=new Set();
  for(const x of sample){const v=x.links[k],l=v.parents[s],label=l.kind+(l.relation?':'+l.relation:'');counts[label]=(counts[label]??0)+1;if(l.kind==='CONFIRMED_PARENT')unique.add(v.child.id+':'+l.parentId)}
  stat.links[k+':'+s]={counts,uniqueConfirmed:unique.size};
 }
 for(const n of [4,12,24,48]){
  const groups={};
  for(const e of recovery){
   const x=byAt.get(e.window+':'+e.at),future=Array.from({length:n},(_,i)=>byAt.get(e.window+':'+(e.at+(i+1)*H)));if(!x||!future.every(Boolean))continue;
   const g=x.global==='UP'?1:-1,positive=g*(future.at(-1).price-x.price)>0;
   for(const k of ['h1','h4'])for(const s of [2,5,8]){
    const l=x.links[k].parents[s],label=k+':'+s+':'+l.kind+(l.relation?':'+l.relation:'');
    const v=groups[label]??={covered:0,positive:0};v.covered++;v.positive+=Number(positive);
   }
  }
  stat.recoveries[n]=groups;
 }
 summary[year]=stat;
}
fs.writeFileSync('hierarchy-'+symbol+'.json',JSON.stringify({symbol,summary,rows,events}));
console.log('HIERARCHY_AUDIT '+JSON.stringify({symbol,summary}));
