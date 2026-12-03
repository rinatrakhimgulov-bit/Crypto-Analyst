// Explicit, versioned research family rules; never a decision or probability.
export const POLICY_VERSION='B7_SMALL_CORE_V2_R3';
export const STEP=900000,LAG=500,TTL_BARS=48;
export const sideOf=x=>x==='UP'?'LONG':x==='DOWN'?'SHORT':null;
export const sign=s=>s==='LONG'?1:-1;
export const goodZone=z=>Boolean(z&&typeof z.id==='string'&&z.id&&Number.isFinite(z.lower)&&Number.isFinite(z.upper)&&z.lower>0&&z.upper>=z.lower);
const touches=(b,z)=>goodZone(z)&&b.low<=z.upper&&b.high>=z.lower;
const rangeOk=r=>goodZone(r?.support)&&goodZone(r?.resistance)&&r.support.upper<r.resistance.lower;
const sameZone=(a,b)=>goodZone(a)&&goodZone(b)&&a.id===b.id&&a.lower===b.lower&&a.upper===b.upper;
const sameRange=(a,b)=>rangeOk(a)&&rangeOk(b)&&sameZone(a.support,b.support)&&sameZone(a.resistance,b.resistance);
const rangePhase=x=>['RANGE','BOUNDED_RANGE_CANDIDATE'].includes(x);
const copy=x=>JSON.parse(JSON.stringify(x));
function seed(side,z,b,extra={}){
 const d=sign(side),stop=d===1?Math.min(z.lower,b.low):Math.max(z.upper,b.high);
 if(stop<=0||d*(b.close-stop)<=0)return null;
 return {side,zone:copy(z),stop,reclaim:d===1?z.upper:z.lower,...extra};
}
export const FAMILIES=Object.freeze({
 PULLBACK:Object.freeze({
  seed(p,c,side){
   const z=p.views['1h'][side==='LONG'?'nearestSupport':'nearestResistance'];
   if(sideOf(p.views['4h'].structure)!==side||sideOf(c.views['4h'].structure)!==side||
      sideOf(p.views['1h'].structure)===null||sideOf(p.views['1h'].structure)===side||
      !touches(c.bar,z)||touches(p.bar,z))return null;
   return seed(side,z,c.bar,{parentStructure:p.views['4h'].structure});
  },
  invalidates(h,c){const p=sideOf(c.views['4h'].structure);return p&&p!==h.side?'PARENT_STRUCTURE_CHANGED':null;}
  weak(h,c){return sideOf(c.views['4h'].structure)!==h.side;}
 }),
 RANGE_REJECTION:Object.freeze({
  seed(p,c,side){
   if(!rangePhase(p.phase)||!rangePhase(c.phase)||!sameRange(p.range,c.range))return null;
   const z=side==='LONG'?p.range.support:p.range.resistance;
   if(!touches(c.bar,z)||touches(p.bar,z))return null;
   return seed(side,z,c.bar,{range:copy(p.range)});
  },
  invalidates(h,c){const d=sign(h.side),op=d===1?h.range.support:h.range.resistance;return d*(c.bar.close-(d===1?op.lower:op.upper))<=0?'RANGE_BOUNDARY_CLOSED_THROUGH':null;},
  weak(h,c){return !rangePhase(c.phase)||!sameRange(h.range,c.range);}
 }),
 RANGE_BREAKOUT:Object.freeze({
  seed(p,c,side){if(!rangePhase(p.phase)||!rangeOk(p.range))return null;const d=sign(side),z=d===1?p.range.resistance:p.range.support,edge=d===1?z.upper:z.lower; if(d*(p.bar.close-edge)>0||d*(c.bar.close-edge)<=0)return null;return seed(side,z,c.bar,{range:copy(p.range)});},
  invalidates(h,c){const d=sign(h.side);return d*(c.bar.close-(d===1?h.zone.lower:h.zone.upper))<=0?'BREAKOUT_FAILED':null;}
 }),
 LOCAL_REVERSAL:Object.freeze({
  seed(p,c,side){const d=sign(side),z=p.views['1h'][d===1?'nearestSupport':'nearestResistance'];if(sideOf(p.views['15m'].structure)===side||!touches(c.bar,z)||!c.events.some(e=>e.breaking_candle_close_time_ms===c.bar.close_time_ms&&e.available_at_ms>=c.bar.close_time_ms+LAG&&e.confirmation_method==='CLOSED_CANDLE_CLOSE'&&e.event_type===(d===1?'BULLISH_CHOCH':'BEARISH_CHOCH')&&e.direction===(d===1?'BULLISH':'BEARISH')))return null;return seed(side,z,c.bar);},
  invalidates(){return null;}
 })
});
export function candleTag(f,side){
 if(f?.status!=='VALID')return 'UNKNOWN';
 const bull=Boolean(f.hammer||f.bullish_engulfing),bear=Boolean(f.shooting_star||f.bearish_engulfing);
 if(bull&&bear)return 'MIXED';
 return side==='LONG'?(bull?'WITH':bear?'AGAINST':'NONE'):(bear?'WITH':bull?'AGAINST':'NONE');
}
