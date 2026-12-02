'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {stats}=require('./stage_f_events.cjs');
const {summarize}=require('./research/stage-f-uncertainty.cjs');
function groups(arr,key){
 const m=new Map();for(const t of arr){const k=key(t);if(!m.has(k))m.set(k,[]);m.get(k).push(t)}
 return Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)).map(([k,a])=>[k,{...stats(a),symbols:new Set(a.map(t=>t.symbol)).size}]));
}
const quarter=t=>'Q'+(Math.floor(new Date(t.t).getUTCMonth()/3)+1);
function audit(series,withAge){
 assert.equal(series.length,25);assert.equal(new Set(series.map(s=>s.symbol)).size,25);
 const all=series.flatMap(s=>s.trades.map(t=>({...t,symbol:s.symbol})));assert.equal(all.length,647);
 const zones=all.filter(t=>t.kind==='ZONE_REACTION');assert.equal(zones.length,467);
 const aged=zones.filter(t=>t.zoneQuality?.freshness==='AGING');assert.equal(aged.length,153);
 const overall=stats(aged);assert.equal(overall.tp,65);assert.equal(overall.sl,87);assert.equal(overall.timeout,1);
 const byCoin=groups(aged,t=>t.symbol),coins=Object.entries(byCoin).sort((a,b)=>b[1].netR[1]-a[1].netR[1]||a[0].localeCompare(b[0]));
 const out={scope:'exploratory post-selection 2025 subgroup; no strategy admission',overall,positiveCoins:coins.filter(([,s])=>s.netR[1]>0).length,byCoin:Object.fromEntries(coins),byQuarter:groups(aged,quarter),byHalf:groups(aged,t=>new Date(t.t).getUTCMonth()<6?'H1':'H2'),bySide:groups(aged,t=>t.dir===1?'LONG':'SHORT'),stress:[3,5].map(k=>{const removed=coins.slice(0,k).map(c=>c[0]);return {k,removed,...stats(aged.filter(t=>!removed.includes(t.symbol)))}}),uncertainty:summarize(aged)};
 if(withAge){
  assert.ok(zones.every(t=>Number.isInteger(t.zoneQuality.age_bars)&&t.zoneQuality.age_bars>=0&&t.zoneQuality.age_bars<=20));
  const bin=t=>{const a=t.zoneQuality.age_bars;return a<=5?'00-05':a<=10?'06-10':a<=15?'11-15':'16-20'};
  out.byAge=groups(zones,bin);out.byExactAge=groups(zones,t=>String(t.zoneQuality.age_bars).padStart(2,'0'));
  out.ageByQuarter=groups(zones,t=>bin(t)+'/'+quarter(t));
 }
 return out;
}
function main(){
 const dir=process.argv[2],withAge=process.argv[3]==='age',series=[];
 for(let i=0;i<5;i++){const r=JSON.parse(fs.readFileSync(path.join(dir,'stage-f-quality-report-'+i,'event-report.json'),'utf8'));assert.equal(r.shard,i);assert.equal(r.protocol,'F-event-pilot-v1');assert.deepEqual(r.cost_bps,[0,16,32]);series.push(...r.series)}
 const out=audit(series,withAge);fs.writeFileSync(withAge?'stage-f-exact-age.json':'stage-f-aging-audit.json',JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out));
}
if(require.main===module)main();
