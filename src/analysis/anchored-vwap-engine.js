(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.AnchoredVwapEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function createEngine(){
 'use strict';
 const VERSION='2.0.0-research',POLICY_VERSION='avwap-lifecycle-v1';
 const defaults=Object.freeze({'1h':Object.freeze({displayLimit:5,minSupersedeBars:6,softAgeBars:100}),'4h':Object.freeze({displayLimit:4,minSupersedeBars:10,softAgeBars:50}),'1d':Object.freeze({displayLimit:3,minSupersedeBars:6,softAgeBars:40})});
 const steps={'1h':3600000,'4h':14400000,'1d':86400000},priorities={STRUCTURAL_BREAK:1,ZONE_BREAK:2,ZONE_RETEST:2,SIGNIFICANT_SWING:3,VOLUME_IMPULSE:4,MANUAL:5,SESSION:5},sources={STRUCTURAL_BREAK:['B2C'],ZONE_BREAK:['B2E'],ZONE_RETEST:['B2E'],SIGNIFICANT_SWING:['B2A','B2B'],VOLUME_IMPULSE:['B2E'],MANUAL:['UI'],SESSION:['POLICY']};
 const invalid=reason=>({status:'INVALID',reason,engine_version:VERSION,policy_version:POLICY_VERSION,active:[],history:[],display:[],research_only:true});
 const finite=Number.isFinite,integer=Number.isSafeInteger;
 function analyze(input){
  if(!input||!Array.isArray(input.candles)||!Array.isArray(input.anchors)||input.qualityStatus!=='VALID'||!integer(input.cutoff)||input.cutoff<=0||!steps[input.timeframe]||steps[input.timeframe]!==input.intervalMs||!input.symbol||!input.snapshotId)return invalid('INPUT_SCOPE');
  const p={...defaults[input.timeframe],atrPeriod:14,adverseAtr:3,minVolumeRatio:1,...input.policy};
  if(!integer(p.displayLimit)||p.displayLimit<1||p.displayLimit>20||!integer(p.minSupersedeBars)||p.minSupersedeBars<0||!integer(p.softAgeBars)||p.softAgeBars<1||!integer(p.atrPeriod)||p.atrPeriod<2||p.atrPeriod>100||!finite(p.adverseAtr)||p.adverseAtr<=0||!finite(p.minVolumeRatio)||p.minVolumeRatio<0)return invalid('POLICY');
  const a=[],step=input.intervalMs,byTime=new Map();
  for(const c of input.candles){
   if(!c||!integer(c.closeTime))return invalid('TIME');
   if(c.closeTime>input.cutoff)continue;
   if(c.closed!==true||![c.open,c.high,c.low,c.close].every(v=>finite(v)&&v>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||![c.volume_base,c.volume_quote].every(v=>finite(v)&&v>=0)||(c.volume_base===0)!==(c.volume_quote===0)||(c.volume_base>0&&(c.volume_quote/c.volume_base<c.low*(1-1e-6)||c.volume_quote/c.volume_base>c.high*(1+1e-6))))return invalid('CANDLE_OR_TURNOVER');
   if(a.length&&c.closeTime-a.at(-1).closeTime!==step)return invalid('SEQUENCE');
   byTime.set(c.closeTime,a.length);a.push(c);
  }
  if(!a.length||input.cutoff-a.at(-1).closeTime>=step)return invalid('STALE');
  const seen=new Map(),scheduled=new Map();
  for(const k of input.anchors){
   if(!k||typeof k.anchorId!=='string'||!k.anchorId||!Object.hasOwn(priorities,k.type)||!sources[k.type].includes(k.sourceModule)||k.symbol!==input.symbol||k.timeframe!==input.timeframe||typeof k.sourceId!=='string'||!k.sourceId||!integer(k.sourceAt)||!integer(k.availableAt)||k.sourceAt>k.availableAt||k.availableAt>input.cutoff||!byTime.has(k.sourceAt)||!byTime.has(k.availableAt)||!['BULLISH','BEARISH','NEUTRAL'].includes(k.direction)||!finite(k.referencePrice)||k.referencePrice<=0)return invalid('ANCHOR_PROVENANCE');
   const i=byTime.get(k.sourceAt),j=byTime.get(k.availableAt),c=a[i];
   if(k.type==='SIGNIFICANT_SWING'&&(k.direction==='NEUTRAL'||k.referencePrice!==(k.direction==='BULLISH'?c.low:c.high)))return invalid('PIVOT_PRICE');
   if(k.sourceClose!==c.close)return invalid('ANCHOR_SOURCE_CLOSE');
   if(k.type==='STRUCTURAL_BREAK'&&(k.direction==='NEUTRAL'||(k.direction==='BULLISH'?c.close<=k.referencePrice:c.close>=k.referencePrice)))return invalid('BREAK_REFERENCE');
   const clean={anchorId:k.anchorId,type:k.type,sourceModule:k.sourceModule,sourceId:k.sourceId,symbol:k.symbol,timeframe:k.timeframe,sourceAt:k.sourceAt,availableAt:k.availableAt,referencePrice:k.referencePrice,sourceClose:k.sourceClose,direction:k.direction};
   const serialized=JSON.stringify(clean);
   if(seen.has(k.anchorId)){if(seen.get(k.anchorId)!==serialized)return invalid('ANCHOR_ID_CONFLICT');continue;}
   seen.set(k.anchorId,serialized);if(!scheduled.has(j))scheduled.set(j,[]);scheduled.get(j).push({...clean,i,j,priority:priorities[k.type]});
  }
  const base=[0],quote=[0],atr=[],volMedian=[];
  for(let i=0;i<a.length;i++){
   base.push(base[i]+a[i].volume_base);quote.push(quote[i]+a[i].volume_quote);
   if(!finite(base[i+1])||!finite(quote[i+1]))return invalid('OVERFLOW');
   const tr=i===0?a[i].high-a[i].low:Math.max(a[i].high-a[i].low,Math.abs(a[i].high-a[i-1].close),Math.abs(a[i].low-a[i-1].close));
   if(i<p.atrPeriod-1)atr.push(null);else if(i===p.atrPeriod-1){let sum=0;for(let j=0;j<=i;j++)sum+=j===0?a[j].high-a[j].low:Math.max(a[j].high-a[j].low,Math.abs(a[j].high-a[j-1].close),Math.abs(a[j].low-a[j-1].close));atr.push(sum/p.atrPeriod);}else atr.push((atr[i-1]*(p.atrPeriod-1)+tr)/p.atrPeriod);
   if(i<20)volMedian.push(null);else{const v=a.slice(i-20,i).map(c=>c.volume_base).sort((x,y)=>x-y);volMedian.push((v[9]+v[10])/2);}
  }
  const active=new Map(),history=[],transitions=[],series={};
  const move=(k,status,reason,i)=>{k.status=status;k.statusReason=reason;k.statusAt=a[i].closeTime;transitions.push({anchorId:k.anchorId,status,reason,at:k.statusAt});};
  function retire(k,status,reason,i){move(k,status,reason,i);active.delete(k.anchorId);history.push({...k});}
  function mark(k,i){
   const b=base[i+1]-base[k.i],q=quote[i+1]-quote[k.i],v=b>0?q/b:null;
   k.volumeBase=b;k.volumeQuote=q;k.vwap=finite(v)&&v>0?v:null;k.distanceAtr=k.vwap!==null&&atr[i]>0?(a[i].close-k.vwap)/atr[i]:null;k.distancePct=k.vwap!==null?100*(a[i].close/k.vwap-1):null;k.lastUpdatedAt=a[i].closeTime;
   const minimum=k.i>=20&&volMedian[k.i]!==null?volMedian[k.i]*p.minVolumeRatio:null;
   k.volumeStable=minimum!==null&&minimum>0&&b>=minimum;k.ageBars=i-k.j;
   if(k.status!=='WEAKENING'&&k.ageBars>=p.softAgeBars)move(k,'WEAKENING','AGE_DISPLAY_DEPRIORITIZED',i);
   if(k.vwap!==null)series[k.anchorId].push({at:a[i].closeTime,vwap:k.vwap});
  }
  for(let i=0;i<a.length;i++){
   const arrivals=(scheduled.get(i)||[]).sort((x,y)=>x.priority-y.priority||x.anchorId.localeCompare(y.anchorId));
   // Update old lines before using the current closed candle for lifecycle transitions.
   for(const k of active.values())mark(k,i);
   for(const e of arrivals){
    if(e.type==='STRUCTURAL_BREAK'){
     for(const k of [...active.values()]){
      if(k.direction!=='NEUTRAL'&&k.direction!==e.direction&&k.distanceAtr!==null&&((k.direction==='BULLISH'&&k.distanceAtr<=-p.adverseAtr)||(k.direction==='BEARISH'&&k.distanceAtr>=p.adverseAtr)))retire(k,'INVALIDATED','OPPOSITE_BREAK_AND_ADVERSE_ATR',i);
     }
    }
    const k={...e,createdAt:a[i].closeTime,status:'ACTIVE',statusAt:a[i].closeTime,statusReason:'CONFIRMED_ANCHOR'};
    series[k.anchorId]=[];transitions.push({anchorId:k.anchorId,status:k.status,reason:k.statusReason,at:k.statusAt});mark(k,i);
    // Same-event aliases remain in history, rather than producing identical lines.
    const alias=[...active.values()].find(x=>x.sourceAt===k.sourceAt&&x.direction===k.direction);
    if(alias&&alias.priority<=k.priority){move(k,'SUPERSEDED','SAME_SOURCE_ALIAS:'+alias.anchorId,i);history.push({...k});continue;}
    if(alias)retire(alias,'SUPERSEDED','SAME_SOURCE_ALIAS:'+k.anchorId,i);
    for(const old of [...active.values()])if(old.direction!=='NEUTRAL'&&old.direction===k.direction&&k.priority<old.priority&&i-old.j>=p.minSupersedeBars)retire(old,'SUPERSEDED','HIGHER_PRIORITY:'+k.anchorId,i);
    active.set(k.anchorId,k);
   }
  }
  const clean=k=>{const {i,j,...v}=k;return v;};
  const current=[...active.values()].map(clean).sort((x,y)=>(x.status==='WEAKENING')-(y.status==='WEAKENING')||x.priority-y.priority||(y.availableAt-x.availableAt)||x.anchorId.localeCompare(y.anchorId));
  const display=current.filter(k=>k.vwap!==null).slice(0,p.displayLimit).map(k=>k.anchorId);
  return {status:current.some(k=>k.vwap===null)?'PARTIAL':'VALID',engine_version:VERSION,policy_version:POLICY_VERSION,policy:p,research_only:true,symbol:input.symbol,timeframe:input.timeframe,snapshot_id:input.snapshotId,available_at:a.at(-1).closeTime,active:current,history:history.map(clean),display,transitions,series,limitations:['Full retained causal history required; rolling truncation is not persisted lifecycle','Upstream source authenticity must be verified by orchestrator','Policy thresholds are uncalibrated engineering defaults','No decision score or directional forecast']};
 }
 return Object.freeze({VERSION,POLICY_VERSION,analyze});
});
