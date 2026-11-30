'use strict';
const fs=require('node:fs');
const {loadRows,runStructure,FILES,LAG}=require('./shadow_context_replay_base.cjs');
const {inspect,selectCurrent}=require('./b2h_relevance_candidate.cjs');
async function main(){
 const report={method:{code_commit:process.env.GITHUB_SHA||null,baseline_commit:'dfe17f9e7e799cf2affe6870be0c5894b836c7e2',dataset:'mestoness/btc-eth-candles-history@9ca04178df06ce649f00779a49e11094fe5b1c70',window:400,stride:8,cap_per_side:4,scope:'descriptive relevance only; synthetic B1; no annotation or forward utility'},series:{}};
 for(const [symbol,files] of Object.entries(FILES))for(const [tf,file] of Object.entries(files)){
  const {rows,integrity}=await loadRows(file,tf);
  const out={integrity,snapshots:0,oldCount:0,newCount:0,stale:0,recovered:0,oldLive:0,newLive:0,affectedSnapshots:0,recoveredSnapshots:0,states:{},emptyOld:0,emptyNew:0};
  for(let i=399;i<rows.length;i+=8){
   const window=rows.slice(i-399,i+1),asOf=rows[i].close_time_ms+LAG;
   const h=runStructure(window,symbol,tf,asOf,'relevance:'+symbol+':'+tf+':'+i).h;
   if(h.status!=='VALID')throw Error('B2H blocked '+symbol+' '+tf+' '+i+' '+JSON.stringify(h.admission));
   const candidates=h.candidate_lines,selected=h.lines;
   const alternative=selectCurrent(candidates);
   if(JSON.stringify(h.current_lines.map(x=>x.line_id))!==JSON.stringify(alternative.map(x=>x.line_id)))throw Error('integrated selector mismatch '+symbol+' '+tf+' '+i);
   if(alternative.some(x=>x.available_at_ms>asOf||x.events.some(e=>e.available_at_ms>asOf)))throw Error('future event');
   const m=inspect(candidates,selected);
   if(m.newLive<m.oldLive)throw Error('live coverage regression at '+i);
   out.snapshots++;
   for(const k of ['oldCount','newCount','stale','recovered','oldLive','newLive'])out[k]+=m[k];
   if(m.stale)out.affectedSnapshots++;
   if(m.recovered)out.recoveredSnapshots++;
   if(!m.oldCount)out.emptyOld++;
   if(!m.newCount)out.emptyNew++;
   for(const state of m.states)out.states[state]=(out.states[state]||0)+1;
  }
  report.series[symbol+' '+tf]=out; console.log(symbol,tf,JSON.stringify(out));
 }
 fs.writeFileSync('b2h_relevance_report.json',JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
