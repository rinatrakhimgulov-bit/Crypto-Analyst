# Market Scanner — Universe Discovery and Candidate Ranking Specification

**Date:** 2026-11-29  
**Status:** Draft architecture specification; no scanner implementation is included in this change.  
**Product decision:** Crypto Analyst must search a broad, dynamically maintained universe of liquid USDT-margined perpetual contracts rather than depend only on BTCUSDT and ETHUSDT.

## 1. Purpose

Market Scanner is a discovery layer that identifies which instruments deserve deeper analysis by the existing analytical engines.

It does **not** create LONG/SHORT signals, define entries, choose leverage, place orders, or lower analytical thresholds. Its output is a ranked and explainable shortlist of instruments for downstream analysis.

The goal is to increase coverage of genuine market opportunities without increasing low-quality trade frequency.

## 2. Core design principles

1. **One analytical engine, many instruments.** A shortlisted symbol is passed through the same market-structure, regime, event, multi-timeframe and decision logic used for every other symbol. No per-coin strategy forks.
2. **Universe discovery is separate from signal generation.** A scanner candidate is not a trade signal and must never be rendered as LONG or SHORT merely because volatility or volume is elevated.
3. **Liquidity before excitement.** High volatility is useful only when the contract has sufficient liquidity, acceptable spread and reliable data.
4. **Provider-neutral contracts.** Exchange-specific instrument metadata and market data are normalized through adapters. The scanner must not depend on Bybit-specific field names.
5. **Causal and reproducible.** Every scan result records its as-of time, source, data-quality state, feature values and scanner-policy version. Historical replay must use only data available at the snapshot cutoff.
6. **Explainable ranking.** Every inclusion, exclusion and rank contribution must be inspectable. No opaque AI-generated ranking.
7. **No forced frequency target.** The scanner must not be tuned to produce a predetermined number of candidates or trades.

## 3. Initial universe

The initial instrument universe is:

- Active, trading, linear USDT-margined perpetual contracts.
- Contracts with valid symbol metadata and supported price/quantity precision fields where available.
- Instruments with enough valid OHLCV history for the selected analysis timeframes.
- BTCUSDT and ETHUSDT remain permanent benchmark instruments, not the only eligible instruments.

Exclude by default:

- Spot markets, inverse/coin-margined contracts, dated delivery futures and options.
- Pre-launch, suspended, delisted, settling or otherwise non-trading instruments.
- Contracts with missing or contradictory contract metadata.
- Symbols with insufficient history for the required indicators and structure lookback.
- Symbols whose current market data fails the shared quality/freshness contract.

The exchange/provider and exact initial universe size are implementation decisions to be made after a source-capability review. Do not hard-code a static list of altcoins as the permanent universe.

## 4. Two-stage pipeline

### Stage A — Universe eligibility and safety filters

Apply hard gates before ranking:

- Contract status is active and tradable.
- Contract category is linear USDT perpetual.
- Instrument metadata is valid and internally consistent.
- Required candles and timestamps pass the shared data-quality contract.
- Market data is fresh at scan time.
- Minimum liquidity/turnover and maximum spread policies are satisfied.
- Sufficient history exists for all requested features.

A failed hard gate produces an explicit exclusion reason. Missing or stale data must not be interpreted as low volatility or as a negative market signal.

### Stage B — Candidate discovery and ranking

For eligible instruments, calculate transparent features:

| Feature | Purpose |
|---|---|
| 24h quote turnover / notional volume | Absolute liquidity screening |
| Relative volume | Detect unusual activity versus the instrument's own baseline |
| ATR percentage | Compare volatility across instruments with different prices |
| Volatility percentile | Identify unusual expansion relative to the instrument's own history |
| Recent range expansion / directional displacement | Detect meaningful movement rather than volatility alone |
| Spread and, where reliable, depth | Estimate execution friction |
| Trend/structure event flags | Identify proximity to a meaningful analytical event |
| Data-quality and freshness | Preserve confidence in the input |

Do not treat 24h percentage change as a standalone opportunity score. A large move can be late, exhausted, illiquid or structurally poor.

The first implementation should expose feature values and transparent eligibility tiers. A composite weighted score must not be introduced until its weights and ranking stability have been evaluated on historical replay. Cross-sectional percentiles may be used for comparison, but must be timestamp-consistent and must not leak future universe membership or future observations.

## 5. Output contract

Each scan result should contain at least:

- scan ID and as-of timestamp;
- provider/source ID and provider event timestamps;
- symbol, contract category and quote/settlement asset;
- trading status and relevant contract metadata;
- data-quality status and freshness diagnostics;
- feature values with lookback and timeframe definitions;
- eligibility status and explicit exclusion reasons;
- candidate tier and transparent rank explanation;
- scanner policy/version and feature schema version.

