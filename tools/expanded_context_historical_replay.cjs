'use strict';
const R=require('./b2_historical_replay.cjs'),E=require('../src/analysis/expanded-context-engine.mjs').default;
function study(rows,other,symbol,tf,R,E){
 const step=R.STEP[tf],lag=R.LAG,byTime=new Map(other.map((c,i)=>[c.close_time_ms,i])),stats={symbol,tf,cutoffs:0,profile:0,profile_conservation_errors:0,profile_sensitivity_median_atr:null,avwap:0,fib:0,rs:0,scan:0,structural_events:0,zone_events:0,independent_levels:0,retest_states:{},raindrop_proxy:0};
 const sensitivity=[];
 const input=(a,s,cutoff)=>({symbol:s,timeframe:tf,intervalMs:step,cutoff,qualityStatus:'VALID',candles:a.map(c=>({...c,closed:true,closeTime:c.close_time_ms+lag}))});
 const check=(v,m)=>{if(!v)throw Error(m)};
 const start=Date.UTC(2024,0,1),end=Date.UTC(2025,0,1),stride=tf==='1d'?1:3;
 for(let i=259;i+23<rows.length;i++){
  const t=rows[i].close_time_ms;if(t<start||t>=end||Math.floor(t/step)%stride!==0)continue;
  const raw=rows.slice(i-259,i+1),x=input(raw,symbol,t+lag);
  const a=R.runStructure(raw,symbol,tf,t+lag,`expanded-${symbol}-${tf}-${t}`),z=R.runZones(a,symbol,tf);
  stats.cutoffs++;
  const p=E.volumeProfile(x),p2=E.volumeProfile({...x,bins:24});
  check(p.status==='VALID'&&p2.status==='VALID','profile invalid');
  const expected=raw.slice(-120).reduce((s,c)=>s+c.volume_base,0);
  check(Math.abs(p.total_volume-expected)<=1e-8*expected&&p.value_area_fraction>=.7-1e-10&&p.val<=p.poc&&p.poc<=p.vah,'profile invariant');
  const tr=raw.slice(-20).reduce((s,c,j)=>{const prev=raw[raw.length-21+j].close;return s+Math.max(c.high-c.low,Math.abs(c.high-prev),Math.abs(c.low-prev));},0)/20;
  if(tr>0)sensitivity.push(Math.abs(p.poc-p2.poc)/tr);
  stats.profile++;
  const piv=a.c.pivots.filter(p=>p.available_at_ms<=t+lag&&['SWING_HIGH','SWING_LOW'].includes(p.type)).sort((a,b)=>a.source_time_ms-b.source_time_ms);
  const last=piv.at(-1),prev=piv.slice(0,-1).reverse().find(p=>p.type!==last?.type&&p.source_time_ms<last.source_time_ms);
  if(last){const v=E.anchoredVWAP({...x,anchorSourceAt:last.source_time_ms+step+lag,anchorAvailableAt:last.available_at_ms});check(v.status==='VALID','vwap '+v.reason);const src=raw.filter(c=>c.open_time_ms>=last.source_time_ms),manual=src.reduce((s,c)=>s+c.volume_quote,0)/src.reduce((s,c)=>s+c.volume_base,0);check(Math.abs(v.vwap-manual)<1e-8*Math.max(1,manual),'vwap mismatch');stats.avwap++;}
  if(last&&prev&&((prev.type==='SWING_LOW')===(last.price>prev.price))&&last.price!==prev.price){const cv=p=>({type:p.type==='SWING_LOW'?'LOW':'HIGH',sourceAt:p.source_time_ms+step+lag,availableAt:p.available_at_ms,price:p.price});const f=E.fibonacci({...x,startPivot:cv(prev),endPivot:cv(last)});check(f.status==='VALID','fib '+f.reason);stats.fib++;}
  const j=byTime.get(t);if(j>=260){const b=input(other.slice(j-259,j+1),symbol==='BTCUSDT'?'ETHUSDT':'BTCUSDT',t+lag),r=E.relativeStrength(x,b);check(r.status==='VALID','rs');const inv=E.relativeStrength(b,x);check(Math.abs((1+r.relative_return)*(1+inv.relative_return)-1)<1e-10,'rs reciprocal');stats.rs++;check(E.scan([x],b).rows[0].status==='VALID','scanner');stats.scan++;}
  const ev=a.c.events.filter(e=>e.available_at_ms===t+lag&&/BREAK|BOS|CHOCH/.test(e.event_type));stats.structural_events+=ev.length;stats.zone_events+=z.e.lifecycles.filter(e=>e.breakout_available_at_ms===t+lag).length;
  for(const e of ev){const initial=E.structuralRetest({...x,event:e});check(initial.status==='VALID'&&initial.state==='WAITING_RETEST','structural '+initial.reason);const future=input(rows.slice(i-259,i+24),symbol,rows[i+23].close_time_ms+lag),out=E.structuralRetest({...future,event:e});check(out.status==='VALID'&&initial.buffer===out.buffer,'event drift');stats.independent_levels++;stats.retest_states[out.state]=(stats.retest_states[out.state]||0)+1;}
  if(tf==='4h'&&t%86400000===0){const r=E.raindrop({...x,candles:raw.slice(-6).map(c=>({...c,closed:true,closeTime:c.close_time_ms})),subbarsPerParent:6,parentClose:t});check(r.status==='VALID','raindrop '+r.reason);check(Math.abs(r.first.volume_base+r.second.volume_base-raw.slice(-6).reduce((s,c)=>s+c.volume_base,0))<1e-8*Math.max(1,r.first.volume_base+r.second.volume_base),'half volume');stats.raindrop_proxy++;}
 }
 sensitivity.sort((a,b)=>a-b);stats.profile_sensitivity_median_atr=sensitivity[Math.floor(sensitivity.length/2)]??null;return stats;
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
(async()=>{const out=[];for(const tf of ['1d','4h','1h']){const symbols=['BTCUSDT','ETHUSDT'];const rows=await Promise.all(symbols.map(s=>loadVerified(R.FILES[s][tf],tf)));for(let i=0;i<2;i++)out.push(study(rows[i].rows,rows[1-i].rows,symbols[i],tf,R,E));}console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
