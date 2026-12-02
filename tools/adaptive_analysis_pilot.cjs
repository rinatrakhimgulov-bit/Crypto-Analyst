'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const P=require('./pattern_path_pilot.cjs');
const {DIR,hash,write,read,bytes,input,LAG,WARM}=require('./stage_f_pilot.cjs');
const {Q,H1,H4,D,START,EVAL,END,H,SYMBOLS}=P;
const MODES=['A_BOTH','B_FIXED_1H','C_ADAPTIVE'];
const stamp=t=>new Date(t).toISOString();
const sign=s=>s==='UP'?1:s==='DOWN'?-1:0;
const favorable=(s,c)=>s.dir*(c.close-(s.dir===1?s.hi:s.lo))>0;
const loss=(s,c)=>s.dir*(c.close-(s.dir===1?s.lo:s.hi))<0;
const hardLoss=(s,c)=>s.dir*(c.close-(s.dir===1?s.lo:s.hi))<-.5*s.atr;
function seed(prior,w,daily,t){
 if(prior?.status!=='VALID')return null;
 const dir=sign(prior.b2c.structure_state);if(!dir)return null;
 const c=w.at(-1),p=w.at(-2),a=P.atr(w.slice(0,-1));
 if(!(a>0))return null;
 const z=P.zones(prior)?.[dir===1?'support':'resistance'];
 if(!z)return null;
 const lo=z.lower_bound,hi=z.upper_bound;
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<=0||hi<lo)return null;
 // Impulse preceding touch; a fixed research definition, not an engine assertion.
 if(dir*(p.close-w.at(-5).close)<a)return null;
 if(c.low>hi||c.high<lo)return null;
 const n=Math.floor((t-START)/D),d=daily.slice(Math.max(0,n-90),n);
 if(d.length!==90||d.at(-1).close_time_ms>t||dir*(d.at(-1).close-d[0].open)<=0)return null;
 const s={t,asOf:t+LAG,dir,lo,hi,atr:a,zoneId:z.zone_id,structure:prior.b2c.structure_state,
  dailyAsOf:d.at(-1).close_time_ms+LAG,deep:false};
 if(hardLoss(s,c))return null;s.deep=loss(s,c);
 return s;
}
function state(s){return {deep:s.deep,done:false,last15:null,last1h:null,decisions:{},trace:[],calls:Object.fromEntries(MODES.map(m=>[m,{hour:0,quarter:0}]))}}
function step(s,st,c,hourCheck){
 const t=c.close_time_ms+LAG;
 assert.ok(t>s.asOf,'future closed observation only');
 if(st.done)return;
 if(hardLoss(s,c)){st.done=true;st.trace.push({t,event:'INVALIDATED'});return}
 if(loss(s,c)&&!st.deep){st.deep=true;st.trace.push({t,event:'LOSS_SWITCH_TO_1H'});}
 const quarterWanted=!st.decisions.A_BOTH||(!st.decisions.C_ADAPTIVE&&!st.deep);
 const hourWanted=(!st.decisions.A_BOTH||!st.decisions.B_FIXED_1H||(!st.decisions.C_ADAPTIVE&&st.deep))&&c.close_time_ms%H1===0;
 if(!st.decisions.A_BOTH)st.calls.A_BOTH.quarter++;
 if(!st.decisions.C_ADAPTIVE&&!st.deep)st.calls.C_ADAPTIVE.quarter++;
 if(quarterWanted){st.last15=favorable(s,c)&&s.dir*(c.close-c.open)>0?t:null;}
 if(hourWanted){
  for(const m of MODES)if(!st.decisions[m]&&(m!=='C_ADAPTIVE'||st.deep))st.calls[m].hour++;
  st.last1h=hourCheck()===true?t:null;
 }
 const q=st.last15===t,h=st.last1h!==null&&t-st.last1h<H1;
 function decide(m,route){if(st.decisions[m])return;const entry=Math.ceil(t/Q)*Q;assert.ok(entry>t);st.decisions[m]={asOf:t,entry,route};st.trace.push({t,event:'CONFIRM',mode:m,route});}
 if(q&&h)decide('A_BOTH','1H+15M');
 if(h)decide('B_FIXED_1H','1H');
 if(st.deep?(st.last1h===t&&favorable(s,c)):q)decide('C_ADAPTIVE',st.deep?'1H':'15M');
 if(MODES.every(m=>st.decisions[m]))st.done=true;
}
async function predict(){
 const {m,rows}=P.load(),four=P.aggregate(rows,H4),hour=P.aggregate(rows,H1),daily=P.aggregate(rows,D);
 const {createReplayCoordinator,dependencies}=await import('./stage_f_coordinator.mjs');
 const runner=createReplayCoordinator(),hourRunner=createReplayCoordinator(),hourCache=new Map();
 let prior=null,until=-Infinity;const records=[],counts={eligible:0,blocked:0,candidates:0,cooldown:0,edge:0,hourNativeCalls:0,hourBlocked:0};
 for(let i=WARM-1;i<four.length;i++){
  const w=four.slice(i-WARM+1,i+1),t=w.at(-1).close_time_ms;
  if(t<EVAL-H4)continue;
  const r=runner.analyze(input(w,m.symbol,'4h',dependencies));
  if(r.status!=='VALID'){counts.blocked++;prior=null;continue}
  if(t>=EVAL){counts.eligible++;const s=seed(prior,w,daily,t);
   if(s){counts.candidates++;
    if(t<until)counts.cooldown++;
    else if(t+24*H1+H*Q+2*Q>END)counts.edge++;
    else{
     // Shared 24h confirmation window + 48h maximum trade window. No overlapping seeds per symbol.
     until=t+24*H1+H*Q+2*Q;const st=state(s),j=Math.floor((t-START)/Q);
     for(const c of rows.slice(j,j+96)){
      const hourCheck=()=>{
       const k=Math.floor((c.close_time_ms-START)/H1),hw=hour.slice(k-WARM,k);
       assert.equal(hw.length,WARM);assert.equal(hw.at(-1).close_time_ms,c.close_time_ms);
       if(!hourCache.has(k)){const z=hourRunner.analyze(input(hw,m.symbol,'1h',dependencies));counts.hourNativeCalls++;if(z.status!=='VALID')counts.hourBlocked++;hourCache.set(k,z.status==='VALID'?sign(z.b2c.structure_state):0);}
       return hourCache.get(k)===s.dir&&favorable(s,hw.at(-1));
      };
      step(s,st,c,hourCheck);if(st.done)break;
     }
     records.push({...s,decisions:st.decisions,trace:st.trace,calls:st.calls});
    }
   }
  }prior=r;
 }
 write('adaptive-predictions.json',{protocol:'AAC-CONTINUATION-v1.1',symbol:m.symbol,manifest:hash(bytes('manifest.json')),counts,records});
 fs.writeFileSync(path.join(DIR,'adaptive-predictions.sha256'),hash(bytes('adaptive-predictions.json'))+'\n');
 console.log(JSON.stringify({symbol:m.symbol,counts,seeds:records.length,accepted:Object.fromEntries(MODES.map(x=>[x,records.filter(r=>r.decisions[x]).length]))}));
}
function evaluate(){
 const {m,rows}=P.load(),p=read('adaptive-predictions.json');
 assert.equal(hash(bytes('adaptive-predictions.json')),bytes('adaptive-predictions.sha256').toString().trim());
 assert.equal(p.manifest,hash(bytes('manifest.json')));assert.equal(m.symbol,p.symbol);
 const records=p.records.map(s=>({...s,results:Object.fromEntries(MODES.map(mode=>{
  const d=s.decisions[mode];if(!d)return [mode,null];const j=(d.entry-START)/Q,b=rows.slice(j,j+H);
  assert.ok(Number.isInteger(j)&&b.length===H&&b[0].open_time_ms>d.asOf&&b.at(-1).close_time_ms===d.entry+H*Q);
  return [mode,P.outcome(s,b)];
 }))}));
 write('adaptive-report.json',{symbol:m.symbol,counts:p.counts,predictionSha:hash(bytes('adaptive-predictions.json')),records});
}
function summarize(rows,mode){
 const taken=rows.filter(s=>s.results[mode]),n=taken.length,mean=(a,f)=>a.length?a.reduce((s,x)=>s+f(x),0)/a.length:null;
 return {seeds:rows.length,trades:n,wait:rows.length-n,tp:taken.filter(s=>s.results[mode].status==='TP').length,sl:taken.filter(s=>s.results[mode].status==='SL').length,
 net16:mean(taken,s=>s.results[mode].net16),net32:mean(taken,s=>s.results[mode].net32),
 net16PerSeed:mean(rows,s=>s.results[mode]?.net16??0),net32PerSeed:mean(rows,s=>s.results[mode]?.net32??0),
 delayHours:mean(taken,s=>(s.decisions[mode].entry-s.t)/H1),
 hourCalls:rows.reduce((n,s)=>n+s.calls[mode].hour,0),quarterCalls:rows.reduce((n,s)=>n+s.calls[mode].quarter,0),
 routes:Object.fromEntries(['1H','15M','1H+15M'].map(r=>[r,taken.filter(s=>s.decisions[mode].route===r).length]))};
}
function report(dir){
 const reports=SYMBOLS.map(s=>JSON.parse(fs.readFileSync(path.join(dir,'adaptive-report-'+s,'adaptive-report.json'))));
 assert.deepEqual(reports.map(r=>r.symbol),SYMBOLS);
 const rows=reports.flatMap(r=>r.records.map(s=>({...s,symbol:r.symbol})));
 const summary={protocol:'AAC-CONTINUATION-v1.1',counts:reports.map(r=>({symbol:r.symbol,...r.counts})),models:Object.fromEntries(MODES.map(mode=>[mode,{
 overall:summarize(rows,mode),bySymbol:Object.fromEntries(SYMBOLS.map(s=>[s,summarize(rows.filter(r=>r.symbol===s),mode)])),
 byMonth:Object.fromEntries(Array.from({length:12},(_,i)=>stamp(Date.UTC(2025,i,1)).slice(0,7)).map(m=>[m,summarize(rows.filter(r=>stamp(r.t).slice(0,7)===m),mode)]))
 }]))};fs.writeFileSync('adaptive-summary.json',JSON.stringify(summary,null,2)+'\n');
 for(const [mode,x] of Object.entries(summary.models))console.log(JSON.stringify({mode,...x.overall}));console.log(JSON.stringify({counts:summary.counts}));
}
function selftest(){
 const s={t:0,asOf:LAG,dir:1,lo:99,hi:101,atr:4,deep:false},c=(n,open,close)=>({close_time_ms:n*Q,open,close});
 let st=state(s);step(s,st,c(1,100,102),()=>{throw Error('wrong dispatch')});
 assert.equal(st.decisions.C_ADAPTIVE.route,'15M');assert.ok(!st.decisions.B_FIXED_1H);
 step(s,st,c(4,100,103),()=>true);assert.equal(st.decisions.A_BOTH.route,'1H+15M');assert.equal(st.decisions.B_FIXED_1H.route,'1H');
 st=state(s);step(s,st,c(1,100,98),()=>false);assert.equal(st.deep,true);
 step(s,st,c(2,100,102),()=>false);assert.ok(!st.decisions.C_ADAPTIVE);
 step(s,st,c(4,101,103),()=>true);assert.equal(st.decisions.C_ADAPTIVE.route,'1H');
 // A prior positive 1h close cannot confirm recovery after a new loss.
 st=state(s);step(s,st,c(4,104,103),()=>true);
 assert.ok(st.decisions.B_FIXED_1H&&!st.decisions.C_ADAPTIVE);
 step(s,st,c(5,100,98),()=>false);assert.ok(st.deep&&!st.decisions.C_ADAPTIVE);
 step(s,st,c(6,100,102),()=>false);assert.ok(!st.decisions.C_ADAPTIVE);
 step(s,st,c(8,101,103),()=>true);assert.equal(st.decisions.C_ADAPTIVE.asOf,8*Q+LAG);
 st=state(s);step(s,st,c(1,100,96),()=>false);assert.ok(st.done&&!Object.keys(st.decisions).length);
 const short={...s,dir:-1};st=state(short);step(short,st,c(1,100,98),()=>false);assert.equal(st.decisions.C_ADAPTIVE.route,'15M');
 assert.throws(()=>step(s,state(s),c(0,100,102),()=>false));
 assert.equal(summarize([],MODES[0]).net16,null);
 console.log('PASS adaptive dispatch, loss escalation, symmetric direction, causal entry, invalidation and empty statistics');
}
if(require.main===module)Promise.resolve().then(()=>{switch(process.argv[2]){case 'selftest':return selftest();case 'fetch':return P.fetchData(process.argv[3]);case 'predict':return predict();case 'evaluate':return evaluate();case 'report':return report(process.argv[3]);default:throw Error('unknown mode')}}).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={step,state,selftest};
