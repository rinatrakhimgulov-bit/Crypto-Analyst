import assert from 'node:assert/strict';import {createZoneMemory} from './memory.mjs';import {compareRetests} from './compare.mjs';
const H=3600000,z={zoneId:'a',role:'SUPPORT',lower:99,upper:101,firstSeenAt:0};
const m=createZoneMemory(H),c=createZoneMemory(H,{retainDetached:false}),events=[],rows=[];
for(const [i,p,l,h,zones] of [[1,104,103,105,[z]],[2,98,97,103,[z]],[3,96,95,97,[]],[4,98,97,100,[]]]){
 const args={at:i*H+1000,bar:{closedAt:i*H,open:p,high:h,low:l,close:p},zones},a=m.observe(args),b=c.observe(args);
 events.push(...a.events.map(e=>({...e,arm:'MEMORY',window:'w'})),...b.events.map(e=>({...e,arm:'NO_MEMORY',window:'w'})));rows.push({episodes:[a.episodes.length,b.episodes.length]});
}
const r=compareRetests(events,rows,H);assert.equal(r.memory,1);assert.equal(r.control,0);assert.equal(r.newBuckets,1);assert.equal(r.geometry.neighborBarOverlap.memoryOnly,1);
console.log('OKX_AB_TESTS 4');
