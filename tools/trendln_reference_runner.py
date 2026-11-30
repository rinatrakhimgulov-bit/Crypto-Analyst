#!/usr/bin/env python3
"""Research-only, same-cutoff trendln comparison against B2-H."""

import json
import statistics
import sys
from importlib.metadata import version

import numpy as np
import trendln


METHODS = [
    ("NSQUAREDLOGN", "METHOD_NSQUREDLOGN"),
    ("HOUGHPOINTS", "METHOD_HOUGHPOINTS"),
    ("HOUGHLINES", "METHOD_HOUGHLINES"),
]
ATR_PERIOD = 14
TOUCH_ATR = 0.35
BREAK_ATR = 0.25
MIN_EPISODE_GAP = 3
MAX_LINES_PER_SIDE = 4


def atr_value(candles):
    trs = []
    for i in range(max(1, len(candles) - ATR_PERIOD), len(candles)):
        c, prev = candles[i], candles[i - 1]
        trs.append(max(c["high"] - c["low"],
                       abs(c["high"] - prev["close"]),
                       abs(c["low"] - prev["close"])))
    return float(sum(trs) / len(trs)) if trs else 0.0


def normalize_trend_lines(result, kind):
    """Convert trendln's (points, regression tuple) records to y=m*x+b."""
    records = []
    if not result or len(result) < 3:
        return records
    for points, fit in result[2]:
        if not points or not fit or len(fit) < 2:
            continue
        slope, intercept = float(fit[0]), float(fit[1])
        if not np.isfinite(slope) or not np.isfinite(intercept):
            continue
        if kind == "RISING_SUPPORT" and slope <= 0:
            continue
        if kind == "FALLING_RESISTANCE" and slope >= 0:
            continue
        point_indices = [int(x) for x in points if isinstance(x, (int, np.integer))]
        if len(point_indices) < 2:
            continue
        records.append({
            "type": kind, "slope": slope, "intercept": intercept,
            "anchor_indices": [min(point_indices), max(point_indices)],
            "point_indices": point_indices,
            "point_count": len(point_indices),
            "fit_ssr": float(fit[2]) if len(fit) > 2 and np.isfinite(fit[2]) else None,
            "fit_slope_error": float(fit[3]) if len(fit) > 3 and np.isfinite(fit[3]) else None,
        })
    # Preserve the library's ranking here. Apply lifecycle/geometry admission first,
    # then cap admitted candidates per side, matching B2-H's post-admission cap.
    return records


def evaluate_line(line, candles, future, atr):
    support = line["type"] == "RISING_SUPPORT"
    slope, intercept = line["slope"], line["intercept"]
    tolerance, buffer = atr * TOUCH_ATR, atr * BREAK_ATR
    touches, last_touch = 0, -10**9
    first_touch = None
    broke = False
    broke_before_touch = False
    first_break = None
    for i, candle in enumerate(future):
        x = len(candles) + i
        y = slope * x + intercept
        intersects = candle["low"] <= y + tolerance and candle["high"] >= y - tolerance
        through = candle["close"] < y - buffer if support else candle["close"] > y + buffer

        # A close-through invalidates the projected line. A candle that both
        # intersects and closes through is treated as a break, not a successful
        # contact. Contacts after invalidation are not counted as reactions.
        if through:
            broke = True
            if first_break is None:
                first_break = i
            if first_touch is None:
                broke_before_touch = True
            continue
        if first_break is not None:
            continue
        if intersects and i - last_touch >= MIN_EPISODE_GAP:
            touches += 1
            last_touch = i
            if first_touch is None:
                first_touch = i

    mfe, mae = None, None
    if first_touch is not None:
        start = first_touch
        end = min(len(future), start + 5)
        if first_break is not None:
            end = min(end, first_break + (1 if first_break >= start else 0))
        window = future[start:end]
        y = slope * (len(candles) + start) + intercept
        if window:
            if support:
                mfe = max(c["high"] for c in window) - y
                mae = y - min(c["low"] for c in window)
            else:
                mfe = y - min(c["low"] for c in window)
                mae = max(c["high"] for c in window) - y
            mfe, mae = max(0.0, mfe / atr), max(0.0, mae / atr)
    return {
        "touch_episodes_20b": touches,
        "touched": first_touch is not None,
        "close_through_20b": broke,
        "close_through_before_first_touch": broke_before_touch,
        "first_touch_bar": first_touch,
        "first_break_bar": first_break,
        "first_touch_mfe_5b_atr": mfe,
        "first_touch_mae_5b_atr": mae,
        "anchor_span_bars": line["anchor_indices"][1] - line["anchor_indices"][0],
        "rightmost_anchor_age_bars": len(candles) - 1 - line["anchor_indices"][1],
        "anchor_point_count": line.get("point_count", 2),
    }


