# Shadow Breakout Event Binding Fix v1

Date: 2026-11-29
Status: corrective research implementation
Shadow engine: 1.2.0-shadow-context-event-bound
Policy: shadow-decision-context-policy-v2-event-bound
Causal evidence pipeline output contract: 1.2.0

## Problem

The prior Shadow Decision Engine selected the latest breakout whose direction matched the candidate direction. B7 candidates already carry the causal breakout identity in evidence.breakout_event_id. Direction-only selection could attach an unrelated breakout to a candidate, particularly FALSE_BREAKOUT_RECLAIM, whose candidate direction is intentionally opposite the original breakout direction.

This could contaminate retest SUPPORTS/CONFLICTS labels and downstream Shadow states.

## Required binding

- If B7 evidence.breakout_event_id exists, Shadow must select exactly that breakout_event_id from the same-scope B2-E breakout-quality output.
- It must not silently fall back to the latest breakout with matching direction.
- The selected event must be available no later than analysis_as_of_ms.
- The event ID must be unique within the supplied breakout collection.
- Candidate direction must be consistent with the setup type and the bound original breakout event.

## Setup semantics

### BREAKOUT_RETEST

- Candidate direction must match the bound breakout direction.
- A successful retest supports the candidate.
- A failed retest conflicts with the candidate.
- Pending/expired retest states remain WAITING/EXPIRED as defined by the existing status sets.

### FALSE_BREAKOUT_RECLAIM

- B7 candidate direction must be opposite the bound original breakout direction.
- evidence.original_breakout_direction must match the bound breakout event direction.
- A failed retest of the original breakout supports the reclaim candidate.
- A successful retest of the original breakout conflicts with the reclaim candidate.

### Setups without a breakout event ID

Trend-continuation candidates without evidence.breakout_event_id are reported as NO_CANDIDATE_EVENT_ID. They must not inherit unrelated breakout context.

## Binding statuses

- EXACT_MATCH: candidate event ID and selected event ID match.
- NO_CANDIDATE_EVENT_ID: the B7 candidate does not carry a breakout event ID.
- MISSING: candidate event ID is not present in the B2-E collection.
- AFTER_CUTOFF: matching event exists but its close time is after the analysis cutoff.
- DUPLICATE_EVENT_ID: more than one B2-E item has the same candidate event ID.
- DIRECTION_MISMATCH: candidate direction/setup semantics do not match the bound event.
- QUALITY_UNAVAILABLE: B2-E output is not VALID.

The causal evidence pipeline verifies that candidate_event_id matches B7 evidence and that an EXACT_MATCH selected event_id is identical. It exposes binding counts in the read-only diagnostics panel.

## Tests

- Exact BREAKOUT_RETEST event is selected even if a newer unrelated same-direction event exists.
- FALSE_BREAKOUT_RECLAIM binds the original opposite-direction breakout and treats its failed retest as support.
- Missing event IDs do not fall back to unrelated breakouts.
- Future events, duplicate IDs and direction mismatches are rejected or marked explicitly.
- Standalone and embedded Shadow Decision source parity is enforced.
- Browser integration verifies false-reclaim event binding in the embedded engine.

## Safety

This fix changes only the research Shadow Decision layer and the read-only evidence diagnostics. It does not modify BasicAnalyticsEngine LONG/SHORT/WAIT conditions, does not emit a trade signal, and does not promote any threshold or strategy. Historical replay before/after is required before interpreting any improvement as predictive evidence.
