'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {loadRows,runStructure,runZones,runZoneContextWithPolicy,FILES,LAG}=require('./shadow_context_replay_base.cjs');
const {analyze,VERSION,POLICY}=require('../src/analysis/stage-b-level-heatmap.mjs').default;
const WINDOW=400,STRIDE=40,HORIZON=20;
function score(z,rows,end){
 if(end+HORIZON>=rows.length)return 'CENSORED';
 for(let i=end+1;i<=end+HORIZON;i++){
  const c=rows[i];
  if(z.role==='SUPPORT'?c.close<z.lower_bound:c.close>z.upper_bound)return 'CLOSE_THROUGH_FIRST';
  if(c.low<=z.upper_bound&&c.high>=z.lower_bound)return 'CONTACT_WITHOUT_CLOSE_THROUGH';
 }
 return 'NO_CONTACT';
}
function inc(obj,k){obj[k]=(obj[k]||0)+1;}
async function main(){
 const report={version:VERSION,policy:POLICY,window:WINDOW,stride:STRIDE,horizon:HORIZON,dataset:'mestoness/btc-eth-candles-history@9ca04178df06ce649f00779a49e11094fe5b1c70',synthetic_b1:true,
 note:'Strongest vs nearest eligible same-width bin, paired comparisons. No proof of profitability or level accuracy. Bins change with cutoff and ATR; not historical immutable levels.',series:[]};
 for(const [symbol,files] of Object.entries(FILES))for(const [tf,file] of Object.entries(files)){
  const {rows,integrity}=await loadRows(file,tf),out={symbol,timeframe:tf,integrity,snapshots:0,blocked:0,bins:0,paired:0,changed:0,missing:0,strongest:{},nearest:{}};
  for(let end=WINDOW-1;end<rows.length;end+=STRIDE){
   out.snapshots++;
   try{
    const cutoff=rows[end].close_time_ms+LAG;
    const s=runStructure(rows.slice(end-WINDOW+1,end+1),symbol,tf,cutoff,'heatmap:'+symbol+':'+tf+':'+end);
    const zones=runZones(s,symbol,tf),ctx=runZoneContextWithPolicy(s,zones),r=analyze(s.snapshot,s.a,ctx,LAG);
    assert.equal(r.status,'VALID',r.reason);out.bins+=r.bins.length;
    assert.ok(r.bins.every(b=>b.visible_at_ms===cutoff));
    assert.equal(new Set(r.bins.flatMap(b=>b.source_pivot_ids)).size,r.bins.reduce((n,b)=>n+b.source_pivot_ids.length,0));
    for(const role of ['SUPPORT','RESISTANCE']){
     const a=r.strongest.find(b=>b.role===role),b=r.nearest.find(b=>b.role===role);
     if(!a||!b){out.missing++;continue;}
     out.paired++;if(a.index!==b.index)out.changed++;
     inc(out.strongest,score(a,rows,end));inc(out.nearest,score(b,rows,end));
    }
   }catch(error){out.blocked++;if(out.blocked===1)out.first_error=String(error?.message||error);}
  }
  report.series.push(out);console.log(JSON.stringify(out));
 }
 fs.writeFileSync('stage_b_heatmap_report.json',JSON.stringify(report,null,2)+'\n');
 if(report.series.some(s=>s.blocked))throw Error('Blocked snapshots require investigation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
