# Журнал исследований S07

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=636, TP=225, SL=403, timeout=8. Mean R at 0/16/32bps: 0.079549 / 0.012850 / -0.053849. Without top 3 by mean net R: n=557, net16=-0.064965. Quarterly net16: Q1=0.116692, Q2=0.159506, Q3=-0.249012, Q4=0.024752.
Decision: PARKED — no tuning or production admission; retain baseline for later original-exit comparisons.
