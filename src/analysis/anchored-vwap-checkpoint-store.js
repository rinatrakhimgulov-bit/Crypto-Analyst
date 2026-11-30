(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./anchored-vwap-session.js'));else if(root)root.AnchoredVwapCheckpointStore=factory(root.AnchoredVwapSession);})(typeof globalThis!=='undefined'?globalThis:this,function createCheckpointStore(S){
 'use strict';
 const VERSION='0.2.0-local-checkpoint',KEY='crypto-analyst:avwap:checkpoint:v1',MAX_CHARS=384*1024,MAX_SCOPES=6;
 const rowFields=['open_time_ms','close_time_ms','open','high','low','close','volume_base','volume_quote','canonical_symbol','timeframe','market_type','closed_state'];
 const scope=(s,tf)=>JSON.stringify([s.provider_metadata?.provider_id,s.provider_metadata?.venue,s.market_type,s.canonical_symbol,tf]);
 const valid=p=>p&&p.schema==='avwap-checkpoint-v1'&&typeof p.key==='string'&&Number.isSafeInteger(p.now);
 const encode=entries=>JSON.stringify({schema:'avwap-checkpoint-cache-v2',entries});
 function create(getStorage){
  const session=S.create();let activeKey=null,lastSaved=null,storageStatus='NOT_ATTEMPTED',restoreReason=null;
  function read(){
   try{
    const store=getStorage();if(!store)return {status:'UNAVAILABLE',entries:[]};
    const raw=store.getItem(KEY);if(raw===null)return {status:'EMPTY',entries:[]};
    if(typeof raw!=='string'||raw.length>MAX_CHARS)return {status:'INVALID_SIZE',entries:[]};
    const p=JSON.parse(raw);
    if(valid(p))return {status:'FOUND',entries:[p],legacy:true};
    if(!p||p.schema!=='avwap-checkpoint-cache-v2'||!Array.isArray(p.entries)||p.entries.length>MAX_SCOPES||p.entries.some(x=>!valid(x))||new Set(p.entries.map(x=>x.key)).size!==p.entries.length)return {status:'INVALID_FORMAT',entries:[]};
    return {status:p.entries.length?'FOUND':'EMPTY',entries:p.entries};
   }catch{return {status:'UNAVAILABLE_OR_CORRUPT',entries:[]};}
  }
  function save(key){
   const p=session.checkpoint();if(!p)return 'NO_CHECKPOINT';
   if(lastSaved===key+':'+p.now&&storageStatus==='SAVED_LOCAL')return storageStatus;
   try{
    p.rows=p.rows.map(c=>Object.fromEntries(rowFields.map(k=>[k,c[k]])));
    if(encode([p]).length>MAX_CHARS)return 'SIZE_LIMIT';
    const store=getStorage();if(!store)return 'UNAVAILABLE';
    const existing=read(),old=existing.entries.find(x=>x.key===key);
    if(old&&old.now>p.now)return 'NEWER_CHECKPOINT_PRESENT';
    let entries=[p,...existing.entries.filter(x=>x.key!==key)].slice(0,MAX_SCOPES);
    let raw=encode(entries);while(raw.length>MAX_CHARS&&entries.length>1){entries.pop();raw=encode(entries);}
    store.setItem(KEY,raw);lastSaved=key+':'+p.now;return 'SAVED_LOCAL';
   }catch{return 'WRITE_FAILED';}
  }
  function invalidate(key){
   try{const store=getStorage(),p=read();if(p.status!=='FOUND'||!p.entries.some(x=>x.key===key))return;
    const entries=p.entries.filter(x=>x.key!==key);
    if(entries.length)store.setItem(KEY,encode(entries));else store.removeItem(KEY);
   }catch{}
  }
  function reset(){session.reset();activeKey=null;lastSaved=null;storageStatus='NOT_ATTEMPTED';restoreReason=null;}
  function update(input){
   const s=input?.snapshot,tf=input?.timeframe;
   if(!s||input.quality_report?.status!=='VALID'){reset();return session.update(input);}
   const key=scope(s,tf);let result;
   if(activeKey!==key){
    reset();activeKey=key;const previous=read(),p=previous.entries.find(x=>x.key===key);storageStatus=previous.status;
    if(p){
     try{result=session.restore(input,p);}catch{session.reset();result={status:'BLOCKED',reason:'CHECKPOINT_EXCEPTION'};}
     if(!['VALID','PARTIAL'].includes(result.status)){restoreReason=result.reason||'CHECKPOINT_REJECTED';session.reset();result=null;}
     else {restoreReason='RESTORED';/* save again to move scope to front and migrate legacy */storageStatus='RESTORED_LOCAL';}
    }else if(previous.status==='FOUND')restoreReason='OTHER_SCOPE';
   }
   if(!result)result=session.update(input);
   if(!['VALID','PARTIAL'].includes(result.status)){
    if(result.reason==='CLOSED_CANDLE_REVISION'){reset();invalidate(key);}
    return result;
   }
   storageStatus=save(key);
   return {...result,checkpoint_storage:storageStatus,checkpoint_restore:restoreReason,limitations:[...(result.limitations||[]),'Local bounded multi-scope checkpoint cache; no authenticated history, no gap backfill, no journal changes']};
  }
  return {update,reset};
 }
 return Object.freeze({VERSION,KEY,MAX_CHARS,MAX_SCOPES,create});
});
