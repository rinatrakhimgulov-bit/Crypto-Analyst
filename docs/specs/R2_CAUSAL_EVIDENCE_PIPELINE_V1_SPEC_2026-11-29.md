# R2 — Causal Evidence Pipeline v1

Date: 2026-11-29
Status: implementation candidate; embedded in the research/integration app branch
Base: feature/entry-readiness-engine-2026-11-29 at 720656741fa9fd5f62e1b4e401f70ea353fc48ea
Production impact: none. No LONG/SHORT/WAIT conditions are changed.

## Purpose

Create one read-only, versioned evidence envelope for outputs of the existing analytical modules. The pipeline does not calculate a directional score, probability, trade signal, entry, stop or target. It makes module availability, provenance, scope, conflicts and candidate identity explicit.

## Required source contract

The pipeline accepts the exact canonical snapshot and B1 quality report produced by the application. It rejects:
- a synthetic or unknown validator version;
- a mismatched quality policy version;
- a snapshot/report identity, symbol, timeframe or cutoff mismatch;
- non-provider time, invalid provider provenance or unsupported contract version;
- closed candles beyond the common analysis cutoff or finality lag;
- malformed, off-grid, duplicate, gapped or mis-scoped candle data.

The required current contract versions are B1 data contract 1.1.0, validator 1.1.0 and quality policy b1-quality-policy-2026-11-27-v1. A later B1 contract change requires an explicit pipeline version update and new tests.

## Module adapters

The initial adapter accepts these read-only module outputs under one exact snapshot/symbol/timeframe/cutoff:
- B2-C structure;
- B2-D zone context;
- B2-E breakout quality;
- Market Regime;
- Market Impulse;
- B7 setup candidates;
- Shadow Decision;
- Entry Readiness.

A missing module is UNAVAILABLE. A module that explicitly fails is BLOCKED. A valid result must be admitted and bound to the exact snapshot. A scope mismatch or future availability timestamp blocks the entire evidence packet.

## Candidate identity and causality

- Setup IDs must be unique within one snapshot.
- Shadow decisions and Entry Readiness assessments must refer to existing setup IDs.
- Every nested available_at_ms must be at or before the snapshot cutoff.
- Candidate appearances and unique setup IDs are reported separately, with the identity scope explicitly labelled WITHIN_SNAPSHOT_ONLY.
- Duplicate setup IDs inside one snapshot are blocked.
- This adapter does not deduplicate the same event across multiple snapshots or replay windows. Cross-snapshot event identity requires the next event-ledger layer and must not be inferred from this per-snapshot count.

## Output semantics

- VALID + COMPLETE: the B1 envelope and every declared module are valid.
- VALID + PARTIAL: B1 is valid but one or more optional modules are unavailable or blocked.
- BLOCKED: canonical data, B1 provenance, scope binding, candidate identity or causality is invalid.
- decision_authority = READ_ONLY_NO_SIGNAL in all cases.
- No directional score, probability or production decision is computed.

## Application wiring

The standalone adapter is embedded byte-for-byte in the single-file application and called after the existing B2/B7/Regime/Impulse/Shadow calculations. The read-only panel displays pipeline completeness, B1 provenance, module availability and explicit conflicts.

The Entry Readiness engine is separately embedded from its standalone source and invoked only when B7 setup candidates and Shadow decisions are both VALID. It receives the exact same snapshot/cutoff and only a VALID zone context; when zone context is unavailable it can return WAIT assessments rather than inventing a target. MANUAL_REVIEW remains a research status, not an executable instruction. Entry Readiness does not feed back into directional evidence or the production BasicAnalyticsEngine.

The B1 adapter is aligned to the actual v1.1.0 schema: compact provider symbol (for example BTCUSDT) is distinct from canonical symbol (BTC/USDT), provider metadata includes host/time_source and no market_type member, and volume_quote may be null.

The adapter does not invoke the individual B2/B7/Regime/Impulse engines itself; it validates and assembles their already-computed outputs.

## Explicit non-goals

This version does not:
- alter the production BasicAnalyticsEngine;
- make B2-F a hard MTF gate;
- claim predictive edge or profitability;
- replace the live B1 validator with a replay-generated report.

## Acceptance

1. Synthetic quality reports are rejected by validator/policy identity.
2. Scope mismatches and future evidence are blocked.
3. Duplicate setup IDs and orphan shadow/entry records are blocked.
4. Missing and blocked optional modules remain distinguishable.
5. The supplied snapshot and engine outputs are never mutated.
6. No signal, score or probability is emitted.
7. The embedded module is byte-for-byte identical to the standalone source.
8. The legacy BasicAnalyticsEngine decision conditions remain untouched.


## Follow-up contract update: exact breakout event binding

The current implementation has been advanced to Causal Evidence Pipeline engine version 1.1.0-causal-evidence-pipeline-event-binding and output contract version 1.2.0.

For each B7 candidate with evidence.breakout_event_id, the pipeline now requires Shadow Decision to report the same candidate_event_id. When Shadow reports binding_status=EXACT_MATCH, its selected event_id must also equal the B7 event ID. A missing Shadow context or mismatched candidate ID blocks the evidence packet.

The output includes per-decision breakout_binding_status, selected event ID and candidate event ID, plus diagnostics.breakout_binding_status_counts. Non-exact states such as MISSING, AFTER_CUTOFF, DUPLICATE_EVENT_ID, DIRECTION_MISMATCH and QUALITY_UNAVAILABLE remain visible as diagnostics; they are not silently replaced by the latest same-direction breakout.

The Shadow Decision Engine has been advanced to 1.2.0-shadow-context-event-bound / policy shadow-decision-context-policy-v2-event-bound. Its event-binding semantics are specified separately in SHADOW_BREAKOUT_EVENT_BINDING_FIX_V1_SPEC_2026-11-29.md.

This remains a read-only research layer. It does not change BasicAnalyticsEngine LONG/SHORT/WAIT, does not calculate probability or PnL, and does not authorize entries.