def aggregate(records):
    if not records:
        return {
            "line_count": 0, "lines_with_forward_touch": 0,
            "forward_contact_rate": None, "lines_with_close_through": 0,
            "forward_close_through_rate": None,
            "lines_with_close_through_before_first_touch": 0,
            "close_through_before_first_touch_rate": None,
            "median_touch_episodes": None,
            "median_first_touch_mfe_5b_atr": None, "median_first_touch_mae_5b_atr": None,
            "median_rightmost_anchor_age_bars": None,
        }
    touched = [r for r in records if r["touched"]]
    mfe = [r["first_touch_mfe_5b_atr"] for r in touched if r["first_touch_mfe_5b_atr"] is not None]
    mae = [r["first_touch_mae_5b_atr"] for r in touched if r["first_touch_mae_5b_atr"] is not None]
    med = lambda xs: round(float(statistics.median(xs)), 6) if xs else None
    return {
        "line_count": len(records),
        "lines_with_forward_touch": len(touched),
        "forward_contact_rate": round(len(touched) / len(records), 6),
        "lines_with_close_through": sum(r["close_through_20b"] for r in records),
        "forward_close_through_rate": round(sum(r["close_through_20b"] for r in records) / len(records), 6),
        "lines_with_close_through_before_first_touch": sum(r["close_through_before_first_touch"] for r in records),
        "close_through_before_first_touch_rate": round(sum(r["close_through_before_first_touch"] for r in records) / len(records), 6),
        "median_touch_episodes": med([r["touch_episodes_20b"] for r in records]),
        "median_touch_episodes_among_touched": med([r["touch_episodes_20b"] for r in touched]),
        "median_first_touch_mfe_5b_atr": med(mfe),
        "median_first_touch_mae_5b_atr": med(mae),
        "median_rightmost_anchor_age_bars": med([r["rightmost_anchor_age_bars"] for r in records]),
    }



