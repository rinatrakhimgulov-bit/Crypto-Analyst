'use strict';
const A=require('node:assert/strict'),E=require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/frozen-zone-retest-engine.mjs', '../src/analysis/frozen-zone-retest-engine.js', 'FrozenZoneRetest', ["evaluate"]);
function testAll(E,A){
 const step=3600000,lag=500,scope={symbol:'BTCUSDT',timeframe:'1h',marketType:'linear_perpetual',venue:'bybit'};
 const bar=(i,close,low=close-1,high=close+1)=>({open:close,close,low,high,open_time_ms:i*step,close_time_ms:(i+1)*step,canonical_symbol:scope.symbol,timeframe:scope.timeframe,market_type:scope.marketType,closed_state:'TIME_DERIVED'});
 const r={...scope,zoneId:'z',eventId:'e',lifecycleId:'B2E:e:z',direction:'BULLISH',lower:99,upper:100,breakAt:step+lag,breakClose:103,touchTolerance:.2,successBuffer:.5,failureBuffer:.5,retestWindow:3,confirmationWindow:2};
 const rows=[bar(0,103),bar(1,102),bar(2,100,99.9,100.2),bar(3,101),bar(4,97)];
 const run=(n,rec=r,a=rows)=>E.evaluate(rec,a,n*step+lag,step,scope);
 const names=[],t=(n,f)=>{f();names.push(n)};
 t('waiting',()=>A.equal(run(2).state,'WAITING_RETEST'));
 t('pending at touch',()=>A.equal(run(3).state,'RETEST_PENDING_CONFIRMATION'));
 t('success only at confirmation',()=>{const v=run(4);A.equal(v.state,'RETEST_SUCCESSFUL');A.equal(v.touchAt,3*step+lag);A.equal(v.availableAt,4*step+lag)});
 t('terminal cannot rewrite',()=>A.deepEqual(run(4),run(5)));
 t('future excluded',()=>A.deepEqual(run(3),run(3,r,rows.slice(0,3))));
 t('current recalculated zone not input',()=>A.deepEqual(run(4),run(4,{...r,currentZone:{lower:90,upper:95}})));
 t('failure before touch',()=>A.equal(run(2,r,[rows[0],bar(1,96)]).state,'RETEST_FAILED'));
 t('touch failure',()=>A.equal(run(2,r,[rows[0],bar(1,98,97,100)]).state,'RETEST_FAILED'));
 t('expired',()=>A.equal(run(4,r,[rows[0],bar(1,103),bar(2,103),bar(3,103)]).state,'RETEST_EXPIRED'));
 t('zero confirmation window',()=>A.equal(run(3,{...r,confirmationWindow:0}).state,'RETEST_UNRESOLVED'));
 t('scope rejected',()=>A.equal(run(4,{...r,venue:'binance'}).status,'INVALID'));
 t('missing break rejected',()=>A.equal(run(4,r,rows.slice(1)).status,'INVALID'));
 t('future record rejected',()=>A.equal(run(1,{...r,breakAt:2*step+lag}).status,'INVALID'));
 t('wrong break close rejected',()=>A.equal(run(4,{...r,breakClose:104}).status,'INVALID'));
 t('bearish mirror',()=>{const a=[bar(0,96),bar(1,99,98.8,99.2),bar(2,98)];A.equal(run(3,{...r,direction:'BEARISH',breakClose:96},a).state,'RETEST_SUCCESSFUL')});
 return names;
}
const r=testAll(E,A);console.log(r.length+'/'+r.length+' PASS');
