# External Algorithm Research — Stage B
**Date:** 2026-11-30  
**Status:** Research-only inventory and benchmark plan. No production code changed. No merge.  
**Parent snapshot:** PR #86 head `282a03d92426f7a5d844fab0f50ac7e5950c9f76`  
**Branch:** `research/external-algorithm-benchmark-2026-11-30`

## 1. Purpose and non-negotiable boundaries

The goal is not to rebuild Crypto Analyst from scratch. The goal is to identify the strongest relevant existing algorithms, inspect their source and license, compare their outputs with the current B2 implementation on identical causal candle prefixes, and adopt only demonstrably better methods.

- `main` is not modified.
- PR #86 remains a draft and is not merged.
- This branch is a research branch based on the current PR #86 head.
- No external code is copied into production in this phase.
- A GitHub star count, README claim, or author's win-rate claim is not evidence.
- Every candidate must pass causality, prefix-invariance, online-vs-batch, synthetic edge-case, and historical holdout tests.
- A method that improves chart annotation is not automatically a trading signal.

## 2. Current Crypto Analyst baseline

The current PR #86 is an open draft based on `feature/b2h-trendline-ray-engine-2026-11-29`, not on `main`. Its Technical Vision v1.0.2 is research-only. The PR reports:
- recursive admission of nested evidence timestamps against `analysis_as_of_ms`;
- exact one-to-one B7/Shadow matching by `setup_id`, direction, status and availability;
- LONG/SHORT eligibility requires a confirmed setup, ALIGNED Shadow and a valid invalidation;
- Technical Vision is isolated from `BasicAnalyticsEngine`;
- 18/18 engine tests and 5/5 HTML integration tests;
- a BTC/ETH replay of 7,530 closed-candle snapshots, but only two unique directional setup keys; this is far too small to estimate a hit rate or trading edge.

Existing B2 source modules on the PR #86 base include:
- B2-A causal swing engine: `src/analysis/b2-causal-swing-engine.js`
- B2-B swing sequence engine: `src/analysis/b2b-swing-sequence-engine.js`
- B2-C structure engine: `src/analysis/b2c-swing-structure-engine.js`
- B2-D support/resistance and zone-context engines
- B2-E breakout quality and retest engines
- B2-F MTF structure confluence
- B2-G causal chart projection
- B2-H causal trendline/ray engine
- market regime and impulse engines

The repository already contains prior candidate audits:
- `docs/research/B2_MARKET_STRUCTURE_CANDIDATES_2026-11-26.md`
- `docs/research/B2_PYVSMC_CANDIDATE_AUDIT_2026-11-26.md`

Do not repeat that work blindly. Extend it into controlled comparative benchmarks.

## 3. Candidate inventory

### A. Market structure: swings, BOS/CHoCH, liquidity

