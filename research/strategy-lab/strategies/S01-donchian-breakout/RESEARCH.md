# Журнал исследований S01

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=892, TP=341, SL=551, timeout=0. Mean R at 0/16/32bps: 0.146861 / 0.069121 / -0.008619. Without top 3 by mean net R: n=784, net16=0.021973. Quarterly net16: Q1=0.211810, Q2=0.005429, Q3=0.102750, Q4=-0.040866.
Decision: PARKED — no tuning or production admission; retain baseline for later original-exit comparisons.
