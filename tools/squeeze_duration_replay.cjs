'use strict';
const fs=require('node:fs');
const engine=require('../src/analysis/squeeze-engine.mjs').default;
function study(csv,engine,symbol,timeframe,step){
  const check=(v,m)=>{if(!v)throw Error(m)};
  const rows=csv.trim().split(/\r?\n/);check(rows.shift()==='timestamp,open,high,low,close,volume,turnover,timestamp_string','header');
  const candles=rows.map((line,i)=>{const a=line.split(',');const [t,open,high,low,close]=a.slice(0,5).map(Number);check(a.length===8&&Number.isSafeInteger(t)&&t%step===0&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,close)&&low<=Math.min(open,close),'row '+i);return {open,high,low,close,closed:true,closeTime:t+step+500};});
  const tr=candles.map((c,i)=>Math.max(c.high-c.low,i?Math.abs(c.high-candles[i-1].close):0,i?Math.abs(c.low-candles[i-1].close):0));
  const signals=[],counts={},releases=[];let prev=null,lastGap=-1,comparisons=0,gaps=0,duration=0,leftCensored=false;
  for(let i=0;i<candles.length;i++){
    if(i&&candles[i].closeTime-candles[i-1].closeTime!==step){check(candles[i].closeTime>candles[i-1].closeTime,'unordered');lastGap=i;prev=null;duration=0;leftCensored=false;gaps++;}
    if(i-lastGap<22||i<21){signals[i]=null;continue;}
    const c=candles[i];const w=candles.slice(i-19,i+1);const mean=w.reduce((s,x)=>s+x.close,0)/20;
    const sd=Math.sqrt(w.map(x=>(x.close-mean)**2).reduce((a,b)=>a+b,0)/20);
    const atr=tr.slice(i-19,i+1).reduce((a,b)=>a+b,0)/20;
    const state=atr===0?'FLAT':2*sd<1.5*atr?'SQUEEZE':2*sd>1.5*atr?'EXPANSION':'BOUNDARY';
    const result=engine.analyze({candles:candles.slice(i-21,i+1),cutoff:c.closeTime,intervalMs:step,symbol,timeframe,qualityStatus:'VALID'});
    check(result.status==='VALID'&&result.state===state&&Math.abs(result.atr-atr)<1e-8*Math.max(1,atr),'engine mismatch '+i);
    if(prev!==null)check((result.event==='RELEASE')===(prev==='SQUEEZE'&&state==='EXPANSION'),'release mismatch '+i);
    comparisons++;
    const time=c.closeTime-500,year=new Date(time).getUTCFullYear();
    const eligible=time>=Date.UTC(2022,0,1)&&time<Date.UTC(2025,11,5);
    const release=result.event==='RELEASE';
    const releaseDuration=release&&!leftCensored?duration:null;
    if(state==='SQUEEZE'){if(prev!=='SQUEEZE'){duration=1;leftCensored=prev===null;}else duration++;}else{duration=0;leftCensored=false;}
    signals[i]={i,year,eligible,release,state,releaseDuration,regime:c.close>=mean?'ABOVE_SMA20':'BELOW_SMA20',vol:atr/c.close,atr};
    if(eligible){counts[state]=(counts[state]||0)+1;if(release)releases.push(i);}
    prev=state;
  }
  const horizons=[3,6,12],maxH=12,occupied=new Uint8Array(candles.length);
  const clear=i=>i+maxH<candles.length&&candles[i+maxH].closeTime-candles[i].closeTime===maxH*step&&candles[i+maxH].closeTime-500<Date.UTC(2025,11,5)&&!occupied.subarray(i,i+maxH+1).some(Boolean);
  const mark=i=>occupied.fill(1,i,i+maxH+1);
  const pairs=[];let overlapOrCensor=0,noMatch=0;
  for(const i of releases){
    const s=signals[i];if(!clear(i)||s.atr<=0){overlapOrCensor++;continue;}
    let match=-1;
    for(let j=i-maxH-1;j>=Math.max(0,i-180);j--){
      const b=signals[j];if(!b||!b.eligible||b.year!==s.year||b.regime!==s.regime||b.state!=='EXPANSION'||b.release||b.atr<=0||b.vol/s.vol<2/3||b.vol/s.vol>1.5||!clear(j))continue;match=j;break;
    }
    if(match<0){noMatch++;continue;}
    mark(i);mark(match);pairs.push([i,match]);
  }
  const median=a=>{const x=a.slice().sort((a,b)=>a-b),k=Math.floor(x.length/2);return x.length?(x.length%2?x[k]:(x[k-1]+x[k])/2):null};
  const round=x=>x===null?null:Math.round(x*10000)/10000;
  const outcome=(i,h)=>tr.slice(i+1,i+h+1).reduce((a,b)=>a+b,0)/h/signals[i].atr;
  const summarize=(selected)=>horizons.map(h=>{const a=selected.map(([i])=>outcome(i,h)),b=selected.map(([,j])=>outcome(j,h));return {h,n:a.length,release_hit:a.filter(x=>x>=1.25).length,control_hit:b.filter(x=>x>=1.25).length,release_median:round(median(a)),control_median:round(median(b)),paired_median_delta:round(median(a.map((x,k)=>x-b[k])))};});
  const bins=[{id:'1-3',lo:1,hi:3},{id:'4-7',lo:4,hi:7},{id:'8+',lo:8,hi:Infinity}];
  const durationGroups=bins.map(b=>{const selected=pairs.filter(([i])=>signals[i].releaseDuration!==null&&signals[i].releaseDuration>=b.lo&&signals[i].releaseDuration<=b.hi);return {bin:b.id,n:selected.length,all:summarize(selected),early:summarize(selected.filter(([i])=>signals[i].year<=2023)),late:summarize(selected.filter(([i])=>signals[i].year>=2024))};});
  return {durationGroups,censored:pairs.filter(([i])=>signals[i].releaseDuration===null).length,symbol,timeframe,candles:candles.length,gaps,comparisons,counts,releases:releases.length,pairs:pairs.length,overlapOrCensor,noMatch,outcomes:summarize(pairs),year2022_23:summarize(pairs.filter(([i])=>signals[i].year<=2023)),year2024_25:summarize(pairs.filter(([i])=>signals[i].year>=2024))};
}
const configs=[["BTCUSDT","1D",86400000,"BTCUSDT_D.csv"],["ETHUSDT","1D",86400000,"ETHUSDT_D.csv"],["BTCUSDT","4H",14400000,"BTCUSDT_240.csv"],["ETHUSDT","4H",14400000,"ETHUSDT_240.csv"],["BTCUSDT","1H",3600000,"BTCUSDT_60.csv"],["ETHUSDT","1H",3600000,"ETHUSDT_60.csv"]];
const dir=process.argv[2];if(!dir)throw Error('usage: node tools/squeeze_historical_replay.cjs DATA_DIR');
const results=configs.filter(x=>fs.existsSync(require('node:path').join(dir,x[3]))).map(([s,t,step,p])=>({...study(fs.readFileSync(require('node:path').join(dir,p),'utf8'),engine,s,t,step),path:p}));
if(!results.length)throw Error('no datasets');console.log(JSON.stringify(results,null,2));
