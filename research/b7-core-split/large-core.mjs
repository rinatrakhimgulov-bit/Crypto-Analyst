import {readBoundedRange,readSymmetricRange,advanceRangeContext,describe4hPhase} from '../../src/app/ui/mtf-read-only-controller.mjs';
function freeze(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;}
export function createLargeCore(analyzeFrame,profileEngine,regimePolicy){
 const tfs=['1d','4h','1h'],step={'1d':86400000,'4h':14400000,'1h':3600000},memory=new Map();
 const blocked=reason=>{return {status:'BLOCKED',reason,direction:null,decision_authority:'NONE'};};
 const stateOk=s=>['UP','DOWN','UNESTABLISHED'].includes(s);
 const bind=(x,s,tf,at)=>x?.status==='VALID'&&x.snapshot_id===s.snapshot_id&&x.symbol===s.canonical_symbol&&x.timeframe===tf&&x.analysis_as_of_ms===at;
 return function read(m,reference){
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
   const {s,q}=frames[tf],r=analyzeFrame({interval:({'1d':'D','4h':'240','1h':'60'})[tf],canonicalSnapshot:s,qualityReport:q});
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
  const price=reference?.price??null,views={};
  if(!Number.isFinite(price)||price<=0||!Number.isSafeInteger(reference.at)||reference.at>at||reference.at<=0||reference.scope!==key)return blocked('REFERENCE_PRICE');
  for(const tf of tfs){
   const {s,r,bar}=frames[tf],projection=r.projection,regime=bind(r.regime,s,tf,at)?r.regime.regime:'UNKNOWN';
   const zones=bind(projection,s,tf,at)&&Array.isArray(projection.zones)?projection.zones.filter(z=>['SUPPORT','RESISTANCE'].includes(z.role)&&Number.isFinite(z.lower_bound)&&Number.isFinite(z.upper_bound)&&z.lower_bound>0&&z.upper_bound>=z.lower_bound&&z.visible_from_ms===at&&Number.isSafeInteger(z.evidence_available_at_ms)&&z.evidence_available_at_ms<=at).map(z=>({id:z.id,role:z.role,lower:z.lower_bound,upper:z.upper_bound,visibleFrom:at,relation:price<z.lower_bound?'BELOW':price>z.upper_bound?'ABOVE':'INSIDE'})):[];
   const near=(role)=>zones.filter(z=>z.role===role&&(z.relation==='INSIDE'||(role==='SUPPORT'?z.relation==='ABOVE':z.relation==='BELOW'))).sort((a,b)=>Math.max(a.lower-price,price-a.upper,0)-Math.max(b.lower-price,price-b.upper,0)||String(a.id).localeCompare(String(b.id)))[0]??null;
   const rays=bind(r.trendlines,s,tf,at)&&Array.isArray(r.trendlines.current_lines)?r.trendlines.current_lines.filter(l=>l.input_snapshot_id===s.snapshot_id&&l.symbol===s.canonical_symbol&&l.timeframe===tf&&Number.isSafeInteger(l.available_at_ms)&&l.available_at_ms<=at&&l.anchor_source_times_ms?.length===2&&l.anchor_source_times_ms[1]<=bar.open_time_ms&&Number.isFinite(l.anchor_price_2)&&Number.isFinite(l.slope_per_bar)).map(l=>({id:l.line_id,type:l.type,state:l.state,anchorTimes:l.anchor_source_times_ms.slice(),anchorPrices:[l.anchor_price_1,l.anchor_price_2],priceAtParentBar:l.anchor_price_2+l.slope_per_bar*(bar.open_time_ms-l.anchor_source_times_ms[1])/step[tf],asOfBar:bar.close_time_ms})).filter(l=>Number.isFinite(l.priceAtParentBar)&&l.priceAtParentBar>0):[];
   const structure=r.b2c.structure_state;
   views[tf]={structure,regime,close:bar.close,closedAt:bar.close_time_ms,nearestSupport:near('SUPPORT'),nearestResistance:near('RESISTANCE'),zoneStatus:projection?.status??'UNAVAILABLE',rays,rayStatus:r.trendlines?.status??'UNAVAILABLE',lastEvent:r.b2c.events.at(-1)?.event_type??null};
  }
  const h4=views['4h'],range4h=readBoundedRange(frames['4h'],regimePolicy?.range_lookback,at,price),rangeCandidate4h=readSymmetricRange(frames['4h'],regimePolicy?.range_lookback,at,price),rangeContext4h=advanceRangeContext(old?.rangeContext4h,rangeCandidate4h,frames['4h'].e.analysis_candles,at,price),phase=describe4hPhase(global,h4,rangeContext4h,range4h);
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
  memory.set(key,{at,day,global,evidence,fingerprint,rangeContext4h});
  return freeze({status:'VALID',scope:key,analysis_as_of_ms:at,globalTrend:global,globalEvidence:evidence,globalQuality:quality,phase4h:phase,range4h,rangeCandidate4h,rangeContext4h,price,referenceAt:reference.at,frames:views,profiles,direction:null,decision_authority:'NONE'});
 };
}

// Transfer only a selected, currently confirmed B7 observation. This is a
// price reference for a manual model, not an execution price or order plan.
