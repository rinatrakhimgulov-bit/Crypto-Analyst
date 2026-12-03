import B2D from '../../analysis/b2d-support-resistance-engine.mjs';
import {createContextHypothesisEngine} from '../../analysis/b7-context-hypothesis-engine.mjs';
import {createB7SmallCore} from '../../analysis/b7-small-core.mjs';
import { B2_POLICY_D } from '../analysis/b2-policies.mjs';

// A bounded-range observation is a composition of existing confirmed zones and their pivots.
 // It is NOT a replacement for MarketRegimeEngine or a trade filter.
export function readBoundedRange(frame,lookback,at,localPrice){
 const {r,e,s}=frame,p=r.projection;
 if(!Number.isSafeInteger(lookback)||lookback<4||p?.status!=='VALID'||p.snapshot_id!==s.snapshot_id||p.analysis_as_of_ms!==at||!Array.isArray(p.zones)||!Array.isArray(r.b2c.raw_pivots))return null;
 const bars=e.analysis_candles.slice(-lookback);
 if(bars.length!==lookback)return null;
 const from=bars[0].open_time_ms,byId=new Map(r.b2c.raw_pivots.map(x=>[x.pivot_id,x]));
 const zones=p.zones.filter(z=>z.visible_from_ms===at&&Number.isSafeInteger(z.evidence_available_at_ms)&&z.evidence_available_at_ms<=at&&Array.isArray(z.pivot_ids)&&Number.isFinite(z.lower_bound)&&Number.isFinite(z.upper_bound)&&z.lower_bound>0&&z.upper_bound>=z.lower_bound);
 const contacts=z=>z.pivot_ids.map(id=>byId.get(id)).filter(x=>x&&x.source_time_ms>=from&&Number.isSafeInteger(x.available_at_ms)&&x.available_at_ms<=at&&x.type===(z.role==='SUPPORT'?'SWING_LOW':'SWING_HIGH')&&x.price>=z.lower_bound&&x.price<=z.upper_bound).map(x=>({time:x.source_time_ms,availableAt:x.available_at_ms,side:z.role,pivotId:x.pivot_id}));
 const lower=zones.filter(z=>z.role==='SUPPORT'),upper=zones.filter(z=>z.role==='RESISTANCE'),pairs=[];
 for(const a of lower)for(const b of upper){
  if(a.upper_bound>=b.lower_bound)continue;
  const touches=[...contacts(a),...contacts(b)].sort((x,y)=>x.time-y.time);
  const runs=[];
  for(const x of touches){
   // Same-candle contact of both boundaries is ambiguous: never infer its intrabar order.
   if(touches.some(y=>y.time===x.time&&y.side!==x.side))continue;
   if(runs.at(-1)?.side!==x.side)runs.push(x);
  }
  if(runs.length<4)continue;
  const first=runs[0].time,covered=bars.filter(x=>x.open_time_ms>=first);
  if(!covered.length||covered.some(x=>x.close<a.lower_bound||x.close>b.upper_bound))continue;
  const relation=localPrice<a.lower_bound?'BELOW':localPrice>b.upper_bound?'ABOVE':localPrice<=a.upper_bound?'AT_SUPPORT':localPrice>=b.lower_bound?'AT_RESISTANCE':'INSIDE';
  pairs.push({status:'BOUNDED_RANGE_CANDIDATE',support:{id:a.id,lower:a.lower_bound,upper:a.upper_bound},resistance:{id:b.id,lower:b.lower_bound,upper:b.upper_bound},contacts:runs,observedFrom:at,firstContactAt:first,relation15m:relation,decision_authority:'NONE'});
 }
 // Prefer most recent start of a complete alternating sequence, then most observed alternations.
 pairs.sort((a,b)=>b.firstContactAt-a.firstContactAt||b.contacts.length-a.contacts.length||a.support.id.localeCompare(b.support.id)||a.resistance.id.localeCompare(b.resistance.id));
 return pairs[0]??null;
}
// The same tested native B2D policy supplies context only, not the trading pipeline.
export function readSymmetricRange(frame,lookback,at,localPrice){
 const {r,e,s}=frame,atr=r.regime?.features?.atr;
 if(r.regime?.status!=='VALID'||r.regime.snapshot_id!==s.snapshot_id||r.regime.analysis_as_of_ms!==at||!Number.isFinite(atr)||atr<=0)return null;
 const d=B2D.analyze({policy:B2_POLICY_D,zone_policy:{version:'b2d-symmetric-span-research-v1',instrument_symbol:s.canonical_symbol,timeframe:'4h',cluster_method:'MAXIMAL_SPAN_WINDOWS_RESEARCH_V1',max_cluster_span_price:0.5*atr,min_independent_touches:2},snapshot:s,quality_report:e.quality_report,b2c_result:r.b2c,analysis_as_of_ms:at,timeframe:'4h'});
 if(d.status!=='VALID')return null;
 const projection={status:'VALID',snapshot_id:s.snapshot_id,analysis_as_of_ms:at,zones:d.zones.map(z=>({id:z.zone_id,role:z.role,lower_bound:z.lower_bound,upper_bound:z.upper_bound,pivot_ids:z.pivot_ids,visible_from_ms:z.projection_visible_from_ms,evidence_available_at_ms:z.available_at_ms}))};
 return readBoundedRange({...frame,r:{...r,projection}},lookback,at,localPrice);
}
// Retain the originally observed boundaries; never backdate confirmation.
// If a session skips observations, verify every intervening CLOSED 4H candle.
export function advanceRangeContext(previous,candidate,bars,at,price){
 const step=14400000,last=bars?.at(-1)?.close_time_ms;
 const empty=(reason,exitAt=null,holdUntil=null)=>({active:null,reason,lastClosedAt:last??null,exitAt,holdUntil});
 if(!Number.isSafeInteger(last)||last>at)return empty('DATA_UNAVAILABLE');
 if(previous?.lastClosedAt>last)return empty('OUT_OF_ORDER');
 if(previous?.holdUntil===last||previous?.exitAt===last)return empty(previous.reason,previous.exitAt,last);
 let active=previous?.active??null;
 if(active){
  const from=previous.lastClosedAt,newBars=bars.filter(b=>b.close_time_ms>from);
  if(!Number.isSafeInteger(from)||newBars.length!==(last-from)/step||newBars.some((b,i)=>b.close_time_ms!==from+(i+1)*step||!Number.isFinite(b.close)))return empty('HISTORY_GAP',null,last);
  const exit=newBars.find(b=>b.close<active.support.lower||b.close>active.resistance.upper);
  if(exit)return empty(exit.close<active.support.lower?'CLOSE_BELOW':'CLOSE_ABOVE',exit.close_time_ms,last);
 }else if(candidate)active={...candidate};
 if(!active)return empty('NO_CONFIRMED_GEOMETRY');
 const relation=price<active.support.lower?'BELOW':price>active.resistance.upper?'ABOVE':price<=active.support.upper?'AT_SUPPORT':price>=active.resistance.lower?'AT_RESISTANCE':'INSIDE';
 return {active:{...active,relation15m:relation,checkedAt:at,decision_authority:'NONE'},reason:'ACTIVE',lastClosedAt:last,exitAt:null};
}
// Context is descriptive, not a directional gate. Do not mask a freshly
// observed exit with a second, overlapping geometric candidate.
export function describe4hPhase(global,frame,context,legacyRange){
 if(context?.reason==='CLOSE_ABOVE')return 'RANGE_EXIT_UP';
 if(context?.reason==='CLOSE_BELOW')return 'RANGE_EXIT_DOWN';
 if(['HISTORY_GAP','DATA_UNAVAILABLE','OUT_OF_ORDER'].includes(context?.reason))return 'UNESTABLISHED';
 if(frame.regime==='RANGE')return 'RANGE';
 if(context?.active||legacyRange)return 'BOUNDED_RANGE_CANDIDATE';
 if(global==='UNESTABLISHED'||frame.structure==='UNESTABLISHED')return 'UNESTABLISHED';
 return frame.structure===global?'WITH_DAILY':'AGAINST_DAILY';
}
// Annotate the existing B7 evidence; never invent a setup, change direction,
// rank probabilities, or convert a historical confirmation into an entry signal.
export function describeScenarioContext(candidate,views,global,phase,price,at){
 const side=candidate.direction==='LONG'?'UP':'DOWN';
 const relative=structure=>['UP','DOWN'].includes(structure)?structure===side?'WITH':'AGAINST':'UNKNOWN';
 const level=candidate.invalidation_level;
 const boundary=typeof level==='number'&&Number.isFinite(level)&&level>0;
 const beyond=boundary&&(side==='UP'?price<=level:price>=level);
 const fresh=candidate.available_at_ms>=views['15m'].closedAt&&candidate.available_at_ms<=at;
 const evidenceState=candidate.status==='PENDING'?'PENDING_CONFIRMATION':beyond?'PRICE_AT_OR_BEYOND_INVALIDATION':!boundary?'NO_VALID_INVALIDATION':fresh?'CURRENT_CONFIRMATION':'PAST_CONFIRMATION';
 return {evidenceState,relativeToDaily:relative(global),relativeTo4h:relative(views['4h'].structure),relativeTo1h:relative(views['1h'].structure),relativeTo15m:relative(views['15m'].structure),phase4h:phase,referencePrice:price,referenceAt:views['15m'].closedAt,observedAt:at,decision_authority:'NONE'};
}
// R1 browser observation only. Do not reconstruct historical hypotheses from current geometry.
export function createB7PreviewObserver(){
 let engine=null,key=null,last=null;
 const blocked=reason=>({status:'BLOCKED',reason,active:[],triggered:[],ended:[],decision_authority:'NONE'});
 function reset(){engine=null;key=null;last=null;}
 function observe(input){
  if(input?.status!=='VALID'||typeof input.scope!=='string'||!Number.isSafeInteger(input.at)||!Number.isSafeInteger(input.bar?.close_time_ms)){reset();return blocked('QUALITY_OR_SCOPE');}
  const b=input.bar,fingerprint=JSON.stringify([b.open_time_ms,b.close_time_ms,b.open,b.high,b.low,b.close]);
  if(input.scope!==key){reset();key=input.scope;engine=createContextHypothesisEngine();}
  if(last&&input.at<last.at){reset();return blocked('OUT_OF_ORDER');}
  if(last&&b.close_time_ms===last.closed){
   if(last.fingerprint!==fingerprint){reset();return blocked('CLOSED_BAR_REVISION');}
   return {...JSON.parse(JSON.stringify(last.value)),repeated:true};
  }
  const gap=last&&b.close_time_ms!==last.closed+900000;
  try{
   const value=engine.observe(input);
   if(value.status!=='VALID'){reset();return blocked('HYPOTHESIS_INPUT');}
   const result={...value,observedAt:input.at,closedAt:b.close_time_ms,warmingUp:!last||Boolean(gap),repeated:false};
   last={at:input.at,closed:b.close_time_ms,fingerprint,value:JSON.parse(JSON.stringify(result))};
   return result;
  }catch(error){reset();return blocked(String(error?.message||error).slice(0,100));}
 }
 return Object.freeze({observe,reset});
}
export function createFourFrameReading(analyzeFrame,profileEngine,regimePolicy,b7Observer=null,smallCore=null){
 const tfs=['1d','4h','1h','15m'],step={'1d':86400000,'4h':14400000,'1h':3600000,'15m':900000},memory=new Map();
 const blocked=reason=>{b7Observer?.reset();return {status:'BLOCKED',reason,direction:null,decision_authority:'NONE'};};
 const stateOk=s=>['UP','DOWN','UNESTABLISHED'].includes(s);
 const bind=(x,s,tf,at)=>x?.status==='VALID'&&x.snapshot_id===s.snapshot_id&&x.symbol===s.canonical_symbol&&x.timeframe===tf&&x.analysis_as_of_ms===at;
 return function read(m){
  const at=m?.analysis_as_of_ms;
  if(m?.status!=='VALID'||m.directional_allowed!==true||!Number.isSafeInteger(at)||at<=0||m.required_timeframes?.join(',')!==tfs.join(','))return blocked('MTF_QUALITY');
  const frames={},scope=new Set();
  for(const tf of tfs){
   const e=m.timeframes?.[tf],s=e?.snapshot,q=e?.quality_report,p=s?.provider_metadata,bar=e?.analysis_candles?.at(-1);
   if(e?.status!=='VALID'||q?.status!=='VALID'||!p?.provider_id||!p?.venue||p.time_source!=='provider'||!s.canonical_symbol||!s.market_type||s.analysis_as_of_ms!==at||q.analysis_as_of_ms!==at||q.snapshot_id!==s.snapshot_id||q.symbol!==s.canonical_symbol||q.timeframe!==tf||!bar||bar.close_time_ms+500>at||!['CONFIRMED','TIME_DERIVED'].includes(bar.closed_state)||!Number.isFinite(bar.close)||bar.close<=0)return blocked('FRAME_'+tf);
   scope.add(JSON.stringify([p.provider_id,p.venue,s.market_type,s.canonical_symbol]));
   frames[tf]={e,s,q,bar};
  }
  if(scope.size!==1)return blocked('SCOPE');
  for(const tf of tfs){
   const {s,q}=frames[tf],r=analyzeFrame({interval:({'1d':'D','4h':'240','1h':'60','15m':'15'})[tf],canonicalSnapshot:s,qualityReport:q});
   if(r?.status!=='VALID'||!bind(r.b2c,s,tf,at)||!stateOk(r.b2c.structure_state)||!Array.isArray(r.b2c.events)||r.b2c.events.some(x=>!Number.isSafeInteger(x.available_at_ms)||x.available_at_ms>at))return blocked('ANALYSIS_'+tf);
   frames[tf].r=r;
  }
  const key=[...scope][0],d=frames['1d'],old=memory.get(key),day=d.bar.close_time_ms,raw=d.r.b2c.structure_state;
  if(old&&(at<old.at||day<old.day))return blocked('OUT_OF_ORDER');
  const fingerprint=JSON.stringify([d.bar.open_time_ms,day,d.bar.open,d.bar.high,d.bar.low,d.bar.close]);
  if(old&&day===old.day&&fingerprint!==old.fingerprint)return blocked('DAILY_REVISION');
  // A new closed 1D structural transition may change the daily context. Intraday frames never do.
  const transition=d.r.b2c.events.filter(x=>['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_CHOCH','BEARISH_CHOCH'].includes(x.event_type)&&x.transition===true&&x.confirmation_method==='CLOSED_CANDLE_CLOSE'&&x.breaking_candle_close_time_ms<=day).at(-1);
  const expected=transition?(transition.direction==='BULLISH'?'UP':transition.direction==='BEARISH'?'DOWN':null):'UNESTABLISHED';
  let global=raw,quality='ESTABLISHED',evidence=transition?.event_id??null;
  if(old&&day===old.day){if(raw!==old.global)return blocked('DAILY_SAME_BAR_CONFLICT');global=old.global;evidence=old.evidence;}
  else if(expected!==raw|| (old&&raw!==old.global&&old.global!=='UNESTABLISHED'&&(!transition||transition.breaking_candle_close_time_ms<=old.day||!transition.event_type.endsWith('_CHOCH'))))return blocked('DAILY_TRANSITION_UNVERIFIED');
  if(global==='UNESTABLISHED')quality='UNESTABLISHED';
  const price=frames['15m'].bar.close,views={};
  for(const tf of tfs){
   const {s,r,bar}=frames[tf],projection=r.projection,regime=bind(r.regime,s,tf,at)?r.regime.regime:'UNKNOWN';
   const zones=bind(projection,s,tf,at)&&Array.isArray(projection.zones)?projection.zones.filter(z=>['SUPPORT','RESISTANCE'].includes(z.role)&&Number.isFinite(z.lower_bound)&&Number.isFinite(z.upper_bound)&&z.lower_bound>0&&z.upper_bound>=z.lower_bound&&z.visible_from_ms===at&&Number.isSafeInteger(z.evidence_available_at_ms)&&z.evidence_available_at_ms<=at).map(z=>({id:z.id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,visibleFrom:at,relation:price<z.lower_bound?'BELOW':price>z.upper_bound?'ABOVE':'INSIDE'})):[];
   const near=(role)=>zones.filter(z=>z.role===role&&(z.relation==='INSIDE'||(role==='SUPPORT'?z.relation==='ABOVE':z.relation==='BELOW'))).sort((a,b)=>Math.max(a.lower-price,price-a.upper,0)-Math.max(b.lower-price,price-b.upper,0)||String(a.id).localeCompare(String(b.id)))[0]??null;
   const rays=bind(r.trendlines,s,tf,at)&&Array.isArray(r.trendlines.current_lines)?r.trendlines.current_lines.filter(l=>l.input_snapshot_id===s.snapshot_id&&l.symbol===s.canonical_symbol&&l.timeframe===tf&&Number.isSafeInteger(l.available_at_ms)&&l.available_at_ms<=at&&l.anchor_source_times_ms?.length===2&&l.anchor_source_times_ms[1]<=bar.open_time_ms&&Number.isFinite(l.anchor_price_2)&&Number.isFinite(l.slope_per_bar)).map(l=>({id:l.line_id,type:l.type,state:l.state,anchorTimes:l.anchor_source_times_ms.slice(),anchorPrices:[l.anchor_price_1,l.anchor_price_2],priceAtParentBar:l.anchor_price_2+l.slope_per_bar*(bar.open_time_ms-l.anchor_source_times_ms[1])/step[tf],asOfBar:bar.close_time_ms})).filter(l=>Number.isFinite(l.priceAtParentBar)&&l.priceAtParentBar>0):[];
   const structure=r.b2c.structure_state;
   views[tf]={structure,regime,close:bar.close,closedAt:bar.close_time_ms,nearestSupport:near('SUPPORT'),nearestResistance:near('RESISTANCE'),zoneStatus:projection?.status??'UNAVAILABLE',rays,rayStatus:r.trendlines?.status??'UNAVAILABLE',lastEvent:r.b2c.events.at(-1)?.event_type??null};
  }
  const h4=views['4h'],range4h=readBoundedRange(frames['4h'],regimePolicy?.range_lookback,at,price),rangeCandidate4h=readSymmetricRange(frames['4h'],regimePolicy?.range_lookback,at,price),rangeContext4h=advanceRangeContext(old?.rangeContext4h,rangeCandidate4h,frames['4h'].e.analysis_candles,at,price),phase=describe4hPhase(global,h4,rangeContext4h,range4h);
  const local=frames['15m'],setups=local.r.setups;
  const candidates=bind(setups,local.s,'15m',at)&&Array.isArray(setups.setup_candidates)?setups.setup_candidates.filter(x=>['LONG','SHORT'].includes(x.direction)&&['CONFIRMED','PENDING'].includes(x.status)&&Number.isSafeInteger(x.available_at_ms)&&x.available_at_ms<=at).map(x=>({...x,relativeToDaily:global==='UNESTABLISHED'?'UNKNOWN':(x.direction==='LONG'?'UP':'DOWN')===global?'WITH_DAILY':'AGAINST_DAILY',fresh:x.available_at_ms>=local.bar.close_time_ms,context:describeScenarioContext(x,views,global,phase,price,at),decision_authority:'NONE'})):[];
  const freshConfirmed=candidates.filter(x=>x.context.evidenceState==='CURRENT_CONFIRMATION');
  const scenarioSummary={currentConfirmed:freshConfirmed.length,pending:candidates.filter(x=>x.status==='PENDING').length,opposingCurrentDirections:new Set(freshConfirmed.map(x=>x.direction)).size>1,decision_authority:'NONE'};
  const profiles=[];
  if(profileEngine&&typeof profileEngine.analyze==='function'){
   const pack=tf=>{const {s,e,q}=frames[tf];return {qualityStatus:q.status,providerId:s.provider_metadata.provider_id,venue:s.provider_metadata.venue,marketType:s.market_type,symbol:s.canonical_symbol,snapshotId:s.snapshot_id,timeframe:tf,intervalMs:step[tf],cutoff:at,candles:e.analysis_candles.map(c=>({...c,closed:true,closeTime:c.close_time_ms+500}))};};
   const breaks=new Set(['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH']);
   for(const [tf,child] of [['1d','4h'],['4h','1h']]){const parent=pack(tf),lower=pack(child),end=parent.candles.at(-1).closeTime;
    const ev=frames[tf].r.b2c.events.filter(e=>breaks.has(e.event_type)&&e.available_at_ms<end).at(-1);
    const unavailable=reason=>({status:'UNAVAILABLE',parent_timeframe:tf,lower_timeframe:child,reason});
    if(!ev){profiles.push(unavailable('NO_CONFIRMED_BREAK'));continue;}
    const anchor={id:ev.event_id,type:'STRUCTURAL_BREAK',symbol:parent.symbol,timeframe:tf,snapshotId:parent.snapshotId,sourceAt:ev.breaking_candle_close_time_ms+500,availableAt:ev.available_at_ms};
    const p=profileEngine.analyze({parent,lower,anchor});profiles.push(p.status==='VALID'?{...p,analysis_as_of_ms:at,decision_authority:'NONE'}:unavailable(p.reason));
   }
  }
  const b7Preview=b7Observer?.observe({scope:key,at,status:'VALID',bar:local.bar,views,global,phase,range:rangeContext4h?.active??range4h??null,events:local.r.b2c.events,candleFeatures:setups?.latest_candle_features,atr:local.r.regime?.features?.atr,impulse:local.r.impulse?.event,avwap:local.r.anchoredVwap?.anchors??[]});
  const small=smallCore?.observe({scope:key,at,status:'VALID',bar:local.bar,views,global,phase,range:rangeContext4h?.active??null,events:local.r.b2c.events,candleFeatures:setups?.latest_candle_features});
  memory.set(key,{at,day,global,evidence,fingerprint,rangeContext4h});
  return {status:'VALID',...(b7Observer?{b7Preview}:{}),...(smallCore?{smallCore:small}:{}),scope:key,analysis_as_of_ms:at,globalTrend:global,globalEvidence:evidence,globalQuality:quality,phase4h:phase,range4h,rangeCandidate4h,rangeContext4h,price,frames:views,profiles,localCandidates:candidates,scenarioSummary,localSetupStatus:setups?.status??'UNAVAILABLE',direction:null,decision_authority:'NONE'};
 };
}

