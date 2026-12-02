'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {stats}=require('./stage_f_events.cjs');
function summarize(series){
 const trades=series.flatMap(s=>s.trades.map(t=>({...t,symbol:s.symbol})));
 const zones=trades.filter(t=>t.kind==='ZONE_REACTION'),bos=trades.filter(t=>t.kind==='BOS_RETEST');
 const groups=(arr,key)=>{const m=new Map();for(const t of arr){const k=key(t);if(!m.has(k))m.set(k,[]);m.get(k).push(t)}return Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)).map(([k,a])=>[k,{...stats(a),symbols:new Set(a.map(t=>t.symbol)).size}]));};
 const quarter=t=>{const d=new Date(t.t);return d.getUTCFullYear()+'-Q'+(Math.floor(d.getUTCMonth()/3)+1);};
 const distance=t=>!Number.isFinite(t.zoneQuality.distance_atr)?'UNKNOWN':t.zoneQuality.distance_atr<=0.3?'LE_0.3_ATR':'GT_0.3_ATR';
 const strength=t=>t.zoneQuality.body_atr>=0.5?'BODY_GE_0.5_ATR':'BODY_LT_0.5_ATR';
 const touch=t=>!Number.isFinite(t.zoneQuality.touch_count)?'UNKNOWN':t.zoneQuality.touch_count>=3?'GE_3_TOUCHES':'LT_3_TOUCHES';
 const vol=t=>t.zoneQuality.atr_fraction<=.02?'LE_2_PERCENT':t.zoneQuality.atr_fraction<=.05?'2_TO_5_PERCENT':'GT_5_PERCENT';
 assert.ok(zones.every(t=>t.zoneQuality&&Number.isFinite(t.zoneQuality.body_atr)&&Number.isFinite(t.zoneQuality.atr_fraction)),'missing quality');
 function coinStress(arr){const coins=Object.entries(groups(arr,t=>t.symbol)).sort((a,b)=>(b[1].netR[1]??-Infinity)-(a[1].netR[1]??-Infinity)||a[0].localeCompare(b[0]));return {coins:Object.fromEntries(coins),withoutTop:[3,5].map(k=>{const removed=coins.slice(0,k).map(c=>c[0]);return {k,removed,...stats(arr.filter(t=>!removed.includes(t.symbol)))}})}}
 return {scope:'exploratory 2025 post-hoc diagnostics, no strategy acceptance; dependent samples',cost_bps:[0,16,32],n:trades.length,zone:{overall:stats(zones),byQuarter:groups(zones,quarter),byFreshness:groups(zones,t=>t.zoneQuality.freshness),byDistance:groups(zones,distance),byBody:groups(zones,strength),byTouches:groups(zones,touch),byVolatility:groups(zones,vol),byRegime:groups(zones,t=>t.regime||'UNKNOWN'),...coinStress(zones)},bos:{overall:stats(bos),byQuarter:groups(bos,quarter),...coinStress(bos)}};
}
function main(){
 const dir=process.argv[2]||'stage_f_reports',series=[];
 for(let i=0;i<5;i++){const r=JSON.parse(fs.readFileSync(path.join(dir,'stage-f-quality-report-'+i,'event-report.json'),'utf8'));assert.equal(r.shard,i);series.push(...r.series);}
 assert.equal(series.length,25);assert.equal(new Set(series.map(s=>s.symbol)).size,25);
 const out=summarize(series);
 assert.equal(out.n,647,'baseline trade count');assert.equal(out.zone.overall.tp,163);assert.equal(out.zone.overall.sl,302);assert.equal(out.zone.overall.timeout,2);assert.equal(out.bos.overall.tp,62);assert.equal(out.bos.overall.sl,118);
 fs.writeFileSync('stage-f-quality-summary.json',JSON.stringify(out,null,2)+'\n');
 console.log(JSON.stringify(out));
}
if(require.main===module)main();
module.exports={summarize};
