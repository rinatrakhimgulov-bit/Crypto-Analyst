import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {readFormation} from './formation.mjs';
import {createCandleReader} from '../b7-candle-reading-r1/observer.mjs';
const [root,symbol]=process.argv.slice(2),M=60000,scope='OKX:'+symbol;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'lower',symbol+'-manifest.json')));
const start=manifest.start,end=manifest.end_exclusive;assert.equal(end-start,28*86400000);
const rows={},maps={},summary={symbol,start,end,anatomy:{},formation:{},decisionAuthority:'NONE'};
for(const k of [1,5,15]){
 const raw=fs.readFileSync(path.join(root,'lower',symbol+'_'+k+'.csv'));assert.equal(createHash('sha256').update(raw).digest('hex'),manifest.files.find(x=>x.bar===k+'m').sha256);
 rows[k]=raw.toString().trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close,volume,turnover]=l.split(',').map(Number);return {scope,ts,open,high,low,close,volume,turnover,confirmed:true,availableAt:ts+k*M+500}});
 maps[k]=new Map(rows[k].map(b=>[b.ts,b]));
 const reader=createCandleReader(rows[k],k*M,scope);let n=0;
 for(let t=start;t<end;t+=k*M){const x=reader.observe(t+1000);assert.equal(x.closedAt,t);assert.equal(x.decision_authority,'NONE');n++}
 summary.anatomy[k+'m']=n;
}
const sample=[];
for(const [p,c] of [[5,1],[15,1],[15,5]]){
 const key=p+'m_from_'+c+'m',n=p/c;
 const stats={complete:0,partial:0,orders:{},prefixParity:0,oppositeFirstChild:0,firstChildNonFlatAndFinalNonFlat:0};
 for(let t=start;t<end;t+=p*M){
  const parent=maps[p].get(t),children=Array.from({length:n},(_,i)=>maps[c].get(t+i*c*M));assert.ok(parent&&children.every(Boolean));
  const args={scope,parentStart:t,parentStep:p*M,childStep:c*M,children,parent};
  const full=readFormation({...args,at:t+p*M+1000});assert.equal(full.status,'COMPLETE');assert.equal(full.parity,'MATCH');stats.complete++;
  const order=full.dynamics.extremeOrder;stats.orders[order]=(stats.orders[order]??0)+1;
  const first=Math.sign(children[0].close-children[0].open),last=Math.sign(parent.close-parent.open);
  if(first&&last){stats.firstChildNonFlatAndFinalNonFlat++;if(first!==last)stats.oppositeFirstChild++;}
  for(let j=1;j<n;j++){
   const at=t+j*c*M+1000,x=readFormation({...args,at});
   assert.equal(x.status,'FORMING_PREFIX');assert.equal(x.observedChildren,j);assert.equal(x.parity,'NOT_CHECKED');assert.ok(x.path.every(b=>b.availableAt<=at));
   assert.deepEqual(x,readFormation({...args,at,children:children.slice(0,j),parent:null}));stats.partial++;stats.prefixParity++;
   if(stats.complete===1)sample.push(x);
  }
  if(stats.complete===1)sample.push(full);
 }
 summary.formation[key]=stats;
}
fs.writeFileSync('b8-summary-'+symbol+'.json',JSON.stringify(summary,null,2));fs.writeFileSync('b8-samples-'+symbol+'.json',JSON.stringify(sample));console.log('B8_FORMATION '+JSON.stringify(summary));
