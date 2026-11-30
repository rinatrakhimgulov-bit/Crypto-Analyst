(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.JournalLocalArchive=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function open(factory){
    return new Promise((resolve,reject)=>{
      if(!factory)return reject(Error('IndexedDB недоступна'));
      const request=factory.open('cryptoAnalyst.journalArchive.v1',1);
      request.onupgradeneeded=()=>{request.result.createObjectStore('journal');};
      request.onerror=()=>reject(request.error||Error('Не удалось открыть IndexedDB'));
      request.onblocked=()=>reject(Error('IndexedDB заблокирована другой вкладкой'));
      request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
    });
  }
  function merge(old,incoming,same){
    const base=old||{format:incoming.format,formatVersion:incoming.formatVersion,exportedAt:null,observations:[],followups:[],actualTrades:[]};
    const out={...base,observations:[...base.observations],followups:[...base.followups],actualTrades:[...base.actualTrades]};
    const seen=new Map();
    for(const key of ['observations','followups','actualTrades'])for(const row of out[key])seen.set(row.id,row);
    for(const key of ['observations','followups','actualTrades'])for(const row of incoming[key]){
      if(seen.has(row.id)){if(!same(seen.get(row.id),row))throw Error('Конфликт ID '+row.id+' — архив не изменён');}
      else{out[key].push(row);seen.set(row.id,row);}
    }
    return out;
  }
  function persist(db,incoming,validate,same){
    return new Promise((resolve,reject)=>{
      let tx,merged,reason;
      try{tx=db.transaction('journal','readwrite');}catch(error){reject(error);return;}
      const store=tx.objectStore('journal');
      const fail=error=>{reason=error;try{tx.abort();}catch(_){}};
      tx.onabort=()=>reject(reason||tx.error||Error('Транзакция IndexedDB отменена'));
      tx.onerror=()=>{};
      tx.oncomplete=()=>resolve(merged);
      const read=store.get('archive');
      read.onsuccess=()=>{
        try{
          if(read.result)validate(read.result);
          validate(incoming);
          merged=merge(read.result,incoming,same);
          validate(merged);
          const write=store.put(merged,'archive');
          write.onsuccess=()=>{
            const check=store.get('archive');
            check.onsuccess=()=>{try{if(!same(check.result,merged))throw Error('Проверка IndexedDB не пройдена');}catch(error){fail(error);}};
          };
        }catch(error){fail(error);}
      };
    });
  }
  return Object.freeze({open,merge,persist});
});
