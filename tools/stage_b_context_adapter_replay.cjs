'use strict';
const R=require('./b2_historical_replay.cjs'),A=require('../src/analysis/stage-b-context-adapter.mjs').default,T=require('../src/analysis/technical-vision-engine.mjs').default;
function study(rows,other,symbol,tf,R,A,T){
 const stats={symbol,tf,cutoffs:0,valid:0,parity:0,eventProjections:0,negativeChecks:0,eventTamperChecks:0,pivotTamperChecks:0,benchmarkChecks:0,benchmarkTamperChecks:0,modules:{}};const step=R.STEP[tf],lag=R.LAG,byTime=new Map(other.map((c,i)=>[c.close_time_ms,i]));
 const check=(v,m)=>{if(!v)throw Error(m)};
 const start=Date.UTC(2024,0,1),end=Date.UTC(2025,0,1),stride=86400000*7/step;
 for(let i=259;i<rows.length;i++){const t=rows[i].close_time_ms;if(t<start||t>=end||Math.floor(t/step)%stride!==0)continue;
 const r=R.runStructure(rows.slice(i-259,i+1),symbol,tf,t+lag,`adapter-${symbol}-${tf}-${t}`),input={snapshot:r.snapshot,quality_report:r.quality,timeframe:tf,structure:r.c};
 const result=A.analyze(input);stats.cutoffs++;
 check(result.status==='VALID','adapter blocked '+result.reason);stats.valid++;stats.eventProjections+=result.structural_retests.length;
 const v=T.analyze({snapshot_id:r.snapshot.snapshot_id,symbol,timeframe:tf,analysis_as_of_ms:t+lag,structure:r.c});
 check(JSON.stringify(v)===JSON.stringify(result.vision),'vision parity');stats.parity++;
 for(const [k,v] of Object.entries(result.modules)){const key=k+':'+v.status;stats.modules[key]=(stats.modules[key]||0)+1;}
 check(A.analyze({...input,quality_report:{...r.quality,symbol:'WRONG'}}).status==='BLOCKED','wrong quality accepted');
 check(A.analyze({...input,structure:{...r.c,snapshot_id:'WRONG'}}).status==='BLOCKED','wrong structure accepted');
 const last=r.snapshot.candles_by_timeframe[tf].at(-1);const modified={...r.snapshot,candles_by_timeframe:{[tf]:r.snapshot.candles_by_timeframe[tf].slice(0,-1).concat({...last,close_time_ms:t+step})}};
 check(A.analyze({...input,snapshot:modified}).status==='BLOCKED','future candle accepted');stats.negativeChecks+=3;
 const e=r.c.events.find(x=>['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH'].includes(x.event_type));
 if(e){const events=r.c.events.map(x=>x===e?{...e,level_price:e.level_price*1.01}:x);check(A.analyze({...input,structure:{...r.c,events}}).status==='BLOCKED','altered event accepted');stats.eventTamperChecks++;}
 const p=r.c.sequence_history[0];if(p){const sequence_history=r.c.sequence_history.map(x=>x===p?{...p,available_at_ms:t+step}:x);check(A.analyze({...input,structure:{...r.c,sequence_history}}).status==='BLOCKED','future pivot accepted');stats.pivotTamperChecks++;}
 const j=byTime.get(t);if(j>=259){const b=R.runStructure(other.slice(j-259,j+1),symbol==='BTCUSDT'?'ETHUSDT':'BTCUSDT',tf,t+lag,`bench-${symbol}-${tf}-${t}`);const benchmark={snapshot:b.snapshot,quality_report:b.quality,timeframe:tf};
 const withBenchmark=A.analyze({...input,benchmark});check(withBenchmark.status==='VALID'&&withBenchmark.modules.relative_strength.status==='VALID','benchmark blocked');
 check(JSON.stringify(withBenchmark.vision)===JSON.stringify(v),'benchmark changed vision');stats.benchmarkChecks++;
 const wrong={...benchmark,snapshot:{...b.snapshot,provider_metadata:{...b.snapshot.provider_metadata,venue:'WRONG'}}};check(A.analyze({...input,benchmark:wrong}).modules.relative_strength.status==='UNAVAILABLE','wrong venue accepted');stats.benchmarkTamperChecks++;
 }
 }
 return stats;
}
const fs=require('node:fs'),path=require('node:path');
async function loadVerified(file,tf){
 const dir=process.argv[2];if(!dir)return R.loadRows(file,tf);
 const step=R.STEP[tf],lines=fs.readFileSync(path.join(dir,file),'utf8').trim().split(/\r?\n/);
 if(lines.shift()!=='timestamp,open,high,low,close,volume,turnover,timestamp_string')throw Error('archive header');
 const rows=lines.map((l,i)=>{const a=l.split(','),[open_time_ms,open,high,low,close,volume_base,volume_quote]=a.slice(0,7).map(Number);
 if(a.length!==8||!Number.isSafeInteger(open_time_ms)||open_time_ms%step||![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||high<Math.max(open,close)||low>Math.min(open,close)||![volume_base,volume_quote].every(v=>Number.isFinite(v)&&v>=0))throw Error('archive row '+i);
 return {open_time_ms,close_time_ms:open_time_ms+step,open,high,low,close,volume_base,volume_quote};});
 if(rows.length<260||rows.some((c,i)=>i&&c.open_time_ms-rows[i-1].open_time_ms!==step))throw Error('archive gaps');
 return {rows};
}

(async()=>{const out=[];for(const tf of ['1d','4h','1h']){const symbols=['BTCUSDT','ETHUSDT'];const rows=await Promise.all(symbols.map(s=>loadVerified(R.FILES[s][tf],tf)));for(let i=0;i<2;i++)out.push(study(rows[i].rows,rows[1-i].rows,symbols[i],tf,R,A,T));}console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
