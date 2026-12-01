'use strict';

function createMarketAdapterSelection(deps = {}) {
  const { window, URLSearchParams, OkxRestAdapter, B1DataContract, BybitAdapter } = deps;
  if (!window || !window.location || typeof window.location.search !== 'string' ||
      typeof URLSearchParams !== 'function' || !OkxRestAdapter ||
      typeof OkxRestAdapter.fetchSnapshot !== 'function' || !B1DataContract ||
      typeof B1DataContract.fromOkxSnapshot !== 'function' || !BybitAdapter) {
    throw new TypeError('Market adapter selection dependencies incomplete');
  }
  // @ca-compat-body:start
    const OKX_PREVIEW = new URLSearchParams(window.location.search).get('venue') === 'okx';
    const OkxPreviewAdapter = {
      source:'OKX',marketType:'Linear Perpetual',
      async fetchMarketSnapshot(symbol,interval,signal,limit=400) {
        const raw=await OkxRestAdapter.fetchSnapshot(symbol,interval,{limit,signal});
        const d=B1DataContract.fromOkxSnapshot(raw);
        const last=d.closedCandles.at(-1),forming=d.formingCandle;
        d.clockSkewMs=d.providerServerTimeMs-d.fetchedAtLocalMs;
        d.prices={lastClosedPrice:last.close,formingClosePrice:forming?.close??null,
          tickerLastPrice:d.tickerStatus.price,tickerTimeMs:d.tickerStatus.timeMs,
          currentMarketPrice:d.tickerStatus.price,currentPriceSource:'OKX REST ticker',priceWarning:null};
        Object.assign(d.quality,{closedCount:d.closedCandles.length,hasForming:!!forming,
          invalidTimestamps:0,anomalousIntervals:0,misalignedTimestamps:0,lastClosedOpenTs:last.ts,
          lastClosedCloseTs:last.closeTs,formingOpenTs:forming?.ts??null,formingCloseTs:forming?.closeTs??null});
        return d;
      }
    };
    const selectedMarketAdapter=OKX_PREVIEW?OkxPreviewAdapter:BybitAdapter;
  // @ca-compat-body:end
  return Object.freeze({ OKX_PREVIEW, OkxPreviewAdapter, selectedMarketAdapter });
}

module.exports = { createMarketAdapterSelection };