def filter_active_lines(lines, candles, atr_period=14, break_buffer_atr=0.25,
                       max_line_lifetime_bars=200, min_anchor_separation_bars=5,
                       max_anchor_separation_bars=160, max_slope_atr_per_bar=0.10):
    """Approximate B2-H's as-of-cutoff geometry and lifecycle admission."""
    tr = []
    atr_values = [None] * len(candles)
    for i, candle in enumerate(candles):
        if i == 0:
            tr.append(candle["high"] - candle["low"])
        else:
            prev = candles[i - 1]["close"]
            tr.append(max(candle["high"] - candle["low"], abs(candle["high"] - prev), abs(candle["low"] - prev)))
        if i >= atr_period:
            value = sum(tr[i - atr_period + 1:i + 1]) / atr_period
            atr_values[i] = value if value > 0 else None

    accepted, rejected = [], {}
    last_index = len(candles) - 1
    for line in lines:
        anchors = line.get("anchor_indices") or []
        reason = None
        if len(anchors) < 2:
            reason = "MISSING_ANCHORS"
        else:
            left_anchor, right_anchor = min(anchors), max(anchors)
            span = right_anchor - left_anchor
            if left_anchor < 0 or right_anchor >= len(candles):
                reason = "ANCHOR_OUT_OF_RANGE"
            elif span < min_anchor_separation_bars:
                reason = "ANCHOR_SEPARATION_TOO_SMALL"
            elif span > max_anchor_separation_bars:
                reason = "ANCHOR_SEPARATION_TOO_LARGE"
            elif last_index - right_anchor >= max_line_lifetime_bars:
                reason = "EXPIRED_BY_AGE"
            elif not atr_values[right_anchor]:
                reason = "ANCHOR_ATR_UNAVAILABLE"
            elif abs(line["slope"]) / atr_values[right_anchor] > max_slope_atr_per_bar:
                reason = "SLOPE_TOO_STEEP"
            else:
                support = line["type"] == "RISING_SUPPORT"
                point_indices = line.get("point_indices") or [left_anchor, right_anchor]
                # trendln fits a regression through several extrema; unlike B2-H,
                # its fitted line is not guaranteed to pass through its endpoint
                # extrema. Require both outer extrema to lie within the same
                # ATR-normalized contact band used by the shared evaluator.
                for anchor_index in (left_anchor, right_anchor):
                    anchor_atr = atr_values[anchor_index]
                    if not anchor_atr:
                        reason = "ANCHOR_ATR_UNAVAILABLE"
                        break
                    anchor_price = (candles[anchor_index]["low"] if support
                                    else candles[anchor_index]["high"])
                    anchor_line_price = line["slope"] * anchor_index + line["intercept"]
                    if abs(anchor_price - anchor_line_price) > anchor_atr * 0.35:
                        reason = "ANCHOR_CONTACTS_INSUFFICIENT"
                        break
                last_inter_touch = -10**9
                inter_anchor_touch_episodes = 0
                # B2-H checks the full segment between anchors for prior
                # close violations and requires at least one independent touch.
                for i in range(left_anchor + 1, right_anchor):
                    atr = atr_values[i]
                    if not atr:
                        continue
                    y = line["slope"] * i + line["intercept"]
                    candle = candles[i]
                    buffer = atr * break_buffer_atr
                    broken = candle["close"] < y - buffer if support else candle["close"] > y + buffer
                    if broken:
                        reason = "PRIOR_CLOSE_THROUGH"
                        break
                    tolerance = atr * 0.35
                    intersects = candle["low"] <= y + tolerance and candle["high"] >= y - tolerance
                    if intersects and i - last_inter_touch >= 3:
                        inter_anchor_touch_episodes += 1
                        last_inter_touch = i
                if reason is None and inter_anchor_touch_episodes < 1:
                    reason = "INTER_ANCHOR_TOUCHES_INSUFFICIENT"

                # B2-A pivots use right_strength=2, so B2-H does not begin
                # lifecycle checks until the second candle after the right anchor
                # has closed and the pivot is available.
                if reason is None:
                    for i in range(right_anchor + 2, len(candles)):
                        atr = atr_values[i]
                        if not atr:
                            continue
                        y = line["slope"] * i + line["intercept"]
                        buffer = atr * break_buffer_atr
                        broken = candles[i]["close"] < y - buffer if support else candles[i]["close"] > y + buffer
                        if broken:
                            reason = "PRIOR_CLOSE_THROUGH"
                            break
        if reason:
            rejected[reason] = rejected.get(reason, 0) + 1
        else:
            accepted.append(line)

    # B2-H applies its active-line cap after candidate admission and ranking.
    # trendln supplies a ranked list; retain its order but cap each direction only
    # after invalid/expired candidates have been removed.
    by_type = {"RISING_SUPPORT": [], "FALLING_RESISTANCE": []}
    for line in accepted:
        by_type[line["type"]].append(line)
    selected = []
    for kind in ("RISING_SUPPORT", "FALLING_RESISTANCE"):
        selected.extend(by_type[kind][:MAX_LINES_PER_SIDE])
    return selected, rejected


def _cutoff_contact_rate(metrics):
    if not metrics or metrics.get("line_count", 0) <= 0:
        return 0.0
    value = metrics.get("forward_contact_rate")
    return float(value) if value is not None else 0.0


def _cutoff_break_rate(metrics):
    if not metrics or metrics.get("line_count", 0) <= 0:
        return 0.0
    value = metrics.get("forward_close_through_rate")
    return float(value) if value is not None else 0.0


