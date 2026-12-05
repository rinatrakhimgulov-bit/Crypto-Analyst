// Shadow-only context interpreter. No signal generation, no modification of frozen cores.
const H=3600000,STEP={day:24*H,h4:4*H,h1:H};
const validNumber=x=>Number.isFinite(x);
const sign=s=>s==='UP'?1:s==='DOWN'?-1:0;
const copy=x=>JSON.parse(JSON.stringify(x));
const fail=r=>({status:'BLOCKED',reason:r,decision_authority:'NONE'});
const finiteOrNull=x=>validNumber(x)?x:null;
export function createCycleInterpreter(){
 const states=new Map();
 function observe({context:c,price}){
  if(c?.status!=='VALID'||c.version!=='unified-r1'||typeof c.scope!=='string'||!c.scope||!Number.isSafeInteger(c.at)||!sign(c.global)||c.frames?.day?.structure!==c.global||typeof c.phase!=='string'||!validNumber(price)||price<=0)return fail('CONTEXT');
  const at=c.at,d=sign(c.global);
  for(const [k,s] of Object.entries(STEP)){
   const f=c.frames[k],expected=Math.floor((at-500)/s)*s;
   if(!f||f.closedAt!==expected||f.closedAt+500>at||(f.transitionAt!=null&&(!Number.isSafeInteger(f.transitionAt)||f.transitionAt>at)))return fail('FRAME_'+k);
   for(const v of Object.values(f.formingDynamics??{}))if(v&&v.closedAt!==f.closedAt)return fail('DYNAMICS_'+k);
  }
  const old=states.get(c.scope);
  if(old&&at<=old.at)return fail('ORDER');
  const continuous=!!old&&at-old.at===H&&old.global===c.global;
  const phaseStart=continuous&&old.phase===c.phase?old.phaseStart:at;
  const phaseCensored=continuous&&old.phase===c.phase?old.phaseCensored:!continuous;
  const frameInfo=k=>{
   const f=c.frames[k],v=f.formingDynamics?.[2],p=v?.forming;
   return {structure:f.structure,regime:f.regime,bias:f.bias,relation:f.relation,closedAt:f.closedAt,transitionAt:f.transitionAt??null,anchorId:v?.anchorId??null,ageBars:finiteOrNull(p?.bars),netRelative:finiteOrNull(p?.netRelative),efficiency:finiteOrNull(p?.efficiency),velocityChange:finiteOrNull(p?.velocityChange),protectedDistanceAtr:finiteOrNull(f.protectedDistanceAtr)};
  };
  const h4=frameInfo('h4'),h1=frameInfo('h1'),bias=d===1?'BULLISH':'BEARISH';
  const against=f=>f.relation==='AGAINST'||(f.regime==='IMPULSE'&&f.bias!==bias&&f.bias!=='NEUTRAL');
  const adverse4=against(h4),adverse1=against(h1);
  let e=continuous&&old.episode?{...old.episode}:null;
  // No inference from history before first observed snapshot. Censor gaps and global changes.
  if(!e&&(adverse4||adverse1))e={start:at,startPrice:price,extremePrice:price,extremeAt:at,hadAdverse4:adverse4,leftCensored:!continuous,recoveryAt:null,recoveryCount:0};
  if(e){
   if(d*(price-e.extremePrice)<0){e.extremePrice=price;e.extremeAt=at;}
   e.hadAdverse4 ||= adverse4;
   if(adverse1)e.recoveryAt=null;
   else if(continuous&&old.h1.relation==='AGAINST'&&h1.relation==='WITH'&&Number.isSafeInteger(h1.transitionAt)&&h1.transitionAt>old.at&&h1.transitionAt<=at&&h1.transitionAt>e.start){e.recoveryAt=at;e.recoveryCount++;}
   if(!adverse4&&!adverse1&&h4.relation==='WITH'&&h1.relation==='WITH'&&h4.regime!=='TRANSITION')e=null;
  }
  const history=continuous?[...old.history,{at,price,phase:c.phase}]:[{at,price,phase:c.phase}];
  if(history.length>73)history.shift();
  const prior72=history.length===73?history[0]:null;
  const ret72=prior72?d*(price/prior72.price-1):null;
  const state={at,global:c.global,phase:c.phase,phaseStart,phaseCensored,h4,h1,episode:e,history};
  states.set(c.scope,state);
  // Fixed, narrow research contrasts; no weights or optimized score. Not production gates.
  // V1: phase singled out in discovery. V2: fresh 1H recovery structure. V3: episode memory.
  const phaseOnly=c.phase==='TRANSITION_AGAINST';
  const h1Recovery=h1.relation==='WITH'&&!adverse1;
  const knownRecovery=!!e&&!e.leftCensored&&e.hadAdverse4&&e.recoveryAt!==null&&at-e.recoveryAt<=24*H;
  return {status:'VALID',scope:c.scope,at,global:c.global,phase:c.phase,phaseAgeHours:(at-phaseStart)/H,phaseAgeCensored:phaseCensored,h4,h1,episode:e?{...e,ageHours:(at-e.start)/H,reboundPct:100*d*(price/e.extremePrice-1)}:null,historyHours:history.length-1,return72Directional:ret72,variants:{phaseOnly,phaseH1:phaseOnly&&h1Recovery,phaseMemory:phaseOnly&&h1Recovery&&knownRecovery,prior72Against:ret72!==null&&ret72<0},decision_authority:'NONE'};
 }
 return Object.freeze({observe});
}
export function attachCycle(c,signal){
 if(c?.status!=='VALID'||!signal||c.scope!==signal.scope||c.at!==signal.parentSourceAt||c.at>signal.at||signal.at-c.at>=H||signal.side!==(c.global==='UP'?'LONG':'SHORT'))return fail('SIGNAL_SCOPE_OR_TIME');
 return {status:'VALID',at:signal.at,contextAt:c.at,scope:c.scope,features:copy(c),decision_authority:'NONE'};
}
