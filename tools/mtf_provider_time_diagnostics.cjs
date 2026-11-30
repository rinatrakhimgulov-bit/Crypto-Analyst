'use strict';
function createDiagnostic(){
 'use strict';
 const TFS=['1d','4h','1h'],I={'1d':'D','4h':'240','1h':'60'},STEP={'1d':86400000,'4h':14400000,'1h':3600000},LAG=500;
 function assess(entries, symbol, count=260){
  if(!Array.isArray(entries)||entries.length!==3||!Number.isSafeInteger(count)||count<100||count>998||typeof symbol!=='string')return {status:'INVALID',reason:'INPUT'};
  const by=new Map(entries.map(e=>[e.tf,e]));
  if(TFS.some(tf=>!by.has(tf)))return {status:'INVALID',reason:'TIMEFRAMES'};
  for(const tf of TFS){
   const e=by.get(tf),r=e.response;
   if(e.symbol!==symbol||!Number.isSafeInteger(e.started)||!Number.isSafeInteger(e.ended)||e.ended<e.started||r?.retCode!==0||r.result?.symbol!==symbol||r.result?.category!=='linear'||!Number.isSafeInteger(r.time)||r.time<=0||!Array.isArray(r.result.list))return {status:'INVALID',reason:'PROVIDER_RESPONSE',tf,retCode:r?.retCode??null};
  }
  const times=TFS.map(tf=>by.get(tf).response.time),cutoff=Math.min(...times),spread=Math.max(...times)-cutoff,coverage={},boundary={};
  for(const tf of TFS){
   const e=by.get(tf),step=STEP[tf],last=Math.floor((cutoff-LAG)/step)*step-step,first=last-(count-1)*step,rows=new Map();
   for(const r of e.response.result.list){
    if(!Array.isArray(r)||r.length!==7||r.some(x=>typeof x!=='string'||x.trim()===''||!Number.isFinite(Number(x))))return {status:'INVALID',reason:'CANDLE_FORMAT',tf};
    const [ts,o,h,l,c,v,q]=r.map(Number);
    if(!Number.isSafeInteger(ts)||ts%step||rows.has(ts)||Math.min(o,h,l,c)<=0||h<Math.max(o,c)||l>Math.min(o,c)||v<0||q<0||(v===0)!==(q===0))return {status:'INVALID',reason:'CANDLE_GEOMETRY',tf};
    rows.set(ts,r);
   }
   let missing=0;for(let t=first;t<=last;t+=step)if(!rows.has(t))missing++;
   coverage[tf]={missing,expected:count,first,last,response_rows:rows.size};
   boundary[tf]=Math.floor((cutoff-LAG)/step)!==Math.floor((Math.max(...times)-LAG)/step);
  }
  return {status:TFS.every(tf=>coverage[tf].missing===0)?'OBSERVED':'INCOMPLETE',symbol,cutoff,spread_ms:spread,provider_times:Object.fromEntries(TFS.map((tf,i)=>[tf,times[i]])),rtt_ms:Object.fromEntries(TFS.map(tf=>[tf,by.get(tf).ended-by.get(tf).started])),coverage,boundary_crossed:boundary,permission:'NONE'};
 }
 function summarize(rounds){
  const valid=rounds.filter(r=>r.status==='OBSERVED'),values=valid.map(r=>r.spread_ms).sort((a,b)=>a-b),p=q=>values.length?values[Math.ceil(q*values.length)-1]:null;
  return {attempts:rounds.length,observed:valid.length,incomplete:rounds.filter(r=>r.status==='INCOMPLETE').length,invalid:rounds.length-valid.length-rounds.filter(r=>r.status==='INCOMPLETE').length,p50_ms:p(.5),p95_ms:p(.95),p99_ms:p(.99),max_ms:values.at(-1)??null,boundary_crossings:valid.filter(r=>Object.values(r.boundary_crossed).some(Boolean)).length,permission:'NONE',production_threshold:null};
 }
 return {TFS,I,STEP,LAG,assess,summarize};
}
module.exports=createDiagnostic();
