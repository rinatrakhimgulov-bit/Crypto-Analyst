# Журнал исследований S02

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=529, TP=204, SL=324, timeout=1. Mean R at 0/16/32bps: 0.160285 / 0.079460 / -0.001365. Without top 3 by mean net R: n=467, net16=0.001852. Quarterly net16: Q1=0.071133, Q2=-0.091072, Q3=0.353908, Q4=-0.004806.
Decision: PARKED — no tuning or production admission; retain baseline for later original-exit comparisons.
