// Research-only neutral daily structure, not a bypass of quality or temporal checks.
const STEPS={day:86400000,h4:14400000,h1:3600000},H=3600000;
const states=['UP','DOWN','UNESTABLISHED'];
const bad=reason=>({status:'BLOCKED',reason,decision_authority:'NONE'});
export function neutralContext({scope,at,global,parent,modules}){
 if(global!=='UNESTABLISHED'||parent?.day?.structure!==global||typeof scope!=='string'||!scope||!Number.isSafeInteger(at))return bad('NEUTRAL_SCOPE');
 const frames={};
 for(const [k,step] of Object.entries(STEPS)){
  const p=parent[k],m=modules[k],expected=Math.floor((at-500)/step)*step;
  if(!p||!m||p.closedAt!==expected||m.closedAt!==expected||expected+500>at||m.at!==at||!states.includes(m.state)||p.structure!==m.state||p.regime!==m.regime||m.modules?.regime!=='VALID'||m.modules?.b2c!=='VALID'||!['UPTREND','DOWNTREND','TRANSITION','RANGE','IMPULSE'].includes(m.regime)||!['BULLISH','BEARISH','NEUTRAL'].includes(m.bias)||!Number.isFinite(m.atr)||m.atr<=0||(m.transition&&(!Number.isSafeInteger(m.transition.available_at_ms)||m.transition.available_at_ms>at)))return bad('NEUTRAL_FRAME_'+k);
  frames[k]={structure:m.state,closedAt:expected,regime:m.regime,bias:m.bias,relation:'UNKNOWN',transitionAt:m.transition?.available_at_ms??null};
 }
 return {status:'VALID',version:'neutral-research-v1',scope,at,global,phase:'DAILY_UNESTABLISHED',frames,decision_authority:'NONE'};
}
export function neutralHandoff(ctx,scope,at){
 if(ctx?.status!=='VALID'||ctx.version!=='neutral-research-v1'||ctx.global!=='UNESTABLISHED'||ctx.frames?.day?.structure!==ctx.global||ctx.scope!==scope||!Number.isSafeInteger(at)||!Number.isSafeInteger(ctx.at)||ctx.at>at||at-ctx.at>=H)return bad('NEUTRAL_PARENT');
 for(const [k,s] of Object.entries(STEPS)){const f=ctx.frames[k];if(!f||!states.includes(f.structure)||f.closedAt!==Math.floor((at-500)/s)*s||f.closedAt+500>ctx.at||(f.transitionAt!=null&&f.transitionAt>ctx.at))return bad('NEUTRAL_HANDOFF_'+k);}
 return {status:'VALID',scope,analysis_as_of_ms:at,sourceAt:ctx.at,globalTrend:'UNESTABLISHED',phase4h:ctx.phase,context:ctx,decision_authority:'NONE'};
}
