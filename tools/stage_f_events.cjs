'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('./stage_f_pilot.cjs');
const {DIR,STEP,END,EVAL,WARM,LAG,hash,write,bytes,read,load,aggregate,segments,input}=P;
const TF='4h',HOUR=STEP['1h'],BAR=STEP[TF],H=48*4;
const COST_BPS=[0,16,32];
const TYPES=['BOS_RETEST','ZONE_REACTION'];
function atr14(window){
 const a=window.slice(-15);assert.equal(a.length,15);
 return a.slice(1).reduce((s,c,i)=>s+Math.max(c.high-c.low,Math.abs(c.high-a[i].close),Math.abs(c.low-a[i].close)),0)/14;
}
function reaction(prior,c){
 if(!prior)return [];
 const s=prior.nearest_support,r=prior.nearest_resistance;
 const touches=z=>z&&Number.isFinite(z.lower_bound)&&Number.isFinite(z.upper_bound)&&z.lower_bound<=z.upper_bound&&c.low<=z.upper_bound&&c.high>=z.lower_bound;
 const out=[];
 if(touches(s)&&c.close>s.upper_bound&&c.close>c.open)out.push({direction:'LONG',id:s.zone_id,zone:s});
 if(touches(r)&&c.close<r.lower_bound&&c.close<c.open)out.push({direction:'SHORT',id:r.zone_id,zone:r});
 return out;
}
function priorSelection(context){
 if(context?.status!=='VALID')return null;
 const selection=context.active_zone_selection,byId=new Map(context.zones.map(z=>[z.zone_id,z]));
 const enrich=z=>{
  if(!z)return null;
  const full=byId.get(z.zone_id);
  assert.ok(full&&Number.isSafeInteger(full.age_bars)&&full.age_bars>=0&&full.age_bars<=20,'prior zone age unavailable');
  assert.equal(z.freshness_status,full.age_bars<=10?'FRESH':'AGING','prior age classification');
  return {...z,age_bars:full.age_bars};
 };
 return {...selection,nearest_support:enrich(selection.nearest_support),nearest_resistance:enrich(selection.nearest_resistance)};
}
function zoneQuality(candidate,c,atr){
 const z=candidate.zone;
 const number=x=>Number.isFinite(x)?x:null;
 return {freshness:z?.freshness_status||'UNKNOWN',distance_atr:number(z?.distance_atr),touch_count:number(z?.evidence?.touch_count),body_atr:Math.abs(c.close-c.open)/atr,atr_fraction:atr/c.close,age_bars:Number.isSafeInteger(z?.age_bars)?z.age_bars:null};
}
function scoreTrade(rows,i,dir,atr,h=H,details=false){
 assert.ok(dir===1||dir===-1);assert.ok(Number.isFinite(atr)&&atr>0);assert.ok(i>=0&&i+h<=rows.length);
 const entry=rows[i].open,sl=entry-dir*atr,tp=entry+dir*2*atr;
 if(sl<=0||tp<=0)return {status:'INVALID_BARRIER'};
 let exit=rows[i+h-1].close,status='TIMEOUT',ambiguous=false,exitUpperMs=rows[i+h-1].close_time_ms;
 for(let j=i;j<i+h;j++){
  const c=rows[j];assert.equal(c.open_time_ms,rows[i].open_time_ms+(j-i)*HOUR,'outcome gap');
  // A gap through stop incurs actual next open; a favorable gap gets only target.
  if(dir*(c.open-sl)<=0){exit=c.open;status='SL';exitUpperMs=c.open_time_ms;break}
  if(dir*(c.open-tp)>=0){exit=tp;status='TP';exitUpperMs=c.open_time_ms;break}
  const hitSL=dir===1?c.low<=sl:c.high>=sl,hitTP=dir===1?c.high>=tp:c.low<=tp;
  if(hitSL){exit=sl;status='SL';ambiguous=hitTP;exitUpperMs=c.open_time_ms+HOUR;break}
  if(hitTP){exit=tp;status='TP';exitUpperMs=c.open_time_ms+HOUR;break}
 }
 const grossR=dir*(exit-entry)/atr;
 return {status,ambiguous,grossR,netR:COST_BPS.map(b=>grossR-(entry+exit)*b/20000/atr),...(details?{entry,exit,exitUpperMs}:{})};
}
function stats(trades){
 const valid=trades.filter(x=>['TP','SL','TIMEOUT'].includes(x.status)),n=valid.length;
 const mean=key=>n?valid.reduce((s,x)=>s+key(x),0)/n:null;
 return {n,tp:valid.filter(x=>x.status==='TP').length,sl:valid.filter(x=>x.status==='SL').length,timeout:valid.filter(x=>x.status==='TIMEOUT').length,ambiguous:valid.filter(x=>x.ambiguous).length,invalid:trades.length-n,grossR:mean(x=>x.grossR),netR:COST_BPS.map((_,i)=>mean(x=>x.netR[i])),positive_net16:valid.filter(x=>x.netR[1]>0).length};
}
async function predict(){
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const m=read('manifest.json'),p={protocol:'F-event-pilot-v1',manifest_sha256:hash(bytes('manifest.json')),quality:'synthetic B1 envelope; exploratory Binance cross-venue pilot',series:[]};
 for(const symbol of m.symbols){
  const hourly=load(m,symbol),hourIndex=new Map(hourly.map((c,i)=>[c.open_time_ms,i])),runs=segments(aggregate(hourly,TF),BAR);
  const records=[],counts={snapshots:0,blocked:0,exceptions:0,conflicts:0,overlap:0,gap_or_end:0,nonpositive_atr:0,bos_raw:0,zone_raw:0};
  const occupied={BOS_RETEST:-Infinity,ZONE_REACTION:-Infinity};
  for(const segment of runs){
   const runner=createReplayCoordinator();let prior=null,priorT=null;
   for(let i=WARM-1;i<segment.length;i++){
    const t=segment[i].close_time_ms,window=segment.slice(i-WARM+1,i+1),data=input(window,symbol,TF,dependencies),asOf=t+LAG;
    if(t<EVAL-BAR)continue;
    let r;
    try{r=runner.analyze(data)}catch(error){counts.exceptions++;prior=null;priorT=null;continue}
    if(r.status!=='VALID'){counts.blocked++;prior=null;priorT=null;continue}
    if(t>=EVAL)counts.snapshots++;
    const setups=(r.setups?.setup_candidates||[]).filter(s=>s.status==='CONFIRMED'&&s.setup_type==='BREAKOUT_RETEST'&&s.available_at_ms===asOf&&['BULLISH_BOS','BEARISH_BOS'].includes(s.evidence?.breakout_event_type)).map(s=>({direction:s.direction,id:s.setup_id}));
    const reactions=priorT===t-BAR?reaction(prior,window.at(-1)):[];
    prior=priorSelection(r.zoneContext);priorT=t;
    if(t<EVAL)continue;
    // Entry is the first full hourly open strictly after the 500ms availability lag.
    const entryTime=Math.ceil(asOf/HOUR)*HOUR,expiry=entryTime+H*HOUR,idx=hourIndex.get(entryTime);
    for(const [kind,candidates] of [['BOS_RETEST',setups],['ZONE_REACTION',reactions]]){
     counts[kind==='BOS_RETEST'?'bos_raw':'zone_raw']+=candidates.length;
     const dirs=new Set(candidates.map(x=>x.direction));
     if(!candidates.length)continue;
     if(dirs.size!==1||!['LONG','SHORT'].includes(candidates[0].direction)){counts.conflicts++;continue}
     if(entryTime<occupied[kind]){counts.overlap++;continue}
     // Only observation coverage is checked, never future price or outcome.
     if(expiry>END||idx===undefined||hourly[idx+H-1]?.close_time_ms!==expiry){counts.gap_or_end++;continue}
     const atr=atr14(window);if(!(atr>0)){counts.nonpositive_atr++;continue}
     occupied[kind]=expiry;
     records.push({kind,t,asOf,entryTime,expiry,dir:candidates[0].direction==='LONG'?1:-1,atr,ids:candidates.map(x=>x.id),regime:r.regime?.regime||null,...(kind==='ZONE_REACTION'?{zoneQuality:zoneQuality(candidates[0],window.at(-1),atr)}:{})});
    }
   }
  }
  p.series.push({symbol,counts,records});console.log(JSON.stringify({symbol,counts,accepted:records.length}));
 }
 write('event-predictions.json',p);fs.writeFileSync(path.join(DIR,'event-predictions.sha256'),hash(bytes('event-predictions.json'))+'\n');
}
function verifyBaseline(){
 const oldDir=process.env.STAGE_F_BASELINE_DIR||'stage_f_baseline';
 const old=fs.readFileSync(path.join(oldDir,'event-predictions.json'));
 const seal=fs.readFileSync(path.join(oldDir,'event-predictions.sha256'),'utf8').trim();
 assert.equal(hash(old),seal,'original prediction seal');
 assert.equal(hash(fs.readFileSync(path.join(oldDir,'manifest.json'))),hash(bytes('manifest.json')),'source manifest parity');
 const actual=read('event-predictions.json');
 assert.equal(hash(bytes('event-predictions.json')),bytes('event-predictions.sha256').toString().trim(),'enriched prediction seal');
 for(const s of actual.series)for(const r of s.records){if(r.kind==='ZONE_REACTION')assert.ok(r.zoneQuality,'zone metadata missing');delete r.zoneQuality;}
 assert.deepEqual(actual,JSON.parse(old),'frozen predictions must match exactly apart from zone metadata');
 console.log('PASS original sealed trade predictions, counts and source manifest unchanged');
 const qualityDir=process.env.STAGE_F_QUALITY_BASELINE_DIR||'stage_f_quality_baseline';
 const prior=fs.readFileSync(path.join(qualityDir,'event-predictions.json'));
 assert.equal(hash(prior),fs.readFileSync(path.join(qualityDir,'event-predictions.sha256'),'utf8').trim(),'quality seal');
 assert.equal(hash(fs.readFileSync(path.join(qualityDir,'manifest.json'))),hash(bytes('manifest.json')),'quality manifest parity');
 const enriched=read('event-predictions.json');
 for(const s of enriched.series)for(const r of s.records){if(r.kind==='ZONE_REACTION'){
  const q=r.zoneQuality;
  assert.ok(Number.isInteger(q.age_bars)&&q.age_bars>=0&&q.age_bars<=20,'age range');
  assert.equal(q.freshness,q.age_bars<=10?'FRESH':'AGING');
  delete q.age_bars;
 }}
 assert.deepEqual(enriched,JSON.parse(prior),'only age metadata may change');
 console.log('PASS quality baseline and exact age enrichment parity');
}
function evaluate(){
 assert.equal(hash(bytes('event-predictions.json')),bytes('event-predictions.sha256').toString().trim());
 const p=read('event-predictions.json'),m=read('manifest.json');assert.equal(p.manifest_sha256,hash(bytes('manifest.json')));
 const report={protocol:p.protocol,quality:p.quality,venue:m.venue,shard:m.shard,cost_bps:COST_BPS,horizon_hours:H,manifest_sha256:p.manifest_sha256,predictions_sha256:hash(bytes('event-predictions.json')),series:[]};
 for(const s of p.series){
  const rows=load(m,s.symbol),indexes=new Map(rows.map((c,i)=>[c.open_time_ms,i])),trades=[],last={BOS_RETEST:-Infinity,ZONE_REACTION:-Infinity};
  for(const r of s.records){assert.ok(TYPES.includes(r.kind)&&r.asOf===r.t+LAG&&r.entryTime>r.asOf&&r.expiry===r.entryTime+H*HOUR&&r.entryTime>=last[r.kind]);last[r.kind]=r.expiry;
   const i=indexes.get(r.entryTime);assert.ok(Number.isInteger(i)&&rows[i+H-1]?.close_time_ms===r.expiry);
   trades.push({...r,...scoreTrade(rows,i,r.dir,r.atr)});
  }
  const byType=Object.fromEntries(TYPES.map(k=>[k,stats(trades.filter(t=>t.kind===k))]));
  const byHalf=Object.fromEntries(TYPES.map(k=>[k,['H1','H2'].map((_,i)=>stats(trades.filter(t=>t.kind===k&&(t.t<Date.UTC(2025,6,1))===(i===0))))]));
  report.series.push({symbol:s.symbol,counts:s.counts,byType,byHalf,trades});
  console.log(JSON.stringify({symbol:s.symbol,counts:s.counts,byType,byHalf}));
 }
 write('event-report.json',report);
}
function selftest(){
 const c=(i,o,h,l,close)=>({open_time_ms:i*HOUR,open:o,high:h,low:l,close});
 assert.equal(scoreTrade([c(0,100,103,99.5,102)],0,1,1,1).status,'TP');
 const both=scoreTrade([c(0,100,103,98,100)],0,1,1,1);assert.equal(both.status,'SL');assert.equal(both.ambiguous,true);
 assert.equal(scoreTrade([c(0,100,100.5,99.5,100),c(1,97,99,96,98)],0,1,1,2).grossR,-3);
 assert.equal(scoreTrade([c(0,100,100.5,97,98)],0,-1,1,1).status,'TP');
 assert.equal(scoreTrade([c(0,100,100.5,99.5,100.25)],0,1,1,1).status,'TIMEOUT');
 assert.equal(reaction({nearest_support:{zone_id:'z',lower_bound:98,upper_bound:99}},c(0,99,101,98,100))[0].direction,'LONG');
 assert.equal(reaction({nearest_support:{zone_id:'z',lower_bound:98,upper_bound:99}},c(0,100,101,99.5,101)).length,0);
 assert.ok(both.netR[1]<both.grossR);assert.equal(stats([]).grossR,null);
 const q=zoneQuality({zone:{freshness_status:'FRESH',age_bars:5,distance_atr:0.25,evidence:{touch_count:2}}},c(0,100,103,99,102),2);
 assert.deepEqual(q,{freshness:'FRESH',distance_atr:0.25,touch_count:2,body_atr:1,atr_fraction:2/102,age_bars:5});
 const p=priorSelection({status:'VALID',zones:[{zone_id:'z',age_bars:15}],active_zone_selection:{nearest_support:{zone_id:'z',freshness_status:'AGING'},nearest_resistance:null}});
 assert.equal(p.nearest_support.age_bars,15);
 assert.throws(()=>priorSelection({status:'VALID',zones:[{zone_id:'z',age_bars:5}],active_zone_selection:{nearest_support:{zone_id:'z',freshness_status:'AGING'}}}),/classification/);
 console.log('PASS event outcome and causal zone metadata tests');
}
if(require.main===module)Promise.resolve().then(()=>{const mode=process.argv[2];if(mode==='predict')return predict();if(mode==='evaluate')return evaluate();if(mode==='verify-baseline')return verifyBaseline();if(mode==='selftest')return selftest();throw Error('predict|evaluate|selftest');}).catch(e=>{console.error(e);process.exitCode=1;});

module.exports={stats,zoneQuality,scoreTrade,priorSelection,reaction};
