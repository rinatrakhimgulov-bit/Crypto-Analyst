export function createMinuteGate(side){
 const s=side==='LONG'?1:side==='SHORT'?-1:0;if(!s)throw Error('SIDE');
 let prev=null,run=0,blocking=false,level=null,lastAt=null;
 function observe(bar,at){
  if(!Number.isSafeInteger(at)||bar.end+500>at||bar.end-bar.ts!==60000||![bar.open,bar.high,bar.low,bar.close].every(v=>Number.isFinite(v)&&v>0)||bar.high<Math.max(bar.open,bar.close)||bar.low>Math.min(bar.open,bar.close)||bar.low>bar.high||prev&&bar.ts!==prev.end||lastAt!==null&&at<=lastAt)throw Error('MINUTE_QUALITY');
  if(prev){
   const adverse=s*(bar.close-prev.close)<0;
   run=adverse?run+1:0;
   if(blocking&&s*(bar.close-level)>0){blocking=false;level=null;}
   if(run>=2){blocking=true;level=s===1?bar.high:bar.low;}
  }
  prev={...bar};lastAt=at;
  return {state:blocking?'ADVERSE':'NEUTRAL_OR_RECOVERED',level,at};
 }
 return Object.freeze({observe,read:()=>({state:blocking?'ADVERSE':'NEUTRAL_OR_RECOVERED',level,at:lastAt})});
}
