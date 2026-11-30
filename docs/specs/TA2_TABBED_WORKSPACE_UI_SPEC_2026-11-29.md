# TA-2 — Tabbed Workspace UI Specification

**Date:** 2026-11-29  
**Status:** implementation candidate; exact-head browser CI and iPhone Safari review required.

## Product goal

Turn Crypto Analyst from a single crowded analysis page into a clear workspace. The default screen is the chart. Analytical detail is separated into focused tabs so annotations do not compete for attention.

## Navigation

Four active workspace tabs:

1. **Chart** — default landing view; clean chart, symbol/timeframe, live price/data status, drawing and display controls.
2. **Structure** — B2 technical reading: swing highs/lows, HH/HL/LH/LL, support/resistance, BOS/CHoCH, break/retest lifecycle, trendlines/rays/channels as implemented, and data-quality diagnostics.
3. **Scenarios** — baseline decision and B7 setup candidates. Each remains clearly labelled as observation/setup, not an instruction to trade.
4. **Journal** — observations, follow-ups, completed manual trades, import/export and measured outcomes.

Historical replay is deliberately not exposed as an active tab until its functionality exists. It will be added as a dedicated mode/workspace after the causal replay engine is implemented and tested.

## Chart screen

- The chart is the primary content and uses the full available width.
- Default chart presentation must be visually quiet. Do not enable every annotation layer by default.
- Symbol, timeframe, live price and data freshness stay in the compact global header.
- Existing Clean / Structure / Full display modes and individual layer toggles remain available.
- Technical analysis cards do not appear beside or underneath the default chart view.
- Chart must recalculate its canvas dimensions after returning from another tab.

## Structure screen

- Holds market structure, B1 quality details, and advanced technical context.
- Uses a responsive card grid on desktop and a single column on mobile.
- Structure information is not duplicated as a second set of dense labels on the default chart.

## Scenarios screen

- Holds the base decision explanation and B7 setup candidate panel.
- Keep the distinction between WATCH / forming / triggered / invalidated explicit as the scenario lifecycle evolves.
- Do not change LONG/SHORT/WAIT decision logic in this UI-only change.

## Journal screen

- Preserve all current journal actions, fields, local storage behavior, import/export and cloud integration hooks.
- Moving the journal to a tab must not reset its state or alter the journal schema.

## Visual system

Preserve the existing dark terminal palette:
- background `#0b0f17`
- primary panel `#121826`
- secondary panel `#172033`
- border `#243049`
- accent `#38bdf8`
- positive `#22c55e`
- negative `#ef4444`
- caution `#f59e0b`

Use consistent spacing, restrained borders, clear active-tab state, compact typography and no decorative gradients that reduce chart contrast.

## Mobile behavior

- Tabs remain horizontally accessible at 390px width.
- No horizontal page overflow.
- Chart remains usable after switching tabs and returning.
- No fixed bottom bar that covers the chart or browser safe-area content.
- Controls must remain touch-friendly.

## Non-goals

- No new indicators or analytical algorithms.
- No change to B1/B2/B7 calculations, LONG/SHORT/WAIT, journal schema or execution behavior.
- No historical replay placeholder pretending that replay is implemented.
- No visual density increase on the chart.

## Acceptance checks

- Exactly four active tabs are shown: Chart, Structure, Scenarios, Journal.
- The chart is visible by default and occupies the primary content width.
- B2 and data-quality cards appear only in Structure.
- Base decision and B7 setup cards appear only in Scenarios.
- Journal remains fully functional and retains existing records.
- Only one tab panel is visible at a time.
- Canvas dimensions recover after switching away and back.
- Browser integration passes with zero page errors at 390px width.
- iPhone Safari owner review is required before merge.

## Next technical-analysis steps

1. Validate B2-H on historical BTC/ETH using prefix replay and report detection frequency, line lifetime, third-touch rate, break rate and parameter sensitivity.
2. Add parallel channels only after B2-H historical causal behavior is understood.
3. Add manual rays, horizontal levels and range boxes with explicit persistence and user ownership.
4. Add a small set of geometric formations with formation/confirmation/invalidation/expiry.
5. Expand candle and volume analysis with causal availability timestamps.
6. Implement historical replay with future candles hidden and frozen engine/policy versions.
7. Use the journal for prospective evidence and strategy development; do not treat annotation frequency as trading edge.
