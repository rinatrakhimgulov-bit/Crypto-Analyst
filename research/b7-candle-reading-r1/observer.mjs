// R1: descriptive closed-candle anatomy. No entry authority.
import {createSeries} from '../large-core-dynamics-r1/dynamics.mjs';
const check=(x,m)=>{if(!x)throw Error(m)};
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const avg=(a,k)=>mean(a.map(x=>x[k]).filter(Number.isFinite));
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x};
function summarize(a){
 const up=a.filter(x=>x.direction==='UP'),down=a.filter(x=>x.direction==='DOWN');
 return {bars:a.length,up:up.length,down:down.length,flat:a.length-up.length-down.length,
  meanBody:avg(a,'bodyFraction'),meanUpperWick:avg(a,'upperWickFraction'),meanLowerWick:avg(a,'lowerWickFraction'),
  meanCloseLocation:avg(a,'closeLocation'),meanBodyRelative:avg(a,'bodyRelative'),meanRangeRelative:avg(a,'rangeRelative'),
  meanVolumeRelative:avg(a,'volumeRelative'),upBody:avg(up,'bodyRelative'),downBody:avg(down,'bodyRelative'),
  netPrice:a.at(-1).close-a[0].open,netPct:100*(a.at(-1).close-a[0].open)/a[0].open};
}
export function createCandleReader(rows,step,scope){
 check([60000,300000,900000].includes(step),'TIMEFRAME');
 check(typeof scope==='string'&&scope.length>0,'SCOPE');
 // Copy input, reject gaps, preserve source data.
 const data=rows.map(b=>({...b}));
 check(data.every((b,i)=>!i||b.ts-data[i-1].ts===step),'GAP');
 const series=createSeries(data,step);
 let cached=null;
 function observe(at){
  check(Number.isSafeInteger(at),'TIME');
  const closedAt=Math.floor((at-500)/step)*step;
  const i=series.closedIndex(closedAt,at);
  if(cached?.closedAt===closedAt)return cached;
  const candles=[];
  for(let j=i-9;j<=i;j++){
   const f=series.candle(j);check(f,'WARMUP');
   const b=data[j];check(b.ts+step+500<=at,'FUTURE');
   if(f.range>0)check(Math.abs(f.bodyFraction+f.upperWickFraction+f.lowerWickFraction-1)<1e-10,'GEOMETRY');
   candles.push({...f,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume,closedAt:b.ts+step,availableAt:b.ts+step+500});
  }
  const earlier=summarize(candles.slice(0,5)),recent=summarize(candles.slice(5));
  const delta={};for(const k of ['meanBody','meanUpperWick','meanLowerWick','meanCloseLocation','meanBodyRelative','meanRangeRelative','meanVolumeRelative','upBody','downBody','netPct'])delta[k]=Number.isFinite(earlier[k])&&Number.isFinite(recent[k])?recent[k]-earlier[k]:null;
  cached=freeze({version:'candle-reading-r1',status:'VALID',scope,step,closedAt,availableAt:closedAt+500,candles,windows:{3:summarize(candles.slice(-3)),5:recent,10:summarize(candles)},previous5:earlier,delta,decision_authority:'NONE'});
  return cached;
 }
 return Object.freeze({observe});
}
