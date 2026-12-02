# B+ M2 checkpoint — OKX market lifecycle

Date: 2026-12-01. Status: implemented on `architecture/modular-core-2026-12-01`; full architecture/browser CI passed in run [46646175772](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46646175772).

## Change
The OKX live-stream page lifecycle is now an isolated controller with injected `document`, `window`, application state, REST reload callback and ticker. It owns `visibilitychange`, `pagehide` and persisted `pageshow` handling, with idempotent attach/detach. The browser host creates it only in the OKX preview branch; the legacy Bybit client's own lifecycle remains untouched.

## Preserved behavior
- Hidden document and `pagehide` stop the OKX ticker.
- Visible document and persisted `pageshow` reload the selected market and restart the ticker.
- The current symbol/timeframe is read at event time, not captured during construction.
- No polling cadence, ticker freshness threshold, candle-finality rule, REST reconciliation or analytical input was changed.

## Validation
The isolated test covers hidden/visible transitions, page-cache restore, current market selection, repeated attach/detach and invalid dependencies. Run 46646175772 passed the architecture gate, all modular/visual/phone builds, analytical parity, OKX live-price browser tests, journal and scanner browser regressions, and phone-preview navigation/storage suites. Live OKX scanner admission also passed in [46646175750](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46646175750): 25/25 4H, 3/3 1H, 3/4 1D (ZEC blocked by history-depth gate), 169 requests, zero transport/page errors. This checkpoint does not certify analytical accuracy or profitability.