Suggested tiers:

- `EXCLUDED`: failed a hard eligibility or data-quality gate.
- `MONITOR`: eligible, but no unusual activity or relevant structure is present.
- `WATCH`: notable activity; requires deeper analytical evaluation.
- `PRIORITY`: strongest candidates for immediate downstream analysis, not a trade recommendation.

The downstream analytical engine must independently return its own state, including WAIT. Scanner tier must never override the downstream result.

## 6. Timeframes and cadence

Initial research should evaluate 1H and 4H features, with 1D context where available. The final timeframe/cadence contract must be based on measured provider limits and the existing data pipeline.

A scan must distinguish:
- closed-candle features used for confirmed structural classification;
- live ticker/forming-candle observations used only for provisional activity monitoring;
- stale or incomplete data, which blocks ranking that depends on the missing input.

The scanner should not download full historical candles for every instrument on every refresh. Use instrument metadata and compact market-wide statistics for initial filtering, then fetch deeper OHLCV history only for the reduced shortlist, subject to provider rate limits.

## 7. Correlation and portfolio concentration

Multiple altcoins can express the same underlying market move. A future portfolio-awareness layer should group highly correlated or common-beta candidates so a list of five symbols is not presented as five independent opportunities.

This is a risk-context feature, not a reason to suppress useful market discovery. Correlation must be calculated from aligned, same-cutoff returns and reported with its lookback and sample size. It should not be fabricated from ticker percentage changes alone.

Correlation grouping is not required for the first scanner prototype, but the output schema should allow it to be added without breaking the contract.

## 8. Historical validation plan

Before enabling live shortlist ranking:

1. Build a reproducible historical universe snapshot, including symbols that later delist where source archives permit.
2. Replay universe eligibility and scanner features at historical cutoffs.
3. Measure coverage, exclusion reasons, candidate concentration by symbol, turnover and market regime.
4. Compare ranked candidates with all eligible instruments, not only with symbols that later performed well.
5. Evaluate whether the scanner surfaces structurally meaningful events earlier than a simple turnover/volatility baseline.
6. Separate discovery metrics from downstream trade outcomes. Scanner recall/coverage is not win rate.
7. Use chronological train/validation/out-of-sample periods and avoid tuning thresholds on the final evaluation period.
8. Preserve failed, stale and unavailable observations rather than silently dropping them.

The scanner is useful only if it improves the set of instruments presented to the analytical engine without degrading data integrity or downstream decision quality.

## 9. Acceptance criteria

A first implementation is not acceptable until:

- Dynamic instrument discovery is tested against provider metadata, including inactive and non-perpetual contracts.
- All hard gates have deterministic unit tests and explicit exclusion reasons.
- Data freshness and provider timestamps are verified.
- Ranking is deterministic for the same snapshot and policy version.
- Missing fields fail closed where required and are never silently defaulted to zero.
- Historical replay is causal and reproducible.
- The same downstream analytical engine processes BTC, ETH and selected altcoins without symbol-specific decision forks.
- The UI clearly separates scanner tier from LONG/SHORT/WAIT.
- Rate-limit handling, partial failures and stale responses are tested.
- No changes are made to production trade decisions solely to increase scanner candidate count.

## 10. Sequencing and dependencies

This specification does not authorize immediate production integration.

Recommended sequence:

1. Finish reviewing the current research PR dependency chain, including PR #60 and PR #62. Keep them Draft until their bases, exact-head tests and research conclusions are independently reviewed.
2. Complete the next market-structure/event-analysis work so the downstream engine has meaningful events to evaluate.
3. Audit the existing market-data adapters and quality contract for multi-symbol support, rate limits and provider-time consistency.
4. Implement a read-only scanner prototype on a feature branch.
5. Validate its universe and ranking through historical replay.
6. Connect only the validated shortlist to the existing analytical engine.
7. Add UI only after the output contract and behavior are stable.

No merge to `main`, deployment, or change to the live app is included in this specification.

## 11. Explicit non-goals

- Automatic trading or order placement.
- A target number of trades per day.
- Ranking coins solely by percentage gain, volatility or social popularity.
- Lowering Shadow, structure, data-quality or Entry Readiness thresholds.
- Treating every high-volume/high-volatility event as an entry.
- Adding dozens of symbols manually as a permanent universe.
- Building a second, weaker analysis engine for altcoins.
- Claiming predictive edge or profitability from scanner rankings alone.
