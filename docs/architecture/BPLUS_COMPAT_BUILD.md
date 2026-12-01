# B+2 — first compatibility extraction (2026-12-01)

Based on frozen Stage B 536d0ab93a2fbd33b487104e4ffd35e02ebc0f5c. This is a transitional mechanical build, not a fully isolated ES module runtime.

- 34 of 39 existing analysis/data/journal source files match unique trimmed inline bodies and are referenced directly. Five unmatched sources are deliberately not substituted; their production code stays in legacy fragments until separate parity review.
- HTML shell, CSS, three bootstrap scripts, ordered application fragments and manifest are now separate. 35 legacy fragments intentionally preserve the original shared scope and execution order; they are not independent modules. The original Stage B HTML is untouched and serves only as an oracle, not as build input.
- `node tools/build-stage-b-compat.cjs --verify-baseline` assembles sources, validates byte count, original and generated Git blob SHA, exact equality, and writes dist/stage-b-compat.html. `node tests/bplus-compat-build.test.cjs` also parses four nonempty inline scripts.
- Reconstruction from extracted slices was checked against full baseline text before committing; actual Node/CI verification remains required. No deployment, no change to analytics, storage, network or trading authority. Do not serve the template directly.
- After CI success, audit five unmatched sources, map globals and state/storage lifecycle, then extract independent application services with deterministic browser comparisons. Keep Stage B and its preview unchanged. New UI and native wrappers follow only after compatibility gates.
