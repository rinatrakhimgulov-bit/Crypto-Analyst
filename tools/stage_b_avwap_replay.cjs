'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {loadRows,runStructure,FILES,LAG,QUALITY}=require('./shadow_context_replay_base.cjs');
const {analyze:multi}=require('../src/analysis/stage-b-multiscale-swings.mjs').default;
const {analyze:analyzeA}=require('../src/analysis/b2-causal-swing-engine.mjs').default;
const {analyze,VERSION}=require('../src/analysis/stage-b-anchored-vwap.mjs').default;
const policy={version:'b2a-causal-swing-v1',b1_contract_version:'1.1.0',b1_validator_version:'1.1.0',b1_quality_policy_version:QUALITY,finality_safety_lag_ms:LAG,price_equality_policy:'EXACT_PRICE_V1'};
const WINDOW=400,STRIDE=40;
async function main(){
 const report={version:VERSION,window:WINDOW,stride:STRIDE,dataset:'mestoness/btc-eth-candles-history@9ca04178df06ce649f00779a49e11094fe5b1c70',synthetic_b1:true,note:'Coverage and arithmetic comparison only; not directional utility. Archived turnover must pass price-range consistency checks.',series:[]};
 for(const [symbol,files] of Object.entries(FILES))for(const [tf,file] of Object.entries(files)){
  const {rows,integrity}=await loadRows(file,tf),out={symbol,timeframe:tf,integrity,snapshots:0,blocked:0,anchors:0,empty:0,excluded:{},kinds:{},mean_absolute_typical_difference_pct:null};
  let diff=0;
  for(let end=WINDOW-1;end<rows.length;end+=STRIDE){
   out.snapshots++;
   try{
    const cutoff=rows[end].close_time_ms+LAG,s=runStructure(rows.slice(end-WINDOW+1,end+1),symbol,tf,cutoff,'avwap:'+symbol+':'+tf+':'+end);
    const m=multi({snapshot:s.snapshot,quality_report:s.quality,timeframe:tf,analysis_as_of_ms:cutoff,policy},analyzeA);
    const r=analyze(s.snapshot,s.quality,m,s.c,LAG);
    assert.equal(r.status,'VALID',r.reason);
    if(!r.anchors.length)out.empty++;
    for(const x of r.excluded)out.excluded[x.reason]=(out.excluded[x.reason]||0)+1;
    for(const a of r.anchors){
     assert.ok(a.anchor_known_at_ms<=cutoff&&a.visible_at_ms===cutoff&&a.reasons.every(x=>x.known_at_ms<=cutoff));
     assert.ok(Number.isFinite(a.value)&&a.value>0);
     const candles=s.snapshot.candles_by_timeframe[tf].filter(c=>c.open_time_ms>=a.anchor_open_time_ms);
     const expected=candles.reduce((n,c)=>n+c.volume_quote,0)/candles.reduce((n,c)=>n+c.volume_base,0);
     assert.equal(a.value,expected);
     out.anchors++;out.kinds[a.kind]=(out.kinds[a.kind]||0)+1;diff+=Math.abs(a.typical_price_comparator/a.value-1)*100;
    }
   }catch(error){out.blocked++;if(out.blocked===1)out.first_error=String(error?.message||error);}
  }
  if(out.anchors)out.mean_absolute_typical_difference_pct=diff/out.anchors;
  report.series.push(out);console.log(JSON.stringify(out));
 }
 fs.writeFileSync('stage_b_avwap_report.json',JSON.stringify(report,null,2)+'\n');
 if(report.series.some(s=>s.blocked))throw Error('Blocked snapshots require investigation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
