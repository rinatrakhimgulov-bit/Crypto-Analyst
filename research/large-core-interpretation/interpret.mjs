// Research only. No entry authority and no changes to structural direction.
const STEP={day:86400000,h4:14400000,h1:3600000};
const direction=s=>s==='UP'?'BULLISH':s==='DOWN'?'BEARISH':null;
const relation=(state,global)=>!direction(state)||!direction(global)?'UNKNOWN':state===global?'WITH':'AGAINST';
export function interpret({at,global,parent,modules}){
 const invalid=reason=>({status:'BLOCKED',reason,decision_authority:'NONE'});
 if(!Number.isSafeInteger(at)||!direction(global)||parent?.day?.structure!==global)return invalid('GLOBAL');
 const frames={};
 for(const k of Object.keys(STEP)){
  const p=parent[k],m=modules[k];
  if(!p||!m||p.closedAt!==m.closedAt||m.at>at||p.closedAt+500>at||at-p.closedAt>=STEP[k]+500||p.structure!==m.state||p.regime!==m.regime||m.modules?.regime!=='VALID'||m.modules?.b2c!=='VALID')return invalid('FRAME_'+k);
  if(!['UPTREND','DOWNTREND','TRANSITION','RANGE','IMPULSE'].includes(m.regime)||!['BULLISH','BEARISH','NEUTRAL'].includes(m.bias)||!Number.isFinite(m.atr)||m.atr<=0)return invalid('REGIME_'+k);
  const event=m.transition;if(event&&event.available_at_ms>at)return invalid('FUTURE_'+k);
  frames[k]={structure:m.state,regime:m.regime,bias:m.bias,relation:relation(m.state,global),closedAt:m.closedAt,transitionId:event?.event_id??null,transitionAt:event?.available_at_ms??null,protectedLevel:m.protected?.price??null,protectedDistanceAtr:m.protectedDistanceAtr??null};
 }
 const a=frames.h4,b=frames.h1,withBias=direction(global);
 const range=['RANGE','BOUNDED_RANGE_CANDIDATE'].includes(parent.phase);
 // Preserve independent axes instead of using structural agreement as proof of trend continuation.
 let phase='UNRESOLVED';
 if(range||a.regime==='RANGE')phase='RANGE_CONTEXT';
 else if(a.regime==='TRANSITION')phase='TRANSITION_'+a.relation;
 else if(a.regime==='IMPULSE')phase=a.bias===withBias?'IMPULSE_WITH':'IMPULSE_AGAINST';
 else if(a.regime==='UPTREND'||a.regime==='DOWNTREND')phase=a.relation==='WITH'&&a.bias===withBias?'TREND_WITH':a.relation==='AGAINST'&&a.bias!==withBias?'TREND_AGAINST':'CONFLICT';
 const local=b.relation==='UNKNOWN'?'UNKNOWN':b.regime==='TRANSITION'?'TRANSITION_'+b.relation:b.regime==='IMPULSE'?(b.bias===withBias?'IMPULSE_WITH':'IMPULSE_AGAINST'):b.regime==='RANGE'?'RANGE':('TREND_'+b.relation);
 return {status:'VALID',at,global,legacyPhase:parent.phase,phase,local,frames,decision_authority:'NONE'};
}
