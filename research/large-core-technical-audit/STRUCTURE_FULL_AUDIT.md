# B2A/B2B/B2C full structural-output comparison and level freshness candidate

Scope: large-core technical audit only, no trading performance, new filters or changes to B7/B8. Sources: eight native OKX SWAP BTC/ETH archives from AVWAP run 47509977104 (March/April/May/July 2026). Verify native CSV SHA256, contiguous candles and OHLC. Execute actual extracted structural engine bodies from CryptoAnalyst_SPOT_Journal_verified.html, both embedded copies, with admitted closed-candle snapshot fixtures. 260 closed bars, strength 2/2, exact equality, 500ms finality. All 224 1D and 1344 4H closed-frame snapshots, 224 sampled 1H snapshots (first hourly cutoff of each day). Separate Python reference implements same contract. This is not a full B1 replay, not byte-level parity to pinned source, not a human-labelled market-structure ground truth.

| Metric | 1D | 4H | 1H | Total |
|---|---:|---:|---:|---:|
| Snapshots |224|1344|224|1792|
| Raw pivot observations |15757|96787|16610|129154|
| Active sequence observations |13234|69134|13010|95378|
| Causal sequence history observations |14511|82093|14827|111431|
| BOS/CHoCH/initial break observations |4909|29195|4664|38768|
| Raw/sequence/history/break/state mismatches |0|0|0|0|
| Both bundled copy output mismatches |0|0|0|0|

Observations repeat across rolling windows. Both copies compared including sweeps and ambiguous events, independent reference comparison excludes sweeps and ambiguous events. No claim that all 1H cutoffs or all B2C event types independently verified. B2A/B2B and structural break engine: no demonstrated reason to alter their rules. Daily global direction previous audit also remains unchanged.

## Freshness discrepancy

A confirmed pivot available at snapshot analysis_as_of (last candle close +500 ms) is present in B2A/B2B outputs; B2C final level metadata can still reflect earlier pivot until next closed candle evaluation. The B2C loop advances pivots up to last candle close, not the snapshot cutoff. At 1D/4H/1H, 24/109/18 newly available eligible protected levels and 25/122/26 continuation levels are not reflected in returned fields. Total 151+173=324 level differences. This is an as-of display/state freshness discrepancy, not an observed missing BOS/CHoCH. It may be intentional if field means only last break-test state, so clarify consumer contract before deployment. Both source variants .js/.mjs contain same relevant loop.

Minimal candidate, in this research directory only: after closed-candle break evaluation, admit remaining eventPivots with available_at_ms <= asOf before returning output. Do not recalculate closed events. No change to source engines. Local test on extracted bundled candidate body vs original: all 151 protected and 173 continuation differences corrected, zero other compared output changes across 1792 snapshots (including full event arrays as normalized by harness, state, raw pivots, active sequence, history). No production integration, no proof that downstream consumers remain unchanged (they may use level values). Candidate .mjs derived from checked repository source for next exact-source test; local run was on bundled copy, not this new file. Need consumer audit of B2D/phase/dynamics/display and larger 1H sweep, before any merge. Also separate theoretical code concern in existing <= candle close branch uses active pivots rather than eventPivots; normal 500ms aligned data cannot enter equality branch, so not changed here.

Local reports report.json, candidate_report.json and scripts capture.mjs, audit.py, candidate_audit.py, plus previous independent reference large_core_structure_contract_audit.py. No PnL or B7 hypotheses used. 
