# Журнал исследований S05

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=627, TP=215, SL=412, timeout=0. Mean R at 0/16/32bps: 0.028708 / -0.057098 / -0.142904. Without top 3 by mean net R: n=556, net16=-0.106134. Quarterly net16: Q1=0.384403, Q2=-0.151579, Q3=-0.147790, Q4=-0.328898.
Decision: PARKED — no tuning or production admission; retain baseline for later original-exit comparisons.
