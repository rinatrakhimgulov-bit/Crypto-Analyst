'use strict';
const R=require('./b2_historical_replay.cjs'),O=require('../src/analysis/anchored-vwap-orchestrator.mjs').default,E=require('../src/analysis/anchored-vwap-engine.mjs').default;
function study(rows,symbol,tf,R,O,E){
 const step=R.STEP[tf],lag=R.LAG,start=Date.UTC(2024,0,1),end=Date.UTC(2024,3,1),anchors=[],records=[],collected=new Set(),stats={symbol,tf,cutoffs:0,types:{},excluded:{},replayChecks:0,referenceChecks:0,prefixChecks:0,displayMax:0,activeMax:0,terminal:{},futurePointErrors:0,contextChecks:0,breakVolumeChecks:0,retestVolumeChecks:0};
 const compared=new Set(),changed=new Set(),material=new Set();
 stats.retestConsistency={cutoffs:0,observedAppearances:0,matchedAppearances:0,changedAppearances:0,absentAppearances:0,reconstructedOnlyAppearances:0,byComparison:{},
  independent:{exactLifecycleAppearances:0,unpairedAppearances:0,geometryChangedAppearances:0,policyChangedAppearances:0,stateChangedAppearances:0,terminalTimeChangedAppearances:0,materialChangedAppearances:0,materialWithGeometryOrPolicyAppearances:0,materialWithoutGeometryOrPolicyAppearances:0,statePairs:{},examples:[]}};
 let first=-1,last=-1,previous=null;
 const check=(v,m)=>{if(!v)throw Error(m)};
 const c=(row)=>({...row,canonical_symbol:symbol,timeframe:tf,market_type:'linear_perpetual',closed_state:'TIME_DERIVED'});
 for(let i=259;i<rows.length;i++){
  const t=rows[i].close_time_ms;if(t<start||t>=end)continue;if(first<0)first=i-259;last=i;
  const r=R.runStructure(rows.slice(i-259,i+1),symbol,tf,t+lag,`avwap-${symbol}-${tf}-${t}`),z=R.runZones(r,symbol,tf),input={snapshot:r.snapshot,quality_report:r.quality,timeframe:tf,structure:r.c,zone_lifecycles:z.e,priorZoneRecords:records};
  const v=O.collect(input);check(v.status==='VALID','collect '+v.reason);stats.cutoffs++;
  const ctx=v.context;
  check(ctx.squeeze.status==='VALID'&&ctx.squeeze.direction===null&&ctx.squeeze.available_at===t+lag,'squeeze context');
  check(ctx.volume.status==='VALID'&&ctx.volume.direction===null&&ctx.volume.available_at===t+lag,'volume context');
  check(ctx.profile.status==='VALID'&&ctx.profile.method==='UNIFORM_OHLC_RANGE_ESTIMATE_NOT_TRADE_PROFILE','profile disclosure');
  stats.contextChecks++;
  const audit=ctx.retest_consistency,a=stats.retestConsistency;
  check(audit&&audit.scope==='OBSERVED_IN_ACTIVE_FROZEN_WINDOW'&&audit.observed===audit.matched+audit.changed+audit.absent,'retest audit accounting');
  a.cutoffs++;a.observedAppearances+=audit.observed;a.matchedAppearances+=audit.matched;a.changedAppearances+=audit.changed;a.absentAppearances+=audit.absent;a.reconstructedOnlyAppearances+=audit.reconstructedOnly;
  const recordById=new Map([...records,...v.zoneRecords].map(x=>[x.lifecycleId,x]));
  const rollingByEvent=new Map();
  for(const l of z.e.lifecycles){const group=rollingByEvent.get(l.breakout_event_id)||[];group.push(l);rollingByEvent.set(l.breakout_event_id,group);}
  const independent=a.independent;
  for(const entry of audit.entries){
   check(entry.frozenAvailableAt==null||entry.frozenAvailableAt<=t+lag,'future frozen retest');
   compared.add(entry.lifecycleId);
   if(!['MATCH','NOT_IN_ROLLING_WINDOW'].includes(entry.comparison))changed.add(entry.lifecycleId);
   a.byComparison[entry.comparison]=(a.byComparison[entry.comparison]||0)+1;
   // Compare outcomes independently of the original mutually exclusive diagnostic priority.
   // Changed membership is not treated as an outcome mismatch: there is no unique paired zone.
   const group=rollingByEvent.get(entry.eventId)||[],l=group.length===1&&group[0].lifecycle_id===entry.lifecycleId?group[0]:null;
   if(!l){independent.unpairedAppearances++;continue;}
   const rec=recordById.get(entry.lifecycleId);check(rec,'missing original frozen record');
   independent.exactLifecycleAppearances++;
   const geometry=l.historical_zone?.lower_bound!==rec.lower||l.historical_zone?.upper_bound!==rec.upper;
   const policy=l.touch_tolerance_price!==rec.touchTolerance||l.success_buffer_price!==rec.successBuffer||l.failure_buffer_price!==rec.failureBuffer||l.retest_window_bars!==rec.retestWindow||l.confirmation_window_bars!==rec.confirmationWindow;
   const state=l.status!==entry.frozenState;
   const terminalTime=!state&&['RETEST_SUCCESSFUL','RETEST_FAILED'].includes(entry.frozenState)&&l.confirmation?.available_at_ms!==entry.frozenAvailableAt;
   const pair=entry.frozenState+' -> '+l.status;
   independent.statePairs[pair]=(independent.statePairs[pair]||0)+1;
   if(geometry)independent.geometryChangedAppearances++;
   if(policy)independent.policyChangedAppearances++;
   if(state)independent.stateChangedAppearances++;
   if(terminalTime)independent.terminalTimeChangedAppearances++;
   check(entry.comparison===(geometry||policy?'GEOMETRY_OR_POLICY_CHANGED':state||terminalTime?'STATE_OR_TIME_CHANGED':'MATCH'),'independent retest diagnostic disagrees with original priority');
   if(state||terminalTime){
    independent.materialChangedAppearances++;material.add(entry.lifecycleId);
    if(geometry||policy)independent.materialWithGeometryOrPolicyAppearances++;else independent.materialWithoutGeometryOrPolicyAppearances++;
    if(independent.examples.length<8)independent.examples.push({cutoff:t+lag,eventId:entry.eventId,lifecycleId:entry.lifecycleId,frozenState:entry.frozenState,rollingState:l.status,frozenAvailableAt:entry.frozenAvailableAt,rollingConfirmationAt:l.confirmation?.available_at_ms??null,geometryChanged:geometry,policyChanged:policy});
   }
  }
  if(ctx.latest_break_volume?.metrics){
   const b=ctx.latest_break_volume.metrics,j=rows.findIndex(x=>x.close_time_ms+lag===b.at);
   const med=key=>{const a=rows.slice(j-20,j).map(x=>x[key]).sort((a,b)=>a-b);return(a[9]+a[10])/2;};
   for(const [key,field] of [['volume_base','base_ratio'],['volume_quote','quote_ratio']]){const m=med(key);check(m>0?Math.abs(b[field]-rows[j][key]/m)<1e-10:b[field]===null,'event volume ratio');}
   check(b.at<=t+lag,'future volume context');stats.breakVolumeChecks++;
  }
  if(ctx.retest_volume){
   const q=ctx.retest_volume,at=x=>rows.find(y=>y.close_time_ms+lag===x),b=at(q.breakAt),touch=at(q.touchAt),confirm=at(q.confirmedAt);
   check(q.breakAt<q.touchAt&&q.touchAt<=q.confirmedAt&&q.confirmedAt<=t+lag,'retest volume time');
   for(const [key,touchKey,confirmKey] of [['volume_base','touch_base_ratio','confirm_base_ratio'],['volume_quote','touch_quote_ratio','confirm_quote_ratio']]){
    check(b[key]>0?Math.abs(q[touchKey]-touch[key]/b[key])<1e-10:q[touchKey]===null,'touch volume');
    check(b[key]>0?Math.abs(q[confirmKey]-confirm[key]/b[key])<1e-10:q[confirmKey]===null,'confirmation volume');
   }
   stats.retestVolumeChecks++;
  }
  for(const a of v.anchors){check(!collected.has(a.anchorId),'duplicate collected anchor');collected.add(a.anchorId);anchors.push(a);stats.types[a.type]=(stats.types[a.type]||0)+1;}
  records.push(...v.zoneRecords);for(const x of v.excluded)stats.excluded[x.reason]=(stats.excluded[x.reason]||0)+1;
  if(stats.cutoffs%5!==0&&i+1<rows.length&&rows[i+1].close_time_ms<end)continue;
  const retained=rows.slice(first,i+1).map(c),result=O.replay({...input,priorAnchors:anchors,priorZoneRecords:records,retainedCandles:retained});check(result.status==='VALID'||result.status==='PARTIAL','replay '+JSON.stringify(result).slice(0,300));const w=result.vwap;
  stats.replayChecks++;stats.displayMax=Math.max(stats.displayMax,w.display.length);stats.activeMax=Math.max(stats.activeMax,w.active.length);
  for(const a of w.active){const source=retained.filter(x=>x.close_time_ms+lag>=a.sourceAt);const b=source.reduce((n,x)=>n+x.volume_base,0),q=source.reduce((n,x)=>n+x.volume_quote,0);check(b===0?a.vwap===null:Math.abs(a.vwap-q/b)<=1e-8*Math.max(1,q/b),'direct sum');stats.referenceChecks++;}
  for(const a of [...w.active,...w.history])check(w.series[a.anchorId].every(p=>p.at>=a.availableAt&&p.at<=t+lag),'future point');
  if(previous){check(JSON.stringify(previous.transitions)===JSON.stringify(w.transitions.filter(x=>x.at<=previous.available_at)),'transition rewrite');for(const [id,points] of Object.entries(previous.series)){check(JSON.stringify(points)===JSON.stringify(w.series[id].filter(p=>p.at<=previous.available_at)),'point rewrite');stats.prefixChecks++;}}
  previous=w;
 }
 if(previous){for(const k of previous.history)stats.terminal[k.status]=(stats.terminal[k.status]||0)+1;stats.finalActive=previous.active.length;stats.finalHistory=previous.history.length;}
 stats.retestConsistency.uniqueObservedLifecycles=compared.size;stats.retestConsistency.uniqueChangedLifecycles=changed.size;
 const a=stats.retestConsistency,d=a.independent;
 d.uniqueMaterialChangedLifecycles=material.size;
 check(d.exactLifecycleAppearances+d.unpairedAppearances===a.observedAppearances,'independent paired accounting');
 check(d.materialChangedAppearances===d.stateChangedAppearances+d.terminalTimeChangedAppearances,'independent material accounting');
 check(d.materialChangedAppearances===d.materialWithGeometryOrPolicyAppearances+d.materialWithoutGeometryOrPolicyAppearances,'independent material geometry accounting');
 check(Object.values(d.statePairs).reduce((n,v)=>n+v,0)===d.exactLifecycleAppearances,'independent state-pair accounting');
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

(async()=>{const out=[];for(const tf of ['1d','4h','1h'])for(const s of ['BTCUSDT','ETHUSDT']){const {rows}=await loadVerified(R.FILES[s][tf],tf);out.push(study(rows,s,tf,R,O,E));}console.log(JSON.stringify(out,null,2));})().catch(e=>{console.error(e);process.exitCode=1;});
