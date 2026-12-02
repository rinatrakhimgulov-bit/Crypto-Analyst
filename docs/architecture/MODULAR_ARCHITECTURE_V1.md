# Modular Architecture V1 — Crypto Analyst
Date: 2026-12-01
Status: M1 inventory/enforcement and M2 application composition accepted; M3 browser-global/legacy migration is in progress with workspace and scanner UI lifecycle controllers extracted.
Working branch: `architecture/modular-core-2026-12-01`, based on `architecture/crypto-analyst-v2` at `09e537712015c101ad99dbfcd7c871880adba395`.

## Decision
Use a **modular monolith**: one application, one explicit composition root, stable module contracts, replaceable adapters and one generated browser release. Do not split into microservices.

## What the repository actually contains
The current source tree is not a single 18k-line HTML source. It already contains 34 analysis engines, three OKX data modules, three journal modules, eight research modules, isolated CommonJS application factories, a scanner, a source build manifest and a deterministic compatibility builder. It also still contains 31 `.jsfrag` legacy runtime fragments plus one build-only compatibility fragment, browser-global/UMD modules, CommonJS factories and transitional UI bindings. The delivered HTML is a generated compatibility artifact.

The base modular build invokes twenty-five core runtime factories; the visual release adds one workspace factory; the scanner-core candidate adds one scanner UI lifecycle factory. The extracted boundaries cover application, chart, data, journal and UI responsibilities: B2 coordination, basic analytics, chart rendering, application state, journal persistence, journal presentation, journal operations, journal UI, journal cloud receipts, cloud-sync and authentication, market presentation, load orchestration, market-data runtime, market selection, venue lifecycle, OKX live-tick handling, Bybit WebSocket transport, Bybit live-hook bindings, Bybit live-data lifecycle, Stage B MTF diagnostic controller, application startup orchestration, Google Drive backup, chart controls and the application composition root. Each boundary is dependency-injected and covered by isolated tests; the generated browser build is checked against the frozen compatibility build and the browser integration suite. The registry makes every source file and its current migration state explicit.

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
- **M2 — application composition and boundaries (accepted):** provider selection, OKX live-tick handling, venue lifecycle, market selection, chart controls, MTF diagnostic execution, journal cloud receipts, journal cloud-sync orchestration, journal operations, journal presentation, startup sequencing and the top-level market-workspace composition root are isolated. Scanner analysis is composed separately from its UI. Supabase authentication, journal UI bindings, Google Drive backup and the Bybit WebSocket transport/hooks are isolated. Exact B+ browser, R2 browser/mobile, analytical regression and live scanner admission passed on code head `29bc0c25`.
- **M3 — migrate browser globals/legacy fragments (in progress):** 44 global-compat modules and 31 ordered fragments remain transitional. The first extractions are `ui.future-workspace-controller` and `ui.scanner-controller`; each generated candidate verifies source fingerprints and exact extracted-body parity. Continue with analysis/data modules in small batches. Keep CommonJS for Node tooling and dependency-injected factories where useful.
- **M4 — single ESM build pipeline:** select/pin Vite only after an ESM entrypoint exists; commit lockfile and build ID; no parallel source-of-truth.
- **M5 — UI and platform shells:** preserve one domain/application core and create browser, iOS, Android and desktop shells only after browser parity.
- **M6 — production acceptance:** golden datasets, journal migration/export/import, scanner regression, Safari and rollback.

## Explicit non-goals in M1
No B1/B2/B7 formula changes, no new indicators, no LONG/SHORT/WAIT policy changes, no journal schema or cloud migration, no visual redesign, no Stage C work and no edits to `main`.


## M2 implementation checkpoints

