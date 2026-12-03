// Stage F preregistered exploratory comparison, NOT production B7 or trade advice.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { B1MtfEngine } from '../src/data/b1-mtf-engine.mjs';
import { B2_POLICY_A,B2_POLICY_B,B2_POLICY_C,MARKET_REGIME_POLICY } from '../src/app/analysis/b2-policies.mjs';
import A from '../src/analysis/b2-causal-swing-engine.mjs';
import B from '../src/analysis/b2b-swing-sequence-engine.mjs';
import C from '../src/analysis/b2c-swing-structure-engine.mjs';
import {createFourFrameReading} from '../src/app/ui/mtf-read-only-controller.mjs';
import {createReplayCoordinator} from './mtf_15m_coordinator.mjs';
const TFS=['1d','4h','1h','15m'], STEP={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000}, FILE={'1d':'D','4h':'240','1h':'60','15m':'15'};
const N=260,LAG=500,H=16,FEE=.001;
function load(dir,symbol,tf){
 const rows=fs.readFileSync(path.join(dir,symbol+'_'+FILE[tf]+'.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>{
 const [ts,open,high,low,close,volume,turnover]=l.split(',').slice(0,7).map(Number);
 assert.ok(Number.isSafeInteger(ts)&&ts%STEP[tf]===0&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,low,close)&&low<=Math.min(open,high,close)&&Number.isFinite(volume)&&volume>=0&&Number.isFinite(turnover)&&turnover>=0,'bad archived candle '+symbol+tf);
 return {ts,closeTs:ts+STEP[tf],open,high,low,close,volume,turnover};});
 for(let i=1;i<rows.length;i++)assert.ok(rows[i].ts>rows[i-1].ts,'duplicate or disorder '+symbol+tf);
 return rows;
}
function upper(rows,t){let a=0,b=rows.length;while(a<b){const m=(a+b)>>1;if(rows[m].closeTs<=t)a=m+1;else b=m;}return a;}
function datasets(rows,symbol,at){return Object.fromEntries(TFS.map((tf,i)=>{
 const end=upper(rows[tf],at-LAG),allCandles=rows[tf].slice(Math.max(0,end-N),end);
 return [tf,{symbol,source:'Bybit',marketType:'Linear Perpetual',interval:FILE[tf],hostUsed:'archive-replay',providerServerTimeMs:at+i*100,serverTimeMs:at+i*100,timeSource:'provider',fetchedAtLocalMs:at+500,allCandles,closedCandles:[],quality:{requestedCount:N,totalFetched:allCandles.length,responseShortfall:N-allCandles.length,invalidRows:0,duplicates:0,identicalDuplicateCount:0,conflictingDuplicateCount:0,conflictingDuplicateTimestamps:[],rawOutOfOrderCount:0,rawOrderExpected:'descending'}}];
 }));}
function structures(m){const out={};for(const tf of TFS){
 const e=m.timeframes[tf],snapshot=e.snapshot,quality_report=e.quality_report,analysis_as_of_ms=m.analysis_as_of_ms;
 const a=A.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,policy:B2_POLICY_A});assert.equal(a.status,'VALID','A '+tf);
 const b=B.analyze({b2a_result:a,policy:B2_POLICY_B});assert.equal(b.status,'VALID','B '+tf);
 const c=C.analyze({snapshot,quality_report,timeframe:tf,analysis_as_of_ms,b2a_result:a,b2b_result:b,policy:B2_POLICY_C});assert.equal(c.status,'VALID','C '+tf);
 assert.ok(c.events.every(e=>e.available_at_ms<=analysis_as_of_ms));out[tf]={b2c:c};
 }return out;}

