# B+2 checkpoint — journal cloud receipt store

Status: isolated candidate on `architecture/modular-core-2026-12-01`.

The owner-scoped cloud-push receipt store is extracted from the legacy browser host. It receives the existing journal IndexedDB handle through `journalService.getDatabase()`, the existing canonical serializer, and browser crypto/encoding primitives as dependencies.

Preserved behavior:
- SHA-256 is computed over canonicalized JSON;
- receipt keys remain `receipt:<owner>:<record-id>` in the existing `journal` object store;
- reads remain readonly and writes remain readwrite transactions;
- receipts remain scoped to the authenticated owner;
- the cloud push continues to receive the receipt adapter only when IndexedDB and WebCrypto are available.

This does not change Supabase authentication, row schema, cloud-push policy, journal records, or backup behavior. It does not access real user data in tests. The module is assembled only in the modular candidate; the frozen Stage B source remains unchanged.
