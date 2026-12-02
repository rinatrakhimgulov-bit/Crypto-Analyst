# B+2 checkpoint — journal presentation boundary

Status: isolated candidate on \`architecture/modular-core-2026-12-01\`.

The journal's read-only presentation layer is extracted into \`createJournalViewController\`. It receives the document, the existing journal service state, the existing price formatter and a clock constructor. It does not own records, mutate the envelope, write IndexedDB, authenticate to Supabase or upload to Google Drive.

The controller owns only:
- the journal status label;
- the observation count and export-button availability;
- the latest-ten observation list and its snapshot details;
- follow-up/trade selector population and selection preservation;
- read-only/empty-state presentation.

The modular host retains the existing function names as thin delegates so the journal service and the remaining legacy host keep their current call contract. The service is constructed before the view controller, but its callbacks are not invoked during factory construction; the delegates therefore resolve the controller only after the service state exists and the view controller is attached.

No journal schema, IDs, capture policy, deduplication, IndexedDB keys, archive merge, cloud receipt, Supabase row, Google Drive OAuth or real user record is changed. The frozen Stage B builder remains byte-for-byte identical.

Admission requires the isolated view-controller test, architecture source-coverage validation, modular composition syntax, the real IndexedDB journal browser regression and the full frozen-vs-modular analytical parity suite.
