# R3 Directional Assessment v1 — 2026-11-29

Status: **NOT PROMOTABLE**. Research-only implementation candidate; uncalibrated and no incremental directional edge demonstrated.

## Purpose

Provide a separate, explainable directional assessment from the same causally validated B1 snapshot and R2 evidence packet. It must not be confused with Entry Readiness or the production LONG/SHORT/WAIT decision.

## Output

- `UP`: at least two available evidence domains support bullish direction and none supports bearish direction.
- `DOWN`: at least two available evidence domains support bearish direction and none supports bullish direction.
- `NO_CLEAR_EDGE`: insufficient agreement, conflict, or too few available domains.

The engine emits no probability, no confidence percentage, no entry, no stop, no target, and no executable signal. `probability` is explicitly null and calibration status is `NOT_CALIBRATED`.

## Evidence domains

1. **Trend + structure** — the existing Market Regime Engine's directional bias. Structure is already part of that engine's assessment and is not counted a second time.
2. **Impulse** — the existing Market Impulse Event Engine's direction, only when its classification is a confirmed bullish/bearish impulse or sell-off category. No impulse and unconfirmed movement are neutral.
3. **Breakout + retest** — the latest causal breakout-quality event within 20 bars. A strong breakout with successful retest supports its direction. A failed breakout is treated as evidence against the breakout direction. Weak, pending, rejected, unconfirmed, expired, or stale events are neutral.

These domains are distinct analytical views, not statistically independent observations. They are correlated because they derive from the same market candles. Agreement is a transparent heuristic, not a calibrated probability.

## Causality and identity

- Requires B1 contract 1.1.0 and a VALID quality report matching snapshot, symbol, timeframe and cutoff.
- Requires provider time and exact analysis cutoff.
- Validates closed candle finality, OHLC, ordering, continuity and candle provenance.
- Requires a VALID R2 evidence packet with READ_ONLY_NO_SIGNAL authority.
- Every accepted module must match exact snapshot, symbol, timeframe, cutoff, engine version and policy version.
- Breakout evidence outside the snapshot or after cutoff blocks the assessment; stale breakout evidence older than 20 bars is neutral.
- Missing modules produce PARTIAL output rather than fabricated evidence. Invalid module scope blocks the assessment.

## Integration boundary

The module is called from `runB2Analysis()` and displayed in the advanced analytics panel as a research-only direction assessment. It does not modify BasicAnalyticsEngine, production LONG/SHORT/WAIT, chart gating, or Entry Readiness.

## Validation plan

- Deterministic unit tests: agreement, conflict, failed breakout, stale breakout, missing modules, invalid scope, invalid quality, immutability, and no-probability contract.
- Embedded-source parity and inline-script syntax tests.
- Chromium integration on the existing 220-candle synthetic fixture, checking R2-to-R3 wiring, UI rendering and mobile layout.
- This browser fixture proves wiring only. It does not establish live-feed correctness or predictive value.
- The current descriptive replay uses a fixed recent 120-day evaluation window from the pinned Bybit archive. A later performance evaluation must use a pre-registered walk-forward design and a genuinely unused holdout. The 2024 Jul-Dec blind holdout has already been opened; recent 2025-2026 replay windows overlap earlier research and are not clean holdouts.

## Acceptance and promotion

R3 may be accepted as an experimental read-only feature only if all tests pass and review finds no causal or scope defects. It must not be promoted as a trading signal until an independent, leakage-controlled evaluation demonstrates useful directional performance against simple baselines, with calibration and uncertainty reported separately.


## R3 replay decision — 2026-11-29

The 120-day descriptive Bybit archive replay completed on 7,440 snapshots with zero blocked packets. Directional coverage was 6.08% (143 UP, 309 DOWN). Positive directional outcome rates were 43.81%, 43.02% and 48.66% at 5/10/20 bars; median ATR-normalized returns were negative at all three horizons.

Of 452 R3 calls, 428 (94.69%) exactly matched Market Regime direction; there were zero directional conflicts. The matched same-timestamp outcome metrics were identical to the regime-only baseline. Only 24 calls were emitted while Market Regime was neutral; those outcomes were inconsistent and too few to support a claim.

Decision: do not promote R3 v1 or connect it to production LONG/SHORT/WAIT. Keep PR #70 draft. Full methodology and results: `docs/audits/R3_DIRECTIONAL_ASSESSMENT_REPLAY_2026-11-29.md`.
