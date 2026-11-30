(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.JournalCloudPush=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function canonical(x){
    if(Array.isArray(x))return x.map(canonical);
    if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
    return x;
  }
  function same(a,b){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
  function records(envelope,owner){
    const rows=[],ids=new Set();
    for(const [key,type,time] of [['observations','observation','capturedAtMs'],['followups','followup','recordedAtMs'],['actualTrades','actual_trade','recordedAtMs']]){
      if(!Array.isArray(envelope[key]))throw Error('Invalid journal array');
      for(const r of envelope[key]){
        if(!r||typeof r.id!=='string'||r.id.length<8||r.id.length>200||ids.has(r.id)||r.recordType!==type||
          !Number.isSafeInteger(r[time])||r[time]<0||!Number.isSafeInteger(r.schemaVersion)||r.schemaVersion<1||r.schemaVersion>32767)throw Error('Invalid record mapping');
        ids.add(r.id);rows.push({user_id:owner,record_key:r.id,record_type:type,recorded_at_ms:r[time],schema_version:r.schemaVersion,payload:r});
      }
    }
    return rows;
  }
  async function push(client,envelope,owner,guard,progress=()=>{},receipts=null){
    if(!owner||typeof guard!=='function')throw Error('Owner authorization required');
    const rows=records(envelope,owner);
    let confirmed=0,inserted=0;
    for(const row of rows){
      await guard();
      const fingerprint=receipts?await receipts.digest(row):null;
      if(receipts&&await receipts.get(owner,row.record_key)===fingerprint){
        confirmed++;progress(confirmed,rows.length);continue;
      }
      const result=await client.from('journal_records').insert(row);
      if(result.error&&result.error.code!=='23505')throw Error('INSERT: '+result.error.message);
      await guard();
      const read=await client.from('journal_records').select('user_id,record_key,record_type,recorded_at_ms,schema_version,payload')
        .eq('user_id',owner).eq('record_key',row.record_key).single();
      if(read.error)throw Error('READBACK: '+read.error.message);
      const actual=read.data;
      if(!actual||actual.user_id!==owner||actual.record_key!==row.record_key||
        actual.record_type!==row.record_type||Number(actual.recorded_at_ms)!==row.recorded_at_ms||
        actual.schema_version!==row.schema_version||!same(actual.payload,row.payload))throw Error('Конфликт или несовпадение ID '+row.record_key);
      if(receipts){await guard();await receipts.put(owner,row.record_key,fingerprint);}
      if(!result.error)inserted++;
      confirmed++;progress(confirmed,rows.length);
    }
    await guard();
    const countResult=await client.from('journal_records').select('id',{count:'exact',head:true}).eq('user_id',owner);
    if(countResult.error||!Number.isSafeInteger(countResult.count)||countResult.count<confirmed)throw Error('Cloud count not verified');
    return {confirmed,inserted,total:rows.length,cloudCount:countResult.count};
  }
  return Object.freeze({records,push,same});
});
