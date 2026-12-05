import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createPhaseTrajectory} from './trajectory.mjs';
const [upper,symbol,period]=process.argv.slice(2);
const u=JSON.parse(fs.readFileSync(path.join(upper,'unified-OKX-'+symbol+'.json')));assert.equal(u.summary.blocked,0);assert.equal(u.unified.length,672);
const t=createPhaseTrajectory(),map=new Map();let previous=null;
for(const row of u.unified){const v=t.observe({context:row.context,price:row.price});assert.ok(previous===null||v.at-previous===3600000);previous=v.at;assert.ok(!map.has(v.at));map.set(v.at,v);}
const cases=JSON.parse(fs.readFileSync('cycle-cases-'+period+'-'+symbol+'.json'));
const out=cases.map(x=>{const c=x.cycle,v=map.get(c.at);assert.ok(v&&v.scope===c.scope&&v.global===c.global&&v.phase===c.phase&&v.at<=x.at&&x.at-v.at<3600000);assert.equal(v.ageHours,c.phaseAgeHours);assert.equal(v.leftCensored,c.phaseAgeCensored);return {...x,trajectory:v,contextFeatures:v.flags,decision_authority:'NONE'};});
fs.writeFileSync('context-cases-'+period+'-'+symbol+'.json',JSON.stringify(out));console.log('PHASE_TRAJECTORY_SHARD '+JSON.stringify({symbol,period,n:out.length,known:out.filter(x=>x.contextFeatures.known).length,lateBelow:out.filter(x=>x.contextFeatures.known&&x.contextFeatures.late&&x.contextFeatures.below).length}));
