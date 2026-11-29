# Dense Recent Shadow / Entry Readiness Replay Findings

Date: 2026-11-29
Source run: GitHub Actions run 46235958569
Artifact: shadow-context-dense-recent-replay-report.zip
Scope: BTCUSDT and ETHUSDT, 1h / 4h / 1d, Binance USD-M public archive, every closed candle after a 260-bar warm-up.

## Data and method

- 7,650 Shadow snapshots.
- 38,371 candidate appearances across 8 threshold policies.
- Official Binance USD-M archive ZIP files were SHA-256 verified.
- The replay uses a fixed 500ms time-derived finality lag.
- The B1 quality result is a synthetic VALID wrapper after archive/CSV integrity checks. The live B1 validator and provider timestamps are not replayed.
- Forward return is sign-adjusted by candidate direction and normalized by signal-time ATR. Positive means price moved in the candidate's direction.

## Baseline per-appearance results

| Shadow state | Horizon | n | Median directional return | Positive rate |
|---|---:|---:|---:|---:|
| ALIGNED | 5 | 68 | -0.261 ATR | 38.24% |
| ALIGNED | 10 | 68 | -0.788 ATR | 35.29% |
| ALIGNED | 20 | 68 | -0.818 ATR | 44.12% |
| CONFLICT | 5 | 17,539 | +0.049 ATR | 51.97% |
| CONFLICT | 10 | 17,497 | +0.095 ATR | 52.37% |
| CONFLICT | 20 | 17,416 | +0.186 ATR | 53.27% |

The result is counter to the intended interpretation of ALIGNED, but it is not evidence for a contrarian strategy. These are overlapping appearances, not independent events. The 68 ALIGNED observations may represent far fewer underlying setup/lifecycle episodes.

Related descriptive breakdowns:
- Regime ALIGNED: 7,964 appearances, with negative median directional returns across 5/10/20 bars.
- Regime CONFLICT: 7,092 appearances, with positive median directional returns across 5/10/20 bars.
- Impulse SUPPORTS: 497 appearances; positive short-horizon result at 5 bars, but negative median at 10/20 bars.
- Retest SUPPORTS: 20,486 appearances, with negative median directional returns.
- Retest CONFLICTS: 10,624 appearances, with positive median directional returns.

These groups overlap and are not independent. No inference or policy change should be made from these appearance-level figures.

## Entry Readiness replay

- 7,530 snapshots.
- 38,039 candidate appearances.
- 68 ALIGNED Shadow appearances.
- 0 MANUAL_REVIEW assessments.
- All 68 ALIGNED appearances lacked a selected eligible same-timeframe opposing zone: 30 had all opposing zones stale; 38 had no zone on the opposing side.
- A freshness sensitivity diagnostic at 150 bars produced 14 candidate target references. Their first-touch outcomes were 10 OPPOSING_ZONE_FIRST, 2 AMBIGUOUS_SAME_CANDLE and 2 STRUCTURAL_INVALIDATION_FIRST.
- Structural reward/risk medians among the small 150-bar subset were low: BTC 1h 0.23861; BTC 1d 0.40302; ETH 1h 0.20733; ETH 4h 0.35634. Other series had no qualifying values.

The sensitivity diagnostic does not rerun the full Entry Readiness state machine and does not justify changing zone freshness policy.

## Decision

1. Do not promote any zone threshold or impulse policy.
2. Do not treat Shadow ALIGNED as a proven directional edge.
3. Do not interpret CONFLICT as a profitable contrarian signal.
4. Deduplicate persistent B7 setup/lifecycle appearances and score only the first confirmed observation.
5. Compare unique lifecycle outcomes and greedy non-overlapping horizon samples before any further directional model work.
6. Keep Entry Readiness separate from directional assessment. A missing opposing zone should block an entry assessment, not erase the directional evidence.

The event-level replay v2 specification is in docs/specs/SHADOW_EVENT_EPISODE_REPLAY_V2_SPEC_2026-11-29.md.


## Additional source-level issue found during interpretation

The current Shadow Decision Engine's breakout assessment selects the latest breakout whose direction matches the candidate direction. It does not bind the assessment to the candidate's B7 evidence.breakout_event_id.

This is especially important for FALSE_BREAKOUT_RECLAIM: B7 intentionally sets the candidate direction opposite the original breakout direction and carries the original breakout_event_id/lifecycle_id in evidence. A direction-only lookup can therefore select an unrelated later breakout rather than the breakout lifecycle that produced the candidate.

This may contaminate retest SUPPORTS/CONFLICTS labels and the resulting Shadow state. The event-level replay keeps the existing Shadow implementation frozen so it can describe the current behavior. A separate corrective change should bind Shadow breakout context to the candidate's exact breakout_event_id and invert failed-retest semantics for a reclaim candidate. Do not promote current retest/Shadow labels until that fix is independently tested.
