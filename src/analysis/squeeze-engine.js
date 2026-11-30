(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.SqueezeEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function createSqueezeEngine(){
  'use strict';
  const ENGINE_VERSION='0.1.0-squeeze-research', POLICY_VERSION='bb-kc-sma-tr-v1';
  const PERIOD=20, BB_MULT=2, KC_MULT=1.5;
  function analyze(input){
    const base={engine_version:ENGINE_VERSION,policy_version:POLICY_VERSION,research_only:true,direction:null};
    const fail=(reason,status='INVALID')=>Object.freeze({...base,status,reason});
    if(!input||typeof input!=='object'||!Array.isArray(input.candles))return fail('INPUT_REQUIRED');
    const {candles,cutoff,intervalMs,symbol,timeframe,qualityStatus}=input;
    if(qualityStatus!=='VALID')return fail('QUALITY_NOT_VALID');
    if(!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(intervalMs)||intervalMs<=0||typeof symbol!=='string'||!symbol.trim()||typeof timeframe!=='string'||!timeframe.trim())return fail('METADATA_INVALID');
    const admitted=[];
    let prior=null;
    for(const c of candles){
      if(!c||!Number.isSafeInteger(c.closeTime))return fail('TIME_INVALID');
      if(c.closeTime>cutoff)continue;
      if(c.closed!==true)return fail('CANDLE_NOT_FINAL');
      const {open,high,low,close}=c;
      if(![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||high<Math.max(open,close)||low>Math.min(open,close)||high<low)return fail('OHLC_INVALID');
      if(prior!==null&&c.closeTime-prior!==intervalMs)return fail('CANDLE_SEQUENCE_INVALID');
      prior=c.closeTime;admitted.push(c);
    }
    if(admitted.length<PERIOD+1)return fail('WARMUP','INSUFFICIENT_DATA');
    if(cutoff-admitted[admitted.length-1].closeTime>=intervalMs)return fail('STALE_SNAPSHOT');
    let previous=null, duration=0, leftCensored=false, last=null;
    for(let i=PERIOD;i<admitted.length;i++){
      const window=admitted.slice(i-PERIOD+1,i+1);
      const mean=window.reduce((s,c)=>s+c.close,0)/PERIOD;
      const variance=window.reduce((s,c)=>s+(c.close-mean)**2,0)/PERIOD;
      const atr=window.reduce((s,c,j)=>{const prev=admitted[i-PERIOD+j].close;return s+Math.max(c.high-c.low,Math.abs(c.high-prev),Math.abs(c.low-prev));},0)/PERIOD;
      const bbHalf=BB_MULT*Math.sqrt(variance), kcHalf=KC_MULT*atr;
      if(![mean,bbHalf,kcHalf].every(Number.isFinite))return fail('ARITHMETIC_INVALID');
      const ratio=kcHalf>0?bbHalf/kcHalf:null;
      if(ratio!==null&&!Number.isFinite(ratio))return fail('ARITHMETIC_INVALID');
      const state=kcHalf===0?'FLAT':bbHalf<kcHalf?'SQUEEZE':bbHalf>kcHalf?'EXPANSION':'BOUNDARY';
      const release=previous==='SQUEEZE'&&state==='EXPANSION';
      const exit=previous==='SQUEEZE'&&state!=='SQUEEZE';
      const priorDuration=duration;
      const priorCensored=leftCensored;
      if(state==='SQUEEZE'){if(previous!=='SQUEEZE'){duration=1;leftCensored=previous===null;}else duration++;}
      else {duration=0;leftCensored=false;}
      const t=admitted[i].closeTime;
      last={state,previous_state:previous,ratio,bb_upper:mean+bbHalf,bb_lower:mean-bbHalf,kc_upper:mean+kcHalf,kc_lower:mean-kcHalf,atr, duration_bars:duration,duration_left_censored:leftCensored,event:release?'RELEASE':exit?'EXIT_WITHOUT_EXPANSION':previous!==null&&previous!=='SQUEEZE'&&state==='SQUEEZE'?'ONSET':null,event_id:release?JSON.stringify([symbol,timeframe,POLICY_VERSION,t]):null,prior_squeeze_bars:exit?priorDuration:null,prior_squeeze_left_censored:exit?priorCensored:null,available_at:t};
      if(![last.bb_upper,last.bb_lower,last.kc_upper,last.kc_lower].every(Number.isFinite))return fail('ARITHMETIC_INVALID');
      previous=state;
    }
    return Object.freeze({...base,status:'VALID',symbol,timeframe,cutoff,interval_ms:intervalMs,period:PERIOD,bb_multiplier:BB_MULT,kc_multiplier:KC_MULT,...last});
  }
  return Object.freeze({ENGINE_VERSION,POLICY_VERSION,analyze});
});
