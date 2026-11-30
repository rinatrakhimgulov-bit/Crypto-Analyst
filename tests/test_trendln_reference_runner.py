import unittest

import numpy as np
import trendln

from tools.trendln_reference_runner import evaluate_line, filter_active_lines


def candles(count=220):
    return [
        {"open": 100.0 + i * 0.02, "high": 101.0 + i * 0.02,
         "low": 99.0 + i * 0.02, "close": 100.0 + i * 0.02}
        for i in range(count)
    ]


def line(anchor_indices, slope=0.01, intercept=90.0, kind="RISING_SUPPORT"):
    return {
        "type": kind,
        "slope": slope,
        "intercept": intercept,
        "anchor_indices": anchor_indices,
    }


class TrendlnAdmissionTests(unittest.TestCase):
    def test_filters_match_b2h_geometry_limits_and_caps_after_admission(self):
        rows = candles()
        candidates = [line([40 + i, 50 + i], intercept=99.5) for i in range(5)]
        candidates += [
            line([40, 50], intercept=110.0),       # prior close-through
            line([1, 170], intercept=99.5),        # anchor separation > 160
            line([40, 50], slope=0.5, intercept=90.0),  # slope > 0.10 ATR/bar
            line([40, 50], intercept=80.0),       # fitted line misses endpoint extrema
        ]

        selected, rejected = filter_active_lines(candidates, rows)

        self.assertEqual(len(selected), 4)
        self.assertEqual(rejected.get("PRIOR_CLOSE_THROUGH"), 1)
        self.assertEqual(rejected.get("ANCHOR_SEPARATION_TOO_LARGE"), 1)
        self.assertEqual(rejected.get("SLOPE_TOO_STEEP"), 1)
        self.assertEqual(rejected.get("ANCHOR_CONTACTS_INSUFFICIENT"), 1)

    def test_lifecycle_checks_first_candle_after_pivot_becomes_available(self):
        rows = candles()
        # With right_strength=2, index 52 is the first candle at which the
        # pivot from index 50 is available. A close-through here must invalidate.
        rows[52]["close"] = 99.0
        selected, rejected = filter_active_lines(
            [line([40, 50], intercept=99.5)], rows
        )

        self.assertEqual(len(selected), 0)
        self.assertEqual(rejected.get("PRIOR_CLOSE_THROUGH"), 1)

    def test_requires_an_independent_inter_anchor_contact(self):
        rows = candles()
        for i in range(41, 50):
            rows[i]["open"] += 8.0
            rows[i]["high"] += 8.0
            rows[i]["low"] += 8.0
            rows[i]["close"] += 8.0
        candidate = line([40, 50], slope=0.02, intercept=99.0)

        selected, rejected = filter_active_lines([candidate], rows)

        self.assertEqual(len(selected), 0)
        self.assertEqual(rejected.get("INTER_ANCHOR_TOUCHES_INSUFFICIENT"), 1)

    def test_lifecycle_starts_after_two_candle_pivot_confirmation(self):
        rows = candles()
        # The close-through occurs before the right pivot is available.
        rows[51]["close"] = 99.0
        selected, rejected = filter_active_lines(
            [line([40, 50], intercept=99.5)], rows
        )

        self.assertEqual(len(selected), 1)
        self.assertNotIn("PRIOR_CLOSE_THROUGH", rejected)

    def test_houghlines_safe_pixel_scale_avoids_image_boundary_index_error(self):
        x = np.arange(260, dtype=float)
        # Large price span forces trendln's Hough raster to hit its 1146-row cap.
        mid = 10000.0 + 0.2 * x + 2000.0 * np.sin(x / 5.0)
        lows = mid - 80.0
        highs = mid + 80.0

        result = trendln.calc_support_resistance(
            (lows, highs),
            extmethod=trendln.METHOD_NUMDIFF,
            method=trendln.METHOD_HOUGHLINES,
            window=125,
            errpct=0.005,
            hough_scale=0.0099,
            accuracy=2,
            include_edge=False,
        )

        self.assertEqual(len(result), 2)

    def test_forward_break_before_touch_invalidates_later_contacts(self):
        rows = candles(30)
        future = [
            {"open": 100.0, "high": 100.2, "low": 99.5, "close": 99.6},
            {"open": 100.0, "high": 100.2, "low": 99.8, "close": 100.0},
            {"open": 100.0, "high": 100.2, "low": 99.8, "close": 100.0},
        ]
        result = evaluate_line(
            line([10, 20], slope=0.0, intercept=100.0), rows, future, atr=1.0
        )

        self.assertTrue(result["close_through_20b"])
        self.assertTrue(result["close_through_before_first_touch"])
        self.assertFalse(result["touched"])
        self.assertEqual(result["touch_episodes_20b"], 0)

    def test_forward_contacts_after_break_are_not_counted(self):
        rows = candles(30)
        future = [
            {"open": 100.0, "high": 100.2, "low": 99.8, "close": 100.0},
            {"open": 100.0, "high": 100.2, "low": 99.5, "close": 99.6},
            {"open": 100.0, "high": 100.2, "low": 99.8, "close": 100.0},
            {"open": 100.0, "high": 100.2, "low": 99.8, "close": 100.0},
        ]
        result = evaluate_line(
            line([10, 20], slope=0.0, intercept=100.0), rows, future, atr=1.0
        )

        self.assertTrue(result["touched"])
        self.assertTrue(result["close_through_20b"])
        self.assertFalse(result["close_through_before_first_touch"])
        self.assertEqual(result["touch_episodes_20b"], 1)

    def test_post_touch_excursions_are_never_negative(self):
        rows = candles(30)
        future = [{
            "open": 99.4, "high": 99.7, "low": 99.2, "close": 99.5
        }]
        result = evaluate_line(line([10, 20], slope=0.0, intercept=100.0),
                               rows, future, atr=2.0)

        self.assertTrue(result["touched"])
        self.assertEqual(result["first_touch_mfe_5b_atr"], 0.0)
        self.assertGreaterEqual(result["first_touch_mae_5b_atr"], 0.0)


if __name__ == "__main__":
    unittest.main()
