export function createReactionEngine(){
 const memory=new Map(),STEP=300000;
 const state=s=>s==='UP'||s==='DOWN';
 const opp=s=>s==='UP'?'DOWN':'UP';
 const wait=(reason,extra={})=>({decision:'WAIT',decision_authority:'NONE',reason,candidates:[],...extra});
 function observe({q,context,bar5,bar15}){
  const at=q?.at,scope=q?.scope,g=context?.globalTrend;
  if(typeof scope!=='string'||!Number.isSafeInteger(at)||q?.status!=='VALID'||context?.status!=='VALID'||context.scope!==scope||context.analysis_as_of_ms!==at||!state(g)||q.allowed!==(g==='UP'?'LONG':'SHORT')||q.local5?.status!=='VALID'||q.local15?.status!=='VALID'||q.local5.closedAt!==bar5?.closeTs||q.local15.closedAt!==bar15?.closeTs||bar5.closeTs+500>at||bar15.closeTs+500>at){
   if(typeof scope==='string')memory.delete(scope);return wait('INVALID_CONTEXT');
  }
  const a=q.local15,b=q.local5;
  if(![bar5.low,bar5.high,bar15.low,bar15.high].every(v=>Number.isFinite(v)&&v>0)||bar5.high<bar5.low||bar15.high<bar15.low){memory.delete(scope);return wait('INVALID_BAR');}
  const prior=memory.get(scope);
  if(prior&&at<=prior.at)return wait('NON_MONOTONIC');
  const continuous=prior&&at-prior.at===STEP&&prior.g===g&&q.sequence?.gap!==true;
  let episode=continuous?prior.episode:null;
  if(!state(a.structure)||!state(b.structure)){memory.set(scope,{at,g,s15:a.structure,s5:b.structure,episode:null});return wait('LOCAL_UNESTABLISHED');}
  const correcting=a.structure===opp(g);
  const candidates=[];
  const event=(f)=>f.c.events.findLast(e=>e.event_type===(g==='UP'?'BULLISH_CHOCH':'BEARISH_CHOCH')&&e.transition===true&&e.confirmation_method==='CLOSED_CANDLE_CLOSE'&&e.breaking_candle_close_time_ms===f.closedAt&&e.available_at_ms<=at&&e.available_at_ms>=(continuous?prior.at+1:at));
  const emit=(route,e,ep)=>{const stop=g==='UP'?ep.low:ep.high;if(Number.isFinite(stop)&&stop>0)candidates.push({route,side:g==='UP'?'LONG':'SHORT',at,scope,episodeAt:ep.start,stop,eventId:e.event_id,eventAt:e.available_at_ms,structure15:a.structure,structure5:b.structure});};
  if(correcting){
   if(!episode)episode={start:at,low:Math.min(bar15.low,bar5.low),high:Math.max(bar15.high,bar5.high),early:false};
   else episode={...episode,low:Math.min(episode.low,bar5.low),high:Math.max(episode.high,bar5.high)};
   const e=continuous&&prior.s5===opp(g)&&b.structure===g&&event(b);
   if(e&&!episode.early&&at>episode.start){emit('EARLY_5M',e,episode);episode.early=true;}
  }else if(episode&&continuous&&prior.s15===opp(g)&&a.structure===g){
   const e=event(a);
   if(e)emit('CONTROL_15M',e,{...episode,low:Math.min(episode.low,bar5.low),high:Math.max(episode.high,bar5.high)});
   episode=null;
  }else episode=null;
  memory.set(scope,{at,g,s15:a.structure,s5:b.structure,episode});
  return {decision:'WAIT',decision_authority:'NONE',reason:candidates.length?'RESEARCH_CANDIDATE':correcting?'OBSERVE_CORRECTION':'NO_CORRECTION',episode:episode?{...episode}:null,candidates};
 }
 return Object.freeze({observe});
}