- **Market data:** `createMarketDataRuntime` owns provider selection, OKX REST normalization and venue-scoped cache keys. Bybit remains the default path; OKX is opt-in in the browser candidate. The scanner preview explicitly selects OKX.
- **Live market lifecycle:** the OKX tick controller owns freshness-gated ticker updates to the forming candle and one-time REST reconciliation at the next candle boundary. The lifecycle controller handles hidden/visible, `pagehide` and persisted `pageshow` transitions. Closed-candle analytical inputs remain separate from display-only live ticks.
- **Market selection and chart controls:** symbol/timeframe changes share one controller path for manual and scanner-driven navigation. Refresh/reset, zoom, fit, cursor, display modes, layer toggles and the Stage B MTF action are owned by lifecycle-aware controllers.
- **Composition root:** one application bootstrap composes chart controls, live-tick, market selection, venue lifecycle, Bybit hooks, MTF diagnostic controller and startup controller. It explicitly sequences initialize/attach/start/stop and does not duplicate chart instances, analytical calculations or storage.
- **Journal:** persistence remains in the existing journal service. Cloud receipts, read-only presentation, record operations, UI event bindings, Supabase authentication and cloud-sync orchestration are separate injected modules. Google Drive backup is isolated behind its own controller; the journal service and cloud-sync ownership remain unchanged.
- **Scanner:** analysis and scheduling are composed through an injected scanner runtime; the scanner UI is mounted by a separate UI entry. Live OKX admission is tested independently from chart decisions.

The architecture and browser tests establish structural parity and runtime behavior only. They do not establish predictive accuracy or profitability.


### M2 checkpoint — journal cloud sync
The cloud-upload controller now owns explicit per-session consent, account identity, scheduled uploads, pause state, pending-run coalescing and authenticated-session guards. The new journal auth controller owns the existing Supabase client creation, OAuth redirect, sign-in/out handlers and session rendering. It exposes the client through a getter consumed by the cloud-sync controller; upload consent and owner-scoped scheduling remain in that separate controller. The controller validates and snapshots the local journal before calling the existing cloud-push service; it only writes owner-scoped SHA-256 receipts after the existing service verifies exact server read-back. Missing IndexedDB/WebCrypto disables the receipt optimization without blocking a verified upload. A failed or interrupted upload leaves the local archive untouched.


### M2 checkpoint — journal operations
Observation capture, event-driven auto-capture, snapshot deduplication, immutable JSON import/export, follow-up notes and actual-trade records now run through an injected journal operations controller. The existing journal service remains the sole persistence owner; the capture policy and B2 coordinator remain unchanged. The host retains only a small UI availability bridge and the existing event bindings. Unit tests cover manual/automatic capture, cooldown, duplicates, read-only state, import conflicts, export, follow-up validation and realized PnL calculation.


### M2 checkpoint — journal authentication
Supabase authentication UI and session lifecycle now run through `createJournalAuthController`. The controller preserves the existing HTTPS gate, publishable key, GitHub OAuth provider, PKCE flow, redirect cleanup, session restoration, sign-in/out state and local-only fallback. It does not own upload consent or cloud writes; the cloud-sync controller receives its client through an injected getter. Tests use a fake Supabase client and do not contact the user's account.


### M2 checkpoint — journal UI bindings
The new `createJournalUiController` owns the existing save, JSON export/import, follow-up and actual-trade form listeners. It delegates all record operations and status reporting to injected functions, preserves the original field mapping and clear-on-success behavior, and supports idempotent attach/detach. It does not change journal schemas, validation, capture policy or persistence. Tests use synthetic DOM elements and operations only.


### M2 checkpoint — scanner-to-chart navigation
The chart workspace now listens for the scanner's `ca-scan-open` event and routes valid USDT symbols/timeframes through the same market-selection controller used by the chart controls. If a scanned instrument is not one of the two starter buttons, the workspace creates one temporary symbol button and replaces it when another scanner-only instrument is selected. The event listener is removed on detach. This closes the previously unhandled scanner button path without mixing scanner classifications into chart decision logic.


### M2 checkpoint — dynamic chart instrument selector
The chart-first workspace now refreshes its instrument selector when the market composition root adds a scanner-selected symbol. It removes stale temporary options when the selected scanner instrument changes and updates the visible ticker label. Browser regression now dispatches `ca-scan-open` for SOLUSDT, verifies the chart state, timeframe, dynamic selector option and ticker label, then switches back to BTCUSDT.


