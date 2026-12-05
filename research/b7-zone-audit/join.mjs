import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {describe} from './geometry.mjs';
const [upper,results,reference,symbol,period]=process.argv.slice(2);
const read=f=>JSON.parse(fs.readFileSync(f));
const u=read(path.join(upper,'zones-upper-'+symbol+'.json'));assert.equal(u.length,672);
const um=new Map(u.map(x=>[x.at,x]));assert.equal(um.size,672);
const local=new Map(),signals=new Map();
for(const week of fs.readdirSync(results).sort()){
 const dir=path.join(results,week);if(!fs.existsSync(path.join(dir,'zones-lower-'+symbol+'.json')))continue;
 const l=read(path.join(dir,'zones-lower-'+symbol+'.json'));assert.equal(l.length,2016);
 for(const x of l){assert.ok(!local.has(x.at));local.set(x.at,x);}
 const name='reaction-report-'+symbol+'.json',cur=read(path.join(dir,name)),old=read(path.join(reference,'results',week,name));
 assert.deepEqual(cur,old,'FROZEN_REPLAY_CHANGED');
 for(const s of cur.outcomes){const k=JSON.stringify([s.at,s.route]);assert.ok(!signals.has(k));signals.set(k,s);}
}
assert.equal(local.size,8064);
const cases=read(path.join(reference,'cycle-cases-'+period+'-'+symbol+'.json'));
const rows=cases.map(x=>{
 const c=signals.get(JSON.stringify([x.at,x.route]));assert.ok(c&&c.side==='LONG');assert.equal(x.target,c.target);assert.equal(x.entryAt,c.fill);
 const l=local.get(c.at),p=um.get(c.parentSourceAt);assert.ok(l&&p);assert.equal(l.scope,c.scope);assert.equal(p.scope,c.scope);assert.equal(l.parentSourceAt,p.at);assert.ok(p.at<=l.at&&l.at-p.at<3600000);
 const price=l.price,target=price+2*(price-c.stop),frames={...p.frames,...l.frames};const features={};
 for(const [tf,f] of Object.entries(frames)){
  assert.ok(f.closedAt+500<=c.at);
  for(const z of f.zones)assert.ok(z.visibleAt<=c.at);
  features[tf]={signal:target>price?describe(f.zones,price,target,c.side):null,fill:describe(f.zones,x.entry,x.target,c.side)};
 }
 return {...x,signalPrice:price,signalTarget:target>price?target:null,zoneFeatures:features};
});
fs.writeFileSync('zone-cases-'+period+'-'+symbol+'.json',JSON.stringify(rows));console.log('ZONE_SHARD '+JSON.stringify({symbol,period,n:rows.length,signalGeometryMissing:rows.filter(x=>x.signalTarget===null).length,upper:u.length,lower:local.size}));