// Transfer only a selected, currently confirmed B7 observation. This is a
// price reference for a manual model, not an execution price or order plan.
export function buildScenarioRiskDraft(h,setupId,symbol){
 if(h?.status!=='VALID'||typeof setupId!=='string'||typeof symbol!=='string'||h.decision_authority!=='NONE'||!Number.isSafeInteger(h.analysis_as_of_ms))return null;
 let scope;try{scope=JSON.parse(h.scope);}catch(_){return null;}
 if(!Array.isArray(scope)||scope.length!==4||scope[1]!=='okx'||scope[2]!=='linear_perpetual'||typeof scope[3]!=='string'||scope[3].replace('/','')!==symbol.replace('/',''))return null;
 const candidates=h.localCandidates?.filter(c=>c.setup_id===setupId)??[];
 if(candidates.length!==1)return null;
 const c=candidates[0],ctx=c.context,level=c.invalidation_level,price=h.price,refAt=h.frames?.['15m']?.closedAt;
 if(!['LONG','SHORT'].includes(c.direction)||c.status!=='CONFIRMED'||c.fresh!==true||ctx?.evidenceState!=='CURRENT_CONFIRMATION'||ctx.observedAt!==h.analysis_as_of_ms||ctx.referencePrice!==price||ctx.referenceAt!==refAt||!Number.isSafeInteger(refAt)||!Number.isSafeInteger(c.available_at_ms)||c.available_at_ms<refAt||c.available_at_ms>h.analysis_as_of_ms||!Number.isFinite(price)||price<=0||!Number.isFinite(level)||level<=0||(c.direction==='LONG'?price<=level:price>=level))return null;
 return Object.freeze({symbol,scope:h.scope,setupId,setupType:c.setup_type,side:c.direction,referencePrice:price,invalidation:level,referenceAt:refAt,observedAt:h.analysis_as_of_ms,phase4h:h.phase4h,relativeToDaily:ctx.relativeToDaily,orderAuthority:false});
}
// Isolated native OKX 5m observation; not a new B1/B2/B7 timeframe contract.
// Parent reading remains immutable. No trade authority or recalculation of its levels.
// Observe only whole 5m bars opening after first observation, not historical bars
// that predate it. A touched invalidation is latched, not forgotten on a bounce.
export function createFiveMinuteWatch(){
 const step=300000,lag=500,horizon=3600000,limit=260;let scope=null,watch=new Map();
 function reset(){scope=null;watch.clear();}
 function read(h,raw,symbol,now=Date.now()){
  const unavailable=reason=>({status:'UNAVAILABLE',reason,decision_authority:'NONE',observations:[]});
  if(h?.status!=='VALID'||typeof h.scope!=='string'||!Number.isSafeInteger(h.analysis_as_of_ms))return unavailable('PARENT_INVALID');
  let key;try{key=JSON.parse(h.scope)}catch(_){return unavailable('SCOPE_INVALID')}
  if(!Array.isArray(key)||key.length!==4||key[0]!=='okx-v5-rest'||key[1]!=='okx'||key[2]!=='linear_perpetual'||key[3]?.replace('/','')!==symbol)return unavailable('SCOPE_INVALID');
  if(scope!==h.scope){reset();scope=h.scope;}
  const at=raw?.provider_server_time_ms,cutoff=raw?.closed_cutoff_ms;
  if(raw?.provider_id!==key[0]||raw?.venue!==key[1]||raw?.market_type!==key[2]||raw?.canonical_symbol!==key[3]||raw?.provider_symbol!==symbol.slice(0,-4)+'-USDT-SWAP'||raw?.timeframe!=='5m'||!Number.isSafeInteger(now)||!Number.isSafeInteger(at)||!Number.isSafeInteger(cutoff)||cutoff>at||Math.floor((cutoff-lag)/step)!==Math.floor((at-lag)/step)||at<h.analysis_as_of_ms||at-h.analysis_as_of_ms>=30000||Math.abs(now-at)>=30000)return unavailable('5M_SCOPE_OR_TIME');
  const bars=raw.closed;
  if(!Array.isArray(bars)||bars.length!==limit||bars.some((b,i)=>!Number.isSafeInteger(b.ts)||b.ts%step!==0||b.closeTs!==b.ts+step||b.confirmed!==true||b.closeTs+lag>cutoff||![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high)||(i&&b.ts!==bars[i-1].closeTs))||bars.at(-1).closeTs!==Math.floor((cutoff-lag)/step)*step)return unavailable('5M_CLOSED_COVERAGE');
  // Expiry is a diagnostic observation window, not a trading horizon.
  for(const [id,w] of watch)if(at-w.observedAt>=horizon)watch.delete(id);
  for(const c of h.localCandidates??[]){
   if(c.context?.evidenceState!=='CURRENT_CONFIRMATION'||typeof c.setup_id!=='string'||!['LONG','SHORT'].includes(c.direction)||!Number.isSafeInteger(c.available_at_ms)||c.available_at_ms>h.analysis_as_of_ms||!Number.isFinite(c.invalidation_level)||c.invalidation_level<=0||!Number.isFinite(h.price)||!(c.direction==='LONG'?h.price>c.invalidation_level:h.price<c.invalidation_level))continue;
   if(!watch.has(c.setup_id))watch.set(c.setup_id,{id:c.setup_id,type:c.setup_type,side:c.direction,level:c.invalidation_level,reference:h.price,observedAt:h.analysis_as_of_ms,invalidatedAt:null});
  }
  const last=bars.at(-1),observations=[];
  for(const w of watch.values()){
   const start=Math.ceil(w.observedAt/step)*step,eligible=bars.filter(b=>b.ts>=start);
   if(last.closeTs>start&&(!eligible.length||eligible[0].ts!==start)){observations.push({...w,state:'HISTORY_GAP',closedBars:0});continue;}
   const d=w.side==='LONG'?1:-1;
   const hit=eligible.find(b=>d===1?b.low<=w.level:b.high>=w.level);
   if(hit&&w.invalidatedAt===null)w.invalidatedAt=hit.closeTs;
   const state=w.invalidatedAt!==null?'INVALIDATION_TOUCHED':!eligible.length?'WAITING_FULL_5M_BAR':d*(last.close-w.reference)>0?'PRICE_WITH_SCENARIO':d*(last.close-w.reference)<0?'PRICE_AGAINST_SCENARIO':'PRICE_UNCHANGED';
   observations.push({...w,state,closedBars:eligible.length,lastClose:last.close,lastClosedAt:last.closeTs,decision_authority:'NONE'});
  }
  return {status:'VALID',observedAt:at,lastClosedAt:last.closeTs,lastClose:last.close,observations,chartBars:bars.slice(-36).map(b=>({ts:b.ts,closeTs:b.closeTs,open:b.open,high:b.high,low:b.low,close:b.close})),decision_authority:'NONE'};
 }
 return Object.freeze({read,reset});
}
// Read-only chart geometry, independent from the main chart and its layers.
export function fiveMinuteChartGeometry(five){
 const bars=five?.chartBars;
 if(five?.status!=='VALID'||!Array.isArray(bars)||!bars.length||bars.length>36||bars.some((b,i)=>!Number.isSafeInteger(b.ts)||b.closeTs!==b.ts+300000||(i&&b.ts!==bars[i-1].closeTs)||![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high))||bars.at(-1).closeTs!==five.lastClosedAt)return null;
 const min=Math.min(...bars.map(b=>b.low)),max=Math.max(...bars.map(b=>b.high)),padding=Math.max((max-min)*.08,min*.00001),lo=min-padding,hi=max+padding;
 const y=p=>12+116*(hi-p)/(hi-lo),width=300/bars.length;
 const candles=bars.map((b,i)=>({x:8+(i+.5)*width,high:y(b.high),low:y(b.low),top:Math.min(y(b.open),y(b.close)),body:Math.max(1,Math.abs(y(b.open)-y(b.close))),width:Math.min(7,width*.62),up:b.close>=b.open}));
 return {candles,min,max,lo,hi,firstAt:bars[0].ts,lastAt:bars.at(-1).closeTs,levels:(five.observations??[]).filter(w=>Number.isFinite(w.level)&&w.level>=lo&&w.level<=hi).slice(0,8).map(w=>({y:y(w.level),side:w.side,price:w.level}))};
}
export function createMtfReadOnlyController({document,state,onScenarioDraft,fetchFiveMinute,B1MtfEngine,selectedMarketAdapter,MtfReadOnlyContext,renderKvRows,fmtPrice,fmtUtc,setTimeout,clearTimeout,analyzeFrame,profileEngine,regimePolicy,include15m=false}){

    // Read-only, on-demand MTF observation. Not a calibrated live decision gate.
    const mtfReadOnlyCoordinator=B1MtfEngine.createCoordinator();
    const MTF_DIAGNOSTIC_SPREAD_MS=2000;
    const b7Observer=createB7PreviewObserver(),smallCore=createB7SmallCore();
    const scopeFor=symbol=>JSON.stringify(['okx-v5-rest','okx','linear_perpetual',symbol.replace(/USDT$/,'/USDT')]);
    const readFour=include15m&&typeof analyzeFrame==='function'?createFourFrameReading(analyzeFrame,profileEngine,regimePolicy,b7Observer,smallCore):null;
    let mtfReadOnlyExpiry=null,mtfReadOnlyGeneration=0,fiveAbort=null;
    const fiveWatch=createFiveMinuteWatch();
    function setMtfReadOnlyText(text){
      const el=document.getElementById('mtfReadOnlyStatus');if(el)el.textContent=text;
    }
    function renderMtfProfiles(profiles,message='Ожидание проверки MTF',prefix=[]){
      const list=document.getElementById('mtfProfileList');if(!list)return;
      if(!Array.isArray(profiles)){renderKvRows(list,[...prefix,{k:'Volume Profile',v:message}]);return;}
      const rows=[...prefix];
      for(const p of profiles){
        const label=p.parent_timeframe.toUpperCase()+' / '+p.lower_timeframe.toUpperCase();
        if(p.status!=='VALID'){rows.push({k:label,v:'Нет допуска · '+p.reason,cls:'status-warn'});continue;}
        const r=p.refined;
        rows.push({k:label+' · профиль',v:'POC '+fmtPrice(r.poc)+' · VAH '+fmtPrice(r.vah)+' · VAL '+fmtPrice(r.val)});
        rows.push({k:'Якорь / граница',v:fmtUtc(p.anchor_source_at-500)+' / '+fmtUtc(p.available_at-500)});
        rows.push({k:'Свечи / метод',v:p.parent_count+' / '+p.lower_count+' · сверено OHLCV · оценка'});
        rows.push({k:'HVN / LVN',v:r.nodes.slice(0,8).map(n=>n.type+' '+fmtPrice(n.price)).join(' · ')||'Нет выраженных узлов'});
      }
      renderKvRows(list,rows);
    }
    let draftActions=null,fiveChart=null;
    function clearFiveChart(){if(fiveChart){fiveChart.remove();fiveChart=null;}}
    function renderFiveChart(list,five,symbol){
      clearFiveChart();const g=fiveMinuteChartGeometry(five);if(!g||typeof document.createElementNS!=='function')return;
      const panel=document.createElement('section');panel.id='mtfFiveMinuteChart';panel.style.cssText='margin:10px 0;padding:10px;border:1px solid #526174;border-radius:8px;';
      const heading=document.createElement('div');heading.textContent=symbol+' · 5M · закрытые свечи';heading.style.fontWeight='600';panel.append(heading);
      const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 316 140');svg.setAttribute('role','img');svg.setAttribute('aria-label',symbol+' пятиминутный свечной график');svg.style.cssText='width:100%;height:auto;max-height:240px;display:block;margin:8px 0;';
      const shape=(tag,attrs)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));svg.append(el);};
      for(const b of g.candles){const color=b.up?'#26a69a':'#ef5350';shape('line',{x1:b.x,x2:b.x,y1:b.high,y2:b.low,stroke:color,'stroke-width':1});shape('rect',{x:b.x-b.width/2,y:b.top,width:b.width,height:b.body,fill:color});}
      for(const l of g.levels)shape('line',{x1:8,x2:308,y1:l.y,y2:l.y,stroke:'#e6b450','stroke-width':1,'stroke-dasharray':'4 3'});
      panel.append(svg);const caption=document.createElement('div');caption.textContent=fmtUtc(g.firstAt)+' — '+fmtUtc(g.lastAt)+' · диапазон '+fmtPrice(g.min)+'–'+fmtPrice(g.max)+(g.levels.length?' · пунктир: исходные уровни отмены':'')+' · не сигнал входа';panel.append(caption);
      list.insertAdjacentElement('afterend',panel);fiveChart=panel;
    }
    function clearScenarioDraftButtons(){if(draftActions){draftActions.remove();draftActions=null;}}
    function resetMtfReadOnly(){
      clearFiveChart();clearScenarioDraftButtons();
      fiveAbort?.abort();fiveAbort=null;fiveWatch.reset();
      mtfReadOnlyGeneration++;mtfReadOnlyCoordinator.cancel();
      if(mtfReadOnlyExpiry!==null){clearTimeout(mtfReadOnlyExpiry);mtfReadOnlyExpiry=null;}
      const btn=document.getElementById('mtfReadOnlyBtn');if(btn)btn.disabled=false;
      setMtfReadOnlyText('По запросу · только анализ');renderMtfProfiles(null);
    }
    async function runMtfReadOnlyObservation(){
      const symbol=state.symbol,current=++mtfReadOnlyGeneration,btn=document.getElementById('mtfReadOnlyBtn');
      clearFiveChart();clearScenarioDraftButtons();
      fiveAbort?.abort();fiveAbort=null;
      if(mtfReadOnlyExpiry!==null){clearTimeout(mtfReadOnlyExpiry);mtfReadOnlyExpiry=null;}
      if(btn)btn.disabled=true;setMtfReadOnlyText('Проверка закрытых свечей…');renderMtfProfiles(null,'Проверка данных…');
      try{
        const run=await mtfReadOnlyCoordinator.fetch(selectedMarketAdapter,symbol,{maxProviderTimeSpreadMs:MTF_DIAGNOSTIC_SPREAD_MS,closedCandleCount:260,...(readFour?{include15m:true}:{})});
        if(current!==mtfReadOnlyGeneration||run.superseded||state.symbol!==symbol)return;
        if(readFour){
          const h=readFour(run.result);
          if(h.status!=='VALID'){smallCore.block(scopeFor(symbol),'MTF_'+h.reason);setMtfReadOnlyText('Нет допуска · '+h.reason);renderMtfProfiles(null,'Нет данных MTF');return h;}
          let five=null;
          if(typeof fetchFiveMinute==='function'){
            const abort=new AbortController();fiveAbort=abort;
            try{const raw=await fetchFiveMinute(symbol,abort.signal);
              if(current!==mtfReadOnlyGeneration||state.symbol!==symbol)return;
              five=fiveWatch.read(h,raw,symbol);
            }catch(error){if(current!==mtfReadOnlyGeneration||state.symbol!==symbol)return;five={status:'UNAVAILABLE',reason:String(error?.message||error).slice(0,100)};}
            finally{if(fiveAbort===abort)fiveAbort=null;}
          }
          const label={UP:'Вверх',DOWN:'Вниз',UNESTABLISHED:'Не определена'};
          const phase={RANGE_EXIT_UP:'Выход из диапазона вверх',RANGE_EXIT_DOWN:'Выход из диапазона вниз',RANGE:'Боковое движение',BOUNDED_RANGE_CANDIDATE:'Возможный боковик по уровням',WITH_DAILY:'По дневной структуре',AGAINST_DAILY:'Против дневной структуры',UNESTABLISHED:'Не определена'};
          setMtfReadOnlyText('1D '+label[h.globalTrend]+' · 4H '+phase[h.phase4h]+' · 1H '+label[h.frames['1h'].structure]+' · 15M '+label[h.frames['15m'].structure]+' · '+fmtUtc(h.analysis_as_of_ms)+' · только анализ');
          const list=document.getElementById('mtfProfileList');if(list){const rows=[];for(const [tf,v] of Object.entries(h.frames)){const zone=z=>z?fmtPrice(z.lower)+'–'+fmtPrice(z.upper)+' · '+z.relation:'нет подтверждённой зоны';rows.push({k:tf.toUpperCase()+' · структура / режим',v:label[v.structure]+' / '+v.regime},{k:'Поддержка / сопротивление',v:zone(v.nearestSupport)+' / '+zone(v.nearestResistance)},{k:'Активные лучи (последняя свеча '+tf+')',v:v.rays.map(l=>l.type+' '+fmtPrice(l.priceAtParentBar)).join(' · ')||'Нет доступных лучей'});}
          if(h.rangeContext4h?.active||(['RANGE','BOUNDED_RANGE_CANDIDATE'].includes(h.phase4h)&&h.range4h)){const z=h.rangeContext4h?.active??h.range4h;rows.push({k:'4H · границы возможного боковика',v:fmtPrice(z.support.lower)+'–'+fmtPrice(z.resistance.upper)+' · '+z.contacts.length+' чередующихся контактов · 15M '+z.relation15m+(h.rangeContext4h?.active?' · фиксированы с '+fmtUtc(z.observedFrom):'')});}else if(['CLOSE_ABOVE','CLOSE_BELOW','HISTORY_GAP'].includes(h.rangeContext4h?.reason))rows.push({k:'4H · диапазон завершён',v:h.rangeContext4h.reason});
          const evidenceLabels={PENDING_CONFIRMATION:'ожидает подтверждения',PRICE_AT_OR_BEYOND_INVALIDATION:'цена достигла/пересекла уровень отмены',NO_VALID_INVALIDATION:'нет уровня отмены',CURRENT_CONFIRMATION:'новое подтверждение',PAST_CONFIRMATION:'историческое подтверждение'};
          const rel={WITH:'по структуре',AGAINST:'против структуры',UNKNOWN:'не определено'};
          rows.push({k:'15M · сценарии B7',v:'Новых подтверждений: '+h.scenarioSummary.currentConfirmed+' · ожидают: '+h.scenarioSummary.pending+(h.scenarioSummary.opposingCurrentDirections?' · встречные подтверждения, выбор не выполнен':'')});
          for(const x of h.localCandidates.filter(x=>x.fresh||x.status==='PENDING'))rows.push({k:x.direction+' · '+x.setup_type,v:evidenceLabels[x.context.evidenceState]+' · 1D '+rel[x.context.relativeToDaily]+' · 4H '+rel[x.context.relativeTo4h]+' · 1H '+rel[x.context.relativeTo1h]+' · 15M '+rel[x.context.relativeTo15m]+(Number.isFinite(x.invalidation_level)?' · уровень отмены '+fmtPrice(x.invalidation_level):'')});rows.push({k:'Полномочия',v:'Контекст и наблюдения, не сигнал входа'});
          const sm=h.smallCore;
          if(sm){
            const status={DOMINANT:'Доминирующая исследовательская гипотеза',CONFLICT:'Конфликт · WAIT',INSUFFICIENT:'Недостаточно подтверждений · WAIT',BLOCKED:'Нет допуска · WAIT'};
            const family={PULLBACK:'Завершение коррекции',RANGE_REJECTION:'Отбой от диапазона'};
            const lifecycle={WATCHING:'Наблюдение',FORMING:'Формирование',CANDIDATE:'Кандидат',READY:'Готовность к исследованию',INVALIDATED:'Отменён',EXPIRED:'Истёк'};
            rows.push({k:'B7 Small Core v1 · R2',v:status[sm.assessment]+' · '+sm.reason+(sm.selected?' · '+sm.selected.side+' '+family[sm.selected.family]:'')});
            for(const q of [...sm.active,...sm.ended]){
              rows.push({k:'R2 · '+q.side+' · '+family[q.family],v:lifecycle[q.status]+' · отмена '+fmtPrice(q.invalidation.price)+' · '+q.trace.length+' событий'});
              rows.push({k:'R2 · история',v:q.trace.map(t=>lifecycle[t.status]+' @ '+(t.at===null?'нет среза':fmtUtc(t.at))+' · '+t.reason).join(' → ')});
            }
            rows.push({k:'R2 · ограничения',v:'Память в текущей сессии, отдельно по инструментам. Обновляйте MTF после закрытия 15M. Без вероятностей, сделок и передачи в калькулятор; R1 сохранён для сравнения.'});
          }
          const v2=h.b7Preview;
          if(v2){
            const routeLabels={PULLBACK:'Завершение коррекции',RANGE_REJECTION:'Отбой от границы боковика',RANGE_BREAK_HOLD:'Пробой и удержание',LOCAL_REVERSAL:'Локальный разворот'};
            const stateLabels={WATCHING:'Наблюдение',FORMING:'Формируется',TRIGGERED:'Исследовательское подтверждение',INVALIDATED:'Отменён',EXPIRED:'Истёк'};
            const patternLabels={WITH:'по направлению',AGAINST:'против направления',NONE:'нет',UNKNOWN:'нет данных'};
            rows.push({k:'B7 v2 · R1 · исследование',v:v2.status!=='VALID'?'Нет допуска · '+v2.reason:v2.warmingUp?'Начальное наблюдение · нужна следующая закрытая 15M свеча':'Активных: '+v2.active.length+' · подтверждений: '+v2.triggered.length+(v2.conflict?' · встречные гипотезы':'')});
            if(v2.status==='VALID'){
              for(const x of [...v2.active,...v2.triggered,...v2.ended.filter(x=>x.status!=='TRIGGERED')])rows.push({k:'B7 v2 · '+x.side+' · '+(routeLabels[x.route]??x.route),v:(stateLabels[x.status]??x.status)+' · отмена '+fmtPrice(x.stop)+' · свечной паттерн '+(patternLabels[x.triggerPattern??x.formationPattern??x.seedPattern]??'нет данных')+' · '+(x.trace.at(-1)?.reason??'')});
              rows.push({k:'B7 v2 · режим',v:'Повторяйте MTF после закрытия каждой 15M свечи. При разрыве гипотезы сбрасываются. Не торговый сигнал; вероятность не калибрована.'});
            }
          }
          if(five){
            const labels={WAITING_FULL_5M_BAR:'ожидание полной свечи после обнаружения',PRICE_WITH_SCENARIO:'цена движется в сторону сценария',PRICE_AGAINST_SCENARIO:'цена движется против сценария',PRICE_UNCHANGED:'цена на исходном уровне',INVALIDATION_TOUCHED:'уровень отмены затронут',HISTORY_GAP:'нет непрерывной истории'};
            rows.push({k:'5M · наблюдение за сценарием',v:five.status==='VALID'?'Закрытие '+fmtPrice(five.lastClose)+' · '+fmtUtc(five.lastClosedAt)+' · повторите MTF для наблюдения':'Нет допуска · '+five.reason});
            if(five.status==='VALID')for(const w of five.observations)rows.push({k:'5M · '+w.side+' · '+w.type,v:labels[w.state]+' · полных свечей '+w.closedBars+' · исходная отмена '+fmtPrice(w.level)});
          }
          renderMtfProfiles(h.profiles.length?h.profiles:null,'Нет допуска профилей MTF',rows);
          if(five?.status==='VALID')renderFiveChart(list,five,symbol);
          if(typeof onScenarioDraft==='function'){
            const actions=document.createElement('div');actions.id='mtfRiskDraftActions';
            for(const c of h.localCandidates){const draft=buildScenarioRiskDraft(h,c.setup_id,symbol);if(!draft)continue;
              const b=document.createElement('button');b.type='button';b.className='btn';b.textContent='В калькулятор: '+draft.side+' · '+draft.setupType;
              b.addEventListener('click',()=>{if(current!==mtfReadOnlyGeneration||state.symbol!==symbol||Date.now()-h.analysis_as_of_ms>=30000||!actions.isConnected){setMtfReadOnlyText('Срез устарел · обновите MTF');clearScenarioDraftButtons();return;}onScenarioDraft(draft);});actions.append(b);
            }
            if(actions.childElementCount){list.insertAdjacentElement('afterend',actions);draftActions=actions;}
          }}
          mtfReadOnlyExpiry=setTimeout(()=>{if(current===mtfReadOnlyGeneration){clearFiveChart();clearScenarioDraftButtons();setMtfReadOnlyText('Срез устарел · обновите MTF');renderMtfProfiles(null,'Срез устарел');}},30000);
          return h;
        }
        const c=MtfReadOnlyContext.analyze({mtf_result:run.result,maxProviderTimeSpreadMs:MTF_DIAGNOSTIC_SPREAD_MS});
        if(c.status!=='VALID'){setMtfReadOnlyText('Нет допуска · '+c.reason+(Array.isArray(c.details)?': '+c.details.join(', '):''));renderMtfProfiles(null,'Нет допуска MTF');return c;}
        const stateLabel={UP:'Вверх',DOWN:'Вниз',UNESTABLISHED:'Не определена'};
        const alignmentLabel={FULL_BULLISH:'Структуры согласованы вверх',FULL_BEARISH:'Структуры согласованы вниз',MIXED:'Противоречие структур',PARTIAL_BULLISH:'Частичное совпадение вверх',PARTIAL_BEARISH:'Частичное совпадение вниз',UNESTABLISHED:'Структура не определена'};
        const hierarchyLabel={'1H_PULLBACK_AGAINST_BULLISH_1D_4H':'Возможная коррекция 1H против восходящих 1D/4H','1H_BOUNCE_AGAINST_BEARISH_1D_4H':'Возможный отскок 1H против нисходящих 1D/4H','4H_1H_COUNTERTREND_BEARISH_VS_1D':'4H/1H направлены вниз против 1D','4H_1H_COUNTERTREND_BULLISH_VS_1D':'4H/1H направлены вверх против 1D'};
        const label=c.evidence.map(e=>e.timeframe.toUpperCase()+': '+stateLabel[e.state]).join(' · ');
        setMtfReadOnlyText(label+' · '+(alignmentLabel[c.alignment_status]||c.alignment_status)+(hierarchyLabel[c.hierarchical_interpretation]?' · '+hierarchyLabel[c.hierarchical_interpretation]:'')+' · '+fmtUtc(c.analysis_as_of_ms)+' · разброс '+c.provider_time_spread_ms+' мс · исследовательский срез, не сигнал');
        renderMtfProfiles(c.profiles);
        mtfReadOnlyExpiry=setTimeout(()=>{if(current===mtfReadOnlyGeneration){setMtfReadOnlyText('Срез устарел · обновите MTF');renderMtfProfiles(null,'Срез устарел');}},30000);
        return c;
      }catch(error){if(current===mtfReadOnlyGeneration&&state.symbol===symbol){b7Observer.reset();smallCore.block(scopeFor(symbol),'MTF_TRANSPORT_FAILURE');setMtfReadOnlyText('Не удалось получить MTF · '+String(error?.message||error).slice(0,200));renderMtfProfiles(null,'Нет данных MTF');}}
      finally{if(current===mtfReadOnlyGeneration&&btn)btn.disabled=false;}
    }



    let attachedButton=null;
    function attach(){
      if(attachedButton)return false;
      const button=document.getElementById('mtfReadOnlyBtn');
      if(!button)return false;
      button.addEventListener('click',runMtfReadOnlyObservation);
      attachedButton=button;
      return true;
    }
    function detach(){
      if(!attachedButton)return false;
      attachedButton.removeEventListener('click',runMtfReadOnlyObservation);
      attachedButton=null;
      b7Observer.reset();
      resetMtfReadOnly();
      return true;
    }

    return Object.freeze({resetMtfReadOnly,runMtfReadOnlyObservation,attach,detach});
}