| Candidate | What it offers | Preliminary value | Main risks / next checks |
|---|---|---|---|
| [pyvsmc](https://github.com/Khaymat/pyvsmc) | NumPy/Numba/Polars swings, BOS/CHoCH, FVG, OB, liquidity | Already audited in this repository; MIT; useful alternative implementation | Existing audit found a pivot-confirmation timing defect in structure availability. Do not use as-is. Re-check upstream commit before any future comparison. |
| [smartmoneyconcepts](https://github.com/joshyattridge/smart-money-concepts) and maintained forks | Swing highs/lows, BOS/CHoCH, FVG, order blocks, liquidity | Useful reference for common SMC definitions and parameter semantics | Symmetric swing windows require future bars; verify whether returned events expose true confirmation/availability time. Python/Pandas adaptation needed. Fork quality and license must be checked separately. |
| [market-mechanics-bot](https://github.com/nedu-m/market-mechanics-bot) | Confirmed swing indices, left-to-right structure state, close-based break semantics | Prior audit identified a strong causal reference design | Prior audit reports no declared license; do not copy source. Use only as a conceptual/test-case reference unless licensing is clarified. |

**Comparison questions**
1. Does a pivot retain both `pivot_index` and `confirmed_index/available_at`?
2. Does BOS/CHoCH become visible only after the actual close that confirms it?
3. What happens when both protected high and low are crossed in one candle?
4. Are repeated breaks, gaps, equal highs/lows, plateaus and missing candles handled explicitly?
5. Does an output computed on prefix T exactly match the state at T from a longer series?

### B. Support/resistance zones and clustering

| Candidate | What it offers | Preliminary value | Main risks / next checks |
|---|---|---|---|
| [support_resistance_py](https://github.com/hari-ghatole/support_resistance_py) | Agglomerative clustering of ZigZag pivots or raw high/low prices | Direct alternative to B2-D zone clustering | Audit license, cluster distance/normalization, sensitivity to lookback and future extrema. Raw-price clustering may over-weight dense price regions. |
| [trendln](https://github.com/GregoryMorse/trendln) | Local extrema and horizontal support/resistance level detection; configurable min touches | Potential baseline for horizontal level detection | Inspect exact implementation, license and timestamp semantics; compare to B2-D on the same prefix. |
| [Bipins.Trading](https://github.com/bipindra/Bipins.Trading) | Broad indicator suite including pivots, Fibonacci, channels, VWAP, Volume Profile and statistical indicators | Useful catalogue and baseline implementations for indicator parity | It is a collection of indicators, not a unified chart-reading model. Verify license, definitions and tests before using any component. |

**Comparison questions**
- Does a zone use independent touch episodes rather than counting consecutive candles as separate touches?
- Is zone width normalized by ATR/volatility rather than a fixed percentage?
- Are zone strength, freshness, age, rejection, penetration and role reversal explicit?
- Are the cluster parameters stable across BTC, ETH and higher-volatility altcoins?
- Are zone boundaries causal and stable at each historical cutoff?

### C. Trendlines, rays and channels

| Candidate | What it offers | Preliminary value | Main risks / next checks |
|---|---|---|---|
| [pytrendline](https://github.com/ednunezg/pytrendline) | Exhaustive trendline search, pivot-based anchors, touch/error checks, candle-cross checks and duplicate grouping | Strong offline comparison candidate for B2-H geometry and ranking | README states exhaustive search is O(N^3); may be too slow for live use. Audit whether ranking/validation uses candles after the evaluation cutoff. |
| [trend-line-detector](https://github.com/mvpp/trend-line-detector) | Volume-adaptive pivot selection, at least three touches, candle-through validation, ranking and deduplication | Useful alternative hypotheses for volume-aware line selection | Newer/smaller project; inspect source, license, tests and causal timestamps. Stock-data origin does not establish crypto suitability. |

**Comparison questions**
- Does the candidate distinguish line origin, last known touch and first confirmed break?
- Is each touch episode independent?
- Are wicks and candle bodies treated separately?
- Are line breaks based on close, wick or a volatility buffer?
- Does the line remain stable as new candles arrive, without retroactively changing past decisions?
- Compare B2-H's ATR-normalized slope/tolerance, touch episodes, line lifetime and deduplication against candidate methods.

### D. Indicator and chart-workbench references

- [Bipins.Trading](https://github.com/bipindra/Bipins.Trading): broad indicator implementation catalogue, including EMA families, ADX, ATR, Donchian/Keltner channels, OBV, CMF, MFI, VWAP, Volume Profile, Fractals and statistical measures.
- [Kandle](https://github.com/Kernel-Hunter/kandle): open-source multi-market chart workbench with indicators, drawing tools, volume profile, trendlines/channels, scripts, bar replay and backtests. Treat as a UX/replay reference, not as evidence that its signal logic is superior.

These references should be used to identify missing chart-reading capabilities and compare definitions. Do not add indicators merely to increase the count of displayed metrics.

## 4. Research literature: what it does and does not establish

1. Hudson & Urquhart, *Technical Trading and Cryptocurrencies* (published 2021): tests nearly 15,000 rules across five main classes. Reports historical predictability, but no Bitcoin predictability in its out-of-sample period. [Paper](https://doi.org/10.1007/s10479-019-03357-1).
2. Deprez & Frömmel, *Are simple technical trading rules profitable in bitcoin markets?* (2024): tests 75,360 rules, accounts for transaction costs and multiple testing, and reports some out-of-sample risk-adjusted outperformance. [Paper](https://doi.org/10.1016/j.iref.2024.05.003).
3. *A reality check on trading rule performance in the cryptocurrency market* (2021): after controlling for data snooping and market frictions, statistically significant positive excess returns are reported as rare. [Paper](https://doi.org/10.1016/j.frl.2020.101655).
4. Chen et al. (2023), *Testing the Applicability of the Technical Trading Strategy in the Cryptocurrency Market*: reports that approaches profitable before December 2021 generally failed in the later out-of-sample period after data-snooping controls. [Paper](https://doi.org/10.12691/jfe-11-4-2).

**Interpretation:** published results are mixed and regime-dependent. They support systematic research, not a blanket claim that technical analysis reliably predicts crypto prices. Our benchmark must control for multiple testing, regime changes, transaction costs and unseen data.

## 5. Benchmark protocol

All candidates must be evaluated against the current engine on identical raw candles and identical information cutoffs.

### Gate 1 — source and license audit
- Record repository URL, exact commit SHA, license, language/runtime, dependencies, maintenance state and tests.
- No declared license means no source-code reuse. Ideas may be independently reimplemented only after legal review.
- README claims are recorded as claims, not validation.

### Gate 2 — algorithm and causality audit
- Document exact inputs, formulas, parameters, state transitions and outputs.
- Record event time separately from confirmation/availability time.
- Check every rolling window, centered window, shift, forward-fill, extrema scan and ranking step for future-data leakage.
- Require prefix invariance and online-vs-batch parity.
- Add adversarial tests for ties, gaps, missing candles, wick-only breaks, close breaks, simultaneous breaks and duplicate events.

### Gate 3 — comparative chart-quality tests
- Run current B2 and candidate algorithm on the same frozen synthetic fixtures and historical prefixes.
- Compare swing precision/recall with explicitly defined event labels, timing delay, false pivot rate and structure-state agreement.
- Compare zones by independent touch quality, width, freshness, reaction and false break rate.
- Compare trendlines by independent touches, violations, break timing, stability and compute cost.
- Separate visual similarity from predictive value.

### Gate 4 — historical and blind validation
- Freeze parameters before holdout.
- Use chronological walk-forward and a truly unseen holdout.
- Count each setup once, not once per adjacent candle.
- Include conservative fees, slippage, spread and funding for any executable-scenario evaluation.
- Report sample size and uncertainty intervals; do not promote a candidate on tiny samples.
- Keep chart-analysis accuracy separate from trading expectancy/PnL.

### Gate 5 — adoption decision
For each module, record one of:
- `KEEP_CURRENT`
- `ADAPT_IDEAS`
- `REIMPLEMENT_BETTER_METHOD`
- `REPLACE_AFTER_VALIDATION`
- `REJECT`

No candidate is integrated into the production HTML or main branch until the complete evidence package and regression suite pass.

## 6. Initial priority order

1. **B2-A/B/C market structure:** verify our current implementation against the already audited causal reference and the current smartmoneyconcepts/pyvsmc source revisions. This is foundational and prior external work exists.
2. **B2-D zones:** compare clustering, ATR-normalized widths, touch episodes and zone lifecycle.
3. **B2-E breakout/retest:** compare close-confirmed breakout, volume/range expansion and retest lifecycle definitions.
4. **B2-H trendlines/channels:** compare geometry, line ranking, touch independence and computational complexity.
5. **Missing chart-reading capabilities:** Volume Profile/VWAP, candle-pattern taxonomy, geometric formations and volume/price divergence. These are research candidates, not assumed requirements for immediate integration.
6. **Decision synthesis:** only after module-level behavior is measured; do not tune the Technical Vision score to manufacture more directional signals.

## 7. Immediate next actions

- Retrieve and pin exact external repository commits and license files for the highest-priority candidates.
- Finish source-level audits for `smartmoneyconcepts`, `pytrendline`, `support_resistance_py`, `trendln` and `Bipins.Trading`.
- Extract deterministic fixtures from the current B2 test suites and add candidate adapters outside production code.
- Produce a comparison report with exact disagreements and timestamp differences before recommending any code change.

**Current decision: research only. No replacement or integration approved.**
