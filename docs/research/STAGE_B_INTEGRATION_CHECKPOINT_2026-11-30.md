# Stage B integration checkpoint — 2026-11-30

Work remains in draft PR #115, stacked on PR #114. No main merge, no change to BasicAnalyticsEngine decision authority. Completion is by acceptance gates, not number of modules or an estimated percentage.

## Verified
- Frozen original B2-E geometry drives research VWAP retests. Exact head f8e2c77e522b04d4b178415a0eac7dbe9ee0c9fa, run 46449215607 SUCCESS. 5,642 cutoffs, 2,054 event anchors, 34,739 direct-sum comparisons, 382,440 historical series-prefix comparisons; six Bybit series BTC/ETH 1h/4h/1d in 2024 Q1. 20 + 15 synthetic cases.
- Context checks at head 2106c0f0af6cc42f945aa1e994cc46beb4bfcf9c, run 46450965992 SUCCESS: 5,642 context checks, 5,642 latest structural-break relative-volume checks, 1,412 retest-volume snapshot checks. Counts are repeated snapshots, not unique retests or independent observations. 10 session and 9 chart-projection checks passed. Squeeze direction remains null.
- App HTML integrates independent opt-in AVWAP overlay and explanatory structure panel. Actual Chromium test at exact HTML head 77a750b4b0804d155595f700c4ce94c07cbb7858, run 46451557856 SUCCESS: 5 visible AVWAPs on synthetic fresh-snapshot fixture, Squeeze and volume VALID, no horizontal overflow on mobile viewport, no page errors. Analytical regression, Technical Vision and R2 CI also passed at that head. Browser test is not iPhone Safari or live exchange verification.
- Squeeze duration exploratory development replay: 1–3, 4–7, 8+ bars, matching previous study controls. 4 initial series, 421 pairs; no monotonic duration-to-expansion rule. No duration-based score or probability. See SQUEEZE_DURATION_RESULTS_2026-11-30.json.
- Event-anchored lower-TF approximate profile module: 12 synthetic assertions passed in JS runtime; 104/104 2024 weekly daily/4h BTC/ETH range reconciliations, 104 prefix checks. Median absolute POC change 0.432% BTC and 1.104% ETH relative to coarse profile. Difference is not evidence of improved accuracy. Real trade-at-price benchmark absent. Lower-TF profile remains research only; current HTML explicitly labels coarse estimate. CI includes additional 1h-based profile comparisons and six-series duration study at 3f390c69698d89f70ce54dd7d83e9ce3de443014; exact-head results not yet verified.

## Remaining acceptance blockers
1. Persistent and authenticated anchor/zone ledger: chart session uses in-memory bounded history and structural bootstrap. Gap/restart resets, earlier zone events not reconstructed. Original B2-E itself not yet replaced by frozen ledger.
2. Actual live Bybit and iPhone Safari validation; historical scrolling uses present active selection, not full as-of replay. Visual blind review of structures/lines/retests still required.
3. Event-volume labels are descriptive, not calibrated evidence. Squeeze remains a read-only regime context, not an entry gate.
4. Lower-timeframe profile needs verified live aligned datasets, anchor admission and visual layer; do not claim footprint or automatic zone weights.
5. Existing MTF remains disabled pending provider-time alignment and B1 admission. Need coherent synchronized 1h/4h/1d context and conflict checks.
6. Independent visual and event-outcome validation; direction edge not established in 2026 fixed validation. No strategy or decision weighting change, no stage B completion declaration.

Next integration priority is MTF/data alignment and persistent lifecycle, not new indicators or scanner. Only merge a tested integration candidate after the acceptance criteria are met.
