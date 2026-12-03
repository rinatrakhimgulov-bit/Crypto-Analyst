# MRE foundation v1 — research only
Goal: repairable orchestration, not a permanent trading strategy. Primary implementation stays in research/pattern-path-2026-12-02. Independent reviewers receive an exact commit, protocol and evidence; no production authority.
## Current increment
contracts.mjs and event-memory.mjs: canonical identity independent of arrival order, separate occurrence/availability timestamps, strict stream scope (venue, symbol, timeframe, replay namespace), source module/version, immutable named payload, atomic batch, duplicate no-op, reject conflicting identity, reject future/late unseen records, parent references strictly earlier in availability time, deterministic historical view. V1 event vocabulary is a draft, not proof of extractor correctness. Source subjectRef must be a stable native event/pivot/level episode identity; no rounding-based dedup. Versions/streams isolated deliberately; no claim of cross-extractor semantic dedup. No persistence, eviction, multi-timeframe join, browser wiring or order authority.
## Next increments
1. Audit actual B2A/C/D native identities and map a small subset to the contract with closed-data timing. Freeze atomic semantics and reject unstable IDs; measure overlap of level membership versions. Run causal prefix and repeated snapshot tests.
2. Minimal dependency-aware processor on demand, with explicit capability contracts, scoped cache, failure trace, no decision authority.
3. One narrow continuation-after-pullback route, retain old prototype as baseline; hard invalidations and opposing evidence => WAIT. Keep research/runtime admission separate.
4. Historical replay, independent OOS and ablations before admitting a route; compare computation counts and latency, not just signal frequency. Preserve stable app and journal.
Later: competing routes, CMC/OKX context and adaptation only when needed. Existing market_reasoning_core.cjs and reasoning_routes_core.cjs remain unchanged. No profitability claims.
