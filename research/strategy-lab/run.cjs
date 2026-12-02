'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const P=require('../../tools/stage_f_pilot.cjs'),{scoreTrade,stats}=require('../../tools/stage_f_events.cjs'),{atr,ema,bands,rsi}=require('./lib/indicators.cjs');
const {DIR,STEP,END,EVAL,WARM,LAG,hash,write,bytes,read,load,aggregate,segments}=P,HOUR=STEP['1h'],BAR=STEP['4h'],H=192;
const catalog=require('./catalog.json').filter(x=>x.status==='IMPLEMENTED_UNVALIDATED');
const strategies=catalog.map(s=>({...s,signal:require('./strategies/'+s.folder+'/signal.cjs')}));
const validSignal=d=>[-1,0,1].includes(d);
function selftest(){
 assert.equal(strategies.length,7);
 const a=Array.from({length:400},(_,i)=>({open:100,high:101,low:99,close:100,volume_base:1,volume_quote:100,open_time_ms:i*BAR,close_time_ms:(i+1)*BAR}));
 assert.equal(ema(a,20),100);assert.equal(rsi(a),50);assert.equal(atr(a),2);assert.equal(bands(a).width,0);
 for(const s of strategies){const f=structuredClone(a),before=structuredClone(f);assert.equal(s.signal(f),0,s.id+' flat');assert.deepEqual(f,before,s.id+' mutation');}
 const up=structuredClone(a);up.at(-1).close=105;up.at(-1).high=106;
 for(const id of ['S01','S02','S03','S05'])assert.equal(strategies.find(s=>s.id===id).signal(up),1,id);
 const down=structuredClone(a);down.at(-1).close=95;down.at(-1).low=94;
 for(const id of ['S01','S02','S03','S05'])assert.equal(strategies.find(s=>s.id===id).signal(down),-1,id);
 console.log('PASS seven isolated signal modules, flat/long/short fixtures and indicator arithmetic');
}
function predict(){
 const m=read('manifest.json'),p={protocol:'strategy-lab-baseline-v1',manifest_sha256:hash(bytes('manifest.json')),series:[]};
 for(const symbol of m.symbols){
  const hourly=load(m,symbol),idx=new Map(hourly.map((c,i)=>[c.open_time_ms,i])),runs=segments(aggregate(hourly,'4h'),BAR);
  const rec=Object.fromEntries(strategies.map(s=>[s.id,{id:s.id,raw:0,overlap:0,gap_or_end:0,invalid_atr:0,records:[]}]));
  const occupied=Object.fromEntries(strategies.map(s=>[s.id,-Infinity]));
  for(const a of runs)for(let i=WARM-1;i<a.length;i++){
   const t=a[i].close_time_ms;if(t<EVAL)continue;
   const w=a.slice(i-WARM+1,i+1),asOf=t+LAG,entryTime=Math.ceil(asOf/HOUR)*HOUR,expiry=entryTime+H*HOUR,j=idx.get(entryTime);
   assert.ok(w.every(c=>c.close_time_ms<=t));const risk=atr(w);
   for(const s of strategies){
    const d=s.signal(w);assert.ok(validSignal(d),s.id+' invalid signal');if(!d)continue;
    const r=rec[s.id];r.raw++;
    if(entryTime<occupied[s.id]){r.overlap++;continue}
    if(expiry>END||j===undefined||hourly[j+H-1]?.close_time_ms!==expiry){r.gap_or_end++;continue}
    if(!(risk>0)){r.invalid_atr++;continue}
    occupied[s.id]=expiry;r.records.push({t,asOf,entryTime,expiry,dir:d,atr:risk});
   }
  }
  p.series.push({symbol,strategies:Object.values(rec)});console.log(JSON.stringify({symbol,counts:Object.values(rec).map(x=>({id:x.id,n:x.records.length,raw:x.raw}))}));
 }
 write('lab-predictions.json',p);fs.writeFileSync(path.join(DIR,'lab-predictions.sha256'),hash(bytes('lab-predictions.json'))+'\n');
}
function evaluate(){
 assert.equal(hash(bytes('lab-predictions.json')),bytes('lab-predictions.sha256').toString().trim());
 const p=read('lab-predictions.json'),m=read('manifest.json');assert.equal(p.manifest_sha256,hash(bytes('manifest.json')));
 const out=Object.fromEntries(strategies.map(s=>[s.id,{protocol:p.protocol,id:s.id,manifest_sha256:p.manifest_sha256,predictions_sha256:hash(bytes('lab-predictions.json')),shard:m.shard,series:[]}]));
 for(const s of p.series){const a=load(m,s.symbol),idx=new Map(a.map((c,i)=>[c.open_time_ms,i]));
  for(const v of s.strategies){let last=-Infinity;const trades=v.records.map(r=>{assert.ok(r.entryTime>r.asOf&&r.asOf===r.t+LAG&&r.expiry===r.entryTime+H*HOUR&&r.entryTime>=last);last=r.expiry;const i=idx.get(r.entryTime);assert.ok(Number.isInteger(i)&&a[i+H-1]?.close_time_ms===r.expiry);return {...r,...scoreTrade(a,i,r.dir,r.atr)}});
   out[v.id].series.push({symbol:s.symbol,raw:v.raw,overlap:v.overlap,gap_or_end:v.gap_or_end,invalid_atr:v.invalid_atr,summary:stats(trades),trades});
  }
 }
 for(const s of strategies){const dest=path.join(DIR,'reports',s.folder);fs.mkdirSync(dest,{recursive:true});fs.writeFileSync(path.join(dest,'report.json'),JSON.stringify(out[s.id])+'\n');}
}
function verifySource(){const original=fs.readFileSync('stage_f_lab_baseline/manifest.json');assert.equal(hash(original),hash(bytes('manifest.json')),'source manifest parity');console.log('PASS frozen F archive manifest')}
const cmd=process.argv[2];if(cmd==='selftest')selftest();else if(cmd==='predict')predict();else if(cmd==='evaluate')evaluate();else if(cmd==='verify-source')verifySource();else throw Error('selftest|verify-source|predict|evaluate');
