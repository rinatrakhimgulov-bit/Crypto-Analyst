// Independent trading archive. No credentials, market snapshots or order authority.
import {projectTradeLedger} from './trade-ledger.mjs';
export const FORMAT='crypto-analyst-trade-journal';
export const DB_NAME='cryptoAnalyst.tradeJournal.v1';
const STORE='fills',KEY='archive',MAX=100000;
const fields=['id','type','confirmed','mode','accountId','symbol','quantity','price','fee','currency','at'];
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function emptyArchive(){return {format:FORMAT,version:1,events:[]};}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function normalize(e){
 if(!e||typeof e!=='object'||Array.isArray(e))throw Error('EVENT_SCHEMA');
 const keys=e.type==='OPEN_FILL'?[...fields,'side','observationId']:e.type==='CLOSE_FILL'?[...fields,'openId','funding']:null;
 if(!keys||Object.keys(e).some(k=>!keys.includes(k)))throw Error('EVENT_SCHEMA');
 const out={};
 for(const k of keys){
  if(k==='observationId'){out[k]=e[k]??null;continue;}
  if(!own(e,k)||e[k]===undefined)throw Error('EVENT_SCHEMA');
  out[k]=e[k];
 }
 return out;
}
export function validateArchive(a,now){
 if(!a||a.format!==FORMAT||a.version!==1||!Array.isArray(a.events)||a.events.length>MAX||Object.keys(a).some(k=>!['format','version','events'].includes(k)))throw Error('ARCHIVE_SCHEMA');
 const events=a.events.map(normalize);
 const p=projectTradeLedger(events,now);
 if(p.status!=='VALID')throw Error('LEDGER_'+p.reason);
 return {format:FORMAT,version:1,events};
}
// Exact replay is idempotent. Imports may extend a known history but cannot fork it.
// No sorting or silent conflict resolution: the ledger's execution order matters.
export function appendEvents(current,incoming,now){
 const a=validateArchive(current,now);
 if(!Array.isArray(incoming)||incoming.length>MAX)throw Error('EVENT_BATCH');
 const index=new Map(a.events.map(e=>[e.id,e]));
 for(const raw of incoming){
  const e=normalize(raw);
  if(index.has(e.id)){if(!same(index.get(e.id),e))throw Error('ID_CONFLICT');continue;}
  a.events.push(e);index.set(e.id,e);
 }
 return validateArchive(a,now);
}
export function mergeBackup(current,backup,now){
 const a=validateArchive(current,now),b=validateArchive(backup,now);
 for(let i=0;i<Math.min(a.events.length,b.events.length);i++)if(!same(a.events[i],b.events[i]))throw Error('DIVERGENT_BACKUP');
 return a.events.length>=b.events.length?a:b;
}
export function openTradeArchive(factory){
 return new Promise((resolve,reject)=>{
  if(!factory)return reject(Error('INDEXEDDB_UNAVAILABLE'));
  let req,blocked=false;
  try{req=factory.open(DB_NAME,1);}catch(e){reject(e);return;}
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
  req.onerror=()=>reject(req.error||Error('OPEN_FAILED'));
  req.onblocked=()=>{blocked=true;reject(Error('OPEN_BLOCKED'));};
  req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();resolve(db);};
 });
}
export function readTradeArchive(db,now){
 return new Promise((resolve,reject)=>{
  let tx,result,reason;
  try{tx=db.transaction(STORE,'readonly');}catch(e){reject(e);return;}
  tx.onabort=()=>reject(reason||tx.error||Error('READ_ABORT'));
  tx.oncomplete=()=>resolve(result);
  const req=tx.objectStore(STORE).get(KEY);
  req.onsuccess=()=>{try{result=validateArchive(req.result===undefined?emptyArchive():req.result,now);}catch(e){reason=e;tx.abort();}};
 });
}
function mutate(db,now,transform){
 return new Promise((resolve,reject)=>{
  let tx,result,reason;
  try{tx=db.transaction(STORE,'readwrite');}catch(e){reject(e);return;}
  const store=tx.objectStore(STORE);
  const abort=e=>{reason=e;try{tx.abort();}catch{}};
  tx.onabort=()=>reject(reason||tx.error||Error('WRITE_ABORT'));
  tx.oncomplete=()=>resolve(result);
  const read=store.get(KEY);
  read.onsuccess=()=>{
   try{
    const before=validateArchive(read.result===undefined?emptyArchive():read.result,now);
    result=transform(before);
    const put=store.put(result,KEY);
    put.onsuccess=()=>{const check=store.get(KEY);check.onsuccess=()=>{try{if(!same(validateArchive(check.result,now),result))throw Error('READBACK_MISMATCH');}catch(e){abort(e);}};};
   }catch(e){abort(e);}
  };
 });
}
export function saveTradeEvents(db,events,now){
 // Snapshot caller-owned input before asynchronous read.
 let batch;try{batch=events.map(normalize);}catch(e){return Promise.reject(e);}
 return mutate(db,now,a=>appendEvents(a,batch,now));
}
export function restoreTradeBackup(db,backup,now){
 let copy;try{copy=validateArchive(backup,now);}catch(e){return Promise.reject(e);}
 return mutate(db,now,a=>mergeBackup(a,copy,now));
}
