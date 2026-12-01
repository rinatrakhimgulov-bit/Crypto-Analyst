'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createMarketAdapterSelection}=require('../src/app/runtime/market-adapter-selection.cjs');
const legacy=fs.readFileSync(require.resolve('../src/app/legacy/fragment-021.jsfrag'),'utf8');
const source=fs.readFileSync(require.resolve('../src/app/runtime/market-adapter-selection.cjs'),'utf8');
const start=legacy.indexOf("    const OKX_PREVIEW = new URLSearchParams(window.location.search).get('venue') === 'okx';");
const end=legacy.indexOf("\n    // BEGIN EMBEDDED OKX LIVE TICKER",start);
const compat=source.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
assert.ok(start>=0&&end>start&&compat,'market adapter source markers');
assert.equal(compat[1].trim(),legacy.slice(start,end).trim(),'provider selection and snapshot normalization must be preserved');

const bybit={source:'Bybit',marketType:'Linear Perpetual'};
const calls=[];
const raw={marker:'raw-okx'};
const dataset={
  closedCandles:[{ts:1000,closeTs:46000,close:101}],
  formingCandle:null,providerServerTimeMs:50000,fetchedAtLocalMs:49000,
  tickerStatus:{price:102,timeMs:49900},quality:{status:'VALID'}
};
const deps={window:{location:{search:''}},URLSearchParams,BybitAdapter:bybit,
  OkxRestAdapter:{async fetchSnapshot(...args){calls.push(args);return raw;}},
  B1DataContract:{fromOkxSnapshot(value){assert.equal(value,raw);return {...dataset,closedCandles:[...dataset.closedCandles],quality:{...dataset.quality}};}}
};
{
  const result=createMarketAdapterSelection(deps);
  assert.equal(result.OKX_PREVIEW,false);
  assert.equal(result.selectedMarketAdapter,bybit);
}
{
  const result=createMarketAdapterSelection({...deps,window:{location:{search:'?venue=okx'}}});
  assert.equal(result.OKX_PREVIEW,true);
  assert.equal(result.selectedMarketAdapter,result.OkxPreviewAdapter);
  assert.equal(result.OkxPreviewAdapter.source,'OKX');
  assert.equal(result.OkxPreviewAdapter.marketType,'Linear Perpetual');
  const signal={aborted:false};
  result.selectedMarketAdapter.fetchMarketSnapshot('BTCUSDT','240',signal).then(snapshot=>{
    assert.deepEqual(calls[0],['BTCUSDT','240',{limit:400,signal}]);
    assert.equal(snapshot.clockSkewMs,1000);
    assert.deepEqual(snapshot.prices,{lastClosedPrice:101,formingClosePrice:null,tickerLastPrice:102,tickerTimeMs:49900,currentMarketPrice:102,currentPriceSource:'OKX REST ticker',priceWarning:null});
    assert.equal(snapshot.quality.closedCount,1);
    assert.equal(snapshot.quality.hasForming,false);
    assert.equal(snapshot.quality.lastClosedOpenTs,1000);
    assert.equal(snapshot.quality.lastClosedCloseTs,46000);
  }).catch(error=>{throw error;});
}
console.log('PASS provider selection, Bybit default, OKX opt-in and snapshot normalization');
