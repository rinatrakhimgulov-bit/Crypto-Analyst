# B+ M2 checkpoint — scanner composition boundary

Date: 2026-12-01. Status: implemented on `architecture/modular-core-2026-12-01`; compatibility/browser CI passed in run [46642741090](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46642741090).

## Change
The scanner's composition is now split into three explicit responsibilities:

- `scanner-runtime-factory.cjs` composes the B2 coordinator, OKX REST adapter, B1 contract/quality validator, Squeeze engine, bounded scan scheduler and market-universe provider through injected dependencies.
- `scanner-runtime.js` is a thin browser host adapter. It supplies existing implementations, exposes the runtime for the UI, and retains the test-only hooks. It no longer imports or calls UI code.
- `scanner-ui.js` receives the universe loader and impulse classifier as dependencies. `scanner-ui-bootstrap.js` mounts the UI only when the host enables it.

This removes the reverse scanner-to-UI dependency and the scanner UI's direct dependency on the global OKX universe object. The runtime factory has no DOM, window, storage, timer or network access of its own.

## Preserved behavior
No B1/B2/Squeeze formulas, thresholds, request pacing, market universe policy, 400-candle history requirement, B7 interpretation, LONG/SHORT/WAIT authority, journal schema or chart rendering was changed. The OKX request gate and existing provider remain the same. The same browser build order is preserved for the actual runtime; only composition ownership moved.

## Validation
A new isolated test checks dependency forwarding, REST request injection, canonical conversion, B1 report wiring, market-universe forwarding, scheduler wiring and fail-closed construction. Runs 46642741090, 46645002809 and 46646175772 passed the architecture validator, isolated composition tests, compatibility builds, modular analytical parity, OKX live-price browser regression, journal browser regression, scanner browser regression and isolated phone-preview storage/cloud/navigation checks. The separate live OKX replay passed in run [46643198805](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46643198805): 25/25 selected markets passed B1/B2 on 4H; 3/3 representative markets passed on 1H; on 1D, 3/4 passed and ZEC was correctly blocked by the 400-closed-candle history requirement. The 4H sample contained 1 nearby zone, 15 structure events, 3 reconstructed retests, 1 impulse event, 9 Squeeze observations and 6 B7 candidates; 1H contained 2 structure events and 1 B7 candidate. The run used 169 requests with zero transport or browser errors. These are live snapshot coverage counts, not accuracy or profitability evidence.

## M3 scanner UI lifecycle extraction
The scanner-core candidate now mounts `createScannerUiController` instead of executing the legacy global `mountScannerUI` function. The original `scanner-ui.js` and `scanner-ui-bootstrap.js` remain unchanged as build-only parity sources. The builder verifies both Git blob fingerprints and the exact extracted function body before composing the controller.

The controller receives browser and timer dependencies explicitly. It owns the scanner UI mount/unmount lifecycle, active scan cancellation, pending request abort, MutationObserver disconnection, 15-second refresh interval cleanup, event-listener removal and restoration of the host's original child nodes. The browser regression verifies that listener, observer, abort-controller and interval counts return to zero after unmount.

This is a UI lifecycle refactor only. No scanner scheduling, OKX request pacing, market universe, B1/B2 calculations, Squeeze logic, B7 interpretation, chart navigation, LONG/SHORT/WAIT authority or journal schema changed. The scanner-core candidate invokes 27 runtime factories: 25 base modular factories, one visual workspace controller and one scanner UI controller. Exact-head CI is pending for this extraction.


### M2 checkpoint — Bybit live-hook controller
The four Bybit application callbacks (`onStatus`, `onRecovered`, `onTicker`, `onKline`) are now installed through `createBybitLiveHooksController`, a separate dependency-injected application module. It snapshots prior callbacks, attaches idempotently, restores only callbacks it still owns, and avoids overwriting a later callback owner during detach. The application bootstrap composes it before attaching the Bybit lifecycle. The legacy inline hook assignments are removed from the modular candidate; the frozen Stage B compatibility build remains untouched. Unit tests cover callback dispatch, ownership-safe cleanup, idempotency and invalid dependencies.


### M2 checkpoint — chart refresh and reset actions
The chart controls controller now owns the explicit Refresh and Reset View buttons as well as the existing toolbar, display-mode and layer bindings. Refresh delegates to the injected application callback and preserves the original `loadAndAnalyze(false)` semantics; Reset View delegates to the chart instance. Both listeners participate in the controller's idempotent attach/detach lifecycle. The two direct listeners were removed from the modular legacy host transform. Unit tests cover both actions and application-bootstrap callback wiring.


### M2 checkpoint — application startup composition
Added `createApplicationStartupController` and composed it through the market-workspace root. The root now explicitly sequences Supabase auth initialization, local journal initialization/error reporting, initial market analysis, periodic polling and the selected provider's live stream. Startup is idempotent; stop clears polling and the active stream; a partial startup failure rolls back any polling/stream work already attempted. The previous direct initialization and market-start calls are removed from the modular host transform. No analytics, candle, journal schema or provider protocol logic changed.


### M2 checkpoint — Stage B MTF action binding
The Stage B MTF diagnostic execution is now owned by `createStageBMtfController`. The application composition root still owns the button listener and delegates the click to the isolated controller. The controller preserves the B1-MTF → B2A/B2B/B2C → B2F diagnostic chain, generation-based cancellation, status/progress rendering and `DIAGNOSTIC_ONLY` authority. Market changes reset and abort the previous run. No thresholds, analytical formulas or trading-decision authority changed.


### M2 checkpoint — Stage B MTF diagnostic execution
The MTF probe implementation is now isolated in `createStageBMtfController`; the application composition root delegates its existing button action to the module and uses its `reset` method when the selected market changes. The controller injects the existing MTF fetcher and B2A/B2B/B2C/B2F engines, preserves their policy versions and keeps the result strictly `DIAGNOSTIC_ONLY`. Generation tokens and AbortController prevent stale runs from writing into the current panel.


## M2 acceptance result — 2026-12-01

B+ compatibility/browser suite, R2 browser/mobile integration, analytical regression and live OKX scanner admission passed on code head `29bc0c25`. Live scan: 25/25 4H, 3/3 1H, 3/4 1D; ZEC 1D blocked for insufficient listing history; 169 requests and zero transport/page errors. The MTF diagnostic controller remains `DIAGNOSTIC_ONLY`. Latest dependency-injection hardening commit `f9f49d4` passed architecture/unit/build verification; its full browser rerun is pending.


## M3 UI shell extraction — 2026-12-01

The visual browser release now mounts `createFutureWorkspaceController` with explicit browser, journal and animation dependencies. The compatibility source is unchanged and protected by Git blob and body parity checks. The scanner-core candidate retains its specialized catalogue-enabled host. B+ compatibility/browser verification passed on code head `8fbff3e`; R2 and live scanner workflows were still running at the time of this update.