### Provider decision — OKX default, Bybit fallback
The modular candidate now selects OKX REST/WS when no venue query is supplied. This is the default because the owner's Bybit API route is geo-blocked. Bybit remains available only through the explicit `?venue=bybit` query; `?venue=okx` is an explicit alias for the default. Provider identity remains part of the cache key, and the B1 canonical-data admission still applies. Browser and live-scanner checks validate the OKX route; this is a data-source compatibility decision, not a claim that the resulting market scenarios are profitable.


### M2 checkpoint — Bybit live-data lifecycle bridge
`createLiveDataLifecycle` now owns the existing Bybit ticker/kline freshness checks, forming-candle updates, stale-state handling, REST reconciliation and periodic polling. The extracted compatibility body is checked byte-for-byte against the legacy fragment before the modular builder composes it. The module receives the existing WebSocket client, chart, provider adapter, clock and application loader through injected dependencies. No B1 finality policy, candle values, analytical formulas or closed-candle inputs are changed.

The Bybit WebSocket transport client is extracted into `createBybitWebSocketClient`; application callbacks are owned by `createBybitLiveHooksController`. Both boundaries have isolated tests and are composed without changing the frozen Stage B compatibility source.


### M2 checkpoint — Google Drive backup controller
`createGoogleDriveBackupController` now owns the existing Google OAuth token request, Google Picker folder selection, folder preference in localStorage, immutable journal snapshot validation and explicit multipart upload. The existing client ID, API key, Drive scope, folder storage key, JSON envelope, filename pattern and upload endpoint are preserved. The controller attaches and detaches its two UI listeners idempotently; upload still occurs only after the user presses the backup button. Exact legacy-body parity and isolated mock tests cover OAuth/Picker flow, folder persistence, read-only journal protection, upload success/failure and local-data preservation. Tests use synthetic journal data and do not access the owner's Google account.

The Bybit transport/hooks, Drive backup, startup sequencing, chart actions and MTF diagnostic controller are isolated. Browser/mobile parity and scanner integration passed on `29bc0c25`. The remaining scanner UI/browser-script adapters and analysis/data global-compat modules continue through M3.


### M2 checkpoint — Bybit WebSocket transport
`createBybitWebSocketClient` now owns the existing Bybit V5 public linear WebSocket client as an independently constructed data-layer factory. The transport object body is preserved byte-for-byte; browser globals, WebSocket constructor, clock, console and timer functions are injected at construction. Each factory instance owns separate connection state and hooks. The module does not connect on construction; the existing application lifecycle still controls when `start`, `stop` and page lifecycle attachment occur.

The isolated test covers exact legacy parity, dependency validation, topic construction, configuration guards, one-time lifecycle listener attachment, connection/open, subscribe ACK correlation, heartbeat pong, subscription changes, socket close and timer cleanup. This is transport isolation only: the Bybit endpoint is not declared usable in geo-blocked environments, and the OKX route remains the available candidate path there. The legacy inline runtime no longer claims ownership of fragment 005. The frozen compatibility manifest still references that source, which is now explicitly registered as a build-only compatibility fragment rather than an executable legacy module.


### Stage B MTF diagnostic execution
The on-demand MTF diagnostic is isolated in `createStageBMtfController`. It owns the B1-MTF/B2A/B2B/B2C/B2F orchestration, abortable generation lifecycle and status/result rendering through injected dependencies. The application composition root owns the button listener and delegates the action. Its authority remains `DIAGNOSTIC_ONLY`; it cannot alter LONG/SHORT/WAIT.


## M2 acceptance evidence

