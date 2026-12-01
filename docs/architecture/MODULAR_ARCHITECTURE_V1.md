# Modular Architecture V1 — Crypto Analyst
Date: 2026-12-01
Status: Phase 1 contract and enforcement introduced; migration remains incremental.
Working branch: `architecture/modular-core-2026-12-01`, based on `architecture/crypto-analyst-v2` at `09e537712015c101ad99dbfcd7c871880adba395`.

## Decision
Use a **modular monolith**: one application, one explicit composition root, stable module contracts, replaceable adapters and one generated browser release. Do not split into microservices.

## What the repository actually contains
The current source tree is not a single 18k-line HTML source. It already contains 34 analysis engines, three OKX data modules, three journal modules, eight research modules, isolated CommonJS application factories, a scanner, a source build manifest and a deterministic compatibility builder. It also still contains 32 `.jsfrag` legacy runtime fragments, browser-global/UMD modules, CommonJS factories and transitional UI bindings. The delivered HTML is a generated compatibility artifact.

The existing modular build extracts and invokes seven application factories; M2 adds an eighth live-data lifecycle factory, a ninth chart-controls factory and a tenth market-adapter selection factory: application state, basic analytics, B2 coordinator, chart, journal service, load coordinator and market-presentation coordinator. Their isolated tests and browser parity checks remain the foundation. The registry added in this phase makes every source file and its current migration state explicit.

## Toolchain decision
The earlier idea of adding Vite immediately is deferred after inspecting the actual source. The application currently relies on a deterministic manifest builder, UMD/global scripts, CommonJS factories and 32 ordered legacy fragments. Introducing Vite now would create a second build pipeline before there is a clean ESM application entry point; it would not remove the legacy global coupling by itself.

Phase 1 therefore standardizes the existing Node 22 toolchain, adds a machine-validated module registry, and makes the modular builder reject unregistered or unsafe source files. Once the legacy fragments and browser globals have been migrated behind explicit ESM boundaries, evaluate Vite as the single replacement bundler with a committed lockfile. Do not maintain two production builders.

## Layer rules
- `core`: contracts, types and pure utilities; no I/O or UI.
- `data`: exchange adapters, canonical snapshots, provenance and quality admission.
- `analysis`: deterministic market engines; no network, DOM, persistence or implicit UI state.
- `journal`: capture policy and persistence adapters; no market calculation.
- `research`: offline replay, calibration and statistical evaluation; cannot change production decisions.
- `application`: composition root, lifecycle, cancellation, state and orchestration.
- `chart`: rendering and chart interaction; no market decision authority.
- `scanner`: universe, request gate, scheduler and isolated scan analysis.
- `ui`: presentation and user interaction; no direct analytical calculations.
- `legacy`: quarantined ordered fragments, retained only while migration parity is proven.
- `build`: templates and source manifests.

Allowed dependency direction is encoded in `src/core/module-contract.cjs`. The registry rejects missing dependencies, cycles, duplicate source ownership, invalid paths and forbidden layer dependencies. New modules must be registered before they can enter a build.

## Migration rules
1. The source modules are the only editable source of truth. Never patch generated HTML.
2. Extract one boundary at a time; do not rewrite formulas while moving code.
3. Every extraction must retain an old-vs-new parity test and isolated tests.
4. Explicitly inject clock, transport, storage, UI and logging dependencies. No hidden global dependency in a new module.
5. Preserve B1 finality/quality gates, symbol/timeframe identity, causal timestamps, invalidation, journal schema and decision authority.
6. Keep Stage B baseline, existing user journal, cloud credentials and stable preview untouched.
7. Every module must declare format and migration state. Global-compat and legacy modules are transitional, not considered fully migrated.
8. No strategy/edge claims from architecture tests.

## Phases
- **M1 — inventory and enforcement (this commit):** module registry, dependency policy, source coverage, npm scripts and CI gate.
- **M2 — finish application composition:** live-data lifecycle is now an isolated factory with an exact legacy-body parity check; event binding, remaining timer/WebSocket ownership, storage and scanner bootstrap still require extraction.
- **M3 — migrate browser globals/legacy fragments:** move to explicit ES modules in small batches with exact output parity. Keep CommonJS only for Node tooling where useful.
- **M4 — single ESM build pipeline:** select/pin Vite only after an ESM entrypoint exists; commit lockfile and build ID; no parallel source-of-truth.
- **M5 — UI and platform shells:** preserve one domain/application core and create browser, iOS, Android and desktop shells only after browser parity.
- **M6 — production acceptance:** golden datasets, journal migration/export/import, scanner regression, Safari and rollback.

## Explicit non-goals in M1
No B1/B2/B7 formula changes, no new indicators, no LONG/SHORT/WAIT policy changes, no journal schema or cloud migration, no visual redesign, no Stage C work and no edits to `main`.


## M2 implementation checkpoint — live-data lifecycle
The Bybit/OKX live-price, forming-candle, kline replay, stale-ticker timeout, REST reconciliation and periodic-poll functions were extracted into `src/app/runtime/live-data-lifecycle.cjs`. The compatibility builder injects the same dependencies and preserves the function body byte-for-byte; the chart is attached after construction to avoid initialization-order changes. Tests cover generation/freshness admission, ticker-to-forming-candle updates, stale-symbol cancellation, kline confirmation/reconciliation, polling cleanup and the OKX ticker path. This is a source-boundary extraction, not a change to feed selection, timing thresholds, finality or analytical decisions.


### M2 checkpoint — chart controls
Chart zoom/fit, cursor, display-mode and layer toggles now live in `src/app/ui/chart-controls.cjs`. The old block is byte-compared against the factory compatibility body before the build. Its isolated test drives the same click handlers and verifies zoom anchors, layer-panel behavior, active states and ARIA attributes. The module has presentation authority only; it cannot fetch data or run analytical engines.


### M2 checkpoint — market adapter selection
Provider selection and the OKX snapshot adapter are extracted into `src/app/runtime/market-adapter-selection.cjs`. The normal app preserves the existing `?venue=okx` opt-in behavior; the scanner build supplies an isolated OKX search context so its downloadable HTML still defaults to OKX without a URL parameter. The adapter's normalization body is checked against the old fragment byte-for-byte. The existing B1 contract and Bybit adapter are still supplied by the compatibility runtime and are explicit transitional dependencies.
