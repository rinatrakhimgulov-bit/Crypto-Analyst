import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {readLegs} from './hierarchy.mjs';import {createSeries,frameDynamics,createMemory} from './dynamics.mjs';
const [dir,data,symbol]=process.argv.slice(2),H=3600000,steps={day:24*H,h4:4*H,h1:H},files={day:'D',h4:'240',h1:'60'},scales=[2,5,8];
const input=JSON.parse(fs.readFileSync(path.join(dir,'multiscale-'+symbol+'.json')));
assert.equal(input.output.length,3360);
const series=Object.fromEntries(Object.keys(steps).map(k=>[k,createSeries(fs.readFileSync(path.join(data,symbol+'_'+files[k]+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close,volume]=l.split(',').map(Number);return {ts,open,high,low,close,volume}}),steps[k])]));
const rows=[],events=[];let window=null,memory=createMemory(),cache=new Map();
for(const x of input.output){
 if(x.window!==window){window=x.window;memory=createMemory();cache=new Map();}
 const views={};
 for(const k of Object.keys(steps)){
  const s=series[k],closed=x.frames[k].closedAt,i=s.closedIndex(closed,x.at);
  if(k==='h1')assert.equal(s.rows[i].close,x.price,'SOURCE_PRICE_PARITY');
  for(const scale of scales){
   const key=k+':'+scale,ck=key+':'+closed;
   if(!cache.has(ck)){const p=readLegs(x.multi[k].scales[scale].latestPivots,x.at,steps[k]);cache.set(ck,frameDynamics(s,p,x.at,closed));}
   views[key]={...cache.get(ck),context:x.multi[k].context};
  }
 }
 const ev=memory.observe(x.at,views);events.push(...ev.map(e=>({...e,window})));
 rows.push({window,at:x.at,global:x.global,price:x.price,views});
}
const count=(a,k)=>{const r={};for(const x of a)r[x[k]]=(r[x[k]]??0)+1;return r};
const byAt=new Map(rows.map(x=>[x.window+':'+x.at,x])),summary={};
for(const year of ['2025','2026']){
 const sample=rows.filter(x=>x.window.startsWith(year)),es=events.filter(e=>e.window.startsWith(year));
 const stat={hours:sample.length,events:count(es,'type'),coverage:{},recoveries:{}};
 for(const k of Object.keys(steps))for(const s of scales){
  const key=k+':'+s,a=[...new Map(sample.map(x=>[x.window+':'+x.views[key].closedAt,x.views[key]])).values()];
  stat.coverage[key]={bars:a.length,forming:a.filter(v=>v.forming).length,volume:a.filter(v=>v.candle?.volumeRelative!=null).length,velocity:a.filter(v=>v.forming?.velocityRelative!=null).length,comparison:a.filter(v=>v.comparison).length,directions:count(a.map(v=>({d:v.forming?.direction??'UNKNOWN'})),'d')};
 }
 for(const n of [4,12,24,48]){
  const groups={};
  for(const e of input.events.filter(e=>e.type==='LOCAL_RECOVERY'&&e.window.startsWith(year))){
   const x=byAt.get(e.window+':'+e.at),end=byAt.get(e.window+':'+(e.at+n*H));if(!x||!end)continue;
   const g=x.global==='UP'?1:-1,positive=g*(end.price-x.price)>0;
   // Pre-specified descriptive bins only. Not a trading filter. No ranking or calibration.
   const labels=['ALL'];
   for(const k of ['h1:2','h4:2','h4:5','h4:8']){
    const v=x.views[k],p=v.forming;
    labels.push(k+':PATH:'+(p?.direction===x.global?'WITH':p?.direction==='FLAT'?'FLAT':p?.direction?'AGAINST':'UNKNOWN'));
    labels.push(k+':VELOCITY:'+(p?.velocityChange==null?'UNKNOWN':g*p.velocityChange>0?'TOWARD_GLOBAL':g*p.velocityChange<0?'AWAY_FROM_GLOBAL':'UNCHANGED'));
   }
   for(const l of labels){const r=groups[l]??={covered:0,positive:0};r.covered++;r.positive+=Number(positive)}
  }
  stat.recoveries[n]=groups;
 }
 summary[year]=stat;
}
fs.writeFileSync('dynamics-'+symbol+'.json',JSON.stringify({symbol,summary,rows,events}));
console.log('DYNAMICS_AUDIT '+JSON.stringify({symbol,summary}));