def cutoff_macro_metrics(samples, method_name):
    """Equal-weight cutoffs; zero-line cutoffs contribute zero to all-cutoff yield."""
    values = []
    for sample in samples:
        record = sample["b2h"] if method_name == "B2H" else sample["trendln"].get(method_name)
        if record and "metrics" in record:
            values.append(record["metrics"])
    rates = lambda key: [x[key] for x in values if x.get(key) is not None]
    mean = lambda xs: round(float(statistics.mean(xs)), 6) if xs else None
    med = lambda xs: round(float(statistics.median(xs)), 6) if xs else None
    total_cutoffs = len(samples)
    all_contact_rates = [_cutoff_contact_rate(x) for x in values]
    all_break_rates = [_cutoff_break_rate(x) for x in values]
    contact_cutoffs = sum(1 for x in values if x.get("lines_with_forward_touch", 0) > 0)
    break_cutoffs = sum(1 for x in values if x.get("lines_with_close_through", 0) > 0)
    return {
        "cutoffs_total": total_cutoffs,
        "cutoffs_evaluated": len(values),
        "cutoffs_with_lines": sum(1 for x in values if x["line_count"] > 0),
        "cutoff_coverage_rate": round(sum(1 for x in values if x["line_count"] > 0) / total_cutoffs, 6) if total_cutoffs else None,
        "mean_lines_per_cutoff": mean([x["line_count"] for x in values]),
        "mean_cutoff_contact_rate_when_lines_present": mean(rates("forward_contact_rate")),
        "median_cutoff_contact_rate_when_lines_present": med(rates("forward_contact_rate")),
        "mean_cutoff_contact_rate_all_cutoffs": mean(all_contact_rates),
        "cutoff_contact_yield_rate": round(contact_cutoffs / total_cutoffs, 6) if total_cutoffs else None,
        "mean_cutoff_close_through_rate_when_lines_present": mean(rates("forward_close_through_rate")),
        "mean_cutoff_close_through_rate_all_cutoffs": mean(all_break_rates),
        "cutoff_close_through_yield_rate": round(break_cutoffs / total_cutoffs, 6) if total_cutoffs else None,
        "mean_cutoff_pre_touch_break_rate": mean(rates("close_through_before_first_touch_rate")),
        "median_cutoff_mfe_5b_atr": med(rates("median_first_touch_mfe_5b_atr")),
        "median_cutoff_mae_5b_atr": med(rates("median_first_touch_mae_5b_atr")),
    }


def paired_cutoff_contact_comparison(samples, method_name):
    """Paired B2-H minus external contact rate on identical cutoffs; no-line is zero yield."""
    differences = []
    b2h_wins = external_wins = ties = 0
    excluded_method_failures = 0
    for sample in samples:
        base_record = sample.get("b2h", {})
        external_record = sample.get("trendln", {}).get(method_name, {})
        if "metrics" not in base_record or "metrics" not in external_record:
            excluded_method_failures += 1
            continue
        base = _cutoff_contact_rate(base_record["metrics"])
        external = _cutoff_contact_rate(external_record["metrics"])
        delta = base - external
        differences.append(delta)
        if delta > 1e-12:
            b2h_wins += 1
        elif delta < -1e-12:
            external_wins += 1
        else:
            ties += 1
    return {
        "paired_cutoffs": len(differences),
        "excluded_method_failures": excluded_method_failures,
        "mean_b2h_minus_external_contact_rate": round(float(statistics.mean(differences)), 6) if differences else None,
        "median_b2h_minus_external_contact_rate": round(float(statistics.median(differences)), 6) if differences else None,
        "b2h_higher_contact_cutoffs": b2h_wins,
        "external_higher_contact_cutoffs": external_wins,
        "ties": ties,
    }