- Code head `29bc0c25bebbf867cc38c6cf1ce41291f0aebf18`: B+ compatibility build SUCCESS (26/26 browser steps), R2 Browser and Mobile Integration SUCCESS, Analytical Engine Integration SUCCESS, B+ live scanner admission SUCCESS.
- Live OKX scanner evidence: 25/25 selected markets passed B1/B2 on 4H; 3/3 passed on 1H; 3/4 passed on 1D. ZEC 1D was correctly blocked for insufficient listing history. 169 requests; zero transport/page errors.
- Latest hardening head `f9f49d4c623aff8205368bce38728188bf28ae0f`: architecture/unit tests and modular/visual/phone/scanner-phone build passed; full browser rerun is in progress.
- This establishes structural/runtime compatibility, not predictive accuracy or profitability.


## M3 checkpoint — future workspace controller

- Added `ui.future-workspace-controller` as an isolated factory. The visual browser release now mounts it with injected `window`, `document`, `journalState`, `Event`, `MutationObserver`, `Date` and `requestAnimationFrame`.
- The original `future-workspace.js` remains intact for the frozen compatibility path. The visual builder verifies its Git blob fingerprint and checks the extracted controller body against the original source with only the mount guard adapted.
- The scanner-core candidate keeps its specialized workspace host override for the dynamic OKX market catalogue.
- Registry now contains 94 modules and 27 isolated factories. The base modular core has 25 runtime factories; the visual browser release has 26.
- Exact B+ compatibility/browser run on `8fbff3ebe71b896060ab248313ad5f9e7124d957` passed verification and all 22 functional browser steps. R2 mobile integration and live scanner admission were still running at this documentation update.

## M3 checkpoint — scanner UI lifecycle controller

- Added `ui.scanner-controller` as an isolated factory for the scanner UI; the original `scanner-ui.js` and `scanner-ui-bootstrap.js` remain build-only compatibility/parity sources.
- The scanner-core builder verifies Git blob fingerprints for both legacy sources and exact extracted-body parity before injecting the controller into the generated candidate.
- Injected `document`, `window`, `AbortController`, `MutationObserver`, `CustomEvent`, `Date`, `setInterval` and `clearInterval`; no hidden `globalThis` access.
- The controller owns mount/unmount, active scan cancellation, pending request abort, observer disconnection, interval cleanup, event-listener removal and restoration of the host's original children.
- A read-only lifecycle snapshot lets the browser regression assert that listeners, observers, abort controllers and intervals are all released after unmount.
- No scanner scheduling, OKX pacing, B1/B2 analysis, market universe, B7 interpretation, LONG/SHORT/WAIT authority or journal behavior changed.
- Registry: 95 modules, 28 isolated factories and 44 global-compat modules. Runtime factories: 25 base core, 26 visual release, 27 scanner-core candidate.
- Exact-head CI is pending for this extraction.

## M3 checkpoint — first analytical ESM group (2026-12-02)

