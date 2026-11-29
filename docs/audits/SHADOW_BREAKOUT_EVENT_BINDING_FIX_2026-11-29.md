# Shadow breakout event binding correction

Date: 2026-11-29

## Defect

The Shadow Decision Engine previously selected the latest breakout whose direction matched the candidate direction. This is invalid for B7 `FALSE_BREAKOUT_RECLAIM` candidates: the candidate direction is intentionally opposite the original breakout direction. A later unrelated breakout could therefore be attached to the candidate.

## Corrected binding contract

- If B7 supplies `candidate.evidence.breakout_event_id`, Shadow must bind to exactly that event.
- A missing or duplicate event identity is not replaced with a directional fallback.
- The referenced event must be available no later than `analysis_as_of_ms`.
- For `FALSE_BREAKOUT_RECLAIM`, B7 must also supply `original_breakout_direction`; the event direction must match it and the candidate direction must be opposite.
- A false-breakout candidate without an exact event binding cannot become Shadow ALIGNED.
- For a correctly bound false breakout, `RETEST_FAILED` supports the opposite-direction reclaim; `RETEST_SUCCESSFUL` conflicts with it.
- Ordinary breakout candidates retain the legacy directional fallback only when they have no event identity. When they do carry an event identity, exact identity takes precedence.

## Regression coverage

Tests cover:
1. Exact original event selected over a newer unrelated opposite-direction event.
2. Missing event identity fails closed and cannot produce ALIGNED.
3. Future event rejected by the analysis cutoff.
4. Successful hold of the original breakout conflicts with the reclaim candidate.
5. Ordinary breakout candidates prefer their exact event identity.

The embedded HTML engine is required to match the standalone source exactly. CI also compiles all inline application scripts.

## Scope and limitations

This correction changes only the research Shadow assessment. It does not alter production LONG/SHORT/WAIT, B7 candidate generation, order execution, or risk sizing.

The correction is a source-level logic fix. A before/after historical replay is still required to quantify how many candidate bindings and Shadow states change. No profitability or predictive-edge claim is made.
