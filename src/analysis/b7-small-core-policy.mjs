// Explicit, versioned research family rules; never a decision or probability.
export const POLICY_VERSION='B7_SMALL_CORE_V1_R2';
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
  invalidates(h,c){return sideOf(c.views['4h'].structure)!==h.side?'PARENT_STRUCTURE_CHANGED':null;}
 }),
 RANGE_REJECTION:Object.freeze({
  seed(p,c,side){
   if(!rangePhase(p.phase)||!rangePhase(c.phase)||!sameRange(p.range,c.range))return null;
   const z=side==='LONG'?p.range.support:p.range.resistance;
   if(!touches(c.bar,z)||touches(p.bar,z))return null;
   return seed(side,z,c.bar,{range:copy(p.range)});
  },
  invalidates(h,c){return !rangePhase(c.phase)||!sameRange(h.range,c.range)?'RANGE_CONTEXT_LOST_OR_CHANGED':null;}
 })
});
export function candleTag(f,side){
 if(f?.status!=='VALID')return 'UNKNOWN';
 const bull=Boolean(f.hammer||f.bullish_engulfing),bear=Boolean(f.shooting_star||f.bearish_engulfing);
 if(bull&&bear)return 'MIXED';
 return side==='LONG'?(bull?'WITH':bear?'AGAINST':'NONE'):(bear?'WITH':bull?'AGAINST':'NONE');
}