function study(rows,symbol){
 const start=Date.UTC(2024,0,1),end=Date.UTC(2024,3,1);
 let results={};
 const read=createFourFrameReading(dataset=>{const full=createReplayCoordinator().analyze(dataset);results[dataset.interval]=full;return full;},undefined,MARKET_REGIME_POLICY);
 const stats={symbol,cutoffs:0,admitted:0,blocked:{},sameDayChecks:0,scopeChecks:0,levelChecks:0,rayChecks:0,setupChecks:0,phases:{},countertrendLocalStates:0,rangeWithLocalTrend:0,rangeAudit:{oldRegimes:{},widthPass:0,slopePass:0,spreadPass:0,compressionPass:0,compressionWithEstablishedStructure:0,boundedCandidates:0,localTrendInCandidate:0,localPosition:{},candidateExamples:[]},localCandidates:{LONG:0,SHORT:0,WITH_DAILY:0,AGAINST_DAILY:0,UNKNOWN:0},freshLocalCandidates:{LONG:0,SHORT:0,WITH_DAILY:0,AGAINST_DAILY:0,UNKNOWN:0},levelCoverage:{},rayCoverage:{},samples:[]};
 let prior=null;
 const bump=(o,k)=>o[k]=(o[k]||0)+1;
 for(let t=start;t<end;t+=STEP['4h']){
  const at=t+1000;stats.cutoffs++;results={};
  const m=B1MtfEngine.assemble(datasets(rows,symbol,at),at+500,{include15m:true,maxProviderTimeSpreadMs:300,closedCandleCount:N});
  const h=read(m);
  if(h.status!=='VALID'){bump(stats.blocked,h.reason);continue;}
  stats.admitted++;assert.equal(h.direction,null);assert.equal(h.decision_authority,'NONE');assert.equal(h.analysis_as_of_ms,at);stats.scopeChecks++;
  const day=h.frames['1d'].closedAt;
  if(prior&&prior.day===day){assert.equal(h.globalTrend,prior.global);stats.sameDayChecks++;}
  prior={day,global:h.globalTrend};bump(stats.phases,h.phase4h);
  const local=h.frames['15m'].structure;
  const a=stats.rangeAudit,reg=results['240'].regime,p=MARKET_REGIME_POLICY,features=reg?.features;
  bump(a.oldRegimes,reg?.regime??'UNAVAILABLE');
  if(features){const w=features.range_width_atr<=p.range_max_width_atr,s=Math.abs(features.ema50_slope_atr)<=p.range_max_ema50_slope_atr,g=Math.abs(features.mid_slow_spread_atr)<=p.range_max_mid_slow_spread_atr;a.widthPass+=+w;a.slopePass+=+s;a.spreadPass+=+g;a.compressionPass+=+(w&&s&&g);a.compressionWithEstablishedStructure+=+(w&&s&&g&&['UP','DOWN'].includes(h.frames['4h'].structure));}
  if(h.range4h){const z=h.range4h;a.boundedCandidates++;a.localTrendInCandidate+=+['UP','DOWN'].includes(local);bump(a.localPosition,z.relation15m);assert.ok(z.contacts.length>=4&&z.observedFrom===at&&z.contacts.every((x,i)=>x.availableAt<=at&&(!i||x.side!==z.contacts[i-1].side)));assert.ok(m.timeframes['4h'].analysis_candles.filter(c=>c.open_time_ms>=z.firstContactAt).every(c=>c.close>=z.support.lower&&c.close<=z.resistance.upper));if(a.candidateExamples.length<5)a.candidateExamples.push({at,global:h.globalTrend,local,range:z,price:h.price,oldRegime:reg.regime});}
  if(['UP','DOWN'].includes(local)&&['UP','DOWN'].includes(h.globalTrend)&&local!==h.globalTrend)stats.countertrendLocalStates++;
  if(h.phase4h==='RANGE'&&['UP','DOWN'].includes(local))stats.rangeWithLocalTrend++;
  for(const tf of TFS){
   const v=h.frames[tf],f=results[FILE[tf]],bar=m.timeframes[tf].analysis_candles.at(-1);
   assert.equal(v.structure,f.b2c.structure_state);assert.equal(v.close,bar.close);
   if(v.nearestSupport||v.nearestResistance)bump(stats.levelCoverage,tf);
   if(v.rays.length)bump(stats.rayCoverage,tf);
   for(const z of [v.nearestSupport,v.nearestResistance].filter(Boolean)){
    const src=f.projection.zones.find(x=>x.id===z.id);
    assert.ok(src&&src.role===z.role&&src.lower_bound===z.lower&&src.upper_bound===z.upper&&src.visible_from_ms===at);
    assert.equal(z.relation,h.price<z.lower?'BELOW':h.price>z.upper?'ABOVE':'INSIDE');stats.levelChecks++;
   }
   for(const ray of v.rays){const src=f.trendlines.current_lines.find(x=>x.line_id===ray.id);assert.ok(src&&src.available_at_ms<=at);assert.equal(ray.priceAtParentBar,src.anchor_price_2+src.slope_per_bar*(bar.open_time_ms-src.anchor_source_times_ms[1])/STEP[tf]);stats.rayChecks++;}
  }
  const expected=results['15'].setups?.setup_candidates??[];
  assert.equal(h.localCandidates.length,expected.length,'no direction-based omission');
  for(const c of h.localCandidates){assert.ok(expected.some(x=>x.setup_id===c.setup_id&&x.direction===c.direction&&x.status===c.status));assert.ok(c.available_at_ms<=at);stats.setupChecks++;bump(stats.localCandidates,c.direction);bump(stats.localCandidates,c.relativeToDaily);if(c.fresh){bump(stats.freshLocalCandidates,c.direction);bump(stats.freshLocalCandidates,c.relativeToDaily);}}
  if(stats.samples.length<8&&(h.phase4h==='RANGE'||(local!==h.globalTrend&&['UP','DOWN'].includes(local))))stats.samples.push({at,global:h.globalTrend,phase:h.phase4h,price:h.price,frames:Object.fromEntries(TFS.map(tf=>[tf,{structure:h.frames[tf].structure,regime:h.frames[tf].regime,support:h.frames[tf].nearestSupport,resistance:h.frames[tf].nearestResistance}])),localCandidates:h.localCandidates.map(c=>({id:c.setup_id,direction:c.direction,relation:c.relativeToDaily,fresh:c.fresh}))});
 }
 assert.ok(stats.admitted>0&&stats.levelChecks>0&&stats.sameDayChecks>0,'vacuous study');
 return stats;
}
const dir=process.argv[2];if(!dir)throw Error('verified archive required');
const results=['BTCUSDT','ETHUSDT'].map(s=>study(Object.fromEntries(TFS.map(tf=>[tf,load(dir,s,tf)])),s));
console.log(JSON.stringify({protocol:'F_CONTEXT_FULL_CORE_V2_RANGE_AUDIT',period:'2024 Q1',cadence:'4h observations of 4 frames, not all 15m closes',authority:'NONE',limitations:['source parity and semantic invariants, not independent human ground truth','B7 candidate appearances include repeats; not trade counts','previously studied period; not holdout','no PnL or strategy tuning','range candidates are geometric observations, not independently labelled ranges; 20 existing policy bars, four alternating confirmed contacts'],results},null,2));
