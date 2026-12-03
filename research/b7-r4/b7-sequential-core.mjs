// R4 research-only. Sequential 1H context -> 15M confirmation -> 5M timing.
// No opposite direction computation, no trade authority, no exit logic here.
const M=300000,Q=900000,H=3600000,LAG=500;
const sideOf=x=>x==='UP'?'LONG':x==='DOWN'?'SHORT':null;
const copy=x=>JSON.parse(JSON.stringify(x));
const goodBar=b=>b&&Number.isSafeInteger(b.ts)&&b.ts%M===0&&[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close);
const goodZone=z=>z&&typeof z.id==='string'&&Number.isFinite(z.lower)&&Number.isFinite(z.upper)&&z.lower>0&&z.upper>=z.lower;
const touch=(b,z)=>b.low<=z.upper&&b.high>=z.lower;
const direction=s=>s==='LONG'?1:-1;
export function createSequentialCore(){
 const states=new Map();
 function get(scope){if(!states.has(scope))states.set(scope,{prior:null,h:null,last5:null,last15:null,lastAt:-1,counts:{},entries:0});return states.get(scope);}
 const inc=(s,k)=>s.counts[k]=(s.counts[k]??0)+1;
 const note=(s,stage,at,reason,data={})=>{inc(s,stage+':'+reason);s.h.stage=stage;s.h.trace.push({stage,at,reason,...data});};
 function reset(s,at,reason){if(s.h)note(s,'CANCELLED',at,reason);s.h=null;s.prior=null;s.last5=null;inc(s,'RESET:'+reason);}
 function cancel(s,at,reason){if(s.h){note(s,'CANCELLED',at,reason);s.h=null;}}
 function admissible(x){
  return x?.status==='VALID'&&typeof x.symbol==='string'&&Number.isSafeInteger(x.at)&&x.bar?.closed_state==='TIME_DERIVED'&&x.bar.close_time_ms+LAG<=x.at&&x.at-x.bar.close_time_ms<Q&&x.bar.close_time_ms-x.bar.open_time_ms===Q&&goodBar({...x.bar,ts:x.bar.open_time_ms})&&
  Object.entries({'1d':86400000,'4h':14400000,'1h':H,'15m':Q}).every(([tf,step])=>{const f=x.frames?.[tf];return ['UP','DOWN','UNESTABLISHED'].includes(f?.structure)&&Number.isSafeInteger(f.closedAt)&&f.closedAt+LAG<=x.at&&x.at-f.closedAt<step;})&&x.frames['1d'].structure===x.global&&x.frames['15m'].closedAt===x.bar.close_time_ms&&
  Array.isArray(x.events)&&x.events.every(e=>Number.isSafeInteger(e.available_at_ms)&&e.available_at_ms<=x.at&&e.breaking_candle_close_time_ms<=x.bar.close_time_ms);
 }
 function observe15(x){
  const s=get(x.symbol),at=x.at,b=x.bar;
  if(!admissible(x)||at<s.lastAt||s.last15!==null&&b.close_time_ms!==s.last15+Q){reset(s,at,'15M_QUALITY_OR_GAP');s.last15=b?.close_time_ms??null;s.lastAt=Math.max(s.lastAt,at);return;}
  s.last15=b.close_time_ms;s.lastAt=at;const p=s.prior,side=sideOf(x.global);
  if(s.h){
   const h=s.h,d=direction(h.side);
   if(side!==h.side||sideOf(x.frames['4h'].structure)!==side)cancel(s,at,'PARENT_CONTEXT_CHANGED');
   else if(d===1?b.low<=h.stop:b.high>=h.stop)cancel(s,at,'STRUCTURAL_BOUNDARY_TOUCHED');
   else {
    if(h.stage==='TIMING_5M'||h.stage==='ENTRY_PENDING'){
     if(sideOf(x.frames['15m'].structure)!==side){h.confirmedAt=null;h.confirmation=null;h.pendingAt=null;h.reclaimed=false;h.event=null;s.last5=null;note(s,'CONFIRM_15M',at,'LOCAL_CONFIRMATION_LOST');}
    }else if(h.stage==='CONFIRM_15M'&&at>h.bornAt){
     if(d*(b.close-h.reclaim)>0)h.reclaimed=true;
     const ev=x.events.filter(e=>e.available_at_ms>h.bornAt&&e.available_at_ms<=at&&e.breaking_candle_close_time_ms===b.close_time_ms&&e.direction===(d===1?'BULLISH':'BEARISH')&&e.confirmation_method==='CLOSED_CANDLE_CLOSE'&&['BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH','INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK'].includes(e.event_type)).at(-1);
     if(ev)h.event=copy(ev);
     if(h.reclaimed&&h.event&&sideOf(x.frames['15m'].structure)===side&&d*(b.close-h.reclaim)>0){
      h.confirmedAt=at;h.confirmation=copy(h.event);s.last5=null;note(s,'TIMING_5M',at,'RECLAIM_AND_CAUSAL_15M_STRUCTURE',{close:b.close,eventId:h.event.event_id});
     }
    }
   }
  }
  // 1H context already existed before the current 15M touch. No new opposite-side hypothesis.
  if(!s.h&&p&&side&&sideOf(p.global)===side&&sideOf(p.frames['4h'].structure)===side&&sideOf(x.frames['4h'].structure)===side&&sideOf(p.frames['1h'].structure)&&sideOf(p.frames['1h'].structure)!==side){
   const z=p.frames['1h'][side==='LONG'?'nearestSupport':'nearestResistance'],d=direction(side);
   if(goodZone(z)&&Number.isSafeInteger(z.visibleFrom)&&z.visibleFrom<=p.at&&p.at<b.close_time_ms&&touch(b,z)&&!touch(p.bar,z)){
    const stop=d===1?Math.min(z.lower,b.low):Math.max(z.upper,b.high);
    if(stop>0&&d*(b.close-stop)>0){s.h={id:JSON.stringify([x.symbol,'R4',side,z.id,b.close_time_ms]),symbol:x.symbol,side,family:'PULLBACK',bornAt:at,contextAt:p.at,contextHour:p.frames['1h'].closedAt,zone:copy(z),stop,reclaim:d===1?z.upper:z.lower,reclaimed:false,event:null,trace:[]};note(s,'CONTEXT_1H',p.at,'PRIOR_HOURLY_CORRECTION_ZONE',{zone:copy(z),hourClosedAt:s.h.contextHour});note(s,'CONFIRM_15M',at,'FRESH_TOUCH',{close:b.close,stop});}
   }
  }
  s.prior=copy(x);
 }
 // open() occurs before close() of this same candle. Entry never uses its OHLC except the open.
 function open(scope,b){
  const s=get(scope),h=s.h;if(!h||h.stage!=='ENTRY_PENDING'||b.ts<h.pendingAt)return null;
  if(b.ts!==h.pendingAt||!Number.isFinite(b.open)||b.open<=0){cancel(s,b.ts,'ENTRY_OPEN_MISSING');return null;}
  const d=direction(h.side),risk=d*(b.open-h.stop),target=b.open+d*2*risk;
  if(risk<=0||target<=0){cancel(s,b.ts,'ENTRY_OUTSIDE_BOUNDARY');return null;}
  note(s,'ENTRY',b.ts,'NEXT_FULL_5M_OPEN',{entry:b.open,stop:h.stop,target});
  const result={...copy(h),entryAt:b.ts,entry:b.open,target};s.h=null;s.last5=null;s.entries++;return result;
 }
 function close5(scope,b,at){
  const s=get(scope);if(!goodBar(b)||!Number.isSafeInteger(at)||at<b.ts+M+LAG||at<s.lastAt){reset(s,at,'5M_QUALITY');return;}
  s.lastAt=at;
  if(!s.h)return;
  const h=s.h,d=direction(h.side);
  if(d===1?b.low<=h.stop:b.high>=h.stop){cancel(s,at,'5M_BOUNDARY_TOUCHED');return;}
  if(h.stage!=='TIMING_5M'||b.ts<h.confirmedAt)return;
  const prev=s.last5;s.last5=copy(b);
  if(prev&&prev.ts+M!==b.ts){cancel(s,at,'5M_GAP');return;}
  if(prev&&(d===1?b.close>prev.high:b.close<prev.low)&&d*(b.close-h.reclaim)>0){
   h.pendingAt=Math.ceil(at/M)*M;h.triggerAt=at;note(s,'ENTRY_PENDING',at,'5M_CLOSE_BEYOND_PREVIOUS_EXTREME',{close:b.close,previousExtreme:d===1?prev.high:prev.low,entryAt:h.pendingAt});
  }
 }
 function block(scope,at,reason){const s=get(scope);reset(s,at,reason);s.last15=null;s.lastAt=Math.max(s.lastAt,at);}
 function stats(scope){const s=get(scope);return {counts:copy(s.counts),entries:s.entries,active:copy(s.h)};}
 return Object.freeze({observe15,close5,open,block,stats});
}