- Approach: LEAN explicit replaceable interfaces (https://www.quantconnect.com/docs/v2/lean-engine/getting-started), NautilusTrader common core (https://nautilustrader.io/docs/latest/concepts/architecture/), native JavaScript modules (https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules). Preserve the modular monolith; do not introduce a second bundler or rewrite analytics.
- Market Regime, Market Impulse Event and Squeeze now have native ESM source modules. The candidate builder renders their exact factory bodies into lexical browser bindings, not window properties. The transitional context adapter receives the same lexical Squeeze API; the frozen UMD sources remain available for the compatibility build and legacy Node replay consumers.
- The builder verifies pinned old Git blob identities and byte-identical analytical bodies before emitting the candidate. Existing engine tests exercise native ESM and compare each tested output with its frozen predecessor; modular build tests check lexical isolation and syntax. Future Node replay consumers must migrate to the ESM source before legacy UMD files can be treated as archival only. This is a staged transition, not the final ESM build.
- Registry adds an ESM format/state and separates frozen UMD parity sources from the candidate engines. The three engine formulas and decision authority remain unchanged. Current-head CI pending.
- No new engines, decision rules, journal schema or public release changes. Continue in the same branch.

## M3 checkpoint — B2-A through B2-E core ESM group (2026-12-02)

- Five native ESM engines: causal swing, swing sequence, swing structure, support/resistance, breakout/retest. No changes to B2 policies or decision authority.
- The renderer checks frozen Git blob identity and exact factory body, then emits lexical bindings. MTF read-only adapter receives B2-A/B/C explicitly through those bindings; the registry records its five actual dependencies.
- All existing targeted B2 tests now compare invoked migrated engines against legacy output, including integrated upstream B2 calls. Browser full-output regression remains required.
- Frozen Stage B and original UMD compatibility files remain unchanged; some old Node historical tools still require them. Registry: 96 entries, 8 ESM engines, 28 isolated factories, 36 global-compat modules. No main changes. New exact-head CI pending.
- Next: zone context and breakout quality, then further analytical engines. F remains next milestone after modular migration.

## M3 checkpoint — B2 supplementary analytical ESM group (2026-12-02)

- Five additional native ESM engines: zone context, breakout quality, multi-timeframe confluence, chart projection and trendline geometry (B2-H). All five retain the exact frozen factory bodies, policies, output contracts and decision authority.
- MTF read-only adapter receives B2-F through its lexical binding as well as B2-A/B/C. All five targeted test suites use the ESM parity helper; the MTF suite also compares upstream migrated B2 outputs.
- Registry: 96 entries, 13 ESM engines, 28 isolated factories, 31 global-compat modules. Original Stage B and UMD sources unchanged; legacy Node replay consumers remain transitional.
- Previous exact head 4333f05: verification, analytical regression, R2 browser integration, full browser suite, live OKX admission, impulse deterministic tests and Squeeze replay SUCCESS (7/8); dense replay still running at inspection.
- New head CI pending. No new analysis, journal, scenario policy or main changes. B7 and remaining research-context engines next; F after modular migration.

## M3 checkpoint — scenario and evidence ESM group (2026-12-02)

- Five additional native ESM engines: B7 explainable setups, Shadow Decision, Entry Readiness, Technical Vision and Causal Evidence Pipeline. All five retain the exact frozen factory bodies, policy versions, output contracts and existing decision authority. No promotion of a research-only signal.
- Stage B context adapter receives Technical Vision through its lexical binding. Existing targeted tests compare native ESM analyze outputs against frozen UMD results. Technical Vision's old global-only test entry is replaced by the same parity helper. Full browser regression remains required.
- Registry: 96 entries, 18 ESM engines, 28 isolated factories, 26 global-compat modules. Original Stage B and UMD sources unchanged; legacy Node replay consumers remain transitional.
- Previous exact head 9843ec4: verify, analytical regression, R2 integration, Squeeze replay and three deterministic jobs SUCCESS (7/10); full browser, live OKX and dense replay were still running at inspection.
- New head CI pending. No new analysis, journal, scenario policy or main changes. Remaining context and research engines next; F after modular migration.

## M3 checkpoint — display and volume ESM group (2026-12-02)

- Five additional native ESM engines: B2-I geometric patterns, Stage B anchored VWAP display, pivot-density heatmap, zone relevance and volume context. Exact frozen factory bodies, policy versions, output contracts and existing decision authority retained.
- Stage B context adapter receives volume context through its lexical binding. The renderer supports anonymous legacy factories as well as named factories. Existing targeted tests compare native ESM analyze outputs against frozen UMD results.
- Registry: 96 entries, 23 ESM engines, 28 isolated factories, 21 global-compat modules. Original Stage B and UMD sources unchanged; legacy Node replay consumers remain transitional.
- Previous exact head f522ae7: verify, analytical regression, R2 integration, Squeeze replay, causal evidence, Technical Vision and three deterministic jobs SUCCESS (9/12); full browser, live OKX and dense replay were still running at initial inspection.
- New head CI pending. No new analysis, journal, scenario policy or main changes. The distinct lifecycle AVWAP implementation and its adapters remain to be migrated as a dependency group; Stage B display AVWAP is not that lifecycle implementation. F after modular migration.

### Display group verification finding

- Exact head 74d7fbd failed verification at B2-I ascending triangle fixture (18/19). The old test declared FALLING_RESISTANCE with a positive +0.005 slope. Both frozen UMD and ESM return the same blocked result, and B2-I explicitly rejects orientation/slope contradictions before classifying near-flat geometry. The fixture predated the ESM migration; the prior architecture suite did not run it.
- Correct the synthetic fixture's ray type to RISING_RESISTANCE, retaining the numerical slope, prices, policy and expected ascending triangle. Keep the original contradictory input as a separate explicit negative regression. Test expectation count becomes 20. No algorithm or baseline file changed. Exact-head CI pending.

## M3 checkpoint — analytical source graph and data/journal (2026-12-02)
- All 34 analytical ESM source modules, including AVWAP's dependency graph and MTF, have been extracted with frozen factory body parity. Head 54e3b9f passed verify, analytical regression and unit checks; full CI not yet accepted.
- Six OKX/journal modules were added as ESM source modules at 37b472a; verify and REST parity passed. Browser verification failed at its old UMD source-string assertion before browser execution. This commit updates OKX and IndexedDB source parity assertions for both baseline and lexical candidate output, including preview/scanner transformations. Runtime assertions retained. Re-run required.
- Registry: 40 ESM, 28 isolated factories, 4 global-compat entries; 31 legacy shared-scope fragments remain. Build still emits a transitional classic-script bundle; native ESM source files are not proof of full ESM application entry or production acceptance. No main, journal schema or formula changes. M3/M4/M6 remain open; native shells deferred to their agreed future milestone. F next after B+ acceptance.

## M3 checkpoint — B1 and shared UI boundaries (2026-12-02)
- B1 REST normalization, canonical contract, quality, MTF, self-test registration, B2/B7 policies and formatting extracted at bb51419. Seven frozen legacy fragments are now parity inputs. Exact head verify passed B1 contract 32/32, quality 72/72 and MTF 20/20; browser suite pending at inspection.
- Tabs/dashboard bootstrap and scanner host now have native ESM source boundaries. The previous scanner build contained a second 247-line workspace implementation; replace it with the same workspace controller as the visual candidate, supplying scanner-specific catalogue/select behavior explicitly. Preserve all common UI source outside those boundaries, compare frozen fingerprints and keep full browser checks.
- Standalone global-compat registry count is now zero, but this is NOT M3 completion: 24 legacy fragments still exist, including shared presentation, runtime hooks and Stage A mock suite. Source-level ESM entry, historical-tool unification, single production build, full browser/physical Safari acceptance remain open. No formulas, trading policy, journal schema or main changes.
- Head 2f7a9ba passed browser and verify; separate provider observation job returned HTTP 403 (Bybit), not a green live-data claim. New exact-head CI pending.

## M3 checkpoint — runtime and presentation boundaries (2026-12-02)
- Head 2794411 passed all five principal checks (verify, browser, browser-integration, analytical-regression, live-analysis). Separate Bybit observation remained blocked by HTTP 403; dense replay status was not terminal at inspection.
- 72bf52a extracted the connection view and read-only MTF controller, with exact body parity and cancellation/expiry tests; verify passed. Eight comment-only fragments and three migrated runtime fragments moved out of active legacy ownership.
- This commit extracts analysis panels and the market view. The frozen render functions remain exact body parity except the already-separated analytical coordinator. It fixes a dangling reference to the original OKX forming-candle function by injecting the existing controller method for REST replay. Regression tests exercise a fresh WS tick followed by REST refresh. No analytical formula, decision authority or journal schema changes. New exact-head CI pending.
- Remaining 11 legacy fragments: Stage A mock suite (including mixed fragment 034) and final host composition. M3/M4/M6 remain open. No main or stable preview edits.

## M3 checkpoint — Stage A and final host source boundaries (2026-12-02)
- Head b379b82 passed verify, browser, analytical regression and browser integration, including the fresh OKX tick after REST refresh regression. Bybit live observation is still externally blocked (HTTP 403). Dense replay not terminal at inspection.
- 294bc9a extracted the Stage A mock suite and late-bound browser transport host. Preserve frozen bodies with two explicit diagnostic changes: a Bybit-only admission guard (no real OKX calls during a Bybit mock test), and dynamic socket/timer access. Source/guard/transport unit tests passed; the complete migrated Stage A mock suite still requires browser execution, not assumed from guard checks.
- This commit extracts final journal/cloud/bootstrap composition into one native ESM source with explicit factory imports; all remaining old fragments are frozen compatibility inputs. Registry has zero active global-compat/legacy entries. Transitional builder still emits classic scripts and does not constitute a native ESM production entry. No trading logic, formula, journal schema or public release changes. M3 exact-head browser acceptance and M4/M6 remain open. No main changes.

## M4 checkpoint — native browser source graph candidate (2026-12-02)
- Previous exact head a1c8e25 passed all five principal checks including live OKX, browser, analytical regression, R2 integration and verify. Bybit observation HTTP 403 remains separate; dense replay pending at inspection.
- Introduce one handwritten ESM browser composition root, importing actual source modules and CommonJS factories. esbuild 0.25.12 produces a single self-contained browser script for core/scanner/isolated phone profiles from the common entry. No runtime source uses frozen UMD/jsfrag inputs. Real bundled dependency edges are checked against the registry; each artifact records its source hashes and build graph. Source-exact assertions remain for the compatibility build; native artifacts use verified source graph and runtime parity.
- esbuild chosen over a dev-server/framework because delivery is a single private HTML file and existing factories can be imported without translation. Initial lockfile is produced by CI and must be committed before acceptance. Existing production/preview deployment untouched. Native profiles are candidates until browser/storage/analytical parity passes; then retire old builders as production inputs. Profile-only palette, storage namespace and cloud-disable overrides remain explicit build transformations for parity; later convert to direct parameters after acceptance without changing policy.
- No analytical formulas or trading policy changed. M4/M6 not yet accepted. F after B+.

## M6 checkpoint — artifact provenance and explicit scanner dependencies (2026-12-02)
- Exact head `92b1510f75d8db360d1d37db411f91a89c0d3959`: 17/18 reported workflow runs succeeded, including [B+ verify, Chromium and WebKit](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46812479272) and [live OKX scanner](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46812479283). The separate actual Bybit observation failed; OKX checks passed. This is not a profitability claim or a physical iPhone test.
- Scanner request gate and market selection now use explicit dependencies in the native source graph; compatibility adapters remain only for the old build and diagnostics. Registry has 118 entries (59 ESM, 28 isolated factories, 12 CommonJS modules, 14 build-only entries and 5 assets), zero active legacy/global-compat entries.
- Artifact metadata schema 2 additionally records assembly inputs (HTML, CSS, registry, build configuration and lockfile), checks the embedded script hash and verifies against a selectable checkout. Regression tests cover stale styles, missing metadata and altered script. Exact-head tests for this change are pending. The frozen Stage B baseline, analytical formulas, user journal and main remain untouched. F follows B+ acceptance.

## M6 checkpoint — single artifact acceptance (2026-12-02)
- The verify job builds all three ESM profiles once. Chromium and WebKit download and verify the exact same bytes instead of rebuilding their own candidates. The scanner non-isolated profile also receives its own Chromium market/navigation regression.
- The browser-acceptance job requires all three prerequisite jobs, re-verifies the downloaded artifact and emits only the isolated phone preview plus exact commit/run/hash evidence. It does not deploy or certify live OKX, physical iPhone or trading performance. Live OKX remains a separate gate; manual Safari checks remain required before B+ closure.
- Legacy assembly is explicitly regression/rollback only, not a second production source. Build:all checks artifact provenance. No formula, journal, main or deployment changes. Exact-head tests pending.
