(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.StageBMultiScaleSwings=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='stage-b-multiscale-swings-v1';
  const SCALES=Object.freeze([2,5,8]);
  const LABELS={2:'LOCAL',5:'INTERMEDIATE',8:'MAJOR'};
  function analyze(input,analyzeA){
    const fail=reason=>({version:VERSION,status:'BLOCKED',authority:'DISPLAY_ONLY',reason,pivots:[],diagnostics:{}});
    if(typeof analyzeA!=='function'||!input?.snapshot||!input?.quality_report||!input?.policy)return fail('MISSING_INPUT');
    const cutoff=input.analysis_as_of_ms,byId=new Map(),scaleCounts={};
    for(const scale of SCALES){
      const result=analyzeA({...input,policy:{...input.policy,left_strength:scale,right_strength:scale}});
      if(result?.status!=='VALID')return fail('SCALE_'+scale+':'+(result?.admission?.reasons||[]).map(r=>r.code).join(','));
      if(result.engine_version!=='2.0.0-b2a'||result.snapshot_id!==input.snapshot.snapshot_id||result.analysis_as_of_ms!==cutoff||
        result.parameters?.left_strength!==scale||result.parameters?.right_strength!==scale||!Array.isArray(result.pivots))return fail('SCALE_PROVENANCE_MISMATCH');
      scaleCounts[scale]=result.pivots.length;
      const seen=new Set();
      for(const p of result.pivots){
        if(!p||typeof p.pivot_id!=='string'||seen.has(p.pivot_id)||!['SWING_HIGH','SWING_LOW'].includes(p.type)||
          !Number.isSafeInteger(p.source_time_ms)||!Number.isSafeInteger(p.confirmed_at_ms)||!Number.isSafeInteger(p.available_at_ms)||
          p.source_time_ms>p.confirmed_at_ms||p.confirmed_at_ms>p.available_at_ms||p.available_at_ms>cutoff||
          !Number.isFinite(p.price)||p.price<=0)return fail('PIVOT_PROVENANCE_INVALID');
        seen.add(p.pivot_id);
        let item=byId.get(p.pivot_id);
        if(!item){
          if(scale!==2)return fail('NON_NESTED_SCALE');
          item={pivot_id:p.pivot_id,type:p.type,price:p.price,source_time_ms:p.source_time_ms,confirmations:[]};
          byId.set(p.pivot_id,item);
        }
        if(item.price!==p.price||item.type!==p.type||item.source_time_ms!==p.source_time_ms||
          item.confirmations.at(-1)?.available_at_ms>p.available_at_ms)return fail('PIVOT_IDENTITY_OR_TIME_MISMATCH');
        item.confirmations.push({scale,label:LABELS[scale],confirmed_at_ms:p.confirmed_at_ms,available_at_ms:p.available_at_ms});
      }
    }
    const pivots=Array.from(byId.values()).map(p=>({...p,classification:p.confirmations.at(-1).label,
      classification_available_at_ms:p.confirmations.at(-1).available_at_ms,
      local_available_at_ms:p.confirmations[0].available_at_ms})).sort((a,b)=>a.source_time_ms-b.source_time_ms||a.pivot_id.localeCompare(b.pivot_id));
    return {version:VERSION,status:'VALID',authority:'DISPLAY_ONLY',snapshot_id:input.snapshot.snapshot_id,
      analysis_as_of_ms:cutoff,timeframe:input.timeframe,scales:SCALES,pivots,
      diagnostics:{scale_counts:scaleCounts,local_only:pivots.filter(p=>p.classification==='LOCAL').length,
        intermediate_only:pivots.filter(p=>p.classification==='INTERMEDIATE').length,major:pivots.filter(p=>p.classification==='MAJOR').length}};
  }
  return Object.freeze({analyze,VERSION,SCALES});
});
