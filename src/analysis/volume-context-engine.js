(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.VolumeContextEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function createVolumeContext(){
  'use strict';
  const VERSION='0.1.0-volume-context', POLICY='volume-median20-context-v1';
  const median=a=>{const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2);return b.length%2?b[i]:(b[i-1]+b[i])/2;};
  const ratio=(a,b)=>b>0&&Number.isFinite(a/b)?a/b:null;
  function analyze(input){
    const base={engine_version:VERSION,policy_version:POLICY,research_only:true,direction:null};
    const fail=(reason,status='INVALID')=>Object.freeze({...base,status,reason});
    if(!input||!Array.isArray(input.candles))return fail('INPUT_REQUIRED');
    const {candles,cutoff,intervalMs,qualityStatus,symbol,timeframe,snapshotId,comparison}=input;
    if(qualityStatus!=='VALID')return fail('QUALITY_NOT_VALID');
    if(!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(intervalMs)||intervalMs<=0||![symbol,timeframe,snapshotId].every(s=>typeof s==='string'&&s.trim()))return fail('METADATA_INVALID');
    const a=[];
    for(const c of candles){
      if(!c||!Number.isSafeInteger(c.closeTime))return fail('TIME_INVALID');
      if(c.closeTime>cutoff)continue;
      if(c.closed!==true)return fail('CANDLE_NOT_FINAL');
      if(![c.open,c.high,c.low,c.close].every(v=>Number.isFinite(v)&&v>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close))return fail('OHLC_INVALID');
      if(![c.volume_base,c.volume_quote].every(v=>Number.isFinite(v)&&v>=0)||(c.volume_base===0)!==(c.volume_quote===0))return fail('VOLUME_INVALID');
      if(a.length&&c.closeTime-a.at(-1).closeTime!==intervalMs)return fail('SEQUENCE_INVALID');
      a.push(c);
    }
    if(a.length<21)return fail('WARMUP','INSUFFICIENT_DATA');
    if(cutoff-a.at(-1).closeTime>=intervalMs)return fail('STALE_SNAPSHOT');
    const c=a.at(-1),prior=a.slice(-21,-1);
    const baseMedian=median(prior.map(x=>x.volume_base)),quoteMedian=median(prior.map(x=>x.volume_quote));
    const baseRatio=ratio(c.volume_base,baseMedian),quoteRatio=ratio(c.volume_quote,quoteMedian);
    const atr=prior.slice(1).reduce((s,x,i)=>s+Math.max(x.high-x.low,Math.abs(x.high-prior[i].close),Math.abs(x.low-prior[i].close)),0)/19;
    const range=c.high-c.low,body=Math.abs(c.close-c.open);
    const bodyRatio=ratio(body,range),rangeRatio=ratio(range,atr);
    const activity=baseRatio===null||quoteRatio===null?'UNAVAILABLE':baseRatio>=1.5&&quoteRatio>=1.5?'HIGH':baseRatio<=0.75&&quoteRatio<=0.75?'LOW':(baseRatio>=1.5)!==(quoteRatio>=1.5)||(baseRatio<=0.75)!==(quoteRatio<=0.75)?'MIXED':'NORMAL';
    const closeLocation=ratio(c.close-c.low,range);
    const priceSide=c.close>c.open?'UP':c.close<c.open?'DOWN':'FLAT';
    const priceResponse=activity==='HIGH'&&bodyRatio!==null&&rangeRatio!==null?(bodyRatio>=0.6&&rangeRatio>=1.2?'HIGH_ACTIVITY_LARGE_BODY':bodyRatio<=0.25?'HIGH_ACTIVITY_SMALL_BODY':'HIGH_ACTIVITY_OTHER'):'UNCLASSIFIED';
    let eventComparison=null;
    if(comparison!==undefined){
      if(!comparison||typeof comparison.eventId!=='string'||!comparison.eventId.trim()||comparison.symbol!==symbol||comparison.timeframe!==timeframe||comparison.snapshotId!==snapshotId||!Number.isSafeInteger(comparison.breakoutAvailableAt)||!Number.isSafeInteger(comparison.retestAvailableAt)||comparison.breakoutAvailableAt>=comparison.retestAvailableAt||comparison.retestAvailableAt>cutoff)return fail('COMPARISON_IDENTITY_INVALID');
      const b=a.find(x=>x.closeTime===comparison.breakoutAvailableAt),r=a.find(x=>x.closeTime===comparison.retestAvailableAt);
      if(!b||!r)return fail('COMPARISON_CANDLE_MISSING');
      const br=ratio(r.volume_base,b.volume_base),qr=ratio(r.volume_quote,b.volume_quote);
      eventComparison=Object.freeze({event_id:comparison.eventId,breakout_available_at:b.closeTime,retest_available_at:r.closeTime,base_retest_breakout_ratio:br,quote_retest_breakout_ratio:qr,activity:br===null||qr===null?'UNAVAILABLE':br<1&&qr<1?'LOWER':br>1&&qr>1?'HIGHER':'MIXED_OR_EQUAL',structure_verified:false});
    }
    return Object.freeze({...base,status:'VALID',symbol,timeframe,snapshot_id:snapshotId,cutoff,available_at:c.closeTime,lookback:20,base_volume_median:baseMedian,quote_volume_median:quoteMedian,base_volume_ratio:baseRatio,quote_volume_ratio:quoteRatio,activity,price_side:priceSide,body_fraction:bodyRatio,range_prior_mean_tr_ratio:rangeRatio,close_location:closeLocation,price_response:priceResponse,event_comparison:eventComparison});
  }
  return Object.freeze({VERSION,POLICY,analyze});
});
