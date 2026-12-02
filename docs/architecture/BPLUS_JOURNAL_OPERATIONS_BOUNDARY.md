# B+2 checkpoint — journal operations controller

Status: isolated candidate on \`architecture/modular-core-2026-12-01\`.

The journal operations controller owns the application-level record operations:
- manual observation capture from the current quality-admitted market snapshot;
- event/cooldown-gated automatic capture using the existing \`JournalCapturePolicy\`;
- capture-key deduplication and immutable observation construction;
- JSON export and conflict-safe import/merge;
- follow-up records linked to an existing observation;
- actual-trade records with validated timestamps, quantities, fees, funding and gross/net PnL.

The controller receives the existing application state, journal service functions, capture policy, B2 analysis coordinator, live-price accessor and browser download ports. It does not own persistence: every mutation is committed through \`journalWriteEnvelope\`, which remains backed by the existing IndexedDB archive service. It does not change the journal schema, IDs, limits, auto-capture cooldown or B2 policies.

The host retains the small DOM bridge that enables/disables the manual capture button and the existing click bindings. The presentation view and cloud-sync controller remain separate modules.

Tests use synthetic market snapshots and fake browser download primitives. They cover manual and automatic capture, duplicate prevention, cooldown, stale/blocked quality admission, read-only state, export, import merge/conflict rejection, follow-up validation and actual-trade PnL. No real journal or cloud account is accessed.
