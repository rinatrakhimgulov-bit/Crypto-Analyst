# Architecture decision — 2026-12-05: independent B7 / B8
Status: accepted by project owner in conversation; implementation and final spot validation pending.

## B7 — SPOT
Keep the existing B7 core frozen at 3d2e55d642edeae4886e775fabbe9b1504f53884. No algorithm modification for B8. Preserve independent structure analysis, direction and target outputs. Spot research: LONG only, unleveraged purchase, allocate 5% of bank per entry (initial example $50 of $1000), use original B7 TP as sell limit, release capital on execution, sell remaining position at market after 72h if target not reached. No price SL; no assumption that timeout loss is capped at 2.5%. Manual decisions; no automatic order placement by app. Test actual spot quotes, fees, execution, portfolio capital availability, broader asset set, and independent periods before deployment.

Reported preliminary futures-price proxy study: 872 LONG hypotheses, 618 targets touched within 72h (70.87%); 793 portfolio trades, 563 TP, 230 time exits; +3.27% with hypothetical fixed net 2.5% timeout loss, +2.16% with historical market exits across sampled periods, not per three days. These are exploratory conversation results, not verified spot profitability or guarantees. Fixed 2.5% timeout loss is hypothetical. Preserve prior reports and rejected experiments.

## B8 — FUTURES
Independent core, not a child of B7. No B7 signal, direction, TP, SL, active hypothesis or runtime decision inputs. Own candle-sequence interpretation, hypotheses, state and LONG/SHORT/WAIT, entry, TP, SL, invalidation, and calibration. Transfer engineering principles from B7 (hypothesis competition, event sequence memory, lifecycle, confirmation/cancellation, WAIT, causal replay), not predictions. Shared market-data and application infrastructure permissible; decision logic and validation separate. Target research benchmark: 50–60% winning trades at RR 1:2, positive expectation after costs on independent data, not a proven performance claim. Old B8 parent-bound experiments remain archival research, not a dependency of new B8.

## Boundaries
Common data, chart, interface, risk calculator, journal, notifications; logically separate records and engine outputs. Manual trading only. No merger or changes to main application or frozen B7 authorized by this decision. Next: finish spot validation and design standalone B8 research, independently.
