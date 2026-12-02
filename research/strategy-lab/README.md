# Strategy Lab — независимая лаборатория

Базовый commit 68b0c63137ba7029cff74b18b965e84b0d57b8da этапа F. Рабочая сборка и main не изменяются. 13 независимых направлений, 7 исходных OHLCV-реализаций, 2 ссылки на текущие исследования F, 4 спецификации для новых данных. Это отобранные кандидаты, не лучшие по доказанной доходности. Правила v1 являются нашими прозрачными адаптациями, а не копиями чужих торговых систем. Не переносить результаты источников на криптофьючерсы.

- [S01 Donchian breakout](strategies/S01-donchian-breakout/README.md) — IMPLEMENTED_UNVALIDATED
- [S02 EMA 20/50 crossover](strategies/S02-ema-cross/README.md) — IMPLEMENTED_UNVALIDATED
- [S03 Time-series momentum](strategies/S03-time-series-momentum/README.md) — IMPLEMENTED_UNVALIDATED
- [S04 Bollinger mean reversion](strategies/S04-bollinger-reentry/README.md) — IMPLEMENTED_UNVALIDATED
- [S05 Bollinger squeeze breakout](strategies/S05-volatility-squeeze/README.md) — IMPLEMENTED_UNVALIDATED
- [S06 Rolling VWAP reversion](strategies/S06-rolling-vwap-reversion/README.md) — IMPLEMENTED_UNVALIDATED
- [S07 RSI 14 reversal](strategies/S07-rsi-reversal/README.md) — IMPLEMENTED_UNVALIDATED
- [S08 Реакция от стареющей зоны](strategies/S08-aging-zone-reaction/README.md) — F_RESEARCH_REFERENCE
- [S09 BOS + confirmed retest](strategies/S09-bos-retest/README.md) — F_RESEARCH_REFERENCE
- [S10 Cross-sectional momentum](strategies/S10-cross-sectional-momentum/README.md) — DATA_OR_SIMULATOR_REQUIRED
- [S11 Pairs trading / relative value](strategies/S11-pairs-trading/README.md) — DATA_OR_SIMULATOR_REQUIRED
- [S12 Funding / basis carry](strategies/S12-funding-basis-carry/README.md) — DATA_OR_SIMULATOR_REQUIRED
- [S13 Order flow imbalance](strategies/S13-order-flow-imbalance/README.md) — DATA_OR_SIMULATOR_REQUIRED

## Структура каждой папки
README.md — идея и источник; protocol.json — замороженная конфигурация; RESEARCH.md — хронология гипотез и результатов; results/README.md — правила хранения отчётов. Для семи кандидатов signal.cjs — чистый сигнал (-1/0/+1) на 400 закрытых свечах. Для F-сценариев указаны исходники и отчёты, не дублировать движки. Для остальных спецификация и блокеры.

## Общий эксперимент v1
25 фьючерсов Binance из F, архив 2024–2025, оценка 2025, 4H, прогрев 400, entry первый полный 1H open строго после close+500ms, ATR14 SMA, 1 ATR SL / 2 ATR TP, 48 свечей 4H, same-hour SL first, 0/16/32bps round trip; без funding. Фиксированный горизонт блокирует повторные сигналы по стратегии/монете даже после раннего выхода, для сопоставимости с F. Отдельно оценить оригинальные выходы трендовых стратегий (канал, trailing, rebalance); этот эксперимент сравнивает только сигналы с одинаковым выходом. Не портфельный PnL. Без подгонки; 2025 уже изучался, не holdout. Затем фиксированное правило и новый период/OKX, модель funding и независимая проверка.

Исторический запуск: workflow Strategy Lab baseline. Прогон пишет отдельные файлы по стратегии, все исходные сигналы запечатываются до оценки. Подтверждение результатов требует проверки CI и дальнейших испытаний.
