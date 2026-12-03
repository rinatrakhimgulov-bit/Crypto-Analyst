# Market Reasoning Engine — observation pilot v1

Purpose: establish a causal, inspectable observation sequence before researching trade outcomes. No LONG/SHORT, probabilities, TP/SL or production changes.

1. Existing 4H production B2 coordinator provides confirmed pivots, structure, structure events and B2D zones from 400 closed bars. Replay quality envelope is synthetic over checksum-verified Binance USD-M archives, not a live B1 check.
2. Maintain per-symbol memory of all observed zone membership versions with immutable bounds; record actual observation time, not retrospective first visibility. Track later separate contact episodes (full non-overlapping candle between contacts), close crossing and later close reclaim. Do not infer intrabar order. Retain absent versions for 42 4H bars (7 days) as an initial engineering limit, not optimized. No merging membership versions; overlapping versions can duplicate observations. Missing/blocked candles reset memory. Initial contact at discovery is not counted.
3. Focus on two current zones per side by price distance, ties by native independent pivot count and ID. This is a question-priority policy, not validated strength. Native pivot touches and observed contact episodes are separate metrics.
4. Competing directional hypotheses for each focused zone, with reference to prior evidence and explicit invalidation conditions. Neither is confirmed; no numeric confidence or trade authority.
5. On fresh contact, close break or reclaim of a previously focused level request native 1H structure at the same causal cutoff; record support/opposition for both directions. Other 4H modules still run inside existing coordinator; selective execution is only at the 1H timeframe level. No 1D/15M, volume or scoring yet.
6. BTC ETH SOL, 2025, archived 15m candles aggregated to 4H/1H, same frozen data as pattern pilot. Report every observation, causal links and question/answer, no trade results. Synthetic prefix fixture tests causal behavior; historical replay checks timestamps and references, not human-label agreement. Next phase needs independent chart review, identity continuity across zone revisions, and comparisons against static policies.

Research choices frozen before replay; no production journal changes. Memory is process-local, not yet persisted.
