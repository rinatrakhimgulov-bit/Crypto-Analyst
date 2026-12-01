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
A new isolated test checks dependency forwarding, REST request injection, canonical conversion, B1 report wiring, market-universe forwarding, scheduler wiring and fail-closed construction. Run 46642741090 passed the architecture validator, isolated composition test, compatibility build, modular analytical parity, OKX live-price browser regression, journal browser regression, scanner browser regression and isolated phone-preview storage/cloud/navigation checks. A separate live OKX scanner replay is now enabled for this branch and will run on the workflow change. This checkpoint does not certify scanner accuracy or profitability.

## Remaining M2 work
This is one boundary, not completion of M2. Remaining work includes the main chart's event bindings, timer/visibility/page lifecycle, live ticker orchestration, journal UI/cloud orchestration and a single explicit top-level application composition root. Those boundaries will be migrated individually with browser parity checks.
