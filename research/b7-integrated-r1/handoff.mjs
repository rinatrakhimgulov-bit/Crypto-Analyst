// Read-only handoff. Observation time is never substituted for evidence availability.
const H=3600000,STEP={day:24*H,h4:4*H,h1:H};
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x};
export function handoff(ctx,scope,at){
 const bad=reason=>freeze({status:'BLOCKED',reason,decision:'WAIT',decision_authority:'NONE'});
 if(ctx?.status!=='VALID'||ctx.version!=='unified-r1'||ctx.scope!==scope||!Number.isSafeInteger(at)||!Number.isSafeInteger(ctx.at)||ctx.at>at||at-ctx.at>=H||!['UP','DOWN'].includes(ctx.global)||ctx.frames?.day?.structure!==ctx.global)return bad('PARENT');
 for(const [k,s] of Object.entries(STEP)){
  const f=ctx.frames[k],expected=Math.floor((at-500)/s)*s;
  if(!f||f.closedAt!==expected||f.closedAt+500>ctx.at||f.transitionAt!=null&&f.transitionAt>ctx.at)return bad('FRAME_'+k);
 }
 return freeze({status:'VALID',scope,analysis_as_of_ms:at,sourceAt:ctx.at,globalTrend:ctx.global,phase4h:ctx.phase,context:JSON.parse(JSON.stringify(ctx)),decision_authority:'NONE'});
}
