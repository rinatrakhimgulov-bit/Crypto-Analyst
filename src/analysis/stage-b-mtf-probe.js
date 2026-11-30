(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.StageBMtfProbe=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_SPREAD_MS=2000,CLOSED_COUNT=260,ROUNDS=3;
  const REQUIRED=['1d','4h','1h'];
  function reasons(r){return (r?.reasons||r?.admission?.reasons||[]).map(x=>x.code||'UNKNOWN');}
  async function run({symbol,fetchMtf,analyzeStructure,analyzeConfluence,signal,progress=()=>{},rounds=ROUNDS}){
    if(!symbol||!Number.isInteger(rounds)||rounds<1||rounds>10)throw Error('Invalid diagnostic request');
    const samples=[];
    for(let i=0;i<rounds;i++){
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      let sample;
      try{
        const mtf=await fetchMtf(symbol,signal,{maxProviderTimeSpreadMs:MAX_SPREAD_MS,closedCandleCount:CLOSED_COUNT});
        if(signal?.aborted)throw new DOMException('Aborted','AbortError');
        sample={status:mtf.status,cutoff:mtf.analysis_as_of_ms??null,spread:mtf.provider_time_spread_ms??null,
          reasons:reasons(mtf),providerTimes:Object.fromEntries(REQUIRED.map(tf=>[tf,mtf.timeframes?.[tf]?.provider_time_ms??null]))};
        if(mtf.status==='VALID'&&mtf.directional_allowed===true){
          if(mtf.symbol!==symbol)throw Error('MTF symbol mismatch');
          const byTf=Object.fromEntries(REQUIRED.map(tf=>[tf,analyzeStructure(mtf.timeframes[tf],tf,mtf.analysis_as_of_ms)]));
          const result=analyzeConfluence(mtf,byTf,MAX_SPREAD_MS);
          sample.b2fStatus=result.status;sample.b2fReasons=reasons(result);
          if(result.status==='VALID'){
            sample.states=Object.fromEntries(REQUIRED.map(tf=>[tf,result.timeframes[tf].structure_state]));
            sample.alignment=result.alignment_status;sample.interpretation=result.hierarchical_interpretation;
          }
        }
      }catch(error){
        if(signal?.aborted||error?.name==='AbortError')throw error;
        sample={status:'TRANSPORT_OR_RUNTIME_ERROR',spread:null,cutoff:null,reasons:[String(error?.message||error)]};
      }
      samples.push(sample);progress(i+1,rounds);
    }
    const spreads=samples.map(s=>s.spread).filter(Number.isSafeInteger);
    return {version:'stage-b-mtf-probe-v1',symbol,authority:'DIAGNOSTIC_ONLY',policyStatus:'EXPLORATORY_NOT_CALIBRATED',
      maxSpreadMs:MAX_SPREAD_MS,closedCount:CLOSED_COUNT,samples,valid:samples.filter(x=>x.b2fStatus==='VALID').length,
      measured:spreads.length,maxObservedSpreadMs:spreads.length?Math.max(...spreads):null};
  }
  return Object.freeze({run,MAX_SPREAD_MS,CLOSED_COUNT,ROUNDS});
});
