'use strict';
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const volume=require('../src/analysis/volume-context-engine.mjs').default;
const runner=path.join(__dirname,'b2_historical_replay.cjs');
const patch=s=>s.replace("function runZones(structure, symbol, timeframe, spanRatio = 0.001, retestRatio = 0.0005) {","function runZones(structure, symbol, timeframe, spanRatio = 0.001, retestRatio = 0.0005, fixedScale = null) {").replace("const priceScale = median(structure.snapshot.candles_by_timeframe[timeframe].map(c => c.close));","const priceScale = fixedScale ?? median(structure.snapshot.candles_by_timeframe[timeframe].map(c => c.close));");
const original=fs.readFileSync(runner,'utf8'),src=patch(original);if(src===original||!src.includes('fixedScale ?? median'))throw Error('replay contract changed');
const mod=new Module(runner,module);mod.filename=runner;mod.paths=module.paths;mod._compile(src,runner);const replay=mod.exports;
function runStudy(rows,symbol,tf,replay,volume){
 const step=replay.STEP[tf],lag=replay.LAG,start=Date.UTC(2024,0,1),end=Date.UTC(2025,0,1),stride=tf==='1d'?1:3;
 const stats={symbol,timeframe:tf,stride,cutoffs:0,events:0,overlap:0,retouch:0,sameBarOutcome:0,unstable:0,breakout:{},retest:{},stateCounts:{},errors:0};
 let nextEligible=-1;
 const add=(dest,key,values)=>{const a=dest[key]||(dest[key]={n:0});a.n++;for(const [k,v] of Object.entries(values))a[k]=(a[k]||0)+Number(v);};
 function volAt(i,id,cmp){return volume.analyze({candles:rows.slice(Math.max(0,i-119),i+1).map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag})),cutoff:rows[i].close_time_ms+lag,intervalMs:step,qualityStatus:'VALID',symbol,timeframe:tf,snapshotId:id,...(cmp?{comparison:cmp}:{})});}
 for(let i=119;i+23<rows.length;i++){
  const t=rows[i].close_time_ms;if(t<start||t>=end||Math.floor(t/step)%stride!==0)continue;
  const id=`volume-b2-${symbol}-${tf}-${t}`,prefix=rows.slice(i-119,i+1);
  const a=replay.runStructure(prefix,symbol,tf,t+lag,id);const z=replay.runZones(a,symbol,tf);
  stats.cutoffs++;
  const events=z.e.lifecycles.filter(l=>l.breakout_available_at_ms===t+lag);
  if(!events.length)continue;
  // deterministic one event per decision bar; no outcome used
  events.sort((x,y)=>x.breakout_event_id.localeCompare(y.breakout_event_id)||x.lifecycle_id.localeCompare(y.lifecycle_id));
  const e=events[0];stats.events++;
  if(i<nextEligible){stats.overlap++;continue;}
  nextEligible=i+24;
  const v=volAt(i,id);if(v.status!=='VALID')throw Error('volume blocked');
  const dir=e.direction==='BULLISH'?1:-1,level=dir===1?e.historical_zone.upper_bound:e.historical_zone.lower_bound;
  const six=rows.slice(i+1,i+7);
  add(stats.breakout,v.activity,{follow:dir*(six[5].close-rows[i].close)>0,holds:dir*(six[5].close-level)>0,returned:six.some(c=>dir*(c.close-level)<=0)});
  // Frozen zone and buffers from original B2-E output; re-evaluate its exact event using same historical start and price scale.
  const forward=rows.slice(i-119,i+24),asOf=rows[i+23].close_time_ms+lag;
  const af=replay.runStructure(forward,symbol,tf,asOf,id+'-outcome');
  const priceScale=prefix.map(c=>c.close).sort((a,b)=>a-b)[Math.floor(prefix.length/2)];
  const zf=replay.runZones(af,symbol,tf,0.001,0.0005,priceScale);
  const f=zf.e.lifecycles.find(l=>l.breakout_event_id===e.breakout_event_id&&l.historical_zone.lower_bound===e.historical_zone.lower_bound&&l.historical_zone.upper_bound===e.historical_zone.upper_bound&&l.touch_tolerance_price===e.touch_tolerance_price&&l.success_buffer_price===e.success_buffer_price&&l.failure_buffer_price===e.failure_buffer_price);
  if(!f){stats.unstable++;continue;}
  stats.stateCounts[f.status]=(stats.stateCounts[f.status]||0)+1;
  if(!f.touch)continue;stats.retouch++;
  const j=i+f.touch.bars_after_break,tt=rows[j].close_time_ms+lag;
  // Replay to touch alone with original scale: label must be pending at touch.
  const at=replay.runStructure(rows.slice(i-119,j+1),symbol,tf,tt,id+'-touch');
  const zt=replay.runZones(at,symbol,tf,0.001,0.0005,priceScale);
  const touch=zt.e.lifecycles.find(l=>l.breakout_event_id===e.breakout_event_id&&l.historical_zone.lower_bound===e.historical_zone.lower_bound&&l.historical_zone.upper_bound===e.historical_zone.upper_bound&&l.touch?.candle_close_time_ms===rows[j].close_time_ms);
  if(!touch){stats.unstable++;continue;}
  if(touch.status!=='RETEST_PENDING_CONFIRMATION'){stats.sameBarOutcome++;continue;}
  const cmp={eventId:e.breakout_event_id,symbol,timeframe:tf,snapshotId:id+'-touch',breakoutAvailableAt:t+lag,retestAvailableAt:tt};
  const rv=volAt(j,id+'-touch',cmp);if(rv.status!=='VALID')throw Error('retest volume blocked '+rv.reason);
  add(stats.retest,rv.event_comparison.activity,{success:f.status==='RETEST_SUCCESSFUL',failure:f.status==='RETEST_FAILED',unresolved:f.status==='RETEST_UNRESOLVED'});
 }
 return stats;
}
(async()=>{const out=[];for(const [s,t,p] of [["BTCUSDT","1d","BTCUSDT_D.csv"],["ETHUSDT","1d","ETHUSDT_D.csv"],["BTCUSDT","4h","BTCUSDT_240.csv"],["ETHUSDT","4h","ETHUSDT_240.csv"]]){const {rows}=await replay.loadRows(p,t);out.push(runStudy(rows,s,t,replay,volume));}console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
