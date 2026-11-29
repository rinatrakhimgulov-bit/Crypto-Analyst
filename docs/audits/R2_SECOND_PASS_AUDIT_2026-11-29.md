# R2 second-pass audit — 2026-11-29

Status: internal second-pass review complete; external independent review still pending  
PR: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/67  
Reviewed code checkpoint: `2e6a8c3a7dd8bb80be34ba1b7c71ed7f72d7808c`  
PR base: `feature/entry-readiness-engine-2026-11-29` at `720656741fa9fd5f62e1b4e401f70ea353fc48ea`

This document records a second read-only audit by the implementation assistant. It is **not** an external reviewer approval and must not be represented as one.

## Strengths

- R2 remains read-only and emits no direction score, probability, entry, stop, target or production signal.
- B1 provenance, exact snapshot/symbol/timeframe/cutoff binding, finality and nested availability are checked.
- VALID module outputs now require non-empty engine and policy version identifiers.
- Shadow and Entry Readiness records must map one-to-one to setup candidates, with matching IDs/directions; Shadow also matches setup status.
- Standalone and embedded R2 sources are covered by exact parity tests.
- The `BasicAnalyticsEngine` object body is byte-for-byte identical to the PR base.
- A blocked R2 packet is now diagnostic only: it cannot change an otherwise valid core B2 status or suppress chart rendering. The panel reports blocked reasons and does not show a false all-clear.

## Issues found and corrected during the second pass

1. **Missing module version identity** — a VALID module could omit engine/policy versions. R2 now fails closed with `MODULE_VERSION_IDENTITY_INVALID`.
2. **Incomplete candidate coverage** — Shadow or Entry Readiness could return VALID while silently omitting a candidate. R2 now requires exact one-to-one coverage.
3. **Candidate record mismatch** — Shadow direction/setup status and Entry direction must match the source candidate; duplicate and orphan records are rejected.
4. **R2 gating core B2** — the earlier integration derived the overall B2 status from R2 admission. This was removed. Core B2 remains valid when R2 is blocked.
5. **Misleading blocked-state UI** — a blocked packet with no module-status map previously risked displaying “all modules VALID” and “no conflicts.” The panel now states that module/conflict assessment was not performed.

The regression tests cover these cases. The first red runs were retained as evidence that the tests exposed the gaps before the corresponding fixes.

## Exact-head validation

At the reviewed code checkpoint:

- R2 contract suite: 21/21 passed.
- Embedded source parity/integration suite: 5/5 passed.
- Analytical regression suite: 19/19 passed.
- Chromium browser/mobile integration: SUCCESS with 220 closed fixture candles through the real embedded B1 Data Contract and Quality Validator; R2 returned VALID/COMPLETE, Entry Readiness module VALID; 390px viewport had no horizontal overflow; zero page errors.
- Browser test also forces a blocked diagnostic packet and checks that the UI reports “not assessed” rather than a false all-clear.
- The `BasicAnalyticsEngine` body was compared directly against the PR base and matched byte-for-byte.

Browser fixtures are synthetic. This proves application wiring and rendering, not live-feed quality, predictive accuracy or profitability.

## Historical replay evidence

The completed dense recent replay report is documented at `docs/audits/R2_DENSE_RECENT_REPLAY_2026-11-29.md`.

- 7,650 Shadow snapshots / 38,371 candidate appearances / 68 ALIGNED.
- ALIGNED directional median returns were negative at 5/10/20 bars: -0.26132 / -0.78831 / -0.81799 ATR; positive rates 38.24% / 35.29% / 44.12%.
- Entry Readiness: 7,530 snapshots / 38,039 appearances; WAIT 38,027, INVALIDATED 12, MANUAL_REVIEW 0.
- All 68 ALIGNED appearances lacked a usable non-stale opposing zone.

This replay is not a new independent holdout: the windows overlap prior PR #60/#62 research. Historical B1 uses a synthetic VALID wrapper after archive integrity checks; data is Binance USD-M, not the app's live Bybit feed. Adjacent appearances overlap. No fills, fees, funding, spread, slippage, PnL, expectancy or drawdown are modeled. No threshold should be promoted from this report.

## Remaining limitations

- The current B1 adapter is explicitly tied to the Bybit v1.1.0 contract. A provider switch requires a new contract/adapter and tests.
- Event identity is only `WITHIN_SNAPSHOT_ONLY`; cross-snapshot deduplication is not implemented.
- Multi-timeframe common-cutoff calibration is not implemented; B2-F remains diagnostic.
- R2 does not provide the separate directional assessment the product ultimately needs.
- No external human or Copilot review is present on PR #67 yet.

## Assessment

**Ready to merge? No.**

The internal second-pass issues above are fixed and the latest contract, parity, analytical and browser checks pass. However, external independent review is still outstanding, and the historical replay does not demonstrate predictive edge. PR #67 must remain draft/unmerged and must not be deployed to main or GitHub Pages without the user's explicit approval.
