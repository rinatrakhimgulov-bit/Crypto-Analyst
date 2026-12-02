'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const DIR=process.env.STAGE_B_2026_DIR||'stage_b_2026_data';
process.env.SHADOW_REPLAY_DATA_DIR=DIR;
const START=Date.UTC(2026,0,1),END=Date.UTC(2026,10,1),SPLIT=Date.UTC(2026,5,1);
const STEP={'1h':3600000,'4h':14400000,'1d':86400000},SYMBOLS=['BTCUSDT','ETHUSDT'],TFS=['1h','4h','1d'],H=[3,6,12],LAG=500;
const check=(x,m)=>{if(!x)throw Error(m)};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const name=(s,t)=>s+'_'+t+'.json';
const out=(p,v)=>fs.writeFileSync(path.join(DIR,p),JSON.stringify(v,null,2)+'\n');
const read=p=>fs.readFileSync(path.join(DIR,p));
const sign=x=>x>0?1:x<0?-1:0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const tr=(a,i)=>Math.max(a[i].high-a[i].low,Math.abs(a[i].high-a[i-1].close),Math.abs(a[i].low-a[i-1].close));
function validate(a,step){
 const first=START-260*step;
 check(a.length===(END-first)/step,'row count');
 for(let i=0;i<a.length;i++){const c=a[i];check(c.open_time_ms===first+i*step&&c.close_time_ms===c.open_time_ms+step,'time grid');
 check([c.open,c.high,c.low,c.close].every(x=>Number.isFinite(x)&&x>0)&&c.high>=Math.max(c.open,c.close)&&c.low<=Math.min(c.open,c.close)&&[c.volume_base,c.volume_quote].every(x=>Number.isFinite(x)&&x>=0)&&(c.volume_base===0)===(c.volume_quote===0),'OHLCV');}
}
async function fetchAll(){
 fs.mkdirSync(DIR,{recursive:true});
 const F=require('./fetch_binance_um_recent_history.cjs');
 const manifest={source:'Binance USD-M official monthly klines',start:new Date(START).toISOString(),end:new Date(END).toISOString(),series:[]};
 for(const s of SYMBOLS)for(const tf of TFS){
 const step=STEP[tf],first=START-260*step,d=new Date(first),months=[];
 for(let m=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);m<END;){months.push(new Date(m).toISOString().slice(0,7));const x=new Date(m);m=Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,1);}
 const rows=[],archives=[];
 for(let k=0;k<months.length;k+=4){const batch=await Promise.all(months.slice(k,k+4).map(async ym=>{const relative='monthly/klines/'+s+'/'+tf+'/'+s+'-'+tf+'-'+ym+'.zip';return F.fetchVerifiedZip(relative)}));for(const a of batch){rows.push(...F.parseArchiveCsv(a.csv,step,END+LAG));archives.push({url:a.url,sha256:a.sha256,bytes:a.bytes});}}
 const selected=rows.filter(c=>c.open_time_ms>=first&&c.open_time_ms<END).sort((a,b)=>a.open_time_ms-b.open_time_ms);
 validate(selected,step);const file=name(s,tf);out(file,selected);manifest.series.push({symbol:s,tf,file,rows:selected.length,sha256:hash(read(file)),archives});console.log(s,tf,selected.length,'rows',archives.length,'verified archives');
 }
 out('metadata.json',manifest);
}
function load(manifest,s,tf){
 const m=manifest.series.find(x=>x.symbol===s&&x.tf===tf);check(m&&m.file===name(s,tf),'manifest series');const b=read(m.file);check(hash(b)===m.sha256,'input hash');const a=JSON.parse(b);validate(a,STEP[tf]);return a;
}
function makePredictions(){
 const R=require('./b2_historical_replay.cjs'),A=require('../src/analysis/stage-b-context-adapter.mjs').default,S=require('../src/analysis/squeeze-engine.mjs').default;
 const manifest=JSON.parse(read('metadata.json'));check(manifest.series.length===6,'six series');
 const predictions={protocol:'STAGE_B_2026_VALIDATION_PROTOCOL',manifest_sha256:hash(read('metadata.json')),series:[]};
 for(const tf of TFS)for(const s of SYMBOLS){
 const bench=s==='BTCUSDT'?'ETHUSDT':'BTCUSDT',a=load(manifest,s,tf),b=load(manifest,bench,tf),step=STEP[tf],direction=[],sq=[],pairs=[],occupied=new Uint8Array(a.length);
 const input=(i,arr,symbol)=>({candles:arr.slice(i-21,i+1).map(c=>({...c,closed:true,closeTime:c.close_time_ms+LAG})),cutoff:arr[i].close_time_ms+LAG,intervalMs:step,symbol,timeframe:tf,qualityStatus:'VALID'});
 const eligible=i=>a[i].close_time_ms>=START&&i+12<a.length&&a[i+12].close_time_ms<END;
 const sma=i=>mean(a.slice(i-19,i+1).map(c=>c.close));
 for(let i=259;i<a.length;i++){
 if(!eligible(i))continue;
 const t=a[i].close_time_ms;
 const q=S.analyze(input(i,a,s));check(q.status==='VALID','squeeze '+q.reason);
 sq[i]={state:q.state,event:q.event,atr:q.atr,vol:q.atr/a[i].close,side:sign(a[i].close-sma(i)),month:new Date(t).toISOString().slice(0,7)};
 if(Math.floor(t/step)%13!==0)continue;
 check(b[i].close_time_ms===t,'benchmark alignment');
 const r=R.runStructure(a.slice(i-259,i+1),s,tf,t+LAG,'2026-'+s+'-'+tf+'-'+t),br=R.runStructure(b.slice(i-259,i+1),bench,tf,t+LAG,'2026-'+bench+'-'+tf+'-'+t);
 const x=A.analyze({snapshot:r.snapshot,quality_report:r.quality,structure:r.c,timeframe:tf,benchmark:{snapshot:br.snapshot,quality_report:br.quality,timeframe:tf}});
 check(x.status==='VALID','adapter '+x.reason);const mods=x.modules;
 const d=r.c.structure_state==='UP'?1:r.c.structure_state==='DOWN'?-1:0,close=a[i].close;
 const vw=mods.avwap.status==='VALID'?mods.avwap.vwap:null,poc=mods.profile.status==='VALID'?mods.profile.poc:null,rs=mods.relative_strength.status==='VALID'?mods.relative_strength.relative_return:null,activity=mods.volume.status==='VALID'?mods.volume.activity:'UNAVAILABLE';
 direction.push({i,t,d,sma:sign(close-sma(i)),accepted:!!d&&vw!==null&&sign(close-vw)===d&&!['LOW','UNAVAILABLE'].includes(activity),pocAligned:!!d&&poc!==null&&sign(close-poc)===d,rsAligned:!!d&&rs!==null&&sign(rs)===d,close,vwap:vw,poc,rs,activity});
 }
 const clear=i=>eligible(i)&&!occupied.subarray(i,i+13).some(Boolean);
 for(let i=259;i<sq.length;i++){
 const x=sq[i];if(!x||x.event!=='RELEASE'||!clear(i)||!(x.atr>0))continue;
 let j=-1;for(let k=i-13;k>=Math.max(259,i-180);k--){const y=sq[k];if(y&&y.state==='EXPANSION'&&y.event!=='RELEASE'&&y.month===x.month&&y.side===x.side&&y.vol/x.vol>=2/3&&y.vol/x.vol<=1.5&&clear(k)){j=k;break;}}
 if(j<0)continue;occupied.fill(1,i,i+13);occupied.fill(1,j,j+13);pairs.push({i,j,atr_i:x.atr,atr_j:sq[j].atr,t:a[i].close_time_ms});
 }
 predictions.series.push({symbol:s,tf,direction,squeeze_releases:sq.filter(x=>x?.event==='RELEASE').length,pairs});
 }
 out('predictions.json',predictions);fs.writeFileSync(path.join(DIR,'predictions.sha256'),hash(read('predictions.json'))+'\n');console.log('sealed predictions',hash(read('predictions.json')));
}
function outcome(a,i,d,h){return d*(a[i+h].close/a[i+1].open-1);}
function directionSummary(a,events,field){
 return H.map(h=>{const values=events.map(e=>outcome(a,e.i,e[field],h));return {h,n:values.length,positive:values.filter(x=>x>0).length,mean_gross_bps:values.length?mean(values)*10000:null,mean_net_16bps:values.length?mean(values)*10000-16:null};});
}
function volatilitySummary(a,pairs){
 return H.map(h=>{const value=(i,atr)=>mean(Array.from({length:h},(_,j)=>tr(a,i+j+1)))/atr;const u=pairs.map(p=>value(p.i,p.atr_i)),v=pairs.map(p=>value(p.j,p.atr_j));return {h,n:pairs.length,release_hit:u.filter(x=>x>=1.25).length,control_hit:v.filter(x=>x>=1.25).length,release_mean:u.length?mean(u):null,control_mean:v.length?mean(v):null};});
}
function evaluate(){
 check(hash(read('predictions.json'))===read('predictions.sha256').toString().trim(),'prediction seal');
 const p=JSON.parse(read('predictions.json')),m=JSON.parse(read('metadata.json'));check(p.manifest_sha256===hash(read('metadata.json')),'manifest seal');check(p.series.length===6,'predictions coverage');
 const report={protocol:p.protocol,predictions_sha256:hash(read('predictions.json')),manifest_sha256:p.manifest_sha256,status:'DESCRIPTIVE_TEMPORAL_CROSS_VENUE',series:[]};
 for(const s of p.series){const a=load(m,s.symbol,s.tf),step=STEP[s.tf];
 const okIndex=i=>Number.isInteger(i)&&i>=259&&i+12<a.length&&a[i].close_time_ms>=START&&a[i+12].close_time_ms<END;
 let last=-13;for(const e of s.direction){check(okIndex(e.i)&&e.i-last>=13&&a[e.i].close_time_ms===e.t&&Math.floor(e.t/step)%13===0&&[-1,0,1].includes(e.d)&&[-1,0,1].includes(e.sma),'prediction scope');last=e.i;}
 const occupied=new Uint8Array(a.length);for(const q of s.pairs){check(okIndex(q.i)&&okIndex(q.j)&&q.j+12<q.i&&q.atr_i>0&&q.atr_j>0&&!occupied.subarray(q.i,q.i+13).some(Boolean)&&!occupied.subarray(q.j,q.j+13).some(Boolean),'pair overlap/scope');occupied.fill(1,q.i,q.i+13);occupied.fill(1,q.j,q.j+13);}
 function summary(events,pairs){const b=events.filter(e=>e.d!==0),accepted=b.filter(e=>e.accepted);return {snapshots:events.length,baseline:directionSummary(a,b,'d'),accepted:directionSummary(a,accepted,'d'),rejected:directionSummary(a,b.filter(e=>!e.accepted),'d'),sma20_all:directionSummary(a,events.filter(e=>e.sma!==0),'sma'),sma20_accepted:directionSummary(a,accepted.filter(e=>e.sma!==0),'sma'),poc_aligned:directionSummary(a,b.filter(e=>e.pocAligned),'d'),poc_not_aligned:directionSummary(a,b.filter(e=>!e.pocAligned),'d'),rs_aligned:directionSummary(a,b.filter(e=>e.rsAligned),'d'),rs_not_aligned:directionSummary(a,b.filter(e=>!e.rsAligned),'d'),squeeze:volatilitySummary(a,pairs)};}
 report.series.push({symbol:s.symbol,tf:s.tf,squeeze_releases:s.squeeze_releases,all:summary(s.direction,s.pairs),jan_may:summary(s.direction.filter(e=>e.t<SPLIT),s.pairs.filter(e=>e.t<SPLIT)),jun_oct:summary(s.direction.filter(e=>e.t>=SPLIT),s.pairs.filter(e=>e.t>=SPLIT))});
 }
 out('report.json',report);console.log(JSON.stringify(report.series.map(s=>({symbol:s.symbol,tf:s.tf,snapshots:s.all.snapshots,baseline:s.all.baseline,accepted:s.all.accepted,rejected:s.all.rejected,squeeze:s.all.squeeze})),null,2));
}
function selftest(){
 const a=[{open:100,close:100,high:101,low:99},...Array.from({length:12},(_,i)=>({open:100,close:101+i,high:102+i,low:99+i}))];
 check(Math.abs(outcome(a,0,1,3)-.03)<1e-12,'long arithmetic');check(Math.abs(outcome(a,0,-1,3)+.03)<1e-12,'short arithmetic');check(directionSummary(a,[{i:0,d:1}],'d')[0].positive===1,'direction outcome');
 check(volatilitySummary(a,[{i:0,j:0,atr_i:1,atr_j:100}])[0].release_hit===1,'volatility target');console.log('4/4 outcome arithmetic checks PASS');
}
if(require.main===module){const mode=process.argv[2];Promise.resolve().then(()=>{if(mode==='fetch')return fetchAll();if(mode==='predict')return makePredictions();if(mode==='evaluate')return evaluate();if(mode==='selftest')return selftest();throw Error('fetch|predict|evaluate|selftest');}).catch(e=>{console.error(e);process.exitCode=1;});}
