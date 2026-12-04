import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const H=3600000,dir=process.argv[2],frames=['day','h4','h1'];
const symbols=['BTCUSDT','ETHUSDT'];
const data=symbols.flatMap(symbol=>JSON.parse(fs.readFileSync(path.join(dir,'interpretation-'+symbol+'.json'))).rows.filter(r=>(r.at-1000)%H===0).map(r=>({...r,symbol})));
assert.equal(data.length,1680);
const idx=new Map(data.map(r=>[r.symbol+':'+r.at,r]));assert.equal(idx.size,data.length);
const sign=s=>s==='UP'?1:s==='DOWN'?-1:0;
for(const r of data){
 assert.equal(r.status,'VALID');assert.equal(r.global,r.frames.day.structure);
 assert.ok(Number.isFinite(r.price)&&r.price>0);
 for(const [k,step] of [['day',24*H],['h4',4*H],['h1',H]]){
  const f=r.frames[k];assert.ok(sign(f.structure)&&f.closedAt+500<=r.at&&r.at-f.closedAt<step+500);
  assert.ok(f.transitionAt==null||f.transitionAt<=r.at);
 }
}
const summary={};
for(const h of [4,12,24,48]){
 for(const group of ['ALL','DEVELOPMENT','VALIDATION','2025-09-15']){
  const samples=data.filter(r=>group==='ALL'||r.group===group||r.window===group).flatMap(r=>{
   const e=idx.get(r.symbol+':'+(r.at+h*H));return e&&e.window===r.window?[{r,actual:Math.sign(e.price-r.price)}]:[];
  });
  const result={n:samples.length,flat:samples.filter(x=>x.actual===0).length,agreement:Object.fromEntries(frames.map(k=>[k,samples.filter(x=>x.actual===sign(x.r.frames[k].structure)).length]))};
  const both=samples.filter(x=>x.r.frames.h4.relation==='AGAINST'&&x.r.frames.h1.relation==='AGAINST');
  result.bothAgainst={n:both.length,withDaily:both.filter(x=>x.actual===sign(x.r.global)).length,againstDaily:both.filter(x=>x.actual===-sign(x.r.global)).length};
  // Nonoverlapping hourly intervals within each symbol/window. Same start schedule for all frames.
  const independent=samples.filter(x=>Math.floor((x.r.at-Date.parse(x.r.window+'T00:00:00Z'))/H)%h===0);
  result.nonoverlap={n:independent.length,flat:independent.filter(x=>x.actual===0).length,agreement:Object.fromEntries(frames.map(k=>[k,independent.filter(x=>x.actual===sign(x.r.frames[k].structure)).length]))};
  summary[h+'h_'+group]=result;
 }
}
fs.writeFileSync('direction-baseline.json',JSON.stringify({summary},null,2));
console.log('DIRECTION_BASELINE '+JSON.stringify(summary));
