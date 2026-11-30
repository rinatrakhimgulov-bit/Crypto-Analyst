'use strict';
const fs=require('node:fs'),path=require('node:path');
function loadApi(html){
 const a=html.indexOf("const B1DataContract ="),b=html.indexOf("window.B1MtfSelfTest",a),p=html.indexOf("const B2_POLICY_A ="),q=html.indexOf("const B2_POLICY_D =",p);
 if([a,b,p,q].some(x=>x<0))throw Error('App source boundaries changed');
 return new Function("const B1_FINALITY_SAFETY_LAG_MS=500;\n"+html.slice(a,b)+html.slice(p,q)+"\nreturn {B1DataContract,B1QualityValidator,B1MtfEngine,B2_POLICY_A,B2_POLICY_B,B2_POLICY_C};")();
}
function createStudy(api,engines){
 const step={'1d':86400000,'4h':14400000,'1h':3600000},interval={'1d':'D','4h':'240','1h':'60'},tfs=Object.keys(step),count=260,lag=500;
 const policy={version:'b2f-mtf-confluence-v1',b1_mtf_contract_version:'1.0.0',b1_contract_version:'1.1.0',b1_validator_version:'1.1.0',b1_quality_policy_version:'b1-quality-policy-2026-11-27-v1',b2b_engine_version:'2.2.0-b2b',b2b_policy_version:'b2b-swing-sequence-v3',b2b_same_candle_dual_pivot_policy:'EXCLUDE_BOTH_FROM_SEQUENCE_V1',b2c_engine_version:'2.1.0-b2c',b2c_policy_version:'b2c-state-v2',finality_safety_lag_ms:lag,max_provider_time_spread_ms:200};
 const check=(v,m)=>{if(!v)throw Error(m)};
 function dataset(rows,symbol,tf,cutoff,offset){
  // Replay only finalized archived candles. Provider timestamps and transport diagnostics are simulated explicitly.
  const source=rows.filter(c=>c.close_time_ms+lag<=cutoff).slice(-count);
  check(source.length===count,'history '+tf);
  const allCandles=source.map(c=>({ts:c.open_time_ms,closeTs:c.close_time_ms,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume_base,turnover:c.volume_quote}));
  return {symbol,source:'Bybit',marketType:'Linear Perpetual',interval:interval[tf],hostUsed:'archive-replay',providerServerTimeMs:cutoff+offset,serverTimeMs:cutoff+offset,timeSource:'provider',fetchedAtLocalMs:cutoff+500,allCandles,closedCandles:[],quality:{requestedCount:count,totalFetched:count,responseShortfall:0,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}};
 }
 function assemble(rows,symbol,cutoff){
  const ds=Object.fromEntries(tfs.map((tf,i)=>[tf,dataset(rows[tf],symbol,tf,cutoff,i*100)]));
  return {ds,mtf:api.B1MtfEngine.assemble(ds,cutoff+500,{maxProviderTimeSpreadMs:200,closedCandleCount:count})};
 }
 function analyze(mtf){
  check(mtf.status==='VALID','B1 MTF '+JSON.stringify(mtf.reasons));
  const b2c={};
  for(const tf of tfs){const e=mtf.timeframes[tf],snapshot=e.snapshot,quality_report=e.quality_report,analysis_as_of_ms=mtf.analysis_as_of_ms;
   const a=engines.A.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,policy:api.B2_POLICY_A});check(a.status==='VALID','A '+tf);
   const b=engines.B.analyze({b2a_result:a,policy:api.B2_POLICY_B});check(b.status==='VALID','B '+tf);
   const c=engines.C.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,b2a_result:a,b2b_result:b,policy:api.B2_POLICY_C});check(c.status==='VALID','C '+tf);
   b2c[tf]=c;
  }
  const f=engines.F.analyze({mtf_result:mtf,b2c_by_timeframe:b2c,policy});check(f.status==='VALID','B2F '+JSON.stringify(f.admission));
  return {f,b2c};
 }
 function study(rows,symbol,start,end){
  const result={symbol,cutoffs:0,qualityChecks:0,patterns:{},alignment:{},hierarchy:{},negativeChecks:0,causalChecks:0,contextChecks:0,profileChecks:0,profileValid:0,profileBlocked:{},profileByPair:{}};
  for(let t=start;t<end;t+=4*step['1h']){
   const cutoff=t+1000,{ds,mtf}=assemble(rows,symbol,cutoff),{f,b2c}=analyze(mtf);
   result.cutoffs++;result.qualityChecks+=3;
   const context=engines.M.analyze({mtf_result:mtf,maxProviderTimeSpreadMs:200});
   check(context.status==='VALID'&&context.decision_authority==='NONE'&&context.direction===null&&context.structure_pattern===f.structure_pattern&&context.alignment_status===f.alignment_status&&context.hierarchical_interpretation===f.hierarchical_interpretation&&context.evidence.length===3,'MTF context parity');result.contextChecks++;
   check(Array.isArray(context.profiles)&&context.profiles.length===2,'missing profile pairs');
   for(const p of context.profiles){
    const pair=p.parent_timeframe+'/'+p.lower_timeframe;
    const s=result.profileByPair[pair]||(result.profileByPair[pair]={valid:0,blocked:0});
    if(p.status!=='VALID'){check(p.status==='UNAVAILABLE'&&typeof p.reason==='string','bad blocked profile');result.profileBlocked[p.reason]=(result.profileBlocked[p.reason]||0)+1;s.blocked++;continue;}
    check(p.anchor_available_at<=p.available_at&&p.available_at<=cutoff&&p.analysis_as_of_ms===cutoff&&p.decision_authority==='NONE','profile causal authority');
    check(p.anchor_id===b2c[p.parent_timeframe].events.find(e=>e.event_id===p.anchor_id)?.event_id,'profile anchor not admitted');
    check(p.refined.val<=p.refined.poc&&p.refined.poc<=p.refined.vah&&p.refined.value_area_fraction>=.7-1e-10,'profile area');
    check(Math.abs(p.refined.total_volume-p.coarse.total_volume)<=1e-5*Math.max(1,p.coarse.total_volume),'profile volume reconciliation');
    check(p.lower_count===p.parent_count*step[p.parent_timeframe]/step[p.lower_timeframe],'profile child count');
    result.profileValid++;s.valid++;
   }
   result.profileChecks+=2;
   for(const [k,v] of [['patterns',f.structure_pattern],['alignment',f.alignment_status],['hierarchy',f.hierarchical_interpretation]])result[k][v]=(result[k][v]||0)+1;
   for(const tf of tfs){check(mtf.timeframes[tf].analysis_candles.every(c=>c.close_time_ms+lag<=cutoff),'future candle');check(b2c[tf].events.every(e=>e.available_at_ms<=cutoff),'future event');result.causalChecks++;}
   if(result.cutoffs%12===1){
    const same=analyze(assemble(Object.fromEntries(tfs.map(tf=>[tf,rows[tf].filter(c=>c.close_time_ms+lag<=cutoff)])),symbol,cutoff).mtf).f;
    check(JSON.stringify(same)===JSON.stringify(f),'prefix changed');result.causalChecks++;
    const trimmed=assemble(Object.fromEntries(tfs.map(tf=>[tf,rows[tf].filter(c=>c.close_time_ms+lag<=cutoff)])),symbol,cutoff).mtf;
    const contextPrefix=engines.M.analyze({mtf_result:trimmed,maxProviderTimeSpreadMs:200});
    check(JSON.stringify(context.profiles)===JSON.stringify(contextPrefix.profiles),'profile prefix changed');
    const reject=(d)=>{check(api.B1MtfEngine.assemble(d,cutoff+500,{maxProviderTimeSpreadMs:200,closedCandleCount:count}).status!=='VALID','bad MTF accepted');result.negativeChecks++};
    reject({...ds,'1h':{...ds['1h'],timeSource:'local_fallback'}});
    reject({...ds,'1h':{...ds['1h'],providerServerTimeMs:cutoff+201}});
    reject({...ds,'4h':{...ds['4h'],symbol:'INVALIDUSDT'}});
    reject({...ds,'4h':{...ds['4h'],allCandles:ds['4h'].allCandles.slice(1)}});
    const wrong={...b2c,'1h':{...b2c['1h'],snapshot_id:'wrong'}};
    check(engines.F.analyze({mtf_result:mtf,b2c_by_timeframe:wrong,policy}).status!=='VALID','foreign B2C admitted');result.negativeChecks++;
    const e=mtf.timeframes['1h'],cross={...mtf,timeframes:{...mtf.timeframes,'1h':{...e,snapshot:{...e.snapshot,provider_metadata:{...e.snapshot.provider_metadata,venue:'other'}}}}};
    check(engines.M.analyze({mtf_result:cross,maxProviderTimeSpreadMs:200}).status==='BLOCKED','foreign venue accepted');result.negativeChecks++;
    check(engines.M.analyze({mtf_result:mtf,maxProviderTimeSpreadMs:201}).status==='BLOCKED','unbound policy accepted');result.negativeChecks++;
   }
  }
  return result;
 }
 return {study,assemble,analyze};
}
const api=loadApi(fs.readFileSync(path.join(__dirname,'../CryptoAnalyst_StageA_S6_updated.html'),'utf8')),engines={A:require('../src/analysis/b2-causal-swing-engine.js'),B:require('../src/analysis/b2b-swing-sequence-engine.js'),C:require('../src/analysis/b2c-swing-structure-engine.js'),F:require('../src/analysis/b2f-mtf-structure-confluence-engine.js'),M:require('../src/analysis/mtf-read-only-context.js')};
const S=createStudy(api,engines),dir=process.argv[2];if(!dir)throw Error('verified archive directory required');const step={'1d':86400000,'4h':14400000,'1h':3600000},file={'1d':'D','4h':'240','1h':'60'};const out=[];for(const symbol of ['BTCUSDT','ETHUSDT']){const rows={};for(const tf of Object.keys(step)){const csv=fs.readFileSync(path.join(dir,symbol+'_'+file[tf]+'.csv'),'utf8');rows[tf]=csv.trim().split(/\r?\n/).slice(1).map(l=>{const [open_time_ms,open,high,low,close,volume_base,volume_quote]=l.split(',').slice(0,7).map(Number);return {open_time_ms,close_time_ms:open_time_ms+step[tf],open,high,low,close,volume_base,volume_quote};});for(let i=1;i<rows[tf].length;i++)if(rows[tf][i].open_time_ms-rows[tf][i-1].open_time_ms!==step[tf])throw Error('archive grid '+symbol+tf);}out.push(S.study(rows,symbol,Date.UTC(2024,0,1),Date.UTC(2024,3,1)));}console.log(JSON.stringify({mode:'actual HTML B1 MTF validator + B2 A/B/C/F, archive candles, simulated transport and finality, not live permission',results:out},null,2));
