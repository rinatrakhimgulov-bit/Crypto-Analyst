# B+2 source parity checkpoint

Baseline: 536d0ab93a2fbd33b487104e4ffd35e02ebc0f5c. Previous compatibility build passed: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46599435005.

All five previously unmatched source bodies are byte-identical to their embedded counterparts after the existing four-space continuation indentation is restored (first line unchanged, every subsequent line including blanks receives four spaces). The comparison is exact, not a whitespace-insensitive semantic assumption. No algorithm was replaced or edited. The ordered manifest now references all 39 existing analysis/data/journal sources directly, including dormant/research-only engines without changing their authority. Two duplicated legacy fragments were removed and their non-engine residuals preserved. Eight offline research files remain separate. Existing Stage B HTML and preview untouched.

Actual CI must verify exact whole-file SHA/bytes and syntax after this change. Shared-scope legacy code still exists; standalone ES modules, new UI, native wrappers and live/browser regression on a changed runtime are not complete. Next: inventory application composition, state and storage dependencies; extract only safe boundaries and add regression gates before changing execution model.
