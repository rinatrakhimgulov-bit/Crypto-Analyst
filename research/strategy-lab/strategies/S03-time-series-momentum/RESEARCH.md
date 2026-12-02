# Журнал исследований S03

2026-12-02: Зафиксирован baseline v1 до первого запуска. Результатов пока нет.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — completed baseline
Run [46897011505](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46897011505), commit 2cdcb403fdefbd2e7fbe21a09fc37e1f1807a2e2; 25 Binance USD-M instruments, 2025 exploratory; fixed barriers, no funding, no portfolio PnL. n=739, TP=312, SL=426, timeout=1. Mean R at 0/16/32bps: 0.270327 / 0.192618 / 0.114909. Without top 3 by mean net R: n=654, net16=0.135330. Quarterly net16: Q1=0.520235, Q2=0.084807, Q3=0.033327, Q4=0.118766.
Decision: PRIORITY_CANDIDATE — freeze unchanged rule for subsequent independent-period test.
