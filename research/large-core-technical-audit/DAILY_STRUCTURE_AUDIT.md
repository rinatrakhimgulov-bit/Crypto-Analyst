# Large core technical audit: daily structure and latest break evidence, 2026-12-05

Scope: independent verification of the technical contract, no trading PnL, no candidate selection, no B7/B8 decision changes. Read the actual pinned large core, B2A, B2B, B2C, B2 policies and stateless AVWAP implementation at 12542e09ae71fe4be95317b03644a49dba91708e. Eight native BTC/ETH SWAP upper candle archives and matching archived AVWAP evidence from successful run 47509977104 (March 2, April 6, May 11, July 6; 28 days per symbol/window). Verify native CSV SHA256 against manifest, exact continuity, OHLC and boundaries. Reconstruct the 260 closed-bar snapshots with a separate Python implementation of B2A symmetric strength 2/2 (including equal-price plateaus), B2B dual-pivot exclusion, same-side replacement, structure labels and causal sequence history, and B2C protected HL/LH transition and continuation contract (500ms finality). Compare daily state to archived global and latest eligible structural break identity to archived AVWAP anchor reasons on each timeframe. AVWAP maximum 160-bar age applied. No source engine or product files edited.

## Executed local results

| Frame | Distinct closed-frame snapshots | Hourly archived latest break evidence checked | Matching |
|---|---:|---:|---:|
|1D|224|5376|5376|
|4H|1344|5376|5376|
|1H|5376|5376|5376|
|Total|6944|16128|16128|

Global daily direction 5376/5376 matched independent reference. Ten observed daily direction changes (excluding initial window observation); all ten supported by reference CHoCH on that exact newly closed daily candle. No intraday change in archived global. On all 224 daily snapshots the same policy with longer available contiguous history gave same direction as 260 bars; this is a limited warm-up sensitivity, not a proof for arbitrary history. Reference reconstructed 15757/96787/398905 raw pivot observations and 4909/29195/111947 structural-break observations on distinct daily/4h/1h snapshots (rolling windows repeat historical pivots and events; not unique counts; not direct engine-wide equivalence).

## Verdict and limitations

Daily structural authority: contract verified on sampled archives, no demonstrated defect or justified correction. A valid structural definition does not prove direction of future price or agreement with independent human trend labels. Archived AVWAP contains only latest eligible structural break, so the break match cannot establish completeness or false-positive rates of all B2C events. Need next capture entire B2A raw output, B2B sequence and B2C event stream/protected-level state per closed 1D/4H/1H bar, compare against independent contract oracle, including missed/extra events, equality, plateaus, dual pivots, causal prefix replay and warm-up sensitivity. No trading signal/TP/SL or PnL in acceptance criteria. Separate audit of 4H phase classification and 1H structure follows, then other modules individually. No change until reproducible defect is identified. Local executed files: large_core_structure_contract_audit.py and large_core_structure_contract_audit.json. All comparisons completed with zero mismatches; no production modification. Existing unrelated research runs do not constitute this technical audit.
