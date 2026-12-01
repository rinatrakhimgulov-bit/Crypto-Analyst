(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./expanded-context-engine.js'));else if(root)root.EventAnchoredProfileEngine=factory(root.ExpandedContextEngine);})(typeof globalThis!=='undefined'?globalThis:this,function createProfile(E){
 'use strict';
 const VERSION='0.1.0-event-anchored-profile-research',steps={'1h':3600000,'4h':14400000,'1d':86400000},lag=500;
 const fail=reason=>({status:'INVALID',reason,engine_version:VERSION,research_only:true});
 const near=(a,b,tol)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b));
 function analyze(input){
  const p=input?.parent,l=input?.lower,a=input?.anchor;
  if(!p||!l||!a||p.qualityStatus!=='VALID'||l.qualityStatus!=='VALID'||!p.snapshotId||!l.snapshotId||!p.providerId||!p.venue||!p.marketType||!p.symbol||['providerId','venue','marketType','symbol','cutoff'].some(k=>p[k]!==l[k])||!Number.isSafeInteger(p.cutoff)||steps[p.timeframe]!==p.intervalMs||steps[l.timeframe]!==l.intervalMs||p.intervalMs<=l.intervalMs||p.intervalMs%l.intervalMs||!Array.isArray(p.candles)||!Array.isArray(l.candles))return fail('SCOPE');
  if(typeof a.id!=='string'||!a.id||!['STRUCTURAL_BREAK','SIGNIFICANT_SWING','ZONE_BREAK','ZONE_RETEST'].includes(a.type)||a.symbol!==p.symbol||a.timeframe!==p.timeframe||a.snapshotId!==p.snapshotId||!Number.isSafeInteger(a.sourceAt)||!Number.isSafeInteger(a.availableAt)||a.sourceAt>a.availableAt||a.availableAt>p.cutoff)return fail('ANCHOR_SCOPE');
  const get=(x,step)=>{const arr=x.candles.filter(c=>Number.isSafeInteger(c?.closeTime)&&c.closeTime<=p.cutoff);if(x.candles.some(c=>!Number.isSafeInteger(c?.closeTime))||!arr.length||arr.some((c,i)=>c.closed!==true||(c.closeTime-lag)%step||i&&c.closeTime-arr[i-1].closeTime!==step||![c.open,c.high,c.low,c.close].every(v=>Number.isFinite(v)&&v>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||![c.volume_base,c.volume_quote].every(v=>Number.isFinite(v)&&v>=0)||(c.volume_base===0)!==(c.volume_quote===0)))return null;return arr;};
  const parents=get(p,p.intervalMs),lower=get(l,l.intervalMs);if(!parents||!lower)return fail('CANDLES');
  const end=parents.at(-1).closeTime;if(p.cutoff-end>=p.intervalMs||p.cutoff-lower.at(-1).closeTime>=l.intervalMs)return fail('STALE');
  const i=parents.findIndex(c=>c.closeTime===a.sourceAt);if(i<0||!parents.some(c=>c.closeTime===a.availableAt))return fail('ANCHOR_MISSING');
  const range=parents.slice(i);if(range.length<2||range.length>120)return fail('RANGE_LENGTH');
  const childCount=p.intervalMs/l.intervalMs,lowerMap=new Map(lower.map(c=>[c.closeTime,c])),children=[];
  let maxVolumeDiff=0,maxQuoteDiff=0;
  for(const c of range){
   const parts=[];for(let j=childCount-1;j>=0;j--){const sub=lowerMap.get(c.closeTime-j*l.intervalMs);if(!sub)return fail('CHILD_MISSING');parts.push(sub);}
   const base=parts.reduce((s,x)=>s+x.volume_base,0),quote=parts.reduce((s,x)=>s+x.volume_quote,0);
   if(!near(c.open,parts[0].open,1e-8)||!near(c.close,parts.at(-1).close,1e-8)||!near(c.high,Math.max(...parts.map(x=>x.high)),1e-8)||!near(c.low,Math.min(...parts.map(x=>x.low)),1e-8))return fail('PARENT_OHLC_MISMATCH');
   if(!near(c.volume_base,base,1e-5)||!near(c.volume_quote,quote,1e-5))return fail('PARENT_VOLUME_MISMATCH');
   maxVolumeDiff=Math.max(maxVolumeDiff,Math.abs(c.volume_base-base));maxQuoteDiff=Math.max(maxQuoteDiff,Math.abs(c.volume_quote-quote));children.push(...parts);
  }
  // The range ends at the latest fully closed parent; younger lower bars are deliberately excluded.
  const bins=input.bins??48;
  const coarse=E.volumeProfile({...p,candles:range,cutoff:end,lookback:range.length,bins});
  const refined=E.volumeProfile({...l,candles:children,cutoff:end,lookback:children.length,bins});
  if(coarse.status!=='VALID'||refined.status!=='VALID')return fail('PROFILE_CALCULATION');
  if(!near(coarse.low,refined.low,1e-8)||!near(coarse.high,refined.high,1e-8)||!near(coarse.total_volume,refined.total_volume,1e-5))return fail('RANGE_RECONCILIATION');
  return {status:'VALID',engine_version:VERSION,research_only:true,method:'LOWER_TF_UNIFORM_OHLC_ESTIMATE_NOT_TRADE_PROFILE',anchor_id:a.id,anchor_type:a.type,anchor_source_at:a.sourceAt,anchor_available_at:a.availableAt,available_at:end,symbol:p.symbol,parent_timeframe:p.timeframe,lower_timeframe:l.timeframe,parent_count:range.length,lower_count:children.length,coarse,refined,poc_difference:refined.poc-coarse.poc,max_parent_base_difference:maxVolumeDiff,max_parent_quote_difference:maxQuoteDiff,limitations:['Source event must be verified by caller; identity checks are not authentication','Uniform allocation inside each lower candle remains approximate; not footprint or true price-by-price trades','No automatic zone weights or direction changes']};
 }
 return Object.freeze({VERSION,analyze});
});
