'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.env.STAGE_F_DIR='pattern_data';
const P=require('./stage_f_pilot.cjs'),F=require('./fetch_binance_um_recent_history.cjs');
const {DIR,hash,write,read,bytes,segments,input,LAG,WARM}=P;
const Q=900000,H4=16*Q,H1=4*Q,D=96*Q,START=Date.UTC(2024,9,1),EVAL=Date.UTC(2025,0,1),END=Date.UTC(2026,0,1),H=192;
const SYMBOLS=['BTCUSDT','ETHUSDT','SOLUSDT'],TYPES=['ZONE_BREAK','ZONE_REACTION','RANGE_REACTION','RANGE_BREAK'];
const stamp=t=>new Date(t).toISOString();
function aggregate(rows,step){
 const n=step/Q,out=[];
 for(const a of segments(rows,Q))for(let i=0;i+n<=a.length;){
  if(a[i].open_time_ms%step){i++;continue}
  const b=a.slice(i,i+n);out.push({...b[0],close_time_ms:b.at(-1).close_time_ms,close:b.at(-1).close,high:Math.max(...b.map(x=>x.high)),low:Math.min(...b.map(x=>x.low)),volume_base:b.reduce((s,x)=>s+x.volume_base,0),volume_quote:b.reduce((s,x)=>s+x.volume_quote,0)});i+=n;
 }
 return out;
}
async function fetchData(symbol){
 assert.ok(SYMBOLS.includes(symbol));fs.mkdirSync(DIR,{recursive:true});
 const rows=[],archives=[];
 for(let t=START;t<END;){
  const ym=stamp(t).slice(0,7),d=new Date(t),next=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
  const a=await F.fetchVerifiedZip('monthly/klines/'+symbol+'/15m/'+symbol+'-15m-'+ym+'.zip');
  const b=F.parseArchiveCsv(a.csv,Q,END+LAG);
  assert.ok(b.length&&b.every(c=>c.open_time_ms>=t&&c.close_time_ms<=next),'archive month');
  segments(b,Q);rows.push(...b);archives.push({month:ym,sha256:a.sha256,url:a.url,rows:b.length});t=next;
 }
 const runs=segments(rows,Q);assert.equal(runs.length,1,'pilot requires continuous series');
 assert.equal(rows[0].open_time_ms,START);assert.equal(rows.at(-1).close_time_ms,END);
 write('candles.json',rows);write('manifest.json',{symbol,source:'Binance USD-M 15m official monthly archive; checksum verified',rows:rows.length,sha256:hash(bytes('candles.json')),archives,start:stamp(START),end:stamp(END)});
 console.log(JSON.stringify({symbol,rows:rows.length,archives:archives.length}));
}
function load(){const m=read('manifest.json');assert.equal(hash(bytes('candles.json')),m.sha256);const rows=read('candles.json');assert.equal(rows.length,m.rows);assert.equal(segments(rows,Q).length,1);return {m,rows}}
function atr(w){const a=w.slice(-15);return a.slice(1).reduce((s,c,i)=>s+Math.max(c.high-c.low,Math.abs(c.high-a[i].close),Math.abs(c.low-a[i].close)),0)/14}
function zones(r){const s=r?.zoneContext?.status==='VALID'?r.zoneContext.active_zone_selection:null;return s?{support:s.nearest_support,resistance:s.nearest_resistance}:null}
function detect(prev,w){
 const c=w.at(-1),p=w.at(-2),a=atr(w.slice(0,-1)),out=[];
 if(!(a>0))return out;
 function push(kind,dir,lo,hi,meta={}){if(Number.isFinite(lo)&&Number.isFinite(hi)&&lo>0&&hi>=lo)out.push({kind,dir,lo,hi,atr:a,...meta})}
 const touch=(lo,hi)=>c.low<=hi&&c.high>=lo;
 const z=zones(prev);
 for(const [role,dir] of [['resistance',1],['support',-1]]){
  const v=z?.[role];if(!v)continue;
  const lo=v.lower_bound,hi=v.upper_bound,edge=dir===1?hi:lo;
  const meta={zoneId:v.zone_id,freshness:v.freshness_status,touches:v.evidence?.touch_count??null};
  if(dir*(p.close-edge)<=0&&dir*(c.close-edge)>0)push('ZONE_BREAK',dir,lo,hi,meta);
  const back=dir===1?lo:hi;
  if(touch(lo,hi)&&dir*(c.close-back)<0&&dir*(c.close-c.open)<0)push('ZONE_REACTION',-dir,lo,hi,meta);
 }
 // Independent fixed prior 12-bar range; research label, not a proven market regime.
 const b=w.slice(-13,-1),lo=Math.min(...b.map(x=>x.low)),hi=Math.max(...b.map(x=>x.high));
 if(hi-lo<=4*a&&hi-lo>=1.5*a){
  const tol=.25*a;
  for(const [dir,edge] of [[1,hi],[-1,lo]]){
   if(dir*(c.close-edge)>0)push('RANGE_BREAK',dir,edge-tol,edge+tol,{rangeWidthATR:(hi-lo)/a});
   const boundary=dir===1?lo:hi;
   if(touch(boundary-tol,boundary+tol)&&dir*(c.close-boundary)>tol&&dir*(c.close-c.open)>0&&c.close>=lo&&c.close<=hi)push('RANGE_REACTION',dir,boundary-tol,boundary+tol,{rangeWidthATR:(hi-lo)/a});
  }
 }
 return out;
}
function context(rows,t,step,n){const i=Math.floor((t-START)/step);const w=rows.slice(Math.max(0,i-n),i);return w.length===n?{returnPct:(w.at(-1).close/w[0].open-1)*100,high:Math.max(...w.map(x=>x.high)),low:Math.min(...w.map(x=>x.low)),lastCloseTime:w.at(-1).close_time_ms}:null}
async function predict(){
 const {m,rows}=load(),four=aggregate(rows,H4),hour=aggregate(rows,H1),daily=aggregate(rows,D);
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const runner=createReplayCoordinator(),records=[],counts={eligible:0,blocked:0,raw:0,overlap:0,edge:0},until={};let prior=null;
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),t=w.at(-1).close_time_ms;
  if(t<EVAL-H4)continue;
  const r=runner.analyze(input(w,m.symbol,'4h',dependencies));
  if(r.status!=='VALID'){counts.blocked++;prior=null;continue}
  if(t>=EVAL){counts.eligible++;
   const cs=prior?detect(prior,w):[];counts.raw+=cs.length;
   for(const c of cs){
    const key=c.kind+'|'+c.dir;
    if(t<(until[key]??-Infinity)){counts.overlap++;continue}
    const asOf=t+LAG,entry=Math.ceil(asOf/Q)*Q;
    if(entry+H*Q>END){counts.edge++;continue}
    until[key]=entry+H*Q;
    records.push({...c,t,asOf,entry,close:w.at(-1).close,regime:prior.regime?.regime??null,structure:prior.b2c.structure_state,
      context1h:context(hour,t,H1,24),context1d:context(daily,t,D,90)});
   }
  }
  prior=r;
 }
 write('seeds.json',{protocol:'PATTERN-PATH-v1',symbol:m.symbol,manifest:hash(bytes('manifest.json')),counts,records});
 fs.writeFileSync(path.join(DIR,'seeds.sha256'),hash(bytes('seeds.json'))+'\n');
 console.log(JSON.stringify({symbol:m.symbol,counts,seeds:records.length}));
}
function pathStats(r,b){
 assert.equal(b.length,H);const edge=r.dir===1?r.hi:r.lo,dir=r.dir,base=b[0].open;
 let touch=null,loss=null,reclaim=null,continuation=null,peak=0,trough=0;const marks={};
 for(let i=0;i<b.length;i++){
  const c=b[i],t=c.close_time_ms+LAG;assert.ok(c.open_time_ms>r.asOf);
  peak=Math.max(peak,dir===1?(c.high-base)/r.atr:(base-c.low)/r.atr);
  trough=Math.max(trough,dir===1?(base-c.low)/r.atr:(c.high-base)/r.atr);
  if(touch===null&&c.low<=r.hi&&c.high>=r.lo)touch=t;
  if(loss===null&&dir*(c.close-(dir===1?r.lo:r.hi))<0)loss=t;
  if(loss!==null&&t>loss&&reclaim===null&&dir*(c.close-edge)>0)reclaim=t;
  if(continuation===null&&dir*(c.close-edge)>=r.atr)continuation=t;
  if([4,16,48,96,192].includes(i+1))marks[(i+1)/4]={mfe:peak,mae:trough,closeR:dir*(c.close-base)/r.atr};
 }
 return {touch,loss,reclaim,continuation,marks};
}
function outcome(r,b){const dir=r.dir,entry=b[0].open,sl=entry-dir*r.atr,tp=entry+dir*2*r.atr;let exit=b.at(-1).close,status='TIMEOUT',ambiguous=false;
 if(sl<=0||tp<=0)return null;
 for(const c of b){
  if(dir*(c.open-sl)<=0){exit=c.open;status='SL';break}
  if(dir*(c.open-tp)>=0){exit=tp;status='TP';break}
  const s=dir===1?c.low<=sl:c.high>=sl,p=dir===1?c.high>=tp:c.low<=tp;
  if(s){exit=sl;status='SL';ambiguous=p;break}
  if(p){exit=tp;status='TP';break}
 }
 const grossR=dir*(exit-entry)/r.atr;
 return {status,ambiguous,grossR,net16:grossR-(entry+exit)*16/20000/r.atr,net32:grossR-(entry+exit)*32/20000/r.atr};
}
function evaluate(){
 const {m,rows}=load();assert.equal(hash(bytes('seeds.json')),bytes('seeds.sha256').toString().trim());
 const p=read('seeds.json');assert.equal(p.manifest,hash(bytes('manifest.json')));assert.equal(p.symbol,m.symbol);
 const byTime=new Map(rows.map((c,i)=>[c.open_time_ms,i])),records=[];
 for(const r of p.records){
  const i=byTime.get(r.entry),b=rows.slice(i,i+H);
  assert.ok(Number.isInteger(i)&&b.length===H&&b.at(-1).close_time_ms===r.entry+H*Q);
  records.push({...r,path:pathStats(r,b),baseline:outcome(r,b)});
 }
 write('report.json',{symbol:m.symbol,counts:p.counts,seedsSha:hash(bytes('seeds.json')),records});
}
function summarize(records){
 const n=records.length,mean=(a,f)=>a.length?a.reduce((s,r)=>s+f(r),0)/a.length:null,valid=records.filter(r=>r.baseline);
 return {n,touch:records.filter(r=>r.path.touch!==null).length,loss:records.filter(r=>r.path.loss!==null).length,reclaim:records.filter(r=>r.path.reclaim!==null).length,continuation:records.filter(r=>r.path.continuation!==null).length,
  horizons:Object.fromEntries([1,4,12,24,48].map(h=>[h,{mfe:mean(records,r=>r.path.marks[h].mfe),mae:mean(records,r=>r.path.marks[h].mae),closeR:mean(records,r=>r.path.marks[h].closeR)}])),
  baseline:{n:valid.length,tp:valid.filter(r=>r.baseline.status==='TP').length,sl:valid.filter(r=>r.baseline.status==='SL').length,ambiguous:valid.filter(r=>r.baseline.ambiguous).length,net16:mean(valid,r=>r.baseline.net16),net32:mean(valid,r=>r.baseline.net32)}};
}
function report(dir){
 const reports=SYMBOLS.map(s=>JSON.parse(fs.readFileSync(path.join(dir,'pattern-report-'+s,'report.json'))));assert.deepEqual(reports.map(r=>r.symbol),SYMBOLS);
 const all=reports.flatMap(r=>r.records.map(x=>({...x,symbol:r.symbol})));
 const summary={symbols:SYMBOLS,counts:reports.map(r=>({symbol:r.symbol,...r.counts})),patterns:Object.fromEntries(TYPES.map(k=>{const a=all.filter(x=>x.kind===k);return [k,{overall:summarize(a),byMonth:Object.fromEntries(Array.from({length:12},(_,i)=>stamp(Date.UTC(2025,i,1)).slice(0,7)).map(m=>[m,summarize(a.filter(x=>stamp(x.t).slice(0,7)===m))])),bySymbol:Object.fromEntries(SYMBOLS.map(s=>[s,summarize(a.filter(x=>x.symbol===s))]))}]}))};
 fs.writeFileSync('pattern-summary.json',JSON.stringify(summary,null,2)+'\n');for(const [kind,x] of Object.entries(summary.patterns))console.log(JSON.stringify({kind,...x.overall}));console.log(JSON.stringify({counts:summary.counts}));
}
function selftest(){
 const a=Array.from({length:H},(_,i)=>({open_time_ms:(i+1)*Q,close_time_ms:(i+2)*Q,open:100,high:101,low:99,close:100,volume_base:1,volume_quote:100}));
 const r={dir:1,lo:99.5,hi:100.5,atr:1,asOf:500};
 a[0]={...a[0],low:98,close:99};a[1]={...a[1],high:103,close:102};
 const x=pathStats(r,a);assert.ok(x.touch&&x.loss&&x.reclaim&&x.continuation);assert.equal(x.marks[48].mfe,3);assert.equal(x.marks[48].mae,2);
 assert.equal(outcome(r,a).status,'SL');assert.equal(aggregate(a,H1).length,47);assert.equal(summarize([]).n,0);
 console.log('PASS trajectory ordering, excursion, conservative stop and aggregate arithmetic');
}
if(require.main===module)Promise.resolve().then(()=>{const mode=process.argv[2];if(mode==='fetch')return fetchData(process.argv[3]);if(mode==='predict')return predict();if(mode==='evaluate')return evaluate();if(mode==='report')return report(process.argv[3]);if(mode==='selftest')return selftest();throw Error('unknown mode')}).catch(e=>{console.error(e);process.exitCode=1;});

module.exports={fetchData,load,aggregate,atr,zones,outcome,Q,H1,H4,D,START,EVAL,END,H,SYMBOLS};
