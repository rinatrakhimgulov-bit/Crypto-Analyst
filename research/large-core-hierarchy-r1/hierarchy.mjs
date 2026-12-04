// Causal geometric relationships, not Elliott labels, not a forecast.
const H=3600000,STEP={day:24*H,h4:4*H,h1:H},S=[2,5,8];
const opposite=(a,b)=>a.type!==b.type;
const dir=(a,b)=>b.price>a.price?'UP':b.price<a.price?'DOWN':'FLAT';
function check(ok,msg){if(!ok)throw Error(msg)}
export function readLegs(pivots,at,step){
 check(Array.isArray(pivots),'PIVOTS');
 const groups=new Map();
 for(const p of pivots){
  check(p&&typeof p.id==='string'&&['SWING_LOW','SWING_HIGH'].includes(p.type)&&Number.isFinite(p.price)&&p.price>0&&Number.isSafeInteger(p.sourceAt)&&Number.isSafeInteger(p.availableAt)&&p.sourceAt+step<=p.availableAt&&p.availableAt<=at,'PIVOT_CAUSALITY');
  const g=groups.get(p.sourceAt)??[];g.push(p);groups.set(p.sourceAt,g);
 }
 // Discard simultaneous high/low; no intrabar ordering assumption.
 const seq=[];
 for(const [,g] of [...groups.entries()].sort((a,b)=>a[0]-b[0])){
  if(g.length!==1)continue;
  const p={...g[0]},last=seq.at(-1);
  if(last&&last.type===p.type){
   if(p.type==='SWING_HIGH'?p.price>=last.price:p.price<=last.price)seq[seq.length-1]=p;
  }else seq.push(p);
 }
 const legs=[];
 for(let i=1;i<seq.length;i++){
  const a=seq[i-1],b=seq[i];if(!opposite(a,b))continue;
  const direction=dir(a,b);
  if(direction==='FLAT'||(b.type==='SWING_HIGH'&&direction!=='UP')||(b.type==='SWING_LOW'&&direction!=='DOWN'))continue;
  legs.push({id:a.id+'->'+b.id,start:a.sourceAt,end:b.sourceAt+step,availableAt:Math.max(a.availableAt,b.availableAt),direction,from:a.price,to:b.price,startPivot:a,endPivot:b});
 }
 const last=seq.at(-1);
 // The forming leg has an anchor but no confirmed endpoint or direction.
 return {legs,open:last?{id:last.id,start:last.sourceAt,anchorClose:last.sourceAt+step,availableAt:last.availableAt,anchorPrice:last.price}:null,ambiguous:[...groups.values()].filter(g=>g.length!==1).length};
}
export function relate(child,parent,at){
 if(!child)return {kind:'NO_CHILD'};
 check(child.availableAt<=at,'FUTURE_CHILD');
 const matches=parent.legs.filter(p=>p.availableAt<=at&&child.start>=p.start&&child.end<=p.end);
 if(matches.length>1)return {kind:'AMBIGUOUS_PARENT'};
 if(matches.length===1){const p=matches[0];return {kind:'CONFIRMED_PARENT',parentId:p.id,parentStart:p.start,parentEnd:p.end,parentAvailableAt:p.availableAt,relation:child.direction===p.direction?'WITH':'AGAINST',availableAt:Math.max(child.availableAt,p.availableAt)}}
 const o=parent.open;
 if(o&&o.availableAt<=at&&child.start>=o.anchorClose&&child.end<=at)return {kind:'OPEN_PARENT',parentId:o.id,parentStart:o.start,parentAvailableAt:o.availableAt,availableAt:Math.max(child.availableAt,o.availableAt)};
 // Interval straddles the anchor bar: boundary ordering unknown.
 return {kind:'UNRESOLVED_BOUNDARY'};
}
export function createHierarchy(){
 let previous=null,seen=new Set();
 function observe(x){
  check(x?.status==='VALID'&&['UP','DOWN'].includes(x.global)&&Number.isSafeInteger(x.at),'INPUT');
  check(!previous||x.at>previous.at,'ORDER');
  if(previous&&x.at-previous.at!==H)seen=new Set();
  const frames={},events=[];
  for(const [k,step] of Object.entries(STEP)){
   const f=x.frames[k];check(f&&f.closedAt+500<=x.at&&x.at-f.closedAt<step+500,'FRAME');
   frames[k]={};
   for(const s of S){const v=x.multi[k].scales[s];check(v&&['UP','DOWN','UNESTABLISHED'].includes(v.state),'SCALE');frames[k][s]={state:v.state,...readLegs(v.latestPivots,x.at,step)}}
  }
  const links={};
  for(const [child,parent] of [['h1','h4'],['h4','day']]){
   const c=frames[child][2].legs.at(-1)??null;
   // Compare all parent scales separately; no voting or selecting retrospectively.
   links[child]={child:c,parents:{}};
   for(const s of S){
    const l=relate(c,frames[parent][s],x.at);links[child].parents[s]=l;
    if(c&&['CONFIRMED_PARENT','OPEN_PARENT'].includes(l.kind)){
     const id=child+':'+s+':'+c.id+':'+l.kind+':'+l.parentId;
     if(!seen.has(id)){seen.add(id);events.push({id,observedAt:x.at,childFrame:child,parentFrame:parent,scale:s,childId:c.id,childAvailableAt:c.availableAt,...l})}
    }
   }
  }
  const result={at:x.at,global:x.global,links,events,decision_authority:'NONE'};
  // Historical returned objects are never modified; new confirmations are new events.
  previous={at:x.at};return result;
 }
 return {observe};
}
