# C3: causal local structural observations inside frozen B7

Executed local Python replay, 12 D1 minute archives verified by SHA256, continuous minute grid, positive volume and OHLC checks. All 1321 B7 reference fills and targets reconciled with archived cases; target-touch flags reproduced. B7 unchanged, original SL unused. 180225 event-to-parent associations; dedup earliest active parent by instrument, period, scale, timestamp and direction. Same market event can still appear at multiple scales. No independence or trading profitability claim.

## Contract
One native minute stream. Experimental strict swing radii 5/15/30 closed bars each side, not new candle timeframes or approved rules. Pivot recognition only after right window closes +500ms. Close crossing latest confirmed swing marks a break; consecutive same-side breaks labeled BOS, opposite-side CHOCH (simplified structural proxies, not full B2 engine). Unconsumed historical confirmed swing levels used as nearest prospective references, retired on closing-price break. Prior archive history may initialize structure before B7 fill. No artificial percent targets, no SL, no portfolio positions. Reference observation next eligible minute open (j+2). Parent LONG upper bound, SHORT lower bound; no invented opposite boundary. Reject levels outside parent, absent references, gaps past level, and cases ending before observation. No new reference on parent touch minute; exclude touch minute from outcome to avoid ambiguity. Stop diagnostics at opposite confirmed break or parent end, not a trading exit. Parent window starts at simulated reference fill, not initial signal (target available at fill); ends first target touch or 72h. Three synthetic prefix invariance tests passed; all accepted reference prices inside B7 bound; 1081 raw outside-level associations rejected (108 deduplicated). No new production logic.

| Swing radius | 5 | 15 | 30 |
|---|---:|---:|---:|
| Unique structural events |18742|7319|3855|
| Parent cases with change |1262|1176|1172|
| Median interval between breaks (minutes) |19|50|94|
| Valid local reference observations |16410|6567|3461|
| Level reached before opposite break or parent end |8645|3605|1930|
| Reference hit rate |52.6813%|54.8957%|55.7642%|
| Median reference distance (%) |.13688|.20094|.27101|
| Median minutes to level among reached |5|11|16|
| Median adverse price move (%) |.10084|.15739|.20600|

For successful B7 cycles lasting 24–48h (170 cases), median CHOCH proxy counts 46/18/10; for 48–72h (78 cases), 82/32/18. These describe realized duration, never input features. Median MAE for reached vs unreached references at radius30: .09153% vs .40223%, differing observation lengths and hindsight groups, not risk thresholds. Reference distances small relative to costs; no policy evaluated.

Example BTC B7 SHORT modeled fill 2026-12-01 00:10 UTC at 59433.6, parent TP 58726.8, touched 2026-12-03 04:47 UTC minute (52h37m to minute start). Radius30: 29 breaks, 17 changes. At age115m LONG ref 59650 reached 5m after observation; age391m SHORT ref 60080 not reached before opposite break; age744m SHORT ref 60888 reached 47m after observation. All reference levels known at decision and inside parent side bound. Not a reconstructed trading strategy.

## Limits and next step
Previously examined periods, no holdout, descriptive prototype. 24 December early hits included, not full-72h cohort. Earliest-parent dedup biases parent-age distributions. Local references and BOS/CHOCH are simplified proxies; next study should compare actual structural transitions, impulse speed, volume, remaining space, duration and risk, and check incremental usefulness with matched controls, not immediately deploy trading rules. Do not equate reference hits with wins. C1/C2 not acceptance tests of B8 concept.

## Reproduction
Source b8_structure_C3.py, Python numpy/pandas; input b8_risk_diagnostics_report.json plus 12 named original archives (six R10d, October integrated, November landmark, December). Run python b8_structure_C3.py /path/to/archives. Output report JSON, event CSV, parent CSV. Original executed source SHA256 4ce945b6277512ee504387daceeeef642a6656dd7ccaa2ce65b9fecf8945d5b0. Report SHA256 a6fee989db6582b34e63b72889ae6189f411c6e7fb49dad6a45460b78815d792. Archive of results delivered in chat. No live integration.
