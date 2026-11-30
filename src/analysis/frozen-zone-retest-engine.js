(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.FrozenZoneRetest=api;})(typeof globalThis!=='undefined'?globalThis:this,function createFrozenRetest(){
 'use strict';
 const VERSION='0.1.0-frozen-zone-retest',lag=500;
 function evaluate(record,rows,now,step,scope){
  const bad=reason=>({status:'INVALID',reason});
  const r=record;
  if(!r||!scope||!Array.isArray(rows)||!Number.isSafeInteger(now)||!Number.isSafeInteger(step)||step<=0||!Number.isSafeInteger(r.breakAt)||r.breakAt>now||r.symbol!==scope.symbol||r.timeframe!==scope.timeframe||r.venue!==scope.venue||r.marketType!==scope.marketType||!['BULLISH','BEARISH'].includes(r.direction)||typeof r.eventId!=='string'||!r.eventId||typeof r.lifecycleId!=='string'||r.lifecycleId!==['B2E',r.eventId,r.zoneId].join(':')||!r.zoneId||![r.lower,r.upper,r.breakClose].every(x=>Number.isFinite(x)&&x>0)||r.lower>r.upper||![r.touchTolerance,r.successBuffer,r.failureBuffer].every(x=>Number.isFinite(x)&&x>=0)||!Number.isSafeInteger(r.retestWindow)||r.retestWindow<1||r.retestWindow>100||!Number.isSafeInteger(r.confirmationWindow)||r.confirmationWindow<0||r.confirmationWindow>20)return bad('RECORD_SCOPE');
  const bull=r.direction==='BULLISH';
  if(bull?r.breakClose<=r.upper:r.breakClose>=r.lower)return bad('BREAK_BOUNDARY');
  if(now>r.breakAt+(r.retestWindow+r.confirmationWindow)*step)return {status:'OUTSIDE_WINDOW'};
  const a=rows.filter(c=>c.close_time_ms+lag<=now),i=a.findIndex(c=>c.close_time_ms+lag===r.breakAt);
  if(i<0||a[i].close!==r.breakClose||a.at(-1)?.close_time_ms+lag!==now)return bad('BREAK_CANDLE_MISSING');
  for(let j=i;j<a.length;j++){const c=a[j];if(c.canonical_symbol!==scope.symbol||c.timeframe!==scope.timeframe||c.market_type!==scope.marketType||!['CONFIRMED','TIME_DERIVED'].includes(c.closed_state)||c.close_time_ms-c.open_time_ms!==step||j>i&&c.close_time_ms-a[j-1].close_time_ms!==step||![c.open,c.high,c.low,c.close].every(x=>Number.isFinite(x)&&x>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close))return bad('CANDLE_SCOPE');}
  const out=c=>bull?(c.close>r.upper+r.successBuffer?'SUCCESS':c.close<r.lower-r.failureBuffer?'FAILURE':null):(c.close<r.lower-r.successBuffer?'SUCCESS':c.close>r.upper+r.failureBuffer?'FAILURE':null);
  const touch=c=>c.low<=r.upper+r.touchTolerance&&c.high>=r.lower-r.touchTolerance;
  const event=(state,bar,hit)=>({status:'VALID',state,availableAt:bar?bar.close_time_ms+lag:null,touchAt:hit?hit.close_time_ms+lag:null,touchClose:hit?.close??null});
  let hit=-1;
  for(let j=i+1;j<=Math.min(a.length-1,i+r.retestWindow);j++){if(touch(a[j])){hit=j;break;}if(out(a[j])==='FAILURE')return event('RETEST_FAILED',a[j],null);}
  if(hit<0)return a.length-1>=i+r.retestWindow?event('RETEST_EXPIRED',a[i+r.retestWindow],null):event('WAITING_RETEST',null,null);
  for(let j=hit;j<=Math.min(a.length-1,hit+r.confirmationWindow);j++){const o=out(a[j]);if(o)return event(o==='SUCCESS'?'RETEST_SUCCESSFUL':'RETEST_FAILED',a[j],a[hit]);}
  return a.length-1>=hit+r.confirmationWindow?event('RETEST_UNRESOLVED',a[hit+r.confirmationWindow],a[hit]):event('RETEST_PENDING_CONFIRMATION',null,a[hit]);
 }
 return Object.freeze({VERSION,evaluate});
});
