import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createCycleInterpreter,attachCycle} from './interpreter.mjs';
const [upper,results,symbol,period]=process.argv.slice(2);
const u=JSON.parse(fs.readFileSync(path.join(upper,'unified-OKX-'+symbol+'.json')));assert.equal(u.summary.blocked,0);assert.equal(u.unified.length,672);
const m=createCycleInterpreter(),contexts=new Map();
for(const row of u.unified){const v=m.observe({context:row.context,price:row.price});assert.equal(v.status,'VALID',JSON.stringify(v));assert.ok(!contexts.has(v.at));contexts.set(v.at,v);}
const cases=JSON.parse(fs.readFileSync('spot-cases-'+period+'-'+symbol+'.json'));
const signals=new Map();
for(const week of fs.readdirSync(results).sort()){
 const f=path.join(results,week,'reaction-report-'+symbol+'.json');if(!fs.existsSync(f))continue;
 for(const c of JSON.parse(fs.readFileSync(f)).outcomes){const key=JSON.stringify([c.at,c.route]);assert.ok(!signals.has(key));signals.set(key,c);}
}
const rows=cases.filter(x=>x.status==='TRADE'&&!x.strict).map(x=>{
 const c=signals.get(JSON.stringify([x.at,x.route]));assert.ok(c&&c.side==='LONG');assert.equal(x.target,c.target);assert.equal(x.entryAt,c.fill);
 const v=attachCycle(contexts.get(c.parentSourceAt),c);assert.equal(v.status,'VALID');assert.equal(v.features.phase,c.parentPhase);
 return {...x,cycle:v.features};
});
assert.equal(rows.length,cases.filter(x=>x.status==='TRADE'&&!x.strict).length);
fs.writeFileSync('cycle-cases-'+period+'-'+symbol+'.json',JSON.stringify(rows));
console.log('CYCLE_SHARD '+JSON.stringify({symbol,period,n:rows.length,counts:Object.fromEntries(['phaseOnly','phaseH1','phaseMemory','prior72Against'].map(k=>[k,rows.filter(x=>x.cycle.variants[k]).length]))}));
