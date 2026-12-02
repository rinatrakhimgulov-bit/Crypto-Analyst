# B+2 checkpoint — journal authentication controller

Status: isolated candidate on \`architecture/modular-core-2026-12-01\`.

The new \`createJournalAuthController\` owns the existing Supabase authentication UI and session lifecycle:
- HTTPS admission and the existing Supabase client configuration;
- GitHub OAuth sign-in with the same cleaned redirect URL and PKCE settings;
- sign-in and sign-out handlers, including restoration of the current session after errors;
- account identity propagation to the injected journal cloud-sync controller;
- local-only status when authentication is unavailable;
- the existing online and five-minute cloud-sync scheduling hooks.

The controller does not own upload consent, journal snapshots, cloud writes, receipts, or local persistence. It exposes the authenticated client through \`getClient()\`; the separate cloud-sync controller consumes it through its injected getter. The existing Supabase project URL and publishable key remain in the host composition and are unchanged.

Tests use a fake Supabase client and synthetic session state. They verify HTTPS gating, OAuth redirect, session ownership, sign-in/out, cloud-push hooks and local-only fallback. No real account or journal is accessed.
