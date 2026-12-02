'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createJournalService}=require('../src/app/journal/journal-service.cjs');
const archive=require('../src/journal/journal-local-archive.mjs').default;
assert.equal(Object.hasOwn(globalThis,'JournalLocalArchive'),false);
const legacyArchive=require('../src/journal/journal-local-archive.js');
const html=fs.readFileSync(path.join(__dirname,'..','CryptoAnalyst_StageA_S6_updated.html'),'utf8');
const i=html.indexOf("    const JOURNAL_STORAGE_KEY ="),j=html.indexOf("    function journalSetStatus",i);
assert.ok(i>=0&&j>i);
const original=html.slice(i,j);
const api='({state:journalState,initialize:journalInitialize,write:journalWriteEnvelope,validate:journalValidateEnvelope,freeze:journalFreezeEnvelope,empty:journalEmptyEnvelope,same:journalSameRecord,id:journalId,storageKey:JOURNAL_STORAGE_KEY})';
const t=1796126400000;
const fixture=id=>({id,recordType:'observation',schemaVersion:1,capturedAtMs:t,capturedAt:new Date(t).toISOString(),market:{symbol:'BTCUSDT',interval:'240'},decision:'WAIT',priceContext:{lastPrice:60000,source:'fixture'},dataQuality:{status:'VALID',reasonCodes:[]},analysisSnapshot:{reasons:[],extra:'preserve me'},candleWindow:[{ts:t-6000,closeTs:t-5000,finality:'closed',open:60000,high:60001,low:59999,close:60000,volume:1,turnover:60000}]});
const envelope=observations=>({format:'crypto-analyst-journal',formatVersion:1,exportedAt:null,observations,followups:[],actualTrades:[]});
function harness(legacy,{raw=JSON.stringify(envelope([fixture('legacy-record')])),initial=null,failOpen=false,failWrite=false}={}){
 const events=[];let stored=initial?structuredClone(initial):null;
 const window={localStorage:{getItem:key=>{events.push(['read',key]);return raw;},setItem(){throw Error('legacy source must not be overwritten');}},indexedDB:{},crypto:{randomUUID:()=> 'fixture-uuid-123'}};
 const JournalLocalArchive={async open(){events.push(['open']);if(failOpen)throw Error('fixture open failure');return {};},async persist(db,incoming,validate,same){events.push(['persist',incoming.observations.map(x=>x.id)]);if(failWrite)throw Error('fixture write failure');if(stored)validate(stored);validate(incoming);const merged=(legacy?legacyArchive:archive).merge(stored,incoming,same);validate(merged);stored=structuredClone(merged);return structuredClone(stored);}};
 const deps={window,JournalLocalArchive,journalUpdateCaptureAvailability:()=>events.push(['availability']),journalRender:()=>events.push(['render']),cloudPushSchedule:()=>events.push(['cloud-scheduled']),Date,Math};
 const service=legacy?vm.runInNewContext(original+'\n'+api,deps):createJournalService(deps);
 return {service,events,stored:()=>structuredClone(stored)};
}
async function exercise(legacy){
 const h=harness(legacy,{initial:envelope([fixture('archived-record')])}),s=h.service;
 assert.equal(s.state.ready,false);assert.equal(s.id(),'fixture-uuid-123');
 await Promise.all([s.initialize(),s.initialize()]);
 assert.equal(s.state.storageMode,'indexeddb');assert.equal(s.state.envelope.observations.length,2);
 assert.equal(h.events.filter(e=>e[0]==='open').length,1);
 assert.ok(Object.isFrozen(s.state.envelope.observations[0].analysisSnapshot));
 assert.equal(s.state.envelope.observations[0].analysisSnapshot.extra,'preserve me');
 const add=envelope([fixture('new-record')]);await s.write(add);await s.write(add);
 assert.equal(s.state.envelope.observations.length,3);
 const conflict=envelope([{...fixture('new-record'),decision:'SHORT'}]);const before=h.stored();
 await assert.rejects(s.write(conflict),/Конфликт ID/);
 assert.deepStrictEqual(h.stored(),before);assert.equal(s.state.saving,false);
 const broken=envelope([fixture('bad-record')]);broken.observations[0].candleWindow[0].high=1;
 assert.throws(()=>s.validate(broken),/некорректная свеча/);
 assert.throws(()=>s.validate({...envelope([]),formatVersion:2}),/версия/);
 assert.throws(()=>s.validate(envelope([fixture('duplicate-record'),fixture('duplicate-record')])),/повторяющимся ID/);
 const missing=envelope([]);missing.followups=[{id:'followup-record',recordType:'followup',schemaVersion:1,observationId:'missing'}];
 assert.throws(()=>s.validate(missing),/ссылка/);
 const frozen=s.freeze(add);assert.ok(Object.isFrozen(frozen.observations[0]));assert.notEqual(frozen,add);
 assert.equal(s.same({b:2,a:1},{a:1,b:2}),true);
 return structuredClone({state:s.state,events:h.events,stored:h.stored()});
}
async function faults(legacy){
 const a=harness(legacy,{failOpen:true});await a.service.initialize();
 assert.equal(a.service.state.readOnly,true);assert.equal(a.service.state.envelope.observations.length,1);
 await assert.rejects(a.service.write(envelope([])),/только для чтения/);
 const b=harness(legacy,{raw:'{bad json'});await b.service.initialize();
 assert.equal(b.service.state.readOnly,true);assert.equal(b.events.some(e=>e[0]==='open'),false);
 const c=harness(legacy,{failWrite:true});await c.service.initialize();assert.equal(c.service.state.readOnly,true);
 return structuredClone([a.service.state,a.events,b.service.state,b.events,c.service.state,c.events]);
}
(async()=>{
 assert.throws(()=>createJournalService(),/dependencies/);
 const one=harness(false),two=harness(false);
 await one.service.initialize();assert.equal(two.service.state.ready,false);
 assert.deepStrictEqual(await exercise(false),await exercise(true));
 assert.deepStrictEqual(await faults(false),await faults(true));
 console.log('PASS isolated journal: schema validation, immutable records, initialization, legacy migration, archive merge/dedup, conflict and storage failure parity; mock storage');
})().catch(err=>{console.error(err);process.exitCode=1;});
