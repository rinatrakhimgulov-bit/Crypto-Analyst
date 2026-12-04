export function inspectCoreHealth(input){
 const {large,small,scope,at,now=at,maxObservationAgeMs=30000,maxReferenceAgeMs=900000}=input??{};
 const steps={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000,'5m':300000},lag=500;
 const issues=[];
 const add=(component,code,severity='CRITICAL',timeframe=null,detail=null)=>issues.push({component,code,severity,timeframe,detail});
 const time=Number.isSafeInteger(at)&&at>lag&&Number.isSafeInteger(now)&&now>=at;
 const policy=Number.isSafeInteger(maxObservationAgeMs)&&maxObservationAgeMs>=0&&Number.isSafeInteger(maxReferenceAgeMs)&&maxReferenceAgeMs>=0;
 const identity=typeof scope==='string'&&scope.length>0;
 if(!time||!policy||!identity)add('SYSTEM','INVALID_DIAGNOSTIC_INPUT');
 else if(now-at>maxObservationAgeMs)add('SYSTEM','OBSERVATION_STALE');
 const states=['UP','DOWN','UNESTABLISHED'];
 const closeCheck=(component,tf,value)=>{
   if(!time||!Number.isSafeInteger(value)||value!==Math.floor((at-lag)/steps[tf])*steps[tf])add(component,'CANDLE_NOT_LATEST_FINAL', 'CRITICAL',tf);
 };
 if(large?.status!=='VALID')add('LARGE','CORE_UNAVAILABLE','CRITICAL',null,large?.reason??null);
 else{
   if(large.scope!==scope)add('LARGE','SCOPE_MISMATCH');
   if(large.analysis_as_of_ms!==at)add('LARGE','CUTOFF_MISMATCH');
   if(!states.includes(large.globalTrend)||large.globalTrend!==large.frames?.['1d']?.structure)add('LARGE','DAILY_CONTEXT_INCONSISTENT');
   if(!Number.isFinite(large.price)||large.price<=0||!Number.isSafeInteger(large.referenceAt)||large.referenceAt>at||at-large.referenceAt>maxReferenceAgeMs)add('LARGE','REFERENCE_UNAVAILABLE_OR_STALE');
   for(const tf of ['1d','4h','1h']){
     const f=large.frames?.[tf];closeCheck('LARGE',tf,f?.closedAt);
     if(!states.includes(f?.structure))add('LARGE','STRUCTURE_UNAVAILABLE','CRITICAL',tf);
     if(f?.zoneStatus!=='VALID')add('LARGE','ZONE_MODULE_UNAVAILABLE','WARNING',tf);
     if(f?.rayStatus!=='VALID')add('LARGE','TRENDLINE_MODULE_UNAVAILABLE','WARNING',tf);
     if(!f?.regime||f.regime==='UNKNOWN')add('LARGE','REGIME_UNAVAILABLE','WARNING',tf);
   }
   if(Object.keys(large.frames??{}).some(tf=>!['1d','4h','1h'].includes(tf)))add('LARGE','LOWER_FRAME_SCOPE_LEAK');
 }
 if(small?.status!=='VALID')add('SMALL','CORE_UNAVAILABLE','CRITICAL',null,small?.reason??null);
 else{
   if(small.scope!==scope)add('SMALL','SCOPE_MISMATCH');
   if(small.at!==at)add('SMALL','CUTOFF_MISMATCH');
   if(small.sequence?.gap===true)add('SMALL','SEQUENCE_GAP');
   if(!small.sequence)add('SMALL','SEQUENCE_MISSING');
   for(const [tf,key] of [['15m','local15'],['5m','local5']]){
     const f=small[key];closeCheck('SMALL',tf,f?.closedAt);
     if(f?.tf!==tf||f?.scope!==scope||f?.at!==at)add('SMALL','FRAME_SCOPE_OR_CUTOFF_MISMATCH','CRITICAL',tf);
     if(f?.status!=='VALID'||!states.includes(f?.structure))add('SMALL','STRUCTURE_UNAVAILABLE','CRITICAL',tf);
     for(const m of ['a','b','c','d','regime']){
       if(f?.[m]?.status!=='VALID')add('SMALL','MODULE_UNAVAILABLE',m==='regime'?'WARNING':'CRITICAL',tf,m);
     }
     if(f?.move?.volumeAvailable!==true)add('SMALL','VOLUME_UNAVAILABLE','WARNING',tf);
     if(!Number.isFinite(f?.move?.efficiency)||f.move.efficiency<0||f.move.efficiency>1+1e-12)add('SMALL','MOVEMENT_METRIC_INVALID','CRITICAL',tf);
     for(const items of [f?.a?.pivots,f?.c?.events]){
       if(!Array.isArray(items)||items.some(e=>!Number.isSafeInteger(e?.available_at_ms)||e.available_at_ms>at))add('SMALL','EVIDENCE_TIME_INVALID','CRITICAL',tf);
     }
   }
 }
 if(large?.status==='VALID'&&small?.status==='VALID'){
   const allowed=large.globalTrend==='UP'?'LONG':large.globalTrend==='DOWN'?'SHORT':null;
   if(small.allowed!==allowed)add('INTERFACE','DIRECTION_CONTEXT_MISMATCH');
 }
 const status=component=>{const x=issues.filter(i=>i.component===component);return x.some(i=>i.severity==='CRITICAL')?'BLOCKED':x.length?'DEGRADED':'HEALTHY';};
 const health={system:status('SYSTEM'),large:status('LARGE'),small:status('SMALL'),interface:status('INTERFACE')};
 const established=['UP','DOWN'].includes(large?.globalTrend);
 // Advisory only. A missing auxiliary module is not silently treated as healthy.
 const assessment=Object.values(health).includes('BLOCKED')?'BLOCKED':Object.values(health).includes('DEGRADED')?'DEGRADED':'HEALTHY';
 return {version:'core-health-r1',scope:identity?scope:null,at:time?at:null,health,assessment,issues,decisionReadiness:assessment==='HEALTHY'&&established?'TECHNICALLY_ELIGIBLE':'WAIT',decision_authority:'NONE',mutatesCores:false};
}
