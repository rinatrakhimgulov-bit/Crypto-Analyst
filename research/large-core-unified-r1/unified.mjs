// Unified descriptive context. Structural authority stays in the existing large core.
const STEP={day:86400000,h4:14400000,h1:3600000},S=[2,5,8];
const TYPES=['structure','dynamics','levels','hierarchy','correction'];
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x};
const copy=x=>JSON.parse(JSON.stringify(x));
export function assembleContext({scope,base,multi,hierarchy,dynamics,levels,correction,enabled={}}){
 const bad=reason=>freeze({status:'BLOCKED',reason,decision_authority:'NONE'});
 const at=base?.at,global=base?.global;
 if(typeof scope!=='string'||!scope||base?.status!=='VALID'||!Number.isSafeInteger(at)||!['UP','DOWN'].includes(global)||base.frames?.day?.structure!==global)return bad('BASE');
 if(Object.keys(enabled).some(k=>!TYPES.includes(k)||typeof enabled[k]!=='boolean')||enabled.structure===false)return bad('CONFIG');
 const active=Object.fromEntries(TYPES.map(k=>[k,enabled[k]!==false])),frames={},quality={};
 const priorities=base.phase==='RANGE_CONTEXT'?['levels','dynamics','structure','hierarchy','correction']:base.phase?.includes('AGAINST')?['correction','dynamics','levels','structure','hierarchy']:base.phase?.includes('IMPULSE')?['dynamics','structure','levels','hierarchy','correction']:base.phase?.includes('TRANSITION')||base.phase==='CONFLICT'?['structure','correction','hierarchy','levels','dynamics']:['structure','dynamics','hierarchy','levels','correction'];
 for(const [k,step] of Object.entries(STEP)){
  const f=base.frames[k];
  if(!f||!Number.isSafeInteger(f.closedAt)||f.closedAt+500>at||at-f.closedAt>=step+500||(f.transitionAt!=null&&f.transitionAt>at))return bad('FRAME_'+k);
  const a=multi?.[k];
  if(!a||a.scales?.[2]?.state!==f.structure)return bad('SCALE_'+k);
  for(const s of S){const v=a.scales[s];if(!v||!Array.isArray(v.latestPivots)||v.latestPivots.some(p=>p.availableAt>at)||v.latestTransition?.availableAt>at)return bad('PIVOT_'+k)}
  const ds={},lv=levels?.[k];
  for(const s of S){
   const v=dynamics?.[k+':'+s];
   if(v&&v.closedAt!==f.closedAt)return bad('DYNAMICS_TIME_'+k);
   ds[s]=active.dynamics?v??null:null;
  }
  if(lv&&(lv.closedAt!==f.closedAt||lv.at>at||lv.events.some(e=>e.at>at||e.knownAt>e.at)||lv.episodes.some(e=>e.knownAt>at||e.at>f.closedAt)))return bad('LEVEL_TIME_'+k);
  frames[k]={...f,multiscale:a,formingDynamics:ds,levels:active.levels?lv??null:null};
  quality[k]={dynamics:!active.dynamics?'DISABLED':S.every(s=>ds[s]?.forming&&ds[s]?.candle)?'AVAILABLE':'PARTIAL',levels:!active.levels?'DISABLED':lv?'AVAILABLE':'MISSING'};
 }
 if(hierarchy&&(hierarchy.at!==at||hierarchy.global!==global||hierarchy.events.some(e=>e.availableAt>at||e.observedAt>at)))return bad('HIERARCHY');
 if(correction?.events?.some(e=>e.at>at))return bad('CORRECTION');
 const result={version:'unified-r1',status:'VALID',scope,at,global,phase:base.phase,local:base.local,legacyPhase:base.legacyPhase,frames,hierarchy:active.hierarchy?hierarchy?.links??null:null,correction:active.correction?correction??null:null,quality,enabled:active,priority:priorities.filter(k=>active[k]),decision_authority:'NONE'};
 return freeze(copy(result));
}
