import assert from 'node:assert/strict';
export const EFFICIENCY_THRESHOLD=.7700868487636904;
export function features(c,geometry,vwap){
 assert.equal(c.status,'VALID');
 const below=kind=>{
  if(vwap.status!=='VALID')return null;
  const a=vwap.anchors.filter(q=>q.reasons.some(r=>r.kind===kind));
  assert.ok(a.length<=1);return a.length? a[0].close_distance_pct<0:null;
 };
 return {phase:c.phase==='TRANSITION_AGAINST',efficiency:Number.isFinite(c.h4.efficiency)?c.h4.efficiency>EFFICIENCY_THRESHOLD:null,zone:geometry===null?null:geometry.oppositeBetween>0,vwapHigh:below('MAJOR_SWING_HIGH'),vwapLow:below('MAJOR_SWING_LOW')};
}
