'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const DIR=process.env.STAGE_F_DIR||'stage_f_data';
process.env.SHADOW_REPLAY_DATA_DIR=DIR;
const F=require('./fetch_binance_um_recent_history.cjs');
const later=process.env.STAGE_F_PERIOD==='2026-jan-oct';
assert.ok(!process.env.STAGE_F_PERIOD||later,'unknown historical period');
const START=later?Date.UTC(2025,9,1):Date.UTC(2024,0,1),EVAL=later?Date.UTC(2026,0,1):Date.UTC(2025,0,1),END=later?Date.UTC(2026,10,1):Date.UTC(2026,0,1);
const STEP={'1h':3600000,'4h':14400000,'1d':86400000},INTERVAL={'1h':'60','4h':'240','1d':'D'};
const WARM=400,STRIDE=13,HORIZON=10,LAG=500;
const SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','BNBUSDT','ADAUSDT','TRXUSDT','AVAXUSDT','DOTUSDT','ATOMUSDT','NEARUSDT','SUIUSDT','APTUSDT','LINKUSDT','UNIUSDT','AAVEUSDT','TONUSDT','FILUSDT','DOGEUSDT','1000SHIBUSDT','1000PEPEUSDT','WIFUSDT','LTCUSDT','BCHUSDT','ETCUSDT'];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const write=(name,value)=>fs.writeFileSync(path.join(DIR,name),JSON.stringify(value)+'\n');
const bytes=name=>fs.readFileSync(path.join(DIR,name));
const read=name=>JSON.parse(bytes(name));
const file=s=>s+'_1h.json';
const stamp=t=>new Date(t).toISOString();
function checkRows(rows,step){
 for(let i=0;i<rows.length;i++){
  const c=rows[i];assert.ok(Number.isSafeInteger(c.open_time_ms)&&c.open_time_ms%step===0&&c.close_time_ms===c.open_time_ms+step,'time grid');
  assert.ok([c.open,c.high,c.low,c.close].every(v=>Number.isFinite(v)&&v>0)&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high),'OHLC');
  assert.ok([c.volume_base,c.volume_quote].every(v=>Number.isFinite(v)&&v>=0)&&(c.volume_base===0)===(c.volume_quote===0),'volume');
  if(i)assert.ok(c.open_time_ms>=rows[i-1].close_time_ms,'duplicate or out-of-order');
 }
}
function segments(rows,step){
 checkRows(rows,step);const out=[];let current=[];
 for(const c of rows){if(current.length&&c.open_time_ms!==current.at(-1).close_time_ms){out.push(current);current=[]}current.push(c)}
 if(current.length)out.push(current);return out;
}
function aggregate(rows,tf){
 const step=STEP[tf],size=step/STEP['1h'],out=[];
 for(const segment of segments(rows,STEP['1h'])){
  for(let i=0;i+size<=segment.length;){
   if(segment[i].open_time_ms%step!==0){i++;continue}
   const group=segment.slice(i,i+size);out.push({...group[0],close_time_ms:group.at(-1).close_time_ms,close:group.at(-1).close,high:Math.max(...group.map(c=>c.high)),low:Math.min(...group.map(c=>c.low)),volume_base:group.reduce((n,c)=>n+c.volume_base,0),volume_quote:group.reduce((n,c)=>n+c.volume_quote,0)});i+=size;
  }
 }
 checkRows(out,step);return out;
}
function months(){const a=[];for(let t=START;t<END;){a.push(t);const d=new Date(t);t=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)}return a}
async function fetchAll(shard){
 fs.mkdirSync(DIR,{recursive:true});
 const symbols=SYMBOLS.slice(shard*5,shard*5+5);assert.equal(symbols.length,5,'shard');
 const manifest={schema:1,source:'Binance USD-M official monthly 1h klines, SHA-256 verified ZIPs',venue:'binance',market:'linear_perpetual',evaluation:later?'later-period replication; prior exposure not fully audited':'exploratory; not untouched holdout',start:stamp(START),end_exclusive:stamp(END),shard,symbols,series:[]};
 for(const symbol of symbols){
  const rows=[],archives=[],missing=[];
  const periods=months();
  for(let k=0;k<periods.length;k+=4){
   const results=await Promise.all(periods.slice(k,k+4).map(async t=>{
    const ym=stamp(t).slice(0,7),relative='monthly/klines/'+symbol+'/1h/'+symbol+'-1h-'+ym+'.zip';
    try{return {ym,archive:await F.fetchVerifiedZip(relative)}}
    catch(e){if(/HTTP_404/.test(String(e?.message)))return {ym,missing:true};throw e;}
   }));
   for(const r of results){
    if(r.missing){missing.push(r.ym);continue}
    const a=F.parseArchiveCsv(r.archive.csv,STEP['1h'],END+LAG),m=Date.parse(r.ym+'-01T00:00:00Z'),d=new Date(m),next=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
    checkRows(a,STEP['1h']);assert.ok(a.length&&a.every(c=>c.open_time_ms>=m&&c.close_time_ms<=next),'archive month identity '+symbol+' '+r.ym);
    rows.push(...a);archives.push({month:r.ym,url:r.archive.url,sha256:r.archive.sha256,bytes:r.archive.bytes,rows:a.length});
   }
  }
  checkRows(rows,STEP['1h']);write(file(symbol),rows);
  const runs=segments(rows,STEP['1h']).map(a=>({rows:a.length,start:stamp(a[0].open_time_ms),end:stamp(a.at(-1).close_time_ms)}));
  const series={symbol,file:file(symbol),rows:rows.length,sha256:hash(bytes(file(symbol))),archives,missing_months:missing,segments:runs,status:rows.length?'AVAILABLE':'UNAVAILABLE'};
  manifest.series.push(series);console.log(JSON.stringify({symbol,rows:rows.length,archives:archives.length,missing_months:missing,segments:runs.length}));
 }
 write('manifest.json',manifest);assert.ok(manifest.series.some(s=>s.rows>0),'no archive coverage');
}
function load(manifest,symbol){
 const m=manifest.series.find(x=>x.symbol===symbol);assert.ok(m&&m.file===file(symbol));assert.equal(hash(bytes(m.file)),m.sha256,'archive seal '+symbol);
 const rows=read(m.file);assert.equal(rows.length,m.rows);checkRows(rows,STEP['1h']);return rows;
}
function input(window,symbol,tf,dependencies){
 assert.equal(window.length,WARM);
 const asOf=window.at(-1).close_time_ms+LAG;
 const snapshotId='stage-f:'+symbol+':'+tf+':'+asOf;
 const candles=window.map(r=>({...r,canonical_symbol:symbol,market_type:'linear_perpetual',timeframe:tf,closed_state:'TIME_DERIVED'}));
 const snapshot={contract_version:dependencies.B2_POLICY_A.b1_contract_version,snapshot_id:snapshotId,canonical_symbol:symbol,market_type:'linear_perpetual',analysis_as_of_ms:asOf,provider_server_time_ms:asOf,received_at_ms:asOf,provider_metadata:{provider_id:'binance-um-archive',venue:'binance',provider_symbol:symbol,market_type:'linear_perpetual',host:'archive-replay',time_source:'provider'},candles_by_timeframe:{[tf]:candles},forming_candle_by_timeframe:{[tf]:null},unclassified_candles_by_timeframe:{[tf]:[]}};
 // Real archive integrity is checked independently. This is NOT a production B1 admission result.
 const quality={validator_version:dependencies.B2_POLICY_A.b1_validator_version,policy_version:dependencies.B1_QUALITY_POLICY.version,snapshot_id:snapshotId,status:'VALID',reasons:[],symbol,timeframe:tf,analysis_as_of_ms:asOf,received_at_ms:asOf,valid_count:WARM,closed_count:WARM,forming_count:0,unknown_finality_count:0,insufficient_history:false,checked_at_ms:asOf};
 return {interval:INTERVAL[tf],canonicalSnapshot:snapshot,qualityReport:quality};
}
function pivotCheck(window,result,asOf){
 const center=window.at(-3),adjacent=[window.at(-5),window.at(-4),window.at(-2),window.at(-1)];
 let comparisons=0,ties=0,mismatches=0,timing=0;
 for(const [field,type] of [['high','SWING_HIGH'],['low','SWING_LOW']]){
  const price=center[field],neighbors=adjacent.map(c=>c[field]);
  if(neighbors.includes(price)){ties++;continue}
  const expected=field==='high'?price>Math.max(...neighbors):price<Math.min(...neighbors);
  const actual=result.b2a.pivots.find(p=>p.source_time_ms===center.open_time_ms&&p.type===type);
  comparisons++;if(expected!==Boolean(actual))mismatches++;if(actual&&actual.available_at_ms!==asOf)timing++;
 }
 return {comparisons,ties,mismatches,timing};
}
function ema(rows,n){let e=rows[0].close;for(const c of rows.slice(1))e+=(c.close-e)*2/(n+1);return e}
function sign(x){return x>0?1:x<0?-1:0}
const fields=['b2a','b2b','b2c','b2d','b2e','trendlines','projection','setups','regime','zoneContext','breakoutQuality','impulse','zoneRelevance','multiScaleSwings','levelHeatmap','anchoredVwap','shadowDecision','entryReadiness','causalEvidence','technicalVision','avwap'];
async function predict(){
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const manifest=read('manifest.json'),report={schema:1,manifest_sha256:hash(bytes('manifest.json')),protocol:'F1-F2-PILOT-v1',quality:'synthetic B1 envelope over verified archives; not live B1',series:[]};
 for(const symbol of manifest.symbols)for(const tf of Object.keys(STEP)){
  const rows=aggregate(load(manifest,symbol),tf),runs=segments(rows,STEP[tf]);
  const counts={},records=[],pivots={comparisons:0,ties:0,mismatches:0,timing:0};let eligible=0,blocked=0,exceptions=0;
  for(const segment of runs){
   const runner=createReplayCoordinator();
   for(let i=WARM-1;i+HORIZON<segment.length;i++){
    const t=segment[i].close_time_ms;if(t<EVAL||segment[i+HORIZON].close_time_ms>END||Math.floor(t/STEP[tf])%STRIDE!==0)continue;
    eligible++;const window=segment.slice(i-WARM+1,i+1),data=input(window,symbol,tf,dependencies),asOf=data.canonicalSnapshot.analysis_as_of_ms;
    try{
     const r=runner.analyze(data);if(r.status!=='VALID'){blocked++;counts['coordinator:'+r.stage]=(counts['coordinator:'+r.stage]||0)+1;continue}
     for(const f of fields){const status=r[f]?.status||'UNREPORTED',k=f+':'+status;counts[k]=(counts[k]||0)+1}
     const p=pivotCheck(window,r,asOf);for(const k of Object.keys(pivots))pivots[k]+=p[k];
     const d=r.b2c.structure_state==='UP'?1:r.b2c.structure_state==='DOWN'?-1:0;
     const sq=runner.squeeze({symbol,timeframe:tf,cutoff:asOf,intervalMs:STEP[tf],qualityStatus:'VALID',candles:window.map(c=>({...c,closed:true,closeTime:c.close_time_ms+LAG}))});
     const sqKey='squeeze:'+(sq?.status||'UNREPORTED');counts[sqKey]=(counts[sqKey]||0)+1;
     records.push({t,d,ema:sign(window.at(-1).close-ema(window,200)),regime:r.regime?.regime||null,confirmed_setups:(r.setups?.setup_candidates||[]).filter(s=>s.status==='CONFIRMED'&&s.available_at_ms===asOf).map(s=>({id:s.setup_id,type:s.setup_type,direction:s.direction,available_at_ms:s.available_at_ms}))});
    }catch(error){exceptions++;const k='exception:'+String(error?.message||error).slice(0,180);counts[k]=(counts[k]||0)+1;}
   }
  }
  report.series.push({symbol,tf,rows:rows.length,eligible,blocked,exceptions,pivots,counts,records});
  console.log(JSON.stringify({symbol,tf,rows:rows.length,eligible,valid:records.length,blocked,exceptions,pivots}));
 }
 write('predictions.json',report);fs.writeFileSync(path.join(DIR,'predictions.sha256'),hash(bytes('predictions.json'))+'\n');
}
function score(records,rows){
 const indexes=new Map(rows.map((c,i)=>[c.close_time_ms,i]));
 const out={sampled:records.length,directional:0,flat:0,structure_correct:0,ema_correct:0,always_up_correct:0,ema_neutral:0,structure_sum_bps:0,ema_sum_bps:0};
 let last=-Infinity;
 for(const r of records){
  assert.ok(r.t-last>=STRIDE*(rows[0].close_time_ms-rows[0].open_time_ms),'overlapping records');last=r.t;
  const i=indexes.get(r.t);assert.ok(Number.isInteger(i)&&i+HORIZON<rows.length,'outcome index');
  const step=rows[i].close_time_ms-rows[i].open_time_ms;
  assert.equal(rows[i+HORIZON].close_time_ms,r.t+HORIZON*step,'outcome gap');
  if(!r.d)continue;
  const change=rows[i+HORIZON].close/rows[i+1].open-1;out.directional++;
  if(!change)out.flat++;
  if(r.d*change>0)out.structure_correct++;
  if(r.ema*change>0)out.ema_correct++;
  if(!r.ema)out.ema_neutral++;
  if(change>0)out.always_up_correct++;
  out.structure_sum_bps+=r.d*change*10000;out.ema_sum_bps+=r.ema*change*10000;
 }
 return out;
}
function evaluate(){
 assert.equal(hash(bytes('predictions.json')),bytes('predictions.sha256').toString().trim(),'predictions seal');
 const p=read('predictions.json'),m=read('manifest.json');assert.equal(p.manifest_sha256,hash(bytes('manifest.json')),'manifest seal');
 const report={protocol:p.protocol,quality:p.quality,venue:m.venue,shard:m.shard,manifest_sha256:p.manifest_sha256,predictions_sha256:hash(bytes('predictions.json')),series:[]};
 for(const {records,...s} of p.series){const rows=aggregate(load(m,s.symbol),s.tf);report.series.push({...s,direction:score(records,rows),confirmed_setup_observations:records.reduce((n,r)=>n+r.confirmed_setups.length,0)});}
 write('report.json',report);console.log(JSON.stringify(report.series.map(s=>({symbol:s.symbol,tf:s.tf,eligible:s.eligible,blocked:s.blocked,exceptions:s.exceptions,pivots:s.pivots,direction:s.direction}))));
}
function selftest(){
 const a=Array.from({length:48},(_,i)=>({open_time_ms:START+i*STEP['1h'],close_time_ms:START+(i+1)*STEP['1h'],open:100+i,high:102+i,low:99+i,close:101+i,volume_base:1,volume_quote:100+i}));
 assert.equal(aggregate(a,'4h').length,12);assert.equal(aggregate(a,'1d').length,2);
 assert.equal(aggregate(a.filter((_,i)=>i!==3),'1d').length,1);assert.throws(()=>checkRows([a[0],a[0]],STEP['1h']),/duplicate/);
 assert.equal(score([{t:a[0].close_time_ms,d:1,ema:-1}],a).structure_correct,1);
 assert.equal(score([{t:a[0].close_time_ms,d:-1,ema:1}],a).ema_correct,1);
 assert.throws(()=>score([{t:a[0].close_time_ms,d:1,ema:1}],a.filter((_,i)=>i!==3)),/outcome gap/);
 assert.equal(SYMBOLS.length,25);assert.equal(new Set(SYMBOLS).size,25);console.log('PASS F1-F2: aggregation, gaps, duplicate rejection, outcome arithmetic, universe');
}
if(require.main===module)Promise.resolve().then(()=>{const mode=process.argv[2];if(mode==='fetch')return fetchAll(Number(process.argv[3]));if(mode==='predict')return predict();if(mode==='evaluate')return evaluate();if(mode==='selftest')return selftest();throw Error('fetch|predict|evaluate|selftest');}).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={DIR,STEP,END,EVAL,WARM,LAG,hash,write,bytes,read,load,aggregate,segments,input};
