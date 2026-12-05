import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyArchive,validateArchive,appendEvents,mergeBackup} from '../src/journal/trade-archive.mjs';
const now=300000000;
const a={id:'a',type:'OPEN_FILL',confirmed:true,mode:'SPOT',accountId:'s',symbol:'BTC-USDT',side:'LONG',quantity:1,price:50,fee:.1,currency:'USDT',at:1000};
const b={id:'b',type:'CLOSE_FILL',confirmed:true,mode:'SPOT',accountId:'s',symbol:'BTC-USDT',openId:'a',quantity:.4,price:55,fee:.04,funding:0,currency:'USDT',at:2000};
test('append-only and duplicate-safe',()=>{let e=emptyArchive(),p=appendEvents(e,[a,b],now);assert.equal(e.events.length,0);assert.equal(p.events.length,2);assert.deepEqual(appendEvents(p,[a,b],now),p);assert.throws(()=>appendEvents(p,[{...a,price:51}],now),/ID_CONFLICT/);assert.throws(()=>appendEvents(p,[{...b,id:'c',quantity:2}],now),/OVER_CLOSE/);assert.equal(p.events.length,2)});
test('prefix backup restore, never overwrite divergent history',()=>{let e=emptyArchive(),p=appendEvents(e,[a],now),q=appendEvents(p,[b],now);assert.deepEqual(mergeBackup(p,q,now),q);assert.deepEqual(mergeBackup(q,p,now),q);assert.throws(()=>mergeBackup(q,appendEvents(e,[{...a,price:51}],now),now),/DIVERGENT/);assert.throws(()=>validateArchive({format:'crypto-analyst-journal',version:1,events:[]},now),/SCHEMA/)});
test('unknown data and unconfirmed fills rejected',()=>{for(const r of [{...a,apiKey:'secret'},{...a,confirmed:false},{...a,at:now+1},{...a,quantity:NaN}])assert.throws(()=>appendEvents(emptyArchive(),[r],now));assert.throws(()=>validateArchive({...emptyArchive(),extra:true},now));assert.throws(()=>appendEvents(emptyArchive(),[b],now));});
