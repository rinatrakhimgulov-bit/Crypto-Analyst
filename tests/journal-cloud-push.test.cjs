'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const api=require('../src/journal/journal-cloud-push.mjs').default;
assert.equal(Object.hasOwn(globalThis,'JournalCloudPush'),false);
const legacy=require('../src/journal/journal-cloud-push.js');
const html=fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8');
assert.ok(html.includes(fs.readFileSync('src/journal/journal-cloud-push.js','utf8').trim()));
assert.ok(html.includes("cloudPushSchedule();"));
const owner='owner',stored=new Map(),key=(u,id)=>u+':'+id;
let requests=0;const receipts=new Map();const receiptApi={digest:async r=>JSON.stringify(r),get:async(u,i)=>receipts.get(key(u,i)),put:async(u,i,d)=>receipts.set(key(u,i),d)};
function client(){return {from(table){assert.equal(table,'journal_records');return {
 async insert(row){requests++;const k=key(row.user_id,row.record_key);if(stored.has(k))return {error:{code:'23505'}};stored.set(k,structuredClone(row));return {error:null};},
 select(fields,opt){let user,id;const b={eq(k,v){if(k==='user_id')user=v;if(k==='record_key')id=v;return b;},async single(){requests++;return {data:stored.get(key(user,id)),error:null};},then(resolve){return Promise.resolve({count:[...stored.values()].filter(r=>r.user_id===user).length,error:null}).then(resolve);}};return b;}
}}};}
const envelope={observations:[{id:'abcdefgh',recordType:'observation',schemaVersion:1,capturedAtMs:100,a:{b:1,a:2}}],followups:[{id:'ijklmnop',recordType:'followup',schemaVersion:1,recordedAtMs:200}],actualTrades:[]};
async function exercise(api){
stored.clear();receipts.clear();requests=0;
const guard=async()=>{};
let r=await api.push(client(),envelope,owner,guard);
assert.equal(r.inserted,2);assert.equal(r.cloudCount,2);
r=await api.push(client(),envelope,owner,guard);assert.equal(r.inserted,0);assert.equal(r.confirmed,2);assert.equal(stored.size,2);
const conflict=structuredClone(envelope);conflict.observations[0].a.b=9;
await assert.rejects(api.push(client(),conflict,owner,guard),/Конфликт/);
assert.equal(stored.get(key(owner,'abcdefgh')).payload.a.b,1);
await assert.rejects(api.push(client(),envelope,'other',async()=>{throw Error('session changed');}),/session changed/);
assert.equal(stored.size,2);
await api.push(client(),envelope,owner,guard,()=>{},receiptApi);
const before=requests;
await api.push(client(),envelope,owner,guard,()=>{},receiptApi);
assert.equal(requests,before,'confirmed payload must not be sent or read again');
await assert.rejects(api.push(client(),conflict,owner,guard,()=>{},receiptApi),/Конфликт/);
assert.throws(()=>api.records({...envelope,followups:[envelope.observations[0]]},owner));
console.log('Cloud push: parity, mapping, read-back, idempotency, conflict, session guard PASS (mock database)');
return {stored:[...stored],receipts:[...receipts],requests};
}
(async()=>{assert.deepEqual(await exercise(api),await exercise(legacy));})().catch(e=>{console.error(e);process.exitCode=1;});
