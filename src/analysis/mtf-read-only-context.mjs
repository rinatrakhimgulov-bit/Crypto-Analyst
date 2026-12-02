import B2CausalSwingEngine from './b2-causal-swing-engine.mjs';
import B2BSwingSequenceEngine from './b2b-swing-sequence-engine.mjs';
import B2CSwingStructureEngine from './b2c-swing-structure-engine.mjs';
import B2FMtfStructureConfluenceEngine from './b2f-mtf-structure-confluence-engine.mjs';
import EventAnchoredProfileEngine from './event-anchored-profile-engine.mjs';
function createContext(A,B,C,F,P){
 'use strict';
 const VERSION='0.2.0-read-only-mtf',TFS=['1d','4h','1h'],QUALITY='b1-quality-policy-2026-11-27-v1';
 const PA={version:'b2a-causal-swing-v1',b1_contract_version:'1.1.0',b1_validator_version:'1.1.0',b1_quality_policy_version:QUALITY,left_strength:2,right_strength:2,finality_safety_lag_ms:500,price_equality_policy:'EXACT_PRICE_V1'};
 const PB={version:'b2b-swing-sequence-v3',same_candle_dual_pivot_policy:'EXCLUDE_BOTH_FROM_SEQUENCE_V1',b2a_engine_version:'2.0.0-b2a',b2a_policy_version:PA.version,b1_validator_version:PA.b1_validator_version,b1_quality_policy_version:QUALITY,price_equality_policy:'EXACT_PRICE_V1'};
 const PC={version:'b2c-state-v2',b2b_engine_version:'2.2.0-b2b',b2b_policy_version:PB.version,b2b_same_candle_dual_pivot_policy:PB.same_candle_dual_pivot_policy,b2a_engine_version:'2.0.0-b2a',b2a_policy_version:PA.version,b1_contract_version:PA.b1_contract_version,b1_validator_version:PA.b1_validator_version,b1_quality_policy_version:QUALITY,finality_safety_lag_ms:500,price_equality_policy:'EXACT_PRICE_V1',break_buffer_policy:'ZERO_BUFFER_V1'};
 const blocked=(reason,details)=>({status:'BLOCKED',engine_version:VERSION,reason,details:details||null,decision_authority:'NONE',direction:null});
 function analyze(input){
  const m=input?.mtf_result,max=input?.maxProviderTimeSpreadMs;
  if(!m||m.status!=='VALID'||m.directional_allowed!==true)return blocked('MTF_QUALITY',m?.reasons?.map(r=>r.code).slice(0,5));
  if(!Number.isSafeInteger(max)||max<0||m.max_provider_time_spread_ms!==max||m.provider_time_spread_ms>max)return blocked('MTF_POLICY');
  const at=m.analysis_as_of_ms;if(!Number.isSafeInteger(at)||at<=0)return blocked('MTF_TIME');
  const scope=new Set(),structure={};
  for(const tf of TFS){
   const e=m.timeframes?.[tf],s=e?.snapshot,q=e?.quality_report;
   if(e?.status!=='VALID'||!s||q?.status!=='VALID'||s.provider_metadata?.time_source!=='provider'||!s.provider_metadata?.provider_id||!s.provider_metadata?.venue||!s.canonical_symbol||!s.market_type||s.analysis_as_of_ms!==at||q.analysis_as_of_ms!==at)return blocked('TF_SCOPE',tf);
   scope.add(JSON.stringify([s.provider_metadata.provider_id,s.provider_metadata.venue,s.canonical_symbol,s.market_type]));
   const a=A.analyze({snapshot:s,quality_report:q,timeframe:tf,analysis_as_of_ms:at,policy:PA});if(a.status!=='VALID')return blocked('B2A',tf);
   const b=B.analyze({b2a_result:a,policy:PB});if(b.status!=='VALID')return blocked('B2B',tf);
   const c=C.analyze({snapshot:s,quality_report:q,timeframe:tf,analysis_as_of_ms:at,b2a_result:a,b2b_result:b,policy:PC});if(c.status!=='VALID')return blocked('B2C',tf);structure[tf]=c;
  }
  if(scope.size!==1)return blocked('MTF_CROSS_PROVIDER');
  const policy={version:'b2f-mtf-confluence-v1',b1_mtf_contract_version:'1.0.0',b1_contract_version:'1.1.0',b1_validator_version:'1.1.0',b1_quality_policy_version:QUALITY,b2b_engine_version:PC.b2b_engine_version,b2b_policy_version:PB.version,b2b_same_candle_dual_pivot_policy:PB.same_candle_dual_pivot_policy,b2c_engine_version:'2.1.0-b2c',b2c_policy_version:PC.version,finality_safety_lag_ms:500,max_provider_time_spread_ms:max};
  const f=F.analyze({mtf_result:m,b2c_by_timeframe:structure,policy});
  if(f.status!=='VALID')return blocked('B2F',f.admission?.reasons?.map(r=>r.code));
  const evidence=TFS.map(tf=>({timeframe:tf,state:f.timeframes[tf].structure_state,last_event:f.timeframes[tf].last_event,snapshot_id:f.timeframes[tf].snapshot_id,quality_status:f.timeframes[tf].quality_status}));
  const profiles=[];
  const steps={'1d':86400000,'4h':14400000,'1h':3600000};
  const breaks=new Set(['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
  const pack=tf=>{
   const e=m.timeframes[tf],s=e.snapshot;
   return {qualityStatus:e.quality_report.status,providerId:s.provider_metadata.provider_id,venue:s.provider_metadata.venue,marketType:s.market_type,symbol:s.canonical_symbol,snapshotId:s.snapshot_id,timeframe:tf,intervalMs:steps[tf],cutoff:at,candles:e.analysis_candles.map(c=>({...c,closed:true,closeTime:c.close_time_ms+500}))};
  };
  for(const [tf,lowerTf] of [['1d','4h'],['4h','1h']]){
   const parent=pack(tf),lower=pack(lowerTf);
   const end=parent.candles.at(-1).closeTime;
   const event=structure[tf].events.filter(e=>breaks.has(e.event_type)&&e.available_at_ms<=at&&e.available_at_ms<end).sort((a,b)=>b.available_at_ms-a.available_at_ms)[0];
   if(!event){profiles.push({status:'UNAVAILABLE',parent_timeframe:tf,lower_timeframe:lowerTf,reason:'NO_CONFIRMED_BREAK'});continue;}
   const anchor={id:event.event_id,type:'STRUCTURAL_BREAK',symbol:parent.symbol,timeframe:tf,snapshotId:parent.snapshotId,sourceAt:event.breaking_candle_close_time_ms+500,availableAt:event.available_at_ms};
   const r=P.analyze({parent,lower,anchor});
   if(r.status!=='VALID'){profiles.push({status:'UNAVAILABLE',parent_timeframe:tf,lower_timeframe:lowerTf,anchor_id:anchor.id,reason:r.reason});continue;}
   profiles.push({...r,analysis_as_of_ms:at,decision_authority:'NONE'});
  }
  return {status:'VALID',engine_version:VERSION,decision_authority:'NONE',direction:null,symbol:f.symbol,market_type:f.market_type,analysis_as_of_ms:at,provider_time_spread_ms:m.provider_time_spread_ms,experimental_max_spread_ms:max,structure_pattern:f.structure_pattern,alignment_status:f.alignment_status,hierarchical_interpretation:f.hierarchical_interpretation,lower_timeframe_consensus:f.lower_timeframe_consensus,evidence,profiles,limitations:['Structure states are descriptive, not entry recommendations','Countertrend or pullback labels are hypotheses, not confirmed future outcomes','Provider spread threshold is an experimental engineering bound, not calibrated for production']};
 }
 return Object.freeze({VERSION,analyze});
}
const MtfReadOnlyContext = createContext(B2CausalSwingEngine,B2BSwingSequenceEngine,B2CSwingStructureEngine,B2FMtfStructureConfluenceEngine,EventAnchoredProfileEngine);
export { createContext };
export default MtfReadOnlyContext;