def run_method(sample, method_name, constant_name):
    candles, future = sample["candles"], sample["future"]
    atr = atr_value(candles)
    if atr <= 0:
        raise ValueError("ATR unavailable")
    lows = np.asarray([c["low"] for c in candles], dtype=float)
    highs = np.asarray([c["high"] for c in candles], dtype=float)
    method = getattr(trendln, constant_name)
    np.random.seed(0)
    # trendln 0.1.18's image-based make_image() adds only 0.01 price units
    # before integer conversion. A scale of 0.0099 makes that padding exceed
    # one pixel and leaves a safety margin at both capped and uncapped heights.
    # Retain ATR scaling for the point-based Hough variant.
    hough_scale = 0.0099 if method_name == "HOUGHLINES" else max(0.01, atr * 0.10)
    mins, maxs = trendln.calc_support_resistance(
        (lows, highs),
        extmethod=trendln.METHOD_NUMDIFF,
        method=method,
        window=125,
        errpct=0.005,
        hough_scale=hough_scale,
        hough_prob_iter=10,
        sortError=False,
        accuracy=2,
        include_edge=False,
    )
    raw_lines = normalize_trend_lines(mins, "RISING_SUPPORT")
    raw_lines += normalize_trend_lines(maxs, "FALLING_RESISTANCE")
    lines, rejected = filter_active_lines(raw_lines, candles)
    evaluated = [evaluate_line(line, candles, future, atr) for line in lines]
    return {
        "method": method_name,
        "raw_candidate_line_count": len(raw_lines),
        "excluded_non_active_reason_counts": rejected,
        "candidate_lines": lines,
        "evaluations": evaluated,
        "metrics": aggregate(evaluated),
    }


def run_b2h(sample):
    candles, future = sample["candles"], sample["future"]
    atr = atr_value(candles)
    all_lines = sample["b2h"]
    active_states = {"ACTIVE", "THIRD_TOUCH_CONFIRMED"}
    eligible = [line for line in all_lines if line.get("state") in active_states]
    excluded = {}
    for line in all_lines:
        state = line.get("state", "MISSING")
        if state not in active_states:
            excluded[state] = excluded.get(state, 0) + 1
    evaluated = [evaluate_line(line, candles, future, atr) for line in eligible]
    return {
        "method": "B2H",
        "selected_line_count_all_states": len(all_lines),
        "excluded_non_active_state_counts": excluded,
        "candidate_lines": eligible,
        "evaluations": evaluated,
        "metrics": aggregate(evaluated),
    }


