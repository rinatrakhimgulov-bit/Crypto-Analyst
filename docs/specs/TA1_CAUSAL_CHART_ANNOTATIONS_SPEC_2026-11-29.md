# TA-1 — causal chart annotation specification

**Date:** 2026-11-29  
**Status:** first implementation increment in progress.

## Goal

Make the chart distinguish where a technical object originated from when the application could first know that the object was confirmed. This applies to swing pivots, structure breaks, support/resistance zones and retest lifecycle events.

## Display rules

- Keep the visual anchor on the source candle/price when the source candle is visible.
- Calculate a separate availability point from `visible_at_ms` / `visible_from_ms`, using the candle interval that contains the timestamp.
- Draw a subtle dashed connector from source anchor to availability point when both are in the viewport.
- Use a small `P` marker for pivot confirmation and `E` for structure-event confirmation. The source marker is not the time the algorithm first knew the event.
- Start confirmed zones at their exact availability position, not at an earlier source touch.
- Place retest lifecycle marks at their actual availability position.
- Never render a projected object when its availability timestamp is later than the projection's analysis-as-of cutoff.
- If the source anchor is outside the viewport but the availability point is inside it, show the availability marker only.

## Time mapping

For a candle interval `[open_time, close_time)` containing an availability timestamp `t`, use the fractional position:

`fraction = (t - open_time) / (close_time - open_time)`

`x = plot_left + (global_index - visible_start_index + fraction) * candle_step_x`

This avoids backdating to the source candle and avoids delaying the annotation by an entire extra candle.

## Acceptance tests

- Pivot source marker remains at its source candle.
- Pivot confirmation marker is drawn at its `visible_at_ms` position.
- Structure event confirmation marker is drawn at its `visible_at_ms` position.
- Zone start is drawn at `visible_from_ms`.
- Retest marker is drawn at lifecycle `visible_at_ms`.
- Missing/out-of-range availability metadata does not create a misleading confirmation marker.
- Existing B2/B7/R2 outputs and LONG/SHORT/WAIT remain unchanged.
- Browser integration passes at 390px width with no overflow and zero page errors.
