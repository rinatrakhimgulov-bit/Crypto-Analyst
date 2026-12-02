'use strict';
const fs=require('node:fs');
const engine=require('../src/analysis/volume-context-engine.mjs').default;
function study(csv,engine,symbol,timeframe,step){
 const lines=csv.trim().split(/\r?\n/);if(lines.shift()!=='timestamp,open,high,low,close,volume,turnover,timestamp_string')throw Error('header');
 const a=lines.map((l,i)=>{const p=l.split(','),[t,open,high,low,close,volume_base,volume_quote]=p.slice(0,7).map(Number);if(p.length!==8||!Number.isSafeInteger(t)||t%step||![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||high<Math.max(open,close)||low>Math.min(open,close)||![volume_base,volume_quote].every(v=>Number.isFinite(v)&&v>=0)||(volume_base===0)!==(volume_quote===0))throw Error('row '+i);return {open,high,low,close,volume_base,volume_quote,closed:true,closeTime:t+step+500};});
 const counts={},groups={},events=[];let gap=-1,gaps=0,comparisons=0,lastSelected=-7,rawBreakouts=0,excluded=0;
 const independentMedian=values=>{const s=values.slice().sort((x,y)=>x-y);return (s[9]+s[10])/2;};
 for(let i=0;i<a.length;i++){
  if(i&&a[i].closeTime-a[i-1].closeTime!==step){if(a[i].closeTime<=a[i-1].closeTime)throw Error('unordered');gap=i;gaps++;}
  if(i<20||i-gap<21)continue;
  const c=a[i],p=a.slice(i-20,i),t=c.closeTime-500;
  const r=engine.analyze({candles:a.slice(i-20,i+1),cutoff:c.closeTime,intervalMs:step,qualityStatus:'VALID',symbol,timeframe,snapshotId:String(c.closeTime)});
  if(r.status!=='VALID'||r.base_volume_median!==independentMedian(p.map(x=>x.volume_base))||r.quote_volume_median!==independentMedian(p.map(x=>x.volume_quote)))throw Error('reference mismatch '+i);
  comparisons++;
  if(t<Date.UTC(2022,0,1)||t>=Date.UTC(2025,11,5))continue;
  counts[r.activity]=(counts[r.activity]||0)+1;
  const hi=Math.max(...p.map(x=>x.high)),lo=Math.min(...p.map(x=>x.low)),dir=c.close>hi?1:c.close<lo?-1:0;
  if(!dir)continue;
  rawBreakouts++;
  if(i-lastSelected<=6||i+6>=a.length||a[i+6].closeTime-c.closeTime!==6*step||a[i+6].closeTime-500>=Date.UTC(2025,11,5)){excluded++;continue;}
  lastSelected=i;
  const level=dir===1?hi:lo,group=r.activity,year=new Date(t).getUTCFullYear(),stratum=[year,dir,r.range_prior_mean_tr_ratio>=1.5?'LARGE':'OTHER',r.body_fraction>=.6?'LARGE_BODY':'OTHER_BODY'].join('|');
  const f=a.slice(i+1,i+7);
  events.push({group,stratum,follow:dir*(f[5].close-c.close)>0,holds:dir*(f[5].close-level)>0,failed:f.some(x=>dir*(x.close-level)<=0)});
 }
 const summary=ev=>{const o={};for(const e of ev){const g=o[e.group]||(o[e.group]={n:0,follow:0,holds:0,failed:0});g.n++;g.follow+=Number(e.follow);g.holds+=Number(e.holds);g.failed+=Number(e.failed);}return o;};
 // Exact stratum matching, outcome-blind first-in-time pairs, no reused observations.
 const strata={};for(const e of events){if(e.group!=='HIGH'&&e.group!=='NORMAL')continue;const s=strata[e.stratum]||(strata[e.stratum]={HIGH:[],NORMAL:[]});s[e.group].push(e);}
 const matched=[];for(const s of Object.values(strata)){const n=Math.min(s.HIGH.length,s.NORMAL.length);matched.push(...s.HIGH.slice(0,n),...s.NORMAL.slice(0,n));}
 return {symbol,timeframe,candles:a.length,gaps,comparisons,counts,rawBreakouts,excluded,selected:events.length,outcomes:summary(events),matched:summary(matched)};
}
const configs=[["BTCUSDT","1D",86400000,"BTCUSDT_D.csv"],["ETHUSDT","1D",86400000,"ETHUSDT_D.csv"],["BTCUSDT","4H",14400000,"BTCUSDT_240.csv"],["ETHUSDT","4H",14400000,"ETHUSDT_240.csv"],["BTCUSDT","1H",3600000,"BTCUSDT_60.csv"],["ETHUSDT","1H",3600000,"ETHUSDT_60.csv"]];
const dir=process.argv[2];if(!dir)throw Error('usage: node tools/volume_context_historical_replay.cjs DATA_DIR');
const results=configs.filter(x=>fs.existsSync(require('node:path').join(dir,x[3]))).map(([s,t,step,p])=>({...study(fs.readFileSync(require('node:path').join(dir,p),'utf8'),engine,s,t,step),path:p}));
if(!results.length)throw Error('no datasets');console.log(JSON.stringify(results,null,2));
