'use strict';
const E=require('../tools/mtf_provider_time_diagnostics.cjs'),A=require('node:assert/strict');
function testAll(E,A){
 const count=100,t=Date.UTC(2024,0,2)+1000,symbol='BTCUSDT';
 const f=()=>E.TFS.map((tf,i)=>({tf,symbol,started:1,ended:11,response:{time:t+i*100,retCode:0,result:{symbol,category:'linear',list:Array.from({length:count+2},(_,j)=>[String(Math.floor(t/E.STEP[tf])*E.STEP[tf]-j*E.STEP[tf]),'100','102','98','100','10','1000'])}}}));
 let n=0;const test=(fn)=>{fn();n++};
 test(()=>{const r=E.assess(f(),symbol,count);A.equal(r.status,'OBSERVED');A.equal(r.spread_ms,200);A.equal(r.cutoff,t);A.equal(r.permission,'NONE')});
 test(()=>{let a=f();a[1].response.time=undefined;A.equal(E.assess(a,symbol,count).reason,'PROVIDER_RESPONSE')});
 test(()=>{let a=f();a[1].response.result.symbol='ETHUSDT';A.equal(E.assess(a,symbol,count).status,'INVALID')});
 test(()=>{let a=f();a[1].response.result.list.splice(20,1);A.equal(E.assess(a,symbol,count).status,'INCOMPLETE')});
 test(()=>{let a=f();a[0].response.result.list.push(a[0].response.result.list[0]);A.equal(E.assess(a,symbol,count).reason,'CANDLE_GEOMETRY')});
 test(()=>{let a=f();a[0].response.result.category='spot';A.equal(E.assess(a,symbol,count).status,'INVALID')});
 test(()=>{let a=f();a[0].response.time=t-800;a[2].response.time=t;A.equal(E.assess(a,symbol,count).boundary_crossed['1h'],true)});
 test(()=>{let r=E.summarize([]);A.equal(r.p95_ms,null);A.equal(r.production_threshold,null)});
 test(()=>{let r=E.summarize([E.assess(f(),symbol,count),{status:'INVALID'}]);A.equal(r.observed,1);A.equal(r.invalid,1);A.equal(r.p95_ms,200);A.equal(r.permission,'NONE')});
 return n;
}
const n=testAll(E,A);console.log(n+'/'+n+' PASS');
