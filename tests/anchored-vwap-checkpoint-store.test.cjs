'use strict';
const A=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../src/analysis/anchored-vwap-checkpoint-store.js'),'utf8');const start=src.indexOf('function createCheckpointStore(S)');const factory=new Function('return ('+src.slice(start,src.lastIndexOf('});')+1)+');')();
const stub={create:function(){let p=null;return {reset(){p=null},checkpoint(){return p?JSON.parse(JSON.stringify(p)):null},restore(i,v){if(v.throwRestore)throw Error('bad');if(v.now>i.snapshot.now)return {status:'BLOCKED',reason:'GAP'};p=v;return {status:'VALID',limitations:[]}},update(i){if(i.revision){p=null;return {status:'BLOCKED',reason:'CLOSED_CANDLE_REVISION'}};p={schema:'avwap-checkpoint-v1',key:JSON.stringify(['bybit','bybit','linear_perpetual',i.snapshot.canonical_symbol,i.timeframe]),now:i.snapshot.now,rows:[{open_time_ms:1,open:100,source_reference:{host:'test'}}]};return {status:'VALID',limitations:[]}}}}};
function testAll(F,S,A){
 let n=0;const t=fn=>{fn();n++};const store=()=>{let m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}};
 const first=s=>{const p=JSON.parse(s.getItem(F.KEY));return p.entries?p.entries[0]:p;};
 const input=(symbol='BTC/USDT',now=1)=>({snapshot:{canonical_symbol:symbol,market_type:'linear_perpetual',provider_metadata:{provider_id:'bybit',venue:'bybit'},now},timeframe:'1h',quality_report:{status:'VALID'}});
 t(()=>{const s=store(),x=F.create(()=>s);A.equal(x.update(input()).checkpoint_storage,'SAVED_LOCAL');A.equal(s.m.size,1);const y=F.create(()=>s);A.equal(y.update(input()).checkpoint_restore,'RESTORED');});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());x.reset();A.equal(x.update(input('ETH/USDT')).checkpoint_restore,'OTHER_SCOPE');A.equal(x.update(input()).checkpoint_restore,'RESTORED');A.equal(JSON.parse(s.getItem(F.KEY)).entries.length,2);});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());const p=first(s);p.now=9;s.setItem(F.KEY,JSON.stringify(p));const y=F.create(()=>s);A.equal(y.update(input()).checkpoint_restore,'GAP');A.equal(first(s).now,9);});
 t(()=>{const s=store();s.setItem(F.KEY,'{bad');A.equal(F.create(()=>s).update(input()).checkpoint_storage,'SAVED_LOCAL');});
 t(()=>{const s=store();s.setItem('journal','sentinel');s.setItem=()=>{throw Error('quota')};const v=F.create(()=>s).update(input());A.equal(v.status,'VALID');A.equal(v.checkpoint_storage,'WRITE_FAILED');A.equal(s.getItem('journal'),'sentinel');});
 t(()=>{const v=F.create(()=>{throw Error('disabled')}).update(input());A.equal(v.status,'VALID');A.equal(v.checkpoint_storage,'WRITE_FAILED');});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());let calls=0;const old=s.setItem;s.setItem=(...args)=>{calls++;old(...args)};x.update(input());A.equal(calls,0);});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());x.reset();const p=first(s);p.throwRestore=true;s.setItem(F.KEY,JSON.stringify(p));A.equal(x.update(input()).checkpoint_restore,'CHECKPOINT_EXCEPTION');});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());const p=first(s);p.rows=[{open_time_ms:1,source_reference:{huge:'x'.repeat(F.MAX_CHARS)}}];s.setItem(F.KEY,JSON.stringify(p));A.equal(F.create(()=>s).update(input()).status,'VALID');});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());const v=x.update({...input(),revision:true});A.equal(v.reason,'CLOSED_CANDLE_REVISION');A.equal(s.getItem(F.KEY),null);});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());x.update(input('ETH/USDT'));x.update({...input('ETH/USDT'),revision:true});A.equal(JSON.parse(s.getItem(F.KEY)).entries.length,1);A.equal(x.update(input()).checkpoint_restore,'RESTORED');});
 t(()=>{const s=store(),x=F.create(()=>s);for(let i=0;i<8;i++)x.update(input('COIN'+i+'/USDT'));A.equal(JSON.parse(s.getItem(F.KEY)).entries.length,F.MAX_SCOPES);A.equal(x.update(input('COIN0/USDT')).checkpoint_restore,'OTHER_SCOPE');});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());const legacy=first(s);s.setItem(F.KEY,JSON.stringify(legacy));A.equal(F.create(()=>s).update(input()).checkpoint_restore,'RESTORED');A.equal(JSON.parse(s.getItem(F.KEY)).schema,'avwap-checkpoint-cache-v2');});
 t(()=>{const s=store(),x=F.create(()=>s);x.update(input());const p=first(s);p.pad='x'.repeat(F.MAX_CHARS-1000);s.setItem(F.KEY,JSON.stringify(p));x.update(input('ETH/USDT'));A.ok(s.getItem(F.KEY).length<=F.MAX_CHARS);A.equal(first(s).key.includes('ETH/USDT'),true);});
 return n;
}
const legacyCount=testAll(factory(stub),stub,A),esmCount=testAll(require('../src/analysis/anchored-vwap-checkpoint-store.mjs').createCheckpointStore(stub),stub,A);
A.equal(esmCount,legacyCount);
console.log(esmCount+' anchored-vwap-checkpoint-store checks PASS in both implementations');
