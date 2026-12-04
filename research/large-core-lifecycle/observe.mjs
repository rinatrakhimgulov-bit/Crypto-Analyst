// Read-only chronological research. Only 1D/4H/1H. No trades, signals, or time exits.
const H=3600000;
const sign=g=>g==='UP'?1:g==='DOWN'?-1:0;
export function createObserver(){
 let prior=null,episode=null,serial=0;
 function observe(q){
  if(q?.status!=='VALID'||!sign(q.global)||!Number.isSafeInteger(q.at)||!Number.isFinite(q.price)||q.price<=0||!q.frames?.day||!q.frames?.h4||!q.frames?.h1)throw Error('INVALID_INPUT');
  const {h4,h1,day}=q.frames;
  for(const [f,step] of [[day,24*H],[h4,4*H],[h1,H]])if(!Number.isSafeInteger(f.closedAt)||f.closedAt+500>q.at||q.at-f.closedAt>=step+500||!['WITH','AGAINST','UNKNOWN'].includes(f.relation)||f.transitionAt!=null&&f.transitionAt>q.at)throw Error('FRAME_CAUSALITY');
  if(prior&&q.at<=prior.at)throw Error('ORDER');
  const g=sign(q.global),bias=g===1?'BULLISH':'BEARISH';
  const adverse4=h4.relation==='AGAINST'||h4.regime==='IMPULSE'&&h4.bias!==bias&&h4.bias!=='NEUTRAL';
  const adverse1=h1.relation==='AGAINST'||h1.regime==='IMPULSE'&&h1.bias!==bias&&h1.bias!=='NEUTRAL';
  const aligned1=h1.relation==='WITH'&&!adverse1;
  const aligned4=h4.relation==='WITH'&&!adverse4;
  const events=[];
  const end=(reason)=>{if(episode){events.push({type:reason,at:q.at,episode:{...episode}});episode=null}};
  const gap=prior&&q.at-prior.at!==H;
  if(gap)end('CENSORED_GAP');
  else if(prior&&q.global!==prior.global)end('DAILY_STRUCTURE_CHANGED');
  const continuous=prior&&!gap&&q.global===prior.global;
  // Episode starts only on evidence against daily direction. First sample is left-censored.
  let started=false;
  if(!episode&&(adverse4||adverse1)){
   started=true;
   episode={id:++serial,global:q.global,start:q.at,startPrice:q.price,preCorrectionClose:continuous?prior.price:null,leftCensored:!continuous,extreme:q.price,extremeAt:q.at,stage:adverse4?'CORRECTION_4H':'PULLBACK_1H',hadAdverse4:adverse4,recoveryCount:0};
   events.push({type:'START',at:q.at,episode:{...episode}});
  }
  if(episode&&!started){
   const e=episode;
   if(g*(q.price-e.extreme)<0){e.extreme=q.price;e.extremeAt=q.at;events.push({type:'NEW_ADVERSE_CLOSE',at:q.at,episode:{...e}})}
   e.hadAdverse4 ||= adverse4;
   if(adverse1){
    if(e.stage==='LOCAL_RECOVERY')events.push({type:'RECOVERY_LOST',at:q.at,episode:{...e}});
    e.stage=e.hadAdverse4?'CORRECTION_4H':'PULLBACK_1H';
   }else if(aligned1&&(adverse4||!aligned4||h4.regime==='TRANSITION')){
    // A recovery requires a fresh confirmed 1H structure change after episode start.
    const fresh=continuous&&prior.frames.h1.relation==='AGAINST'&&h1.transitionId&&h1.transitionId!==prior.frames.h1.transitionId&&h1.transitionAt>prior.at&&h1.transitionAt<=q.at&&h1.transitionAt>e.start;
    if(fresh){e.stage='LOCAL_RECOVERY';e.recoveryCount++;events.push({type:'LOCAL_RECOVERY',at:q.at,price:q.price,episode:{...e}})}
    else if(e.stage!=='LOCAL_RECOVERY')e.stage='UNRESOLVED_RECOVERY';
   }else if(aligned1&&aligned4&&h4.regime!=='TRANSITION'){
    // Descriptive structural alignment, not proof of finished correction.
    end('STRUCTURAL_REALIGNMENT');
   }else e.stage='UNRESOLVED_RECOVERY';
  }
  const state=episode?.stage??(adverse1||adverse4?'UNRESOLVED':'NO_ACTIVE_CORRECTION');
  const out={at:q.at,global:q.global,price:q.price,state,episode:episode?{...episode}:null,events,decision_authority:'NONE'};
  prior={at:q.at,global:q.global,price:q.price,frames:{h1:{...h1}}};return out;
 }
 function finish(){const out=episode?{type:'CENSORED_END',at:prior.at,episode:{...episode}}:null;episode=null;prior=null;return out}
 return Object.freeze({observe,finish});
}
