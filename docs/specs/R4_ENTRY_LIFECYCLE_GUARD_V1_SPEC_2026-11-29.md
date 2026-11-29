# R4 — Entry Lifecycle Guard v1

Date: 2026-11-29
Status: research-only policy simulation
Base: R3 Setup Event Ledger
Production impact: none

## Purpose

Compare two explicit interpretations of Entry Readiness invalidation and an optional candidate-age threshold using R3 event records.

The historical replay showed that Entry Readiness is evaluated independently per snapshot. Some events that were INVALIDATED later returned to WAIT. This module allows the two semantics to be compared without changing the existing engine.

## Policy inputs

- \`invalidation_mode\` is required:
  - \`SNAPSHOT_LOCAL\`: preserve the latest per-snapshot Entry Readiness status.
  - \`LATCH_FIRST_INVALIDATION\`: once the event ledger records the first INVALIDATED observation, effective status becomes \`INVALIDATED_LATCHED\` permanently for that setup ID.
- \`max_candidate_age_bars\` is optional and has no default. If supplied, it must be a positive integer. Age strictly greater than the limit becomes \`STALE_BY_AGE_POLICY\`.
- First invalidation takes precedence over age classification.

No age threshold is recommended or promoted by this module.

## Output

For each unique setup event:
- age at last observation;
- latest Entry Readiness status and latest-snapshot presence;
- whether first invalidation was observed and its timestamp;
- invalidation reversion count and later nonterminal observations;
- effective research status;
- whether MANUAL_REVIEW would remain allowed under the selected policy.

## Safety

- This is a read-only policy simulation over R3 event records.
- Absence from the latest snapshot does not imply expiry or outcome.
- MANUAL_REVIEW is not an executable trade instruction.
- No direction, probability, score, outcome, PnL or production signal is computed.
- No state is persisted; this module does not replace a durable event store.
- \`LATCH_FIRST_INVALIDATION\` is a hypothesis to evaluate, not an already approved production rule.

## Sensitivity

Historical replay may compare age limits such as 5, 10, 20, 50, 100, 150, 180 and 240 bars. Results are counts of events affected by each policy, not evidence that any threshold improves trading performance.

## Acceptance

1. First-invalidation latch overrides later WAIT or MANUAL_REVIEW for the same event.
2. Snapshot-local mode preserves the current stateless assessment for comparison.
3. No age cutoff is applied unless explicitly supplied.
4. Invalidation takes precedence over age-based stale classification.
5. Missing from latest snapshot remains nonterminal.
6. Invalid thresholds and contradictory event history are rejected.
7. Inputs are not mutated; outputs are deeply frozen.
8. No probability, outcome or production decision is emitted.
