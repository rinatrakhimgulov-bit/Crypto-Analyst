# B+2 checkpoint — OKX live-tick controller

Status: isolated candidate on `architecture/modular-core-2026-12-01`.

The OKX tick event path is separated from the legacy browser host. The controller receives application state, chart, cache-key function, timeframe conversion, freshness resolver, price-render callback, and REST-reconciliation scheduler as explicit dependencies.

Preserved behavior:
- events for a different symbol or timeframe are ignored;
- matching events are retained in application state, but rendering and candle updates still require the existing `freshLiveTicker` gate;
- the live price is rendered before attempting the forming-candle update;
- only an admitted OKX REST dataset may authorize the forming-candle update;
- ticks older than the forming candle are ignored;
- a tick at or beyond the next candle boundary schedules one REST reconciliation for that boundary;
- the controller does not alter candle volume, finality, B1 admission, analytics, or the OKX WebSocket transport.

The socket remains owned by `OkxLiveTicker`; the host callback delegates to the controller after the chart and state are initialized. The frozen Stage B source fragments remain unchanged; the modular builder performs the extraction only in the candidate assembly. Admission requires unit, architecture, frozen compatibility, modular browser, OKX live-price, chart, journal, scanner and analytical-parity checks.
