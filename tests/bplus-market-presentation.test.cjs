'use strict';
const assert=require('node:assert/strict');
const {createMarketPresentationCoordinator}=require('../src/app/runtime/market-presentation.cjs');
const dataset={symbol:'BTCUSDT',closedCandles:[{close:100}]},analysis={decision:'WAIT'},b2={status:'VALID',projection:{status:'VALID'}};
const trace=[];
const present=createMarketPresentationCoordinator({runB2Analysis:d=>{assert.equal(d,dataset);trace.push('analysis');return b2;},present:v=>{trace.push('presentation');return v;}});
const result=present(dataset,analysis);
assert.deepStrictEqual(trace,['analysis','presentation']);
assert.equal(result.dataset,dataset);assert.equal(result.analysis,analysis);assert.equal(result.b2Result,b2);
for(const [error,expected] of [[Error('fixture failure'),'fixture failure'],[null,'B2_RUNTIME_ERROR']]){
  const failed=createMarketPresentationCoordinator({runB2Analysis:()=>{throw error;},present:v=>v});
  assert.deepStrictEqual(failed(dataset,analysis).b2Result,{status:'BLOCKED',stage:'B2-runtime',reasons:[expected]});
}
const brokenView=createMarketPresentationCoordinator({runB2Analysis:()=>b2,present:()=>{throw Error('view error')}});
assert.throws(()=>brokenView(dataset,analysis),/view error/);
assert.throws(()=>createMarketPresentationCoordinator({}),/dependencies/);
console.log('PASS analysis/presentation port: exact result identity, call order, blocked fallback and view error propagation');
