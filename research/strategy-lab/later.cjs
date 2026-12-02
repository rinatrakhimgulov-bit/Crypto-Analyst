'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
assert.equal(process.env.STAGE_F_PERIOD,'2026-jan-oct');
const P=require('../../tools/stage_f_pilot.cjs'),{scoreTrade,stats,priorSelection,reaction,zoneQuality}=require('../../tools/stage_f_events.cjs'),{atr}=require('./lib/indicators.cjs'),momentum=require('./strategies/S03-time-series-momentum/signal.cjs');
const {DIR,STEP,END,EVAL,WARM,LAG,hash,write,bytes,read,load,aggregate,segments,input}=P,HOUR=STEP['1h'],BAR=STEP['4h'],H=192;
const IDS=['S03','S08_SUBSET','S08_STANDALONE'];
const AGING=c=>c.zone?.freshness_status==='AGING';
function signalCandidates(r,previous,t,w){return previous&&previous.t===t-BAR?reaction(previous.selection,w.at(-1)):[]}
async function predict(){
 const {createReplayCoordinator,dependencies}=await import('../../tools/stage_f_coordinator.mjs');
 const m=read('manifest.json'),p={protocol:'strategy-lab-later-v1',manifest_sha256:hash(bytes('manifest.json')),period:[EVAL,END],series:[]};
 for(const symbol of m.symbols){
  const hourly=load(m,symbol),indexes=new Map(hourly.map((c,i)=>[c.open_time_ms,i])),runs=segments(aggregate(hourly,'4h'),BAR);
  const rec=Object.fromEntries(IDS.map(id=>[id,{id,raw:0,overlap:0,gap_or_end:0,invalid_atr:0,conflicts:0,records:[]}]));
  const occupied={S03:-Infinity,ALL_ZONE:-Infinity,S08_STANDALONE:-Infinity};
  let snapshots=0,zoneBlocked=0;
  for(const a of runs){
   const runner=createReplayCoordinator();let previous=null;
   for(let i=WARM-1;i<a.length;i++){
    const t=a[i].close_time_ms;if(t<EVAL-BAR)continue;
    const w=a.slice(i-WARM+1,i+1),asOf=t+LAG,entryTime=Math.ceil(asOf/HOUR)*HOUR,expiry=entryTime+H*HOUR,j=indexes.get(entryTime);
    const r=runner.analyze(input(w,symbol,'4h',dependencies));
    const valid=r.status==='VALID';
    const candidates=valid?signalCandidates(r,previous,t,w):[];
    previous=valid?{t,selection:priorSelection(r.zoneContext)}:null;
    if(t<EVAL)continue;
    snapshots++;if(!valid)zoneBlocked++;
    const risk=atr(w);const d=momentum(w);assert.ok([-1,0,1].includes(d));
    const cover=expiry<=END&&j!==undefined&&hourly[j+H-1]?.close_time_ms===expiry;
    function accept(key,kind,cs,zone){
     if(!cs.length)return;
     const dst=rec[kind];dst.raw+=cs.length;
     const directions=new Set(cs.map(c=>c.direction));
     if(directions.size!==1||!['LONG','SHORT'].includes(cs[0].direction)){dst.conflicts++;return}
     if(entryTime<occupied[key]){dst.overlap++;return}
     if(!cover){dst.gap_or_end++;return}
     if(!(risk>0)){dst.invalid_atr++;return}
     occupied[key]=expiry;
     if(kind==='S08_SUBSET'&&!AGING(cs[0]))return;
     dst.records.push({t,asOf,entryTime,expiry,dir:cs[0].direction==='LONG'?1:-1,atr:risk,...(zone?{zoneQuality:zoneQuality(cs[0],w.at(-1),risk),ids:cs.map(c=>c.id)}:{})});
    }
    if(d)accept('S03','S03',[{direction:d===1?'LONG':'SHORT'}],false);
    accept('ALL_ZONE','S08_SUBSET',candidates,true);
    accept('S08_STANDALONE','S08_STANDALONE',candidates.filter(AGING),true);
   }
  }
  p.series.push({symbol,snapshots,zoneBlocked,strategies:Object.values(rec)});console.log(JSON.stringify({symbol,snapshots,zoneBlocked,counts:Object.values(rec).map(x=>({id:x.id,n:x.records.length,raw:x.raw}))}));
 }
 write('later-predictions.json',p);fs.writeFileSync(path.join(DIR,'later-predictions.sha256'),hash(bytes('later-predictions.json'))+'\n');
}
function score(a,i,r){
 const v=scoreTrade(a,i,r.dir,r.atr,H,true);
 if(!['TP','SL','TIMEOUT'].includes(v.status))return v;
 const fees=(v.entry+v.exit)/20000/r.atr;
 // Stress only: adverse payment each 8h boundary from entry through latest possible exit,
 // using max(entry,exit,TP,SL) as conservative approximate notional, not actual mark price/funding.
 const count=Math.floor(v.exitUpperMs/(8*HOUR))-Math.ceil(r.entryTime/(8*HOUR))+1;
 const notional=Math.max(v.entry,v.exit,v.entry+2*r.atr);
 const stressFundingR=Math.max(0,count)*notional/10000/r.atr;
 return {...v,fundingEventsUpper:Math.max(0,count),stressR:{fee48:v.grossR-48*fees,fee32Funding1:v.netR[2]-stressFundingR,fee48Funding3:v.grossR-48*fees-3*stressFundingR}};
}
function evaluate(){
 assert.equal(hash(bytes('later-predictions.json')),bytes('later-predictions.sha256').toString().trim());
 const p=read('later-predictions.json'),m=read('manifest.json');assert.equal(p.manifest_sha256,hash(bytes('manifest.json')));
 const out={protocol:p.protocol,period:p.period,shard:m.shard,manifest_sha256:p.manifest_sha256,predictions_sha256:hash(bytes('later-predictions.json')),series:[]};
 for(const s of p.series){const a=load(m,s.symbol),idx=new Map(a.map((c,i)=>[c.open_time_ms,i]));
  out.series.push({...s,strategies:s.strategies.map(({records,...v})=>{let last=-Infinity;const trades=records.map(r=>{assert.ok(r.entryTime>r.asOf&&r.asOf===r.t+LAG&&r.expiry===r.entryTime+H*HOUR&&r.entryTime>=last);last=r.expiry;const i=idx.get(r.entryTime);assert.ok(Number.isInteger(i)&&a[i+H-1]?.close_time_ms===r.expiry);return {...r,...score(a,i,r)}});return {...v,trades,summary:stats(trades)}})});
 }
 write('later-report.json',out);
}
function selftest(){
 assert.equal(EVAL,Date.UTC(2026,0,1));assert.equal(END,Date.UTC(2026,10,1));
 const t=Date.UTC(2026,0,1,7),r={entryTime:t,dir:1,atr:1};
 const a=Array.from({length:H},(_,i)=>({open_time_ms:t+i*HOUR,close_time_ms:t+(i+1)*HOUR,open:100,high:i===1?103:100.5,low:99.5,close:100}));
 const v=score(a,0,r),base=scoreTrade(a,0,1,1);
 assert.equal(v.status,'TP');assert.deepEqual(v.netR,base.netR);assert.equal(v.grossR,base.grossR);
 assert.equal(v.fundingEventsUpper,1);assert.ok(v.stressR.fee48Funding3<v.stressR.fee32Funding1&&v.stressR.fee32Funding1<v.netR[2]);
 assert.equal(AGING({zone:{freshness_status:'AGING'}}),true);assert.equal(AGING({zone:{freshness_status:'FRESH'}}),false);
 console.log('PASS frozen outcome parity, later period and adverse funding stress arithmetic');
}
if(require.main===module)Promise.resolve().then(()=>{const cmd=process.argv[2];if(cmd==='selftest')return selftest();if(cmd==='predict')return predict();if(cmd==='evaluate')return evaluate();throw Error('selftest|predict|evaluate')}).catch(e=>{console.error(e);process.exitCode=1});
