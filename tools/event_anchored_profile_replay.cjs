'use strict';
const R=require('./b2_historical_replay.cjs'),P=require('../src/analysis/event-anchored-profile-engine.mjs').default;
function study(rows,children,symbol,tf,lowerTf,R,P){
 const step=R.STEP[tf],ls=R.STEP[lowerTf],lag=R.LAG,byClose=new Map(children.map((x,i)=>[x.close_time_ms,i])),start=Date.UTC(2024,0,1),end=Date.UTC(2025,0,1);
 const stats={symbol,tf,lowerTf,attempts:0,valid:0,skippedNoEvent:0,blocked:{},maxBaseDiff:0,maxQuoteDiff:0,pocAbsPct:[],rangeBars:[],prefixChecks:0};
 const common=(a,t,tf,step,id)=>({candles:a.map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag})),cutoff:t+lag,intervalMs:step,timeframe:tf,symbol,providerId:'bybit-v5',venue:'bybit',marketType:'linear_perpetual',snapshotId:id,qualityStatus:'VALID'});
 for(let i=259;i<rows.length;i++){
  const t=rows[i].close_time_ms;if(t<start||t>=end||Math.floor(t/step)%(86400000*7/step)!==0)continue;
  const r=R.runStructure(rows.slice(i-259,i+1),symbol,tf,t+lag,`profile-${symbol}-${tf}-${t}`),e=r.c.events.filter(x=>['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH'].includes(x.event_type)&&x.available_at_ms<t+lag&&t+lag-x.available_at_ms<120*step).sort((a,b)=>b.available_at_ms-a.available_at_ms)[0];
  if(!e){stats.skippedNoEvent++;continue;}
  stats.attempts++;
  const j=byClose.get(t),first=byClose.get(e.breaking_candle_close_time_ms-step+ls);
  if(j===undefined||first===undefined){stats.blocked.CHILD_MISSING=(stats.blocked.CHILD_MISSING||0)+1;continue;}
  const parent=common(rows.slice(i-259,i+1),t,tf,step,r.snapshot.snapshot_id),lower=common(children.slice(first,j+1),t,lowerTf,ls,'lower-'+t);
  const x={parent,lower,anchor:{id:e.event_id,type:'STRUCTURAL_BREAK',symbol,timeframe:tf,snapshotId:parent.snapshotId,sourceAt:e.available_at_ms,availableAt:e.available_at_ms}};
  const p=P.analyze(x);if(p.status!=='VALID'){stats.blocked[p.reason]=(stats.blocked[p.reason]||0)+1;continue;}
  stats.valid++;stats.maxBaseDiff=Math.max(stats.maxBaseDiff,p.max_parent_base_difference);stats.maxQuoteDiff=Math.max(stats.maxQuoteDiff,p.max_parent_quote_difference);stats.pocAbsPct.push(Math.abs(p.poc_difference)/p.coarse.poc*100);stats.rangeBars.push(p.parent_count);
  const future=children[j+1];if(future){const q=P.analyze({...x,lower:{...lower,candles:lower.candles.concat({...future,closed:false,closeTime:future.close_time_ms+lag})}});if(JSON.stringify(p)!==JSON.stringify(q))throw Error('future changed profile');stats.prefixChecks++;}
 }
 const summary=a=>{const b=a.slice().sort((x,y)=>x-y);return b.length?{median:b[Math.floor(b.length/2)],max:b.at(-1)}:null;};stats.pocAbsPct=summary(stats.pocAbsPct);stats.rangeBars=summary(stats.rangeBars);return stats;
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


(async()=>{const out=[];for(const s of ['BTCUSDT','ETHUSDT'])for(const [tf,lt] of [['1d','4h'],['4h','1h'],['1d','1h']]){const a=await loadVerified(R.FILES[s][tf],tf),b=await loadVerified(R.FILES[s][lt],lt);out.push(study(a.rows,b.rows,s,tf,lt,R,P));}console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
