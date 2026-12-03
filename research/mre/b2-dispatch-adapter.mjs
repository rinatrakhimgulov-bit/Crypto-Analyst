import {createDispatcher} from './dispatcher.mjs';
// Exact existing B2A/B/C calculation path, no changes to native engines.
// Trusted replay factory supplies pinned engine implementations and policies.
export function createB2Dispatcher(d){
 const native=(f,r)=>{
  if(r?.status!=='VALID')return {status:'BLOCKED',reason:r?.admission?.reasons?.[0]?.code||'NATIVE_BLOCKED'};
  return {status:'VALID',snapshotId:r.snapshot_id,symbol:r.symbol,timeframe:r.timeframe,asOf:r.analysis_as_of_ms,value:r};
 };
 const common=f=>({snapshot:f.dataset.canonicalSnapshot,quality_report:f.dataset.qualityReport,timeframe:f.timeframe,analysis_as_of_ms:f.asOf});
 const dispatcher=createDispatcher([
  {id:'B2A',version:'adapter-v1',dependencies:[],run:f=>native(f,d.B2CausalSwingEngine.analyze({...common(f),policy:d.B2_POLICY_A}))},
  {id:'B2B',version:'adapter-v1',dependencies:['B2A'],run:(f,x)=>native(f,d.B2BSwingSequenceEngine.analyze({b2a_result:x.B2A,policy:d.B2_POLICY_B}))},
  {id:'B2C',version:'adapter-v1',dependencies:['B2A','B2B'],run:(f,x)=>native(f,d.B2CSwingStructureEngine.analyze({...common(f),policy:d.B2_POLICY_C,b2a_result:x.B2A,b2b_result:x.B2B}))}
 ]);
 function open(dataset){
  const s=dataset?.canonicalSnapshot,q=dataset?.qualityReport,tf=({'60':'1h','240':'4h',D:'1d'})[dataset?.interval];
  if(!s||!tf)throw Error('missing snapshot/timeframe');
  const qualityValid=!!(q&&q.status==='VALID'&&q.snapshot_id===s.snapshot_id&&q.symbol===s.canonical_symbol&&q.timeframe===tf&&q.analysis_as_of_ms===s.analysis_as_of_ms&&q.validator_version===d.B2_POLICY_A.b1_validator_version&&q.policy_version===d.B1_QUALITY_POLICY.version);
  return dispatcher.openFrame({snapshotId:s.snapshot_id,symbol:s.canonical_symbol,timeframe:tf,asOf:s.analysis_as_of_ms,qualityValid,dataset});
 }
 return Object.freeze({open,modules:dispatcher.modules});
}
