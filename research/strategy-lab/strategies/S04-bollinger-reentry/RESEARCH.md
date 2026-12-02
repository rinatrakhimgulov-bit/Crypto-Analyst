# Журнал исследований S04

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=885, TP=300, SL=581, timeout=4. Mean R at 0/16/32bps: 0.023010 / -0.051203 / -0.125417. Without top 3 by mean net R: n=777, net16=-0.098942. Quarterly net16: Q1=0.169947, Q2=-0.095088, Q3=-0.408883, Q4=0.133037.
Decision: PARKED — no tuning or production admission; retain baseline for later original-exit comparisons.
