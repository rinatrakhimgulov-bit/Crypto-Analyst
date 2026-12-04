import fs from 'node:fs';import assert from 'node:assert/strict';
const [base,symbol,control]=process.argv.slice(2),weeks=['2026-10-05','2026-10-12','2026-10-19','2026-10-26'];
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const modes=['baseline','frozen_5m','independent_1m','strict_5m','cadence_1m','bridge_1m','bridge_gate'];
const results=weeks.map(week=>({week,audit:read(base+'/'+week+'/integrated-'+symbol+'.json'),timing:read(base+'/'+week+'/bridge-'+symbol+'.json')}));
const previous=read(control),rep=results[1].timing;
assert.equal(previous.cases.length,rep.cases.length,'CONTROL_CANDIDATES');
let parity=0,previousUnresolved=0,resolvedLater=0;
for(let i=0;i<previous.cases.length;i++){
 const a=previous.cases[i],b=rep.cases[i];assert.deepEqual(a.original,b.original);
 for(const mode of modes){
  if(a[mode].result==='UNRESOLVED_DATA'){previousUnresolved++;if(['SL','TP'].includes(b[mode].result))resolvedLater++;continue;}
  assert.deepEqual(a[mode],b[mode],mode+' CONTROL_RESULT_CHANGED');parity++;
 }
}
function combine(subset){
 const out={};
 for(const mode of modes){
 const rows=subset.flatMap(w=>w.timing.cases.map(c=>c[mode])),counts={};
 for(const r of rows)counts[r.result]=(counts[r.result]??0)+1;
 const closed=(counts.TP??0)+(counts.SL??0),net=rows.filter(x=>['TP','SL'].includes(x.result)).reduce((s,x)=>s+x.net,0);
 out[mode]={candidates:rows.length,counts,closed,winRate:closed?(counts.TP??0)/closed:null,net,meanNet:closed?net/closed:null};
 }return out;
}
const summary={symbol,controlParity:parity,previousUnresolved,resolvedLater,weekly:results.map(x=>({week:x.week,audit:x.audit,summary:x.timing.summary.ALL})),additionalWeeks:combine(results.filter(x=>x.week!==weeks[1])),all:combine(results)};
fs.writeFileSync(base+'/validation-'+symbol+'.json',JSON.stringify(summary));console.log('VALIDATION_SUMMARY '+JSON.stringify(summary));
