export function createTiming(side){
 const sign=side==='LONG'?1:side==='SHORT'?-1:0;if(!sign)throw Error('side');
 let bars=[],adverseAt=null,extreme=null,level=null,done=false;
 function observe(bar,at){
  if(done)return {state:'READY_ALREADY'};
  if(!Number.isSafeInteger(at)||bar.end+500>at||![bar.open,bar.high,bar.low,bar.close].every(v=>Number.isFinite(v)&&v>0)||bar.high<Math.max(bar.open,bar.close)||bar.low>Math.min(bar.open,bar.close)||bar.low>bar.high)throw Error('invalid candle');
  const prev=bars.at(-1);
  if(prev&&bar.ts!==prev.end)throw Error('gap');
  if(!prev){bars.push(bar);return {state:'OBSERVE'};}
  // Use only a level confirmed on a PRIOR closed candle. Never use a pivot before its right bars close.
  if(adverseAt!==null&&level!==null&&sign*(bar.close-level.price)>0){
   const stop=sign===1?Math.min(extreme,bar.low):Math.max(extreme,bar.high);
   done=true;return {state:'READY',at,stop,level:level.price,pivotAt:level.ts,confirmedAt:level.confirmedAt,adverseAt};
  }
  if(adverseAt===null&&sign*(bar.close-prev.close)<0){
   adverseAt=bar.end;extreme=sign===1?Math.min(prev.low,bar.low):Math.max(prev.high,bar.high);
  }else if(adverseAt!==null){
   extreme=sign===1?Math.min(extreme,bar.low):Math.max(extreme,bar.high);
  }
  bars.push(bar);if(bars.length>5)bars.shift();
  if(adverseAt!==null&&bars.length===5){
   const p=bars[2],v=sign===1?p.high:p.low;
   if(p.end>=adverseAt&&bars.every((b,i)=>i===2||sign*(v-(sign===1?b.high:b.low))>0)){
    level={price:v,ts:p.ts,confirmedAt:at};
   }
  }
  return {state:adverseAt===null?'OBSERVE':level===null?'CORRECTION':'WATCH_BREAK',adverseAt,level:level?.price??null};
 }
 return Object.freeze({observe});
}
