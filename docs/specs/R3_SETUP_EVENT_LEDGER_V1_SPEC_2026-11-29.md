# R3 — Setup Event Ledger v1

Date: 2026-11-29
Status: research-only candidate
Base: R2 causal evidence pipeline branch
Production impact: none

## Purpose

Collapse repeated appearances of the same B7 setup across chronological R2 evidence packets into one stable event record. Record when it first appeared, when it was last observed, and how candidate, Shadow and Entry Readiness states changed.

The ledger is a pure reducer over supplied evidence packets. It does not persist data, infer future outcomes, produce a directional score, assign probabilities, or modify production LONG/SHORT/WAIT.

The historical replay adapter emits R2-shaped packets directly from the same B2/B7/Shadow/Entry engines and marks them `source_mode: SYNTHETIC_REPLAY`. These are not packets produced by the live R2/B1 application path. Live-shaped R2 output remains covered separately by the end-to-end unit test.

## Identity

Event key:
\`symbol | timeframe | setup_id\`

The B7 engine currently derives breakout/retest setup IDs from lifecycle IDs; lifecycle IDs in turn bind breakout event IDs and historical zone IDs. This gives a candidate stable identity to test across snapshots. The ledger rejects an identity mutation under the same setup ID (setup type, direction, breakout event, lifecycle or zone).

The event key is scoped by symbol and timeframe so equal setup IDs in different instruments/timeframes are not conflated.

## Input contract

- One or more admitted R2 evidence packets.
- Each packet must be VALID, admitted, read-only and scoped to a snapshot, symbol, timeframe and analysis cutoff.
- Packets are ordered by analysis cutoff internally; each symbol/timeframe stream must have strictly increasing cutoffs.
- Candidate availability must not exceed the packet cutoff.
- Candidate IDs must be unique within a packet.
- Shadow and Entry assessments must bind to candidates from the same packet.
- A repeated snapshot ID or same-stream repeated cutoff is rejected.

## Event history

For each unique event:
- first/last observed cutoff and snapshot IDs;
- first/last candidate availability timestamps;
- appearance count, observed span and age since candidate availability;
- candidate status, Shadow state and Entry Readiness from-to transitions;
- first observed INVALIDATED timestamp, later INVALIDATED-to-WAIT/MANUAL_REVIEW reversion count, and post-invalidation nonterminal observations;
- per-snapshot reason codes, B1 contract/validator/policy provenance, explicit source mode and module engine/policy versions;
- latest-snapshot presence marker.

PENDING to CONFIRMED is a valid candidate-state transition. Shadow and Entry states are recorded independently. BLOCKED, UNAVAILABLE, NO_DECISION and NOT_ASSESSED remain distinguishable.

Absence from a later snapshot does not imply expiry, invalidation, completion or a market outcome. Such events remain unresolved and are marked NOT_OBSERVED_IN_LATEST_SNAPSHOT. A long observed span is diagnostic only; it does not automatically expire a setup. The first INVALIDATED observation is retained as historical evidence even if the stateless Entry Readiness engine later returns WAIT. The ledger reports this reversion but does not itself enforce a terminal invalidation latch.

## Statistical and safety boundaries

- Repeated appearances are collapsed for event identity, but the ledger does not claim statistical independence.
- No outcome labels, win rate, expectancy, PnL, directional score or probability are computed.
- No candidate is promoted to a trade instruction.
- MANUAL_REVIEW remains a non-executable review state.
- The reducer does not write to browser storage, the journal, strategy registry or production code.

## Acceptance

1. Repeated setup IDs across snapshots become one event with multiple observations.
2. Candidate, Shadow and Entry transitions are preserved.
3. Direction/lifecycle identity mutation under the same setup ID blocks the ledger.
4. Future candidate availability, duplicate snapshot IDs and repeated same-stream cutoffs are rejected.
5. Missing from latest snapshot never infers terminal outcome.
6. Same setup ID in another symbol/timeframe remains a separate event.
7. Inputs are not mutated; outputs are deeply frozen.
8. Output explicitly states no independence claim, no probability and no production decision change.
