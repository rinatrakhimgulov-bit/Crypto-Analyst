import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {describe} from '../b7-zone-audit/geometry.mjs';
import {features} from './rules.mjs';
const [upper,results,symbol,period]=process.argv.slice(2);const read=f=>JSON.parse(fs.readFileSync(f));
const u=read(path.join(upper,'zones-upper-'+symbol+'.json')),v=read(path.join(upper,'avwap-upper-'+symbol+'.json'));assert.equal(u.length,672);assert.equal(v.length,672);
const um=new Map(u.map(x=>[x.at,x])),vm=new Map(v.map(x=>[x.at,x]));assert.equal(um.size,672);assert.equal(vm.size,672);
const signals=new Map(),locals=new Map();
for(const week of fs.readdirSync(results).sort()){
 const dir=path.join(results,week);if(!fs.existsSync(path.join(dir,'zones-lower-'+symbol+'.json')))continue;
 const l=read(path.join(dir,'zones-lower-'+symbol+'.json'));assert.equal(l.length,2016);
 for(const x of l){assert.ok(!locals.has(x.at));locals.set(x.at,x);}
 for(const c of read(path.join(dir,'reaction-report-'+symbol+'.json')).outcomes){const k=JSON.stringify([c.at,c.route]);assert.ok(!signals.has(k));signals.set(k,c);}
}
assert.equal(locals.size,8064);
const cases=read('cycle-cases-'+period+'-'+symbol+'.json');
const out=cases.map(x=>{
 const c=signals.get(JSON.stringify([x.at,x.route])),l=locals.get(x.at);assert.ok(c&&l&&c.side==='LONG');
 const p=um.get(c.parentSourceAt),a=vm.get(c.parentSourceAt);assert.ok(p&&a);assert.equal(l.parentSourceAt,p.at);assert.equal(p.at,a.at);assert.equal(p.at,x.cycle.at);assert.ok(p.at<=x.at&&x.at-p.at<3600000);
 assert.equal(p.scope,c.scope);assert.equal(a.scope,c.scope);assert.equal(l.scope,c.scope);assert.equal(a.phase,x.cycle.phase);assert.equal(a.global,x.cycle.global);assert.equal(x.target,c.target);assert.equal(x.entryAt,c.fill);
 const t=l.price+2*(l.price-c.stop);const z=p.frames.h4;assert.ok(z.closedAt+500<=x.at&&z.closedAt===x.cycle.h4.closedAt);assert.ok(z.zones.every(q=>q.visibleAt<=p.at));
 const geom=t>l.price?describe(z.zones,l.price,t,'LONG'):null;
 const vw=a.frames.h4.result;assert.equal(a.frames.h4.closedAt,z.closedAt);assert.ok(vw.status==='VALID'||vw.status==='BLOCKED');
 if(vw.status==='VALID'){assert.equal(vw.analysis_as_of_ms,a.at);assert.ok(vw.anchors.every(q=>q.visible_at_ms===a.at&&q.anchor_known_at_ms<=a.at&&q.reasons.every(r=>r.known_at_ms<=a.at)));}
 return {...x,signalPrice:l.price,provisionalTP:t>l.price?t:null,contextFeatures:features(x.cycle,geom,vw),decision_authority:'NONE'};
});
fs.writeFileSync('context-cases-'+period+'-'+symbol+'.json',JSON.stringify(out));console.log('CONTEXT_SHARD '+JSON.stringify({symbol,period,n:out.length,missingGeometry:out.filter(x=>x.contextFeatures.zone===null).length,missingVwap:out.filter(x=>x.contextFeatures.vwapHigh===null||x.contextFeatures.vwapLow===null).length}));
