// Direction-neutral historical evaluation. Outcomes are references, not executions.
const M=60000,H=60*M,WINDOW=72*H;
export function inspectPath(side,ref,bars){
 if(!['LONG','SHORT'].includes(side)||ref?.status!=='REFERENCE_ONLY')throw Error('INVALID_HYPOTHESIS');
 const d=side==='LONG'?1:-1,risk=d*(ref.entry-ref.stop);
 if(!(risk>0&&d*(ref.target-ref.entry)>0))throw Error('INVALID_PRICES');
 let first=null,tpAt=null,slAt=null,mfe=0,mae=0,minutes=0,ambiguous=0;
 for(let t=ref.fill;t<ref.fill+WINDOW;t+=M){
  const b=bars.get(t);if(!b||b.ts!==t||!Number.isFinite(b.high)||!Number.isFinite(b.low)||b.high<b.low)break;
  const tp=d===1?b.high>=ref.target:b.low<=ref.target,sl=d===1?b.low<=ref.stop:b.high>=ref.stop;
  if(tp&&tpAt===null)tpAt=t+M-ref.fill;
  if(sl&&slAt===null)slAt=t+M-ref.fill;
  if(first===null&&(tp||sl)){first=tp&&sl?'AMBIGUOUS':sl?'SL':'TP';if(tp&&sl)ambiguous++;}
  mfe=Math.max(mfe,d===1?(b.high-ref.entry)/risk:(ref.entry-b.low)/risk);
  mae=Math.max(mae,d===1?(ref.entry-b.low)/risk:(b.high-ref.entry)/risk);
  minutes++;
 }
 const complete=minutes===WINDOW/M;
 return {first:first??(complete?'TIMEOUT':'CENSORED'),complete,minutes,tpAt,slAt,mfe,mae,ambiguous};
}
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
export function summarizeDirection(rows){
 const valid=rows.filter(x=>x.path);
 const first=Object.fromEntries(['TP','SL','AMBIGUOUS','TIMEOUT','CENSORED'].map(k=>[k,valid.filter(x=>x.path.first===k).length]));
 const horizon=Object.fromEntries([24,48,72].map(h=>{
  const hit=valid.filter(x=>x.path.tpAt!==null&&x.path.tpAt<=h*H).length;
  const known=valid.filter(x=>x.path.minutes>=h*60||(x.path.tpAt!==null&&x.path.tpAt<=h*H)).length;
  return [h,{hit,known,unknown:valid.length-known,rate:known?hit/known:null}];
 }));
 const resolved=first.TP+first.SL+first.AMBIGUOUS;
 const full=valid.filter(x=>x.path.complete);
 return {candidates:rows.length,reference:valid.length,invalid:rows.length-valid.length,first,slFirstConservative: first.SL+first.AMBIGUOUS,winRateResolved:resolved?first.TP/resolved:null,horizon,full72h:full.length,meanMfeR:mean(full.map(x=>x.path.mfe)),meanMaeR:mean(full.map(x=>x.path.mae)),meanHoursToTP:mean(valid.filter(x=>x.path.tpAt!==null).map(x=>x.path.tpAt/H))};
}
