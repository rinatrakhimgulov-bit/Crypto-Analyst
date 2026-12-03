import { eventV1, scopeKey, cutoffV1 } from './contracts.mjs';
// In-memory append-only ledger, atomic batches. A stream is one explicitly scoped replay.
// No persistence or trading authority. Separate streams require a future causal join.
export function createEventMemory(scope){
 const key=scopeKey(scope);
 let cutoff=0, records=new Map();
 function append(batch,asOf){
  cutoffV1(asOf);
  if(asOf<cutoff)throw new Error('cutoff regression');
  if(!Array.isArray(batch))throw new TypeError('batch');
  const staged=new Map();let duplicates=0;
  for(const raw of batch){
   const e=eventV1(raw);
   if(scopeKey(e.scope)!==key)throw new Error('scope mismatch');
   if(e.availableAt>asOf)throw new Error('future event');
   const prior=staged.get(e.eventId)||records.get(e.eventId);
   if(prior){
    if(JSON.stringify(prior)!==JSON.stringify(e))throw new Error('conflicting event identity');
    duplicates++;continue;
   }
   // Strictly ordered observation: late unseen records cannot change a past view.
   if(e.availableAt<=cutoff)throw new Error('late unseen event');
   staged.set(e.eventId,e);
  }
  for(const e of staged.values())for(const id of e.parentIds){
   const p=staged.get(id)||records.get(id);
   if(!p||p.availableAt>=e.availableAt)throw new Error('missing or non-prior parent');
  }
  for(const [id,e] of staged)records.set(id,e);
  cutoff=asOf;
  return Object.freeze({inserted:staged.size,duplicates,size:records.size,asOf:cutoff});
 }
 function view(asOf=cutoff){
  if(!Number.isSafeInteger(asOf)||asOf<0||asOf>cutoff)throw new Error('unobserved cutoff');
  return Object.freeze([...records.values()].filter(e=>e.availableAt<=asOf).sort((a,b)=>a.availableAt-b.availableAt||(a.eventId<b.eventId?-1:a.eventId>b.eventId?1:0)));
 }
 return Object.freeze({append,view,get size(){return records.size},get cutoff(){return cutoff}});
}
