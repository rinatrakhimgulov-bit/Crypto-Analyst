(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./anchored-vwap-session.js'));else if(root)root.AnchoredVwapCheckpointStore=factory(root.AnchoredVwapSession);})(typeof globalThis!=='undefined'?globalThis:this,function createCheckpointStore(S){
 'use strict';
 const VERSION='0.1.0-local-checkpoint',KEY='crypto-analyst:avwap:checkpoint:v1',MAX_CHARS=384*1024;
 const rowFields=['open_time_ms','close_time_ms','open','high','low','close','volume_base','volume_quote','canonical_symbol','timeframe','market_type','closed_state'];
 const scope=(s,tf)=>JSON.stringify([s.provider_metadata?.provider_id,s.provider_metadata?.venue,s.market_type,s.canonical_symbol,tf]);
 function create(getStorage){
  const session=S.create();let activeKey=null,lastSaved=null,storageStatus='NOT_ATTEMPTED',restoreReason=null;
  function read(){
   try{const store=getStorage();if(!store)return {status:'UNAVAILABLE'};
    const raw=store.getItem(KEY);if(raw===null)return {status:'EMPTY'};
    if(typeof raw!=='string'||raw.length>MAX_CHARS)return {status:'INVALID_SIZE'};
    const p=JSON.parse(raw);if(!p||p.schema!=='avwap-checkpoint-v1'||typeof p.key!=='string'||!Number.isSafeInteger(p.now))return {status:'INVALID_FORMAT'};
    return {status:'FOUND',p};
   }catch{return {status:'UNAVAILABLE_OR_CORRUPT'};}
  }
  function save(key){
   const p=session.checkpoint();if(!p)return 'NO_CHECKPOINT';
   if(lastSaved===key+':'+p.now)return storageStatus;
   try{
    p.rows=p.rows.map(c=>Object.fromEntries(rowFields.map(k=>[k,c[k]])));
    const raw=JSON.stringify(p);if(raw.length>MAX_CHARS)return 'SIZE_LIMIT';
    const store=getStorage();if(!store)return 'UNAVAILABLE';
    const existing=read();if(existing.status==='FOUND'&&existing.p.key===key&&existing.p.now>p.now)return 'NEWER_CHECKPOINT_PRESENT';
    store.setItem(KEY,raw);lastSaved=key+':'+p.now;return 'SAVED_LOCAL';
   }catch{return 'WRITE_FAILED';}
  }
  function reset(){session.reset();activeKey=null;lastSaved=null;storageStatus='NOT_ATTEMPTED';restoreReason=null;}
  function update(input){
   const s=input?.snapshot,tf=input?.timeframe;
   if(!s||input.quality_report?.status!=='VALID'){reset();return session.update(input);}
   const key=scope(s,tf);let result;
   if(activeKey!==key){
    reset();activeKey=key;const previous=read();storageStatus=previous.status;
    if(previous.status==='FOUND'&&previous.p.key===key){
     try{result=session.restore(input,previous.p);}catch{session.reset();result={status:'BLOCKED',reason:'CHECKPOINT_EXCEPTION'};}
     if(!['VALID','PARTIAL'].includes(result.status)){restoreReason=result.reason||'CHECKPOINT_REJECTED';session.reset();result=null;}
     else {restoreReason='RESTORED';lastSaved=key+':'+previous.p.now;storageStatus='SAVED_LOCAL';}
    }else if(previous.status==='FOUND')restoreReason='OTHER_SCOPE';
   }
   if(!result)result=session.update(input);
   if(!['VALID','PARTIAL'].includes(result.status)){
    if(result.reason==='CLOSED_CANDLE_REVISION'){reset();try{const p=read();if(p.status==='FOUND'&&p.p.key===key)getStorage().removeItem(KEY);}catch{}}
    return result;
   }
   storageStatus=save(key);
   return {...result,checkpoint_storage:storageStatus,checkpoint_restore:restoreReason,limitations:[...(result.limitations||[]),'Local last-scope checkpoint only; no authenticated history, no gap backfill, no journal changes']};
  }
  return {update,reset};
 }
 return Object.freeze({VERSION,KEY,MAX_CHARS,create});
});
