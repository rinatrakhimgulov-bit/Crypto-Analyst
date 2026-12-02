# Журнал исследований S06

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=860, TP=283, SL=572, timeout=5. Mean R at 0/16/32bps: -0.002412 / -0.073099 / -0.143786. Without top 3 by mean net R: n=754, net16=-0.121596. Quarterly net16: Q1=0.078812, Q2=0.071586, Q3=-0.274880, Q4=-0.177665.
Decision: PARKED — no tuning or production admission; retain baseline for later original-exit comparisons.
