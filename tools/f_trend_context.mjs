// Stage F research candidate. No production decision authority. Daily CHOCH then same-side BOS is an uncalibrated hypothesis.
function createTrendContext() {
  const TFS=['1d','4h','1h','15m'];
  const DAY=86400000;
  const memory=new Map();
  const validState=s=>['UP','DOWN','UNESTABLISHED'].includes(s);
  const blocked=reason=>({status:'BLOCKED',reason,decision_authority:'NONE',direction:null});
  const candleKey=c=>JSON.stringify([c.open_time_ms,c.close_time_ms,c.open,c.high,c.low,c.close,c.closed_state]);
  function analyze(m, results) {
    const at=m?.analysis_as_of_ms;
    if(m?.status!=='VALID'||m.directional_allowed!==true||!Number.isSafeInteger(at)||at<=0) return blocked('MTF_QUALITY');
    const scopes=new Set(), frames={};
    for(const tf of TFS){
      const e=m.timeframes?.[tf],s=e?.snapshot,q=e?.quality_report,c=results?.[tf]?.b2c;
      const p=s?.provider_metadata;
      if(e?.status!=='VALID'||q?.status!=='VALID'||c?.status!=='VALID'||c.admission?.status!=='ADMITTED'||!p?.provider_id||!p?.venue||p.time_source!=='provider'||!s.canonical_symbol||!s.market_type||!s.snapshot_id||q.snapshot_id!==s.snapshot_id||c.snapshot_id!==s.snapshot_id||c.symbol!==s.canonical_symbol||c.timeframe!==tf||q.timeframe!==tf||q.symbol!==s.canonical_symbol||[s.analysis_as_of_ms,q.analysis_as_of_ms,c.analysis_as_of_ms].some(x=>x!==at)||!validState(c.structure_state)||!Array.isArray(c.events)||!Array.isArray(e.analysis_candles)||!e.analysis_candles.length) return blocked('FRAME_ADMISSION_'+tf);
      scopes.add(JSON.stringify([p.provider_id,p.venue,s.market_type,s.canonical_symbol]));
      if(c.events.some(x=>!Number.isSafeInteger(x.available_at_ms)||x.available_at_ms>at))return blocked('FUTURE_EVENT_'+tf);
      frames[tf]=c;
    }
    if(scopes.size!==1)return blocked('CROSS_INSTRUMENT');
    const key=[...scopes][0],daily=m.timeframes['1d'].analysis_candles,latest=daily.at(-1),last=latest.close_time_ms;
    for(let i=0;i<daily.length;i++){
      const c=daily[i];
      if(!['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||!Number.isSafeInteger(c.close_time_ms)||c.close_time_ms>at||c.close_time_ms-c.open_time_ms!==DAY||(i&&c.open_time_ms!==daily[i-1].close_time_ms)||['open','high','low','close'].some(k=>!Number.isFinite(c[k])||c[k]<=0))return blocked('DAILY_COVERAGE');
    }
    const prior=memory.get(key);
    if(prior&&(at<prior.cutoff||last<prior.lastClose))return blocked('OUT_OF_ORDER');
    if(prior){
      const overlap=daily.find(c=>c.close_time_ms===prior.lastClose);
      if(!overlap)return blocked('DAILY_HISTORY_GAP');
      if(candleKey(overlap)!==prior.lastCandle)return blocked('DAILY_REVISION');
    }
    const next=prior?{...prior}:{trend:'UNESTABLISHED',pending:null,changedAt:null,evidenceId:null,localDailyState:'UNESTABLISHED'};
    const events=frames['1d'].events;
    let prev=-1;
    for(const ev of events){
      const t=ev.breaking_candle_close_time_ms;
      if(!Number.isSafeInteger(t)||t>last||ev.available_at_ms<t||ev.available_at_ms<prev)return blocked('DAILY_EVENT_ORDER');
      prev=ev.available_at_ms;
      if(prior&&t<=prior.lastClose)continue;
      const type=ev.event_type;
      const match=/^(INITIAL_BULLISH_BREAK|INITIAL_BEARISH_BREAK|BULLISH_CHOCH|BEARISH_CHOCH|BULLISH_BOS|BEARISH_BOS)$/.exec(type);
      if(!match)continue;
      const dir=type.includes('BULLISH')?'UP':'DOWN';
      if(!ev.event_id||ev.confirmation_method!=='CLOSED_CANDLE_CLOSE'||ev.direction!==(dir==='UP'?'BULLISH':'BEARISH')||!Number.isFinite(ev.level_price)||!Number.isFinite(ev.breaking_candle_close)||(dir==='UP'?ev.breaking_candle_close<=ev.level_price:ev.breaking_candle_close>=ev.level_price))return blocked('DAILY_EVENT_PROVENANCE');
      if(type.startsWith('INITIAL_')){
        if(next.trend!=='UNESTABLISHED')return blocked('UNEXPECTED_DAILY_INITIAL');
        next.trend=dir;next.localDailyState=dir;next.changedAt=ev.available_at_ms;next.evidenceId=ev.event_id;
      }else if(type.endsWith('_CHOCH')){
        if(ev.prior_state!==next.localDailyState||dir===next.localDailyState||next.trend==='UNESTABLISHED')return blocked('DAILY_TRANSITION_CONFLICT');
        next.localDailyState=dir;
        next.pending=dir===next.trend?null:{direction:dir,availableAt:ev.available_at_ms,eventId:ev.event_id};
      }else if(type.endsWith('_BOS')){
        if(ev.prior_state!==next.localDailyState||dir!==next.localDailyState)return blocked('DAILY_BOS_CONFLICT');
        if(next.pending?.direction===dir&&ev.available_at_ms>next.pending.availableAt){
          next.trend=dir;next.pending=null;next.changedAt=ev.available_at_ms;next.evidenceId=ev.event_id;
        }
      }
    }
    if(next.localDailyState!==frames['1d'].structure_state)return blocked('DAILY_STATE_MISMATCH');
    next.cutoff=at;next.lastClose=last;next.lastCandle=candleKey(latest);
    memory.set(key,next);
    const relation=(parent,child)=>parent==='UNESTABLISHED'||child==='UNESTABLISHED'?'UNESTABLISHED':parent===child?'ALIGNED':'OPPOSED';
    const r4=relation(next.trend,frames['4h'].structure_state);
    return {status:'VALID',policy:'F_TREND_CONTEXT_RESEARCH_V1',scope:key,cutoff:at,globalTrend:next.trend,globalChangedAt:next.changedAt,globalEvidenceId:next.evidenceId,pendingReversal:next.pending?{...next.pending}:null,dailyStructure:next.localDailyState,phase4h:next.pending?'DAILY_TRANSITION':r4==='ALIGNED'?'CONTINUATION_CONTEXT':r4==='OPPOSED'?'CORRECTION_CONTEXT':'UNESTABLISHED',structure1h:frames['1h'].structure_state,relation1hTo4h:relation(frames['4h'].structure_state,frames['1h'].structure_state),structure15m:frames['15m'].structure_state,relation15mTo1h:relation(frames['1h'].structure_state,frames['15m'].structure_state),decision_authority:'NONE',direction:null};
  }
  return Object.freeze({analyze});
}
function selftest(){
 const day=86400000, base=day*100, tfs=['1d','4h','1h','15m'];
 const event=(n,type,prior)=>{const bullish=type.includes('BULLISH');return{event_id:type+n,event_type:type,direction:bullish?'BULLISH':'BEARISH',prior_state:prior,available_at_ms:base+n*day+500,breaking_candle_close_time_ms:base+n*day,confirmation_method:'CLOSED_CANDLE_CLOSE',level_price:100,breaking_candle_close:bullish?101:99}};
 const initial=event(1,'INITIAL_BEARISH_BREAK','UNESTABLISHED'),choch=event(3,'BULLISH_CHOCH','DOWN'),bos=event(4,'BULLISH_BOS','UP'),cancel=event(4,'BEARISH_CHOCH','UP');
 function fixture(n,symbol='BTC/USDT',daily='DOWN',events=[initial],lower=['UP','UP','UP'],start=1){
  const at=base+n*day+1000, timeframes={}, results={};
  tfs.forEach((tf,i)=>{const id=symbol+tf+n,s={snapshot_id:id,canonical_symbol:symbol,market_type:'linear_perpetual',provider_metadata:{provider_id:'okx',venue:'okx',time_source:'provider'},analysis_as_of_ms:at};
    timeframes[tf]={status:'VALID',snapshot:s,quality_report:{status:'VALID',snapshot_id:id,timeframe:tf,symbol,analysis_as_of_ms:at},analysis_candles:Array.from({length:n-start+1},(_,j)=>({open_time_ms:base+(start+j-1)*day,close_time_ms:base+(start+j)*day,open:100,high:101,low:99,close:100,closed_state:'CONFIRMED'}))};
    results[tf]={b2c:{status:'VALID',admission:{status:'ADMITTED'},snapshot_id:id,symbol,timeframe:tf,analysis_as_of_ms:at,structure_state:i?lower[i-1]:daily,events:i?[]:events}};
  });
  return [{status:'VALID',directional_allowed:true,analysis_as_of_ms:at,timeframes},results];
 }
 let n=0; const check=(v,msg)=>{if(!v)throw Error(msg);n++};
 const e=createTrendContext();
 let r=e.analyze(...fixture(2));check(r.globalTrend==='DOWN'&&r.phase4h==='CORRECTION_CONTEXT','daily vs rising lower');check(r.direction===null&&r.decision_authority==='NONE','no decision');
 r=e.analyze(...fixture(2,'BTC/USDT','DOWN',[initial],['DOWN','DOWN','UP']));check(r.globalTrend==='DOWN'&&r.relation15mTo1h==='OPPOSED','15m cannot change daily');
 r=e.analyze(...fixture(3,'BTC/USDT','UP',[initial,choch]));check(r.globalTrend==='DOWN'&&r.pendingReversal.direction==='UP'&&r.phase4h==='DAILY_TRANSITION','daily CHOCH pending');
 r=e.analyze(...fixture(4,'BTC/USDT','UP',[initial,choch,bos]));check(r.globalTrend==='UP'&&r.pendingReversal===null&&r.globalEvidenceId===bos.event_id,'daily BOS confirms');
 r=e.analyze(...fixture(2,'ETH/USDT'));check(r.globalTrend==='DOWN','symbol isolation');
 check(e.analyze(...fixture(3)).reason==='OUT_OF_ORDER','out of order');
 check(e.analyze(...fixture(6,'BTC/USDT','UP',[initial,choch,bos],['UP','UP','UP'],5)).reason==='DAILY_HISTORY_GAP','gap');
 const rev=fixture(4,'BTC/USDT','UP',[initial,choch,bos]);rev[0].timeframes['1d'].analysis_candles.at(-1).close=99;check(e.analyze(...rev).reason==='DAILY_REVISION','revision');
 const cross=fixture(2,'SOL/USDT');cross[0].timeframes['15m'].snapshot.provider_metadata.venue='other';check(e.analyze(...cross).reason==='CROSS_INSTRUMENT','scope');
 const future=fixture(2,'SOL/USDT','DOWN',[initial,choch]);check(e.analyze(...future).reason==='FUTURE_EVENT_1d','future');
 const missing=fixture(2,'SOL/USDT');delete missing[0].timeframes['15m'];check(e.analyze(...missing).reason==='FRAME_ADMISSION_15m','missing');
 const e2=createTrendContext();e2.analyze(...fixture(2));e2.analyze(...fixture(3,'BTC/USDT','UP',[initial,choch]));r=e2.analyze(...fixture(4,'BTC/USDT','DOWN',[initial,choch,cancel]));check(r.globalTrend==='DOWN'&&r.pendingReversal===null,'reversal cancellation');
 const e3=createTrendContext();r=e3.analyze(...fixture(4,'BTC/USDT','UP',[initial,choch,bos]));check(r.globalTrend==='UP','cold replay parity');
 const bad=fixture(2,'XRP/USDT');bad[0].timeframes['15m'].quality_report.status='INVALID';check(e3.analyze(...bad).status==='BLOCKED','quality');
 return n;
}
export {createTrendContext, selftest};
