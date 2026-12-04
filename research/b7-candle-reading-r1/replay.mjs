import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createCandleReader} from './observer.mjs';
const [root,symbol]=process.argv.slice(2),M=60000;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'lower',symbol+'-manifest.json')));
const start=manifest.start,end=manifest.end_exclusive;assert.equal(end-start,28*86400000);
const summary={symbol,start,end,frames:{},existingMinuteParity:0,decisionAuthority:'NONE'};
const minuteTrace=new Map();
for(const week of ['2026-10-05','2026-10-12','2026-10-19','2026-10-26']){
 const raw=fs.readFileSync(path.join(root,'results',week,'minute-'+symbol+'.jsonl'),'utf8').trim().split('\n');
 for(const line of raw){const x=JSON.parse(line);assert.ok(!minuteTrace.has(x.at));minuteTrace.set(x.at,x.candle);}
}
for(const k of [1,5,15]){
 const step=k*M,raw=fs.readFileSync(path.join(root,'lower',symbol+'_'+k+'.csv'));
 assert.equal(createHash('sha256').update(raw).digest('hex'),manifest.files.find(x=>x.bar===k+'m').sha256);
 const rows=raw.toString().trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close,volume]=l.split(',').map(Number);return {ts,open,high,low,close,volume}});
 const reader=createCandleReader(rows,step,'OKX:'+symbol);
 let n=0,flat=0,geometry=0;const totals={UP:0,DOWN:0,FLAT:0};let examples=[];
 for(let t=start;t<end;t+=step){
  const at=t+1000,r=reader.observe(at),c=r.candles.at(-1);assert.equal(r.closedAt,t);assert.ok(r.candles.every(x=>x.availableAt<=at));assert.equal(r.decision_authority,'NONE');
  if(c.range===0)flat++;else geometry++;
  totals[c.direction]++;n++;
  if(k===1){const original=minuteTrace.get(at);assert.ok(original);for(const [key,value] of Object.entries(original))assert.equal(c[key],value,'minute parity '+key);summary.existingMinuteParity++;}
  if(n===1||n%1000===0)examples.push(r);
 }
 assert.equal(n,(end-start)/step);
 summary.frames[k+'m']={observations:n,flatRange:flat,geometryChecked:geometry,directions:totals};
 fs.writeFileSync('candle-samples-'+symbol+'-'+k+'.json',JSON.stringify(examples));
}
assert.equal(summary.existingMinuteParity,minuteTrace.size);
fs.writeFileSync('candle-summary-'+symbol+'.json',JSON.stringify(summary,null,2));console.log('CANDLE_R1 '+JSON.stringify(summary));
