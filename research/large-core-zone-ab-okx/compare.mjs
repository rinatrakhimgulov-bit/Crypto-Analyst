import assert from 'node:assert/strict';
// Shared time and role bucket is conservative: not a proof of independent price episodes.
// Geometry components group overlapping intervals on one or successive bars.
export function compareRetests(events,rows,step){
 const a=events.filter(e=>e.type==='FIRST_RETEST'&&e.arm==='MEMORY'),b=events.filter(e=>e.type==='FIRST_RETEST'&&e.arm==='NO_MEMORY');
 const eid=e=>e.window+':'+e.episodeId+':'+e.closedAt, bucket=e=>e.window+':'+e.role+':'+e.closedAt;
 const bs=new Set(b.map(eid)),as=new Set(a.map(eid)),bk=new Set(b.map(bucket)),ak=new Set(a.map(bucket));
 const extra=a.filter(e=>!bs.has(eid(e))),newBuckets=[...ak].filter(k=>!bk.has(k));
 function geometry(gap,bars){
  const all=[...a,...b],p=all.map((_,i)=>i),find=i=>{while(p[i]!==i){p[i]=p[p[i]];i=p[i]}return i};
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
   const x=all[i],y=all[j];if(x.window!==y.window||x.role!==y.role||Math.abs(x.closedAt-y.closedAt)>bars*step)continue;
   const d=Math.max(0,x.lower-y.upper,y.lower-x.upper),mid=(x.lower+x.upper+y.lower+y.upper)/4;
   if(d<=mid*gap)p[find(i)]=find(j);
  }
  const m=new Map();all.forEach((e,i)=>{const k=find(i),g=m.get(k)??{memory:0,control:0};g[e.arm==='MEMORY'?'memory':'control']++;m.set(k,g)});
  const g=[...m.values()];return {clusters:g.length,memoryOnly:g.filter(x=>x.memory&&!x.control).length,controlOnly:g.filter(x=>x.control&&!x.memory).length,both:g.filter(x=>x.memory&&x.control).length};
 }
 for(const arm of ['MEMORY','NO_MEMORY']){
  const e=events.filter(e=>e.arm===arm),br=new Map(e.filter(e=>e.type==='OBSERVED_BREAK').map(e=>[e.window+':'+e.episodeId,e]));
  const seen=new Set();
  for(const r of e.filter(e=>e.type==='FIRST_RETEST')){const k=r.window+':'+r.episodeId,x=br.get(k);assert.ok(x&&x.closedAt<r.separationAt&&r.separationAt<r.closedAt&&!seen.has(k));seen.add(k);}
 }
 return {bars:rows.length,memory:a.length,control:b.length,exactMemoryOnly:extra.length,exactControlOnly:b.filter(e=>!as.has(eid(e))).length,detachedAtDetection:a.filter(e=>e.detached).length,memoryBuckets:ak.size,controlBuckets:bk.size,newBuckets:newBuckets.length,controlOnlyBuckets:[...bk].filter(k=>!ak.has(k)).length,geometry:{sameBarOverlap:geometry(0,0),neighborBarOverlap:geometry(0,1),neighborBarNear10bps:geometry(.001,1),neighborBarNear25bps:geometry(.0025,1)},maxEpisodes:Math.max(...rows.map(r=>r.episodes[0])),maxControlEpisodes:Math.max(...rows.map(r=>r.episodes[1]))};
}
