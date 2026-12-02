'use strict';

// Provider selection and canonical market-key policy. This factory performs no I/O
// until the selected adapter's fetchMarketSnapshot method is called.
function createMarketDataRuntime({
  window,
  BybitAdapter,
  OkxRestAdapter,
  B1DataContract,
  URLSearchParams: URLSearchParamsCtor = globalThis.URLSearchParams
} = {}) {
  if (!window || !window.location || typeof window.location.search !== 'string') {
    throw new TypeError('Market runtime requires a window location');
  }
  if (!BybitAdapter || typeof BybitAdapter.fetchMarketSnapshot !== 'function') {
    throw new TypeError('Bybit market adapter is required');
  }
  if (!OkxRestAdapter || typeof OkxRestAdapter.fetchSnapshot !== 'function') {
    throw new TypeError('OKX REST adapter is required');
  }
  if (!B1DataContract || typeof B1DataContract.fromOkxSnapshot !== 'function') {
    throw new TypeError('B1 OKX data contract is required');
  }
  if (typeof URLSearchParamsCtor !== 'function') {
    throw new TypeError('URLSearchParams implementation is required');
  }

  // OKX is the default because Bybit can be geo-blocked; retain Bybit as an explicit fallback.
  const isOkxPreview = new URLSearchParamsCtor(window.location.search).get('venue') !== 'bybit';
  const OkxPreviewAdapter = {
    source: 'OKX',
    marketType: 'Linear Perpetual',
    async fetchMarketSnapshot(symbol, interval, signal, limit = 400) {
      const raw = await OkxRestAdapter.fetchSnapshot(symbol, interval, { limit, signal });
      const d = B1DataContract.fromOkxSnapshot(raw);
      const last = d.closedCandles.at(-1);
      const forming = d.formingCandle;
      d.clockSkewMs = d.providerServerTimeMs - d.fetchedAtLocalMs;
      d.prices = {
        lastClosedPrice: last.close,
        formingClosePrice: forming?.close ?? null,
        tickerLastPrice: d.tickerStatus.price,
        tickerTimeMs: d.tickerStatus.timeMs,
        currentMarketPrice: d.tickerStatus.price,
        currentPriceSource: 'OKX REST ticker',
        priceWarning: null
      };
      Object.assign(d.quality, {
        closedCount: d.closedCandles.length,
        hasForming: !!forming,
        invalidTimestamps: 0,
        anomalousIntervals: 0,
        misalignedTimestamps: 0,
        lastClosedOpenTs: last.ts,
        lastClosedCloseTs: last.closeTs,
        formingOpenTs: forming?.ts ?? null,
        formingCloseTs: forming?.closeTs ?? null
      });
      return d;
    }
  };
  const selectedMarketAdapter = isOkxPreview ? OkxPreviewAdapter : BybitAdapter;
  const makeKey = (symbol, interval) =>
    (isOkxPreview ? 'okx:' : '') + symbol + ':' + interval;

  return { isOkxPreview, selectedMarketAdapter, makeKey };
}

module.exports = { createMarketDataRuntime };
