# B+2 checkpoint — journal cloud sync controller

Status: isolated candidate on \`architecture/modular-core-2026-12-01\`.

The cloud-sync controller owns:
- explicit consent to upload a journal to the current authenticated account;
- account-owner binding and automatic consent reset on account change;
- delayed and online/periodic scheduling, pending-run coalescing and pause;
- local-envelope validation and snapshot cloning before upload;
- per-record session/owner guards while the existing \`JournalCloudPush\` service performs inserts and exact read-back verification;
- optional owner-scoped SHA-256 receipts stored through the existing IndexedDB journal database.

Authentication remains in the host and supplies the current Supabase client through an injected getter. The controller does not create a Supabase client, initiate OAuth, mutate journal records, delete local data, or change the cloud table schema.

If the local database or WebCrypto is unavailable, receipt caching is omitted; the existing cloud service still performs its normal server-side verification. A failed upload reports an error and preserves the local archive. A changed account or revoked consent causes the per-record guard to stop the upload.

Tests use synthetic envelopes, a mock authenticated client and a mock scheduler. No real user journal, Supabase account, cloud row or Google Drive backup is accessed.
