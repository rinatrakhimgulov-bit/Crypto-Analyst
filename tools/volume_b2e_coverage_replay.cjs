'use strict';
const replay=require('./b2_historical_replay.cjs');
function coverage(rows,symbol,tf,replay){
 const step=replay.STEP[tf],lag=replay.LAG,start=Date.UTC(2024,0,1),end=Date.UTC(2025,0,1),stride=tf==='1d'?1:3;
 const results=[];
 for(const window of [120,260]){
  const o={symbol,tf,window,stride,cutoffs:0,structuralEventBars:0,structuralEvents:0,lifecycleBars:0,lifecycles:0};
  for(let i=259;i+23<rows.length;i++){
   const t=rows[i].close_time_ms;if(t<start||t>=end||Math.floor(t/step)%stride!==0)continue;
   const a=replay.runStructure(rows.slice(i-window+1,i+1),symbol,tf,t+lag,`coverage-${symbol}-${tf}-${window}-${t}`);
   const z=replay.runZones(a,symbol,tf);
   const candidate=a.c.events;
   if(!Array.isArray(candidate))throw Error('missing B2-C events');
   const c=candidate.filter(e=>e.available_at_ms===t+lag&&/BREAK|BOS|CHOCH/.test(e.event_type));
   const e=z.e.lifecycles.filter(l=>l.breakout_available_at_ms===t+lag);
   o.cutoffs++;o.structuralEvents+=c.length;o.structuralEventBars+=Number(c.length>0);o.lifecycles+=e.length;o.lifecycleBars+=Number(e.length>0);
  }
  results.push(o);
 }
 return results;
}
(async()=>{const out=[];for(const [s,t,p] of [["BTCUSDT","1d","BTCUSDT_D.csv"],["ETHUSDT","1d","ETHUSDT_D.csv"],["BTCUSDT","4h","BTCUSDT_240.csv"],["ETHUSDT","4h","ETHUSDT_240.csv"]]){const {rows}=await replay.loadRows(p,t);out.push(...coverage(rows,s,t,replay));}console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
