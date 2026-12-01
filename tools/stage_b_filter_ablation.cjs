'use strict';
// Counterfactual research only. Never feed an ablated packet to the live application.
const assert=require('node:assert/strict');
const VARIANTS=Object.freeze(['MISSING_IMPULSE_OPTIONAL','NEUTRAL_REGIME_OPTIONAL','NEAR_ZONE_OPTIONAL','WAITING_RETEST_OPTIONAL','GLOBAL_CONFLICT_VETO_OFF']);
function eligibleOverlay(d,variant){
  if(d.setup_status!=='CONFIRMED'||!['WATCH','UNCONFIRMED'].includes(d.shadow_state))return false;
  const regime=d.regime_alignment, impulse=d.impulse_alignment, zone=d.zone_context?.state, retest=d.breakout_context?.retest_assessment;
  if(regime==='CONFLICT'||impulse==='CONFLICTS'||zone==='VERY_NEAR'||retest==='CONFLICTS')return false;
  if(!['ALIGNED','NEUTRAL'].includes(regime)||!['SUPPORTS','NO_CONFIRMATION'].includes(impulse)||typeof zone!=='string'||typeof retest!=='string')return false;
  return (regime==='ALIGNED'||(variant==='NEUTRAL_REGIME_OPTIONAL'&&regime==='NEUTRAL'))&&
    (impulse==='SUPPORTS'||(variant==='MISSING_IMPULSE_OPTIONAL'&&impulse==='NO_CONFIRMATION'))&&
    (zone!=='NEAR'||variant==='NEAR_ZONE_OPTIONAL')&&
    (retest!=='WAITING'||variant==='WAITING_RETEST_OPTIONAL');
}
function withoutGlobalVeto(input,baseline){
  if(baseline.vision_decision!=='WAIT'||baseline.decision_reason!=='CONFLICTING_EVIDENCE')return baseline;
  const {long,short,min_score_for_direction:min}=baseline.scores;
  const byId=new Map(input.shadow_decision.decisions.map(d=>[d.setup_id,d]));
  const candidates=direction=>input.setups.setup_candidates.filter(c=>{
    const d=byId.get(c.setup_id);
    return c.direction===direction&&c.status==='CONFIRMED'&&Number.isFinite(c.invalidation_level)&&c.invalidation_level>0&&
      d?.shadow_state==='ALIGNED'&&d.direction===direction&&d.setup_status===c.status&&d.available_at_ms===c.available_at_ms;
  }).sort((a,b)=>b.available_at_ms-a.available_at_ms||String(a.setup_id).localeCompare(String(b.setup_id)));
  const direction=long>=min&&long>=short+2?'LONG':short>=min&&short>=long+2?'SHORT':null;
  const c=direction?candidates(direction)[0]:null;
  if(!c)return baseline;
  return {...baseline,vision_decision:direction,decision_reason:'RESEARCH_GLOBAL_VETO_REMOVED',
    selected_setup_id:c.setup_id,invalidation:{source:'B7_SETUP',level:c.invalidation_level,setup_id:c.setup_id}};
}
function ablate(input,baseline,variant,analyze){
  assert(VARIANTS.includes(variant),'ABLATION_VARIANT');
  assert(baseline.status==='VALID'&&input.shadow_decision.status==='VALID','ABLATION_ADMISSION');
  assert(input.snapshot_id===baseline.snapshot_id&&input.snapshot_id===input.shadow_decision.snapshot_id,'ABLATION_SCOPE');
  const shadow=input.shadow_decision;
  if(variant==='GLOBAL_CONFLICT_VETO_OFF')return {vision:withoutGlobalVeto(input,baseline),shadow,promoted:0};
  let promoted=0;
  const decisions=shadow.decisions.map(d=>{
    if(!eligibleOverlay(d,variant))return d;
    promoted++;
    return {...d,shadow_state:'ALIGNED',reason_codes:[...(d.reason_codes||[]),'RESEARCH_ABLATION_'+variant]};
  });
  if(!promoted)return {vision:baseline,shadow,promoted};
  const counts={...shadow.diagnostics};
  for(const [field,state] of [['aligned_count','ALIGNED'],['watch_count','WATCH'],['unconfirmed_count','UNCONFIRMED'],['conflicted_count','CONFLICT'],['pending_count','PENDING']])counts[field]=decisions.filter(d=>d.shadow_state===state).length;
  const overlay={...shadow,decisions,diagnostics:counts};
  const vision=analyze({...input,shadow_decision:overlay});
  assert(vision.status==='VALID','ABLATION_VISION_ADMISSION');
  return {vision,shadow:overlay,promoted};
}
module.exports={VARIANTS,eligibleOverlay,ablate};
