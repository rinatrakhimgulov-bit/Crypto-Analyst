# B+2: market-data runtime boundary

Status: isolated candidate on `architecture/modular-core-2026-12-01`.

The market-data runtime now owns the existing provider-selection decision, the OKX preview adapter mapping, and the cache-key namespace. It receives the browser location, Bybit adapter, OKX REST adapter, and B1 conversion contract as explicit dependencies. It does not open sockets, schedule requests, read storage, or make network calls during construction.

Compatibility is deliberately narrow:
- no provider default changed: Bybit remains selected unless `?venue=okx` is present;
- the OKX adapter preserves the previous REST-to-canonical-dataset mapping and metadata fields;
- cache keys remain `symbol:interval` for Bybit and `okx:symbol:interval` for OKX;
- the existing OKX ticker and forming-candle path continue to use the same `OKX_PREVIEW` flag and `makeKey` contract;
- analytical engines, B1 policy, candle finality, chart rendering, and journal schema are untouched.

The modular candidate assembles this factory into the generated HTML. The separate scanner build now selects OKX by supplying an explicit preview location to this same factory, rather than rewriting a removed inline provider-selection declaration. The frozen Stage B compatibility build still uses the original fragments and is not modified. Admission requires the unit test, exact-head modular build, existing OKX live-price browser regression, chart integration, journal regression, and frozen-versus-modular analytical parity checks. This is an architecture extraction, not evidence that either provider is universally available or that live data is latency-free.
