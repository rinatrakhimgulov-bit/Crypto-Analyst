# HTML integration for Technical Vision

The Technical Vision engine and unit tests are present on branch `feature/technical-vision-integration-2026-11-29`.

**HTML integration is not implemented.** No executable HTML patch or verified integrated HTML artifact is committed in this branch. The previous `docs/technical-vision-html.patch` was only a planning note and has been removed to prevent accidental use with `git apply`.

## Required integration work

1. Start from the exact current `CryptoAnalyst_StageA_S6_updated.html` blob on this branch.
2. Embed the tested `TechnicalVisionEngine` module without changing the existing BasicAnalytics decision path.
3. Build the input packets from the same B1 snapshot and analysis cutoff.
4. Render a research-only Technical Vision card.
5. Verify the panel updates on symbol/timeframe changes and safely handles BLOCKED/PARTIAL results.
6. Run browser integration tests and confirm that BasicAnalytics LONG/SHORT/WAIT is unchanged.

The integration must not create a second source of truth or rely on a separately assembled HTML file.

## Safety boundary

`decision_authority: RESEARCH_ONLY` and `production_basic_decision_unchanged: true` remain mandatory. A UI card appearing correctly is not evidence of causal correctness or trading edge.

Historical BTC/ETH replay with strict prefix cutoffs, fees and slippage remains a separate validation gate.
