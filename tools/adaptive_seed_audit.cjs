'use strict';
const assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {input,WARM}=require('./stage_f_pilot.cjs');
const {H4,D,START,EVAL}=P;
const keys=['prior','direction','atr','zone','bounds','impulse','touch','daily','hardLoss'];
function checks(prior,w,daily,t){
 const c=w.at(-1),p=w.at(-2),a=P.atr(w.slice(0,-1)),dir=prior?.b2c?.structure_state==='UP'?1:prior?.b2c?.structure_state==='DOWN'?-1:0;
 const z=dir?P.zones(prior)?.[dir===1?'support':'resistance']:null,lo=z?.lower_bound,hi=z?.upper_bound;
 const bounds=Number.isFinite(lo)&&Number.isFinite(hi)&&lo>0&&hi>=lo;
 const n=Math.floor((t-START)/D),d=daily.slice(Math.max(0,n-90),n);
 return {prior:prior?.status==='VALID',direction:!!dir,atr:a>0,zone:!!z,bounds,
 impulse:!!dir&&a>0&&dir*(p.close-w.at(-5).close)>=a,
 touch:bounds&&c.low<=hi&&c.high>=lo,
 daily:d.length===90&&d.at(-1).close_time_ms<=t&&dir*(d.at(-1).close-d[0].open)>0,
 hardLoss:bounds&&!!dir&&a>0&&dir*(c.close-(dir===1?lo:hi))>=-.5*a};
}
async function audit(){
 const {m,rows}=P.load(),four=P.aggregate(rows,H4),daily=P.aggregate(rows,D);
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const runner=createReplayCoordinator();let prior=null,eligible=0,blocked=0,all=0;
 const funnel=Object.fromEntries(keys.map(k=>[k,0])),firstFailure={...funnel},without={...funnel},marginal={...funnel};
 let touchesInTrend=0,touchesWithDaily=0;
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),t=w.at(-1).close_time_ms;
  if(t<EVAL-H4)continue;
  const r=runner.analyze(input(w,m.symbol,'4h',dependencies));
  if(r.status!=='VALID'){blocked++;prior=null;continue}
  if(t>=EVAL){eligible++;const v=checks(prior,w,daily,t);let pass=true;
   for(const k of keys){if(v[k])marginal[k]++;if(pass&&!v[k])firstFailure[k]++;pass=pass&&v[k];if(pass)funnel[k]++;if(keys.every(j=>j===k||v[j]))without[k]++;}
   if(pass)all++;
   if(v.prior&&v.direction&&v.atr&&v.bounds&&v.touch){touchesInTrend++;if(v.daily)touchesWithDaily++;}
  }prior=r;
 }
 assert.equal(all+Object.values(firstFailure).reduce((a,b)=>a+b,0),eligible);
 const expected={BTCUSDT:4,ETHUSDT:2,SOLUSDT:0};assert.equal(all,expected[m.symbol],'frozen v1.1 candidate count');
 console.log(JSON.stringify({symbol:m.symbol,eligible,blocked,all,funnel,firstFailure,without,marginal,touchesInTrend,touchesWithDaily}));
}
if(require.main===module) audit().catch(e=>{console.error(e);process.exitCode=1;});
