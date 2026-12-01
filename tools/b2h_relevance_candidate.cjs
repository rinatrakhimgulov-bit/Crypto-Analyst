'use strict';
// Research only. The existing engine generates and ranks all candidates.
// This experiment changes eligibility before the display cap, never event history.
function selectCurrent(candidates, cap=4) {
 const active=new Set(['ACTIVE','THIRD_TOUCH_CONFIRMED','RECLAIMED']);
 return ['SUPPORT','RESISTANCE'].flatMap(side=>candidates.filter(x=>x.type.endsWith('_'+side)&&active.has(x.state)).slice(0,cap));
}
function inspect(candidates, selected, cap=4) {
 const allowed=new Set(['ACTIVE','THIRD_TOUCH_CONFIRMED','RECLAIMED']);
 const alternative=selectCurrent(candidates,cap);
 const oldIds=new Set(selected.map(x=>x.line_id));
 const stale=selected.filter(x=>!allowed.has(x.state));
 const recovered=alternative.filter(x=>!oldIds.has(x.line_id));
 return {oldCount:selected.length,newCount:alternative.length,stale:stale.length,recovered:recovered.length,oldLive:selected.length-stale.length,newLive:alternative.length,states:stale.map(x=>x.state)};
}
module.exports={selectCurrent,inspect};