def main():
    request = json.load(sys.stdin)
    output = {
        "metadata": {
            "trendln_version": version("trendln"),
            "numpy_version": np.__version__,
            "evaluation": "Forward-only 20-candle evaluation after each frozen cutoff; touch and close-through thresholds are shared across methods and ATR-normalized.",
            "touch_rule": f"Range intersects projected line +/- {TOUCH_ATR} x cutoff ATR; independent episodes separated by at least {MIN_EPISODE_GAP} bars.",
            "break_rule": f"Close crosses projected line by {BREAK_ATR} x cutoff ATR.",
            "reaction_rule": "After first forward touch, measure 5-bar favorable/adverse excursion in ATR; descriptive, not PnL.",
            "b2h_state_filter": "Primary B2-H metrics include only ACTIVE and THIRD_TOUCH_CONFIRMED lines at cutoff. BROKEN, BROKEN_AGAIN, EXPIRED, RECLAIMED and missing-state lines are excluded and counted separately; RECLAIMED is not treated as a clean active candidate.",
            "selection_rule": f"B2-H selected lines as returned (cap {MAX_LINES_PER_SIDE}/side); trendln top returned positive-slope minima and negative-slope maxima (cap {MAX_LINES_PER_SIDE}/side).",
            "cutoff_aggregation": "All-cutoff contact yield treats a cutoff with zero admitted lines as zero; contact rate conditional on line production is reported separately. Paired comparisons retain zero-line cutoffs and exclude only method failures.",
            "trendln_extrema": "METHOD_NUMDIFF, accuracy=2, include_edge=False; no forming or post-cutoff candles passed.",
            "trendln_candidate_admission": "External candidates are filtered before the 4-per-side cap: both endpoint extrema must contact the fitted line within 0.35 ATR; reject close-through between anchors or after right-anchor availability; require at least one independent inter-anchor touch; enforce anchor separation 5-160 bars, age under 200 bars, and slope <=0.10 ATR/bar at the right anchor. Post-anchor lifecycle starts at right_anchor+2 to match B2-A right_strength=2.",
            "trendln_hough_scale": "HOUGHPOINTS=max(0.01, 0.10 x cutoff ATR); HOUGHLINES=0.0099 price units, below trendln's 0.01 padding to preserve a full-pixel raster safety margin.",
            "limitations": [
                "B1 admission in the existing replay helper is synthetic VALID, not execution of live B1.",
                "Trendln is recalculated independently on each 260-candle cutoff window; its output is not wired into the application.",
                "Twenty-bar forward windows may overlap; line observations are not statistically independent.",
                "No fees, funding, slippage, fills, leverage, position sizing, stop/target execution or PnL.",
                "The benchmark tests trendline geometry and forward reactions only; it does not establish a trading edge."
            ],
        },
        "series": [],
        "methods": {},
        "method_failures": {name: 0 for name, _ in METHODS},
    }
    method_records = {"B2H": []}
    for method_name, _ in METHODS:
        method_records[method_name] = []
    for series in request["series"]:
        series_result = {
            "symbol": series["symbol"], "timeframe": series["timeframe"],
            "samples": [], "method_summary": {},
        }
        local = {"B2H": []}
        for method_name, _ in METHODS:
            local[method_name] = []
        for sample in series["samples"]:
            sample_result = {
                "cutoff_ms": sample["cutoff_ms"],
                "window_start_ms": sample["window_start_ms"],
                "window_end_ms": sample["window_end_ms"],
                "b2h": run_b2h(sample),
                "trendln": {},
            }
            local["B2H"].extend(sample_result["b2h"]["evaluations"])
            for method_name, constant_name in METHODS:
                try:
                    result = run_method(sample, method_name, constant_name)
                    sample_result["trendln"][method_name] = result
                    local[method_name].extend(result["evaluations"])
                except Exception as exc:
                    output["method_failures"][method_name] += 1
                    sample_result["trendln"][method_name] = {
                        "error": f"{type(exc).__name__}: {exc}"
                    }
            series_result["samples"].append(sample_result)
        for method_name, records in local.items():
            series_result["method_summary"][method_name] = aggregate(records)
            method_records[method_name].extend(records)
        series_result["cutoff_macro_summary"] = {
            name: cutoff_macro_metrics(series_result["samples"], name)
            for name in ["B2H"] + [method for method, _ in METHODS]
        }
        series_result["paired_cutoff_contact_comparison"] = {
            method: paired_cutoff_contact_comparison(series_result["samples"], method)
            for method, _ in METHODS
        }
        output["series"].append(series_result)
    for method_name, records in method_records.items():
        output["methods"][method_name] = aggregate(records)
    all_samples = [sample for series in output["series"] for sample in series["samples"]]
    output["cutoff_macro_summary"] = {
        name: cutoff_macro_metrics(all_samples, name)
        for name in ["B2H"] + [method for method, _ in METHODS]
    }
    output["paired_cutoff_contact_comparison"] = {
        method: paired_cutoff_contact_comparison(all_samples, method)
        for method, _ in METHODS
    }
    output["summary"] = {
        "series_count": len(output["series"]),
        "cutoff_count": sum(len(s["samples"]) for s in output["series"]),
        "total_line_observations": {name: metrics["line_count"] for name, metrics in output["methods"].items()},
        "forward_contact_rate": {name: metrics["forward_contact_rate"] for name, metrics in output["methods"].items()},
        "forward_close_through_rate": {name: metrics["forward_close_through_rate"] for name, metrics in output["methods"].items()},
        "close_through_before_first_touch_rate": {name: metrics["close_through_before_first_touch_rate"] for name, metrics in output["methods"].items()},
        "median_touch_episodes_among_touched": {name: metrics["median_touch_episodes_among_touched"] for name, metrics in output["methods"].items()},
        "median_first_touch_mfe_5b_atr": {name: metrics["median_first_touch_mfe_5b_atr"] for name, metrics in output["methods"].items()},
        "median_first_touch_mae_5b_atr": {name: metrics["median_first_touch_mae_5b_atr"] for name, metrics in output["methods"].items()},
    }
    print(json.dumps(output, separators=(",", ":"), allow_nan=False))


if __name__ == "__main__":
    main()
