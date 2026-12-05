import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {createUpper,createLower,referenceAtOpen,H,F,STEP} from './runtime.mjs';
import {inspectPath,summarizeDirection} from './direction-audit.mjs';
const [upperDir,lowerDir,symbol,startText]=process.argv.slice(2);
const start=Date.parse(startText+'T00:00:00Z'),end=start+28*24*H;assert.ok(Number.isFinite(start));
function read(dir,codes){
 const m=JSON.parse(fs.readFileSync(path.join(dir,symbol+'-manifest.json')));
 assert.equal(m.instrument,symbol.slice(0,-4)+'-USDT-SWAP');assert.equal(m.start,start);assert.equal(m.end_exclusive,end);
 const out={};
 for(const f of m.files){const k=codes[f.bar];assert.ok(k);const raw=fs.readFileSync(path.join(dir,symbol+'_'+k+'.csv'));assert.equal(createHash('sha256').update(raw).digest('hex'),f.sha256);
  const a=raw.toString().trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close,volume,turnover]=l.split(',').map(Number);return {ts,closeTs:ts+STEP[k],end:ts+STEP[k],open,high,low,close,volume,turnover,confirmed:true}});
  assert.equal(a.length,f.rows);assert.equal(a[0].ts,f.first);assert.equal(a.at(-1).ts,f.last);assert.ok(a.every((b,i)=>!i||b.ts-a[i-1].ts===STEP[k]));out[k]=a;
 }return out;
}
const rows={...read(upperDir,{'1Dutc':'D','4H':'240','1H':'60'}),...read(lowerDir,{'1m':'1','5m':'5','15m':'15'})};
const one=new Map(rows['1'].map(b=>[b.ts,b])),upper=createUpper(symbol,{researchNeutral:true});let lower=createLower(symbol,{researchCountertrend:true,researchNeutral:true}),ctx=null,blockedHours=0,blockedStates=0,observed=0,neutralStates=0;
const seen=new Set(),records=[];
for(let t=start;t<end;t+=F){
 if((t-start)%(7*24*H)===0)lower=createLower(symbol,{researchCountertrend:true,researchNeutral:true});
 if(t%H===0){try{ctx=upper.observe(rows,t+1000)}catch(e){if(!['INTERPRET_GLOBAL','UNIFIED_BASE'].includes(e.message))throw e;ctx=null;blockedHours++;lower=createLower(symbol,{researchCountertrend:true,researchNeutral:true});}}
 if(!ctx){blockedStates++;continue;}
 const v=lower.observe(rows,ctx,t+1000);observed++;if(v.global==='UNESTABLISHED')neutralStates++;
 for(const [kind,candidates] of [['BASELINE',v.candidates],[v.global==='UNESTABLISHED'?'NEUTRAL_1H':'LOCAL_1H',v.experimentalCandidates]]){
  for(const c of candidates){const id=JSON.stringify([kind,c.side,c.at,c.route]);assert.ok(!seen.has(id));seen.add(id);
   assert.ok(['LONG','SHORT'].includes(c.side));assert.equal(c.at,t+1000);assert.ok(c.eventAt<=c.at);
   const aligned=['UP','DOWN'].includes(v.global)&&c.side===(v.global==='UP'?'LONG':'SHORT');assert.equal(aligned,kind==='BASELINE');
   if(kind!=='BASELINE')assert.equal(c.localAnchor,ctx.frames.h1.structure);
   const ref=referenceAtOpen(c,one.get(Math.ceil(c.at/F)*F));
   records.push({kind,side:c.side,global:v.global,phase:ctx.phase,route:c.route,at:c.at,ref,path:ref?.status==='REFERENCE_ONLY'?inspectPath(c.side,ref,one):null});
  }
 }
}
const summarize=rs=>Object.fromEntries(['LONG','SHORT'].map(side=>[side,summarizeDirection(rs.filter(x=>x.side===side))]));
const result={symbol,start:startText,observed,neutralStates,blockedHours,blockedStates,baseline:summarize(records.filter(x=>x.kind==='BASELINE')),local:summarize(records.filter(x=>x.kind==='LOCAL_1H')),neutral:summarize(records.filter(x=>x.kind==='NEUTRAL_1H')),combined:summarize(records),byPhase:Object.fromEntries([...new Set(records.map(x=>x.phase))].map(phase=>[phase,{baseline:summarize(records.filter(x=>x.phase===phase&&x.kind==='BASELINE')),local:summarize(records.filter(x=>x.phase===phase&&x.kind==='LOCAL_1H'))}])),notes:'Exploratory 1H countertrend rules, not trading signals. Baseline preserved. No fee/portfolio model. Neutral 1D evaluated separately; neutral path is research only.'};
assert.equal(observed+blockedStates,8064);fs.writeFileSync('local-ab-report.json',JSON.stringify(result,null,2));fs.writeFileSync('local-ab-cases.json',JSON.stringify(records,null,2));console.log('LOCAL_AB '+JSON.stringify({...result,byPhase:undefined}));
