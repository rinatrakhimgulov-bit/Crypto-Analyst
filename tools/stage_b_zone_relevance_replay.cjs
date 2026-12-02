'use strict';
const fs=require('node:fs');
const {loadRows,runStructure,runZones,runZoneContextWithPolicy,FILES,LAG}=require('./shadow_context_replay_base.cjs');
const {analyze,VERSION,POLICY}=require('../src/analysis/stage-b-zone-relevance.mjs').default;
const WINDOW=400,STRIDE=20,HORIZON=20;
function score(z,rows,end){
 if(!z)return 'NO_ZONE';
 if(end+HORIZON>=rows.length)return 'CENSORED';
 for(let i=end+1;i<=end+HORIZON;i++){
  const c=rows[i],support=z.role==='SUPPORT';
  // Gap-through counts as close-through even without a range intersection.
  if(support?c.close<z.lower_bound:c.close>z.upper_bound)return 'CLOSE_THROUGH_FIRST';
  if(c.low<=z.upper_bound&&c.high>=z.lower_bound)return 'CONTACT_WITHOUT_CLOSE_THROUGH';
 }
 return 'NO_CONTACT';
}
function inc(obj,key){obj[key]=(obj[key]||0)+1;}
async function main(){
 const report={version:VERSION,policy:POLICY,window:WINDOW,stride:STRIDE,horizon:HORIZON,dataset:'mestoness/btc-eth-candles-history@9ca04178df06ce649f00779a49e11094fe5b1c70',synthetic_b1:true,
 note:'Descriptive comparison only; not accuracy, probability or trading return. Paired outcomes only on snapshots where both methods select a zone; coverage reported separately.',series:[]};
 for(const [symbol,files] of Object.entries(FILES))for(const [tf,file] of Object.entries(files)){
  const {rows,integrity}=await loadRows(file,tf);
  const out={symbol,timeframe:tf,integrity,snapshots:0,blocked:0,legacy:{},candidate:{},paired_legacy:{},paired_candidate:{},paired:0,changed:0,excluded:{}};
  for(let end=WINDOW-1;end<rows.length;end+=STRIDE){
   out.snapshots++;
   try{
    const cutoff=rows[end].close_time_ms+LAG;
    const s=runStructure(rows.slice(end-WINDOW+1,end+1),symbol,tf,cutoff,'zone-relevance:'+symbol+':'+tf+':'+end);
    const zones=runZones(s,symbol,tf),ctx=runZoneContextWithPolicy(s,zones),r=analyze(ctx,s.snapshot,LAG);
    if(r.status!=='VALID')throw Error(r.reason);
    for(const z of r.evaluated)for(const reason of z.reasons)inc(out.excluded,reason);
    for(const role of ['SUPPORT','RESISTANCE']){
     const old=ctx.active_zone_selection[role==='SUPPORT'?'nearest_support':'nearest_resistance'];
     const next=r.selected.find(z=>z.role===role);
     const a=score(old,rows,end),b=score(next,rows,end);
     inc(out.legacy,a);inc(out.candidate,b);
     if(old&&next){out.paired++;if(old.zone_id!==next.zone_id)out.changed++;inc(out.paired_legacy,a);inc(out.paired_candidate,b);}
    }
   }catch(error){out.blocked++;if(out.blocked===1)out.first_error=String(error?.message||error);}
  }
  report.series.push(out);
  console.log(JSON.stringify(out));
 }
 fs.writeFileSync('stage_b_zone_relevance_report.json',JSON.stringify(report,null,2)+'\n');
 if(report.series.some(s=>s.blocked>0))throw Error('Blocked snapshots must be investigated');
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={score};
