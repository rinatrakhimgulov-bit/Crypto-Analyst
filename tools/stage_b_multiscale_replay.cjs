'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {loadRows,runStructure,FILES,LAG,STEP,QUALITY}=require('./shadow_context_replay_base.cjs');
const {analyze:multi,VERSION}=require('../src/analysis/stage-b-multiscale-swings.mjs').default;
const {analyze:analyzeA}=require('../src/analysis/b2-causal-swing-engine.mjs').default;
const policy={version:'b2a-causal-swing-v1',b1_contract_version:'1.1.0',b1_validator_version:'1.1.0',b1_quality_policy_version:QUALITY,finality_safety_lag_ms:LAG,price_equality_policy:'EXACT_PRICE_V1'};
const WINDOW=400,STRIDE=40;
function run(rows,symbol,tf,id){
 const asOf=rows.at(-1).close_time_ms+LAG;
 const s=runStructure(rows,symbol,tf,asOf,id);
 const r=multi({snapshot:s.snapshot,quality_report:s.quality,timeframe:tf,analysis_as_of_ms:asOf,policy},analyzeA);
 assert.equal(r.status,'VALID',r.reason);return r;
}
function flat(r,cutoff){return r.pivots.flatMap(p=>p.confirmations.filter(c=>c.available_at_ms<=cutoff).map(c=>p.pivot_id+':'+c.scale+':'+c.available_at_ms)).sort();}
async function main(){
 const report={version:VERSION,dataset:'mestoness/btc-eth-candles-history@9ca04178df06ce649f00779a49e11094fe5b1c70',window:WINDOW,stride:STRIDE,synthetic_b1:true,note:'Appearance counts, not independent samples. Fixed strengths 2/5/8, causal classification, no accuracy or utility claim.',series:[]};
 for(const [symbol,files] of Object.entries(FILES))for(const [tf,file] of Object.entries(files)){
  const {rows,integrity}=await loadRows(file,tf),out={symbol,timeframe:tf,integrity,snapshots:0,local_only:0,intermediate_only:0,major:0,prefix_checks:0,major_availability_extra_bars:6};
  for(let end=WINDOW-1;end<rows.length;end+=STRIDE){
   const window=rows.slice(end-WINDOW+1,end+1),id=symbol+':'+tf+':'+end,r=run(window,symbol,tf,id);
   out.snapshots++;for(const k of ['local_only','intermediate_only','major'])out[k]+=r.diagnostics[k];
   assert.ok(r.pivots.every(p=>p.classification_available_at_ms<=r.analysis_as_of_ms));
   if(out.snapshots%10===1){
    const earlier=run(window.slice(0,-8),symbol,tf,id+':prefix');
    assert.deepEqual(flat(r,earlier.analysis_as_of_ms),flat(earlier,earlier.analysis_as_of_ms));out.prefix_checks++;
   }
  }
  report.series.push(out);console.log(JSON.stringify(out));
 }
 fs.writeFileSync('stage_b_multiscale_report.json',JSON.stringify(report,null,2)+'\n');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
