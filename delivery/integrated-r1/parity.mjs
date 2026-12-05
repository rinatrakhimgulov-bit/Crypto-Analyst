import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createUpper,createLower,referenceAtOpen,minuteAnatomy,H,F,M,STEP} from './runtime.mjs';
import {inspectPath,summarizeDirection} from './direction-audit.mjs';
const audit=[];
const [upperDir,lowerDir,validated,reference,symbol]=process.argv.slice(2);
const load=(dir,k)=>fs.readFileSync(path.join(dir,symbol+'_'+k+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close,volume,turnover]=l.split(',').map(Number);return {ts,closeTs:ts+STEP[k],end:ts+STEP[k],open,high,low,close,volume,turnover,confirmed:true}});
const verify=(dir,manifestName,code)=>{const m=JSON.parse(fs.readFileSync(path.join(dir,manifestName)));for(const f of m.files){const k=code[f.bar];assert.ok(k,f.bar);assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir,symbol+'_'+k+'.csv'))).digest('hex'),f.sha256)}};
verify(upperDir,symbol+'-manifest.json',{'1Dutc':'D','4H':'240','1H':'60'});
verify(lowerDir,symbol+'-manifest.json',{'1m':'1','5m':'5','15m':'15'});
const rows={...Object.fromEntries(['D','240','60'].map(k=>[k,load(upperDir,k)])),...Object.fromEntries(['1','5','15'].map(k=>[k,load(lowerDir,k)]))};
const ref=JSON.parse(fs.readFileSync(reference)),upper=createUpper(symbol),contexts=new Map();
for(const x of ref.unified){const y=upper.observe(rows,x.context.at);assert.deepEqual(y,x.context,'UPPER_PARITY '+x.context.at);contexts.set(y.at,y)}
let n=0,candidateCount=0,executed=0,targetCount=0,minuteChecks=0;
const one=new Map(rows['1'].map(b=>[b.ts,b]));
for(const week of ['2026-10-05','2026-10-12','2026-10-19','2026-10-26']){
 const lower=createLower(symbol),dir=path.join(validated,week),report=JSON.parse(fs.readFileSync(path.join(dir,'reaction-report-'+symbol+'.json'))),trace=fs.readFileSync(path.join(dir,'reaction-'+symbol+'.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 const candidates=[],regimeByTime=new Map();
 for(const x of trace){const y=lower.observe(rows,contexts.get(Math.floor(x.at/H)*H+1000),x.at);assert.deepEqual(y,x,'LOWER_PARITY '+x.at);n++;regimeByTime.set(y.at,y.global);for(const c of y.candidates)candidates.push({...c,parentSourceAt:y.parentSourceAt,parentPhase:y.parentPhase})}
 assert.deepEqual(candidates,report.candidates,'CANDIDATE_PARITY');candidateCount+=candidates.length;
 const outcomes=[];for(const c of candidates){const ref=referenceAtOpen(c,one.get(Math.ceil(c.at/F)*F));assert.ok(['LONG','SHORT'].includes(c.side),'UNKNOWN_SIDE');audit.push({side:c.side,regime:regimeByTime.get(c.at)??'UNKNOWN',path:ref?.status==='REFERENCE_ONLY'?inspectPath(c.side,ref,one):null});if(ref?.status==='REFERENCE_ONLY'){outcomes.push({...c,fill:ref.fill,entry:ref.entry,target:ref.target});targetCount++}}
 assert.deepEqual(outcomes,report.outcomes,'SL_TP_PARITY');executed+=outcomes.length;
 // 1m anatomy sampled against frozen trace, no additional decision authority.
 const minutes=fs.readFileSync(path.join(dir,'minute-'+symbol+'.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 for(const x of minutes.filter((_,i)=>i%1000===0)){assert.deepEqual(minuteAnatomy(rows['1'],x.at-1000),x.candle);minuteChecks++}
}
console.log('INTEGRATION_PARITY '+JSON.stringify({symbol,upper:contexts.size,lower:n,candidates:candidateCount,executable:executed,targets:targetCount,minuteChecks}));

const sides=Object.fromEntries(['LONG','SHORT'].map(side=>[side,summarizeDirection(audit.filter(x=>x.side===side))]));
assert.equal(sides.LONG.candidates+sides.SHORT.candidates,candidateCount);
const regimes=Object.fromEntries([...new Set(audit.map(x=>x.regime))].map(regime=>[regime,Object.fromEntries(['LONG','SHORT'].map(side=>[side,summarizeDirection(audit.filter(x=>x.regime===regime&&x.side===side))]))]));
const result={symbol,periods:['2026-10-05','2026-10-12','2026-10-19','2026-10-26'],sides,regimes,notes:'TP horizon ignores prior SL; first outcome counts ambiguous separately; incomplete follow-up censored; no commissions or execution; candidates not independent'};
console.log('DIRECTION_AUDIT '+JSON.stringify(result));
if(process.env.CA_AUDIT_OUTPUT)fs.writeFileSync(process.env.CA_AUDIT_OUTPUT,JSON.stringify(result,null,2));
