# B2-D cluster visibility correction — 2026-11-30

## Status

**Implementation candidate added; validation pending. B2-D remains NEEDS IMPROVEMENT.**

This change is on the Stage B research branch only. It does not alter `main`, and it does not authorize LONG/SHORT decisions.

## Reproduced defect

The dense Bybit baseline (run `46345943410`, artifact `15344615314`) found 5,098 first appearances where a zone's constituent evidence was available before the rolling replay first emitted that exact zone membership.

The defect is not that `available_at_ms` is calculated incorrectly for each pivot. It is that `available_at_ms = max(constituent pivot availability)` says when all member pivots are known, but does not say when the exact cluster membership became observable.

With the `MAX_TOTAL_SPAN_V1` price-sorted partition, a later low-priced pivot can change the segmentation and split a previous cluster. A new upper subcluster can then consist only of old pivots. Its constituent evidence is old, but the new membership did not exist in the engine output before the split-triggering pivot arrived.

## Candidate correction

- B2-D is versioned as `2.1.0-b2d` with policy `b2d-zone-engine-v2`.
- Exact membership identity now includes every sorted constituent pivot ID, not only the first and last IDs.
- B2-D reconstructs the first availability time at which each exact membership appears as pivots are admitted by availability time. Equal-availability pivots are admitted as one batch.
- `available_at_ms` remains the latest constituent evidence availability.
- `first_visible_at_ms` records the first membership appearance reconstructed from the pivots present in the current snapshot.
- Because the B2-D input is a rolling candle/pivot window and does not contain a complete lifetime history, it explicitly reports `visibility_history_complete: false` and `visibility_history_scope: CURRENT_SNAPSHOT_PIVOTS_ONLY`.
- To avoid claiming knowledge the input cannot prove, `projection_visible_from_ms` is conservatively set to the current analysis cutoff. B2-G projects the current zone/candidate from that cutoff and separately exposes evidence availability and reconstructed membership time. It does not backdate the overlay.
- B2-E, B2-G, B2-D Zone Context and B7 version bindings were updated. The single-file browser build was synchronized with the source modules.

## Regression case

The new fixture first forms one cluster from support pivots at 90, 91 and 92. A later-available pivot at 87 changes the price partition into [87, 90] and [91, 92]. The upper cluster contains only older pivots, so its constituent `available_at_ms` precedes its `first_visible_at_ms`. The test requires the new membership to carry the later timestamp and requires projection to start no earlier than the current cutoff.

A second test verifies that different exact pivot memberships cannot reuse the same zone ID.

## Important limitation

This is a conservative no-backdating correction, not a complete historical zone-state store. Because the current snapshot only contains a bounded pivot window, the engine cannot prove the lifetime first appearance of every zone after older trigger pivots have left that window. The safe projection therefore begins at the current cutoff. A future stateful event-history design could retain zone creation/update episodes and restore historical overlays, but that is not required to keep the current overlay causal.

## Validation still required

1. B2-D/B2-E deterministic and regression tests pass.
2. B2-E and B2-G accept only the new B2-D version and validate visibility metadata.
3. B2D/zone-context/B7 and browser HTML integration pass.
4. Dense replay on separate pinned Bybit and checksum-verified Binance USD-M archives reports zero backdated B2-G projections and publishes membership-reconstruction diagnostics.
5. The updated B2-E retest-confirmation outcomes are inspected separately from raw breakout outcomes.
6. Independent human annotation is still required for zone detection accuracy. Unit tests and zero backdating do not establish precision/recall or trading value.

Until those gates are met, B2-D is not APPROVED.
