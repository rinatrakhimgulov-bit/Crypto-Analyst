import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createZoneMemory} from './memory.mjs';
const [dir,data,symbol]=process.argv.slice(2),H=3600000,steps={'1d':24*H,'4h':4*H,'1h':H},files={'1d':'D','4h':'240','1h':'60'};
const input=JSON.parse(fs.readFileSync(path.join(dir,'zone-lifecycle-'+symbol+'.json')));
assert.equal(input.blocked.length,0);
const bars=Object.fromEntries(Object.keys(steps).map(tf=>[tf,new Map(fs.readFileSync(path.join(data,symbol+'_'+files[tf]+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close]=l.split(',').map(Number);return [ts+steps[tf],{closedAt:ts+steps[tf],open,high,low,close}]}))]));
const result=[],rows=[],summary={};let lastWindow=null,ms={};
function end(){if(lastWindow)for(const tf of Object.keys(steps))result.push(...ms[tf].finish().map(e=>({...e,tf,window:lastWindow})));}
for(const x of input.zoneRows){
 if(x.window!==lastWindow){end();lastWindow=x.window;ms=Object.fromEntries(Object.entries(steps).map(([k,v])=>[k,createZoneMemory(v)]));}
 const bar=bars[x.tf].get(x.closedAt);assert.ok(bar);
 const r=ms[x.tf].observe({at:x.at,bar,zones:x.active});
 for(const e of r.events){assert.ok(e.knownAt<=e.at);if(e.type!=='FIRST_VISIBLE')assert.ok(e.knownAt<e.at);result.push({...e,tf:x.tf,window:x.window});}
 rows.push({window:x.window,tf:x.tf,at:x.at,closedAt:x.closedAt,episodes:r.episodes});
}
end();
assert.equal(rows.length,4340);
for(const year of ['2025','2026']){
 summary[year]={};
 for(const tf of Object.keys(steps)){
  const es=result.filter(e=>e.window.startsWith(year)&&e.tf===tf),rr=rows.filter(r=>r.window.startsWith(year)&&r.tf===tf);
  const breaks=es.filter(e=>e.type==='OBSERVED_BREAK'),byId=new Map(breaks.map(e=>[e.window+':'+e.episodeId,e]));
  assert.equal(byId.size,breaks.length);
  const seen=new Set(),ret=es.filter(e=>e.type==='FIRST_RETEST'),out=es.filter(e=>e.type==='FIRST_RETEST_OUTCOME'),reclaims=es.filter(e=>e.type==='RECLAIM'),det=es.filter(e=>e.type==='DETACHED');
  for(const e of ret){const k=e.window+':'+e.episodeId,b=byId.get(k);assert.ok(b&&b.closedAt<e.separationAt&&e.separationAt<e.closedAt&&!seen.has(k));seen.add(k);}
  const uniq=a=>new Set(a.map(e=>e.window+':'+e.episodeId)).size;
  summary[year][tf]={bars:rr.length,breaks:breaks.length,firstRetests:ret.length,detachedFirstRetests:ret.filter(e=>e.detached).length,retestOutcomes:{original:out.filter(e=>e.outcome==='ORIGINAL').length,beyond:out.filter(e=>e.outcome==='BEYOND').length},reclaims:reclaims.length,detachedReclaims:reclaims.filter(e=>e.detached).length,detachedEpisodes:uniq(det),censored:es.filter(e=>e.type.startsWith('CENSORED')).length,maxDetached:Math.max(...rr.map(r=>r.episodes.filter(e=>!e.visible).length)),maxAll:Math.max(...rr.map(r=>r.episodes.length))};
 }
}
fs.writeFileSync('zone-memory-'+symbol+'.json',JSON.stringify({symbol,summary,rows,events:result}));
console.log('ZONE_MEMORY_AUDIT '+JSON.stringify({symbol,summary}));
