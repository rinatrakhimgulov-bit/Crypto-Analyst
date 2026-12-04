export function selectTiming({mode,at,side,minuteClose,level,levelAt,ready,gateState}){
 const s=side==='LONG'?1:side==='SHORT'?-1:0;
 if(!s||!Number.isSafeInteger(at)||!Number.isFinite(minuteClose)||minuteClose<=0)return null;
 const bridge=mode==='BRIDGE'||mode==='BRIDGE_GATE';
 const early=bridge&&Number.isFinite(level)&&level>0&&Number.isSafeInteger(levelAt)&&levelAt<at&&s*(minuteClose-level)>0;
 if(!ready&&!early)return null;
 if(mode==='BRIDGE_GATE'&&gateState==='ADVERSE')return null;
 const step=mode==='STRICT_5M'?300000:60000;
 return {reason:ready?'CONFIRMED_5M':'MINUTE_BREAK_OF_KNOWN_5M_LEVEL',at,fill:(Math.floor(at/step)+1)*step,level:level??null,levelAt:levelAt??null};
}
