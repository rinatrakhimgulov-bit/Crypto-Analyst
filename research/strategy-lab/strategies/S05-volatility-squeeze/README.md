# S05 — Bollinger squeeze breakout

Класс: volatility. Статус: IMPLEMENTED_UNVALIDATED.

## Правила / гипотеза
Предыдущая ширина полос SMA20±2σ не выше 20-го процентиля 120 предшествующих ширин; текущая свеча закрывается вне текущих полос при расширении ширины. Порог зафиксирован до теста.

## Источник
https://chartschool.stockcharts.com/table-of-contents/trading-strategies-and-models/trading-strategies/bollinger-band-squeeze

Правила и параметры — наша исследовательская адаптация, не утверждение о доходности автора источника. Общий тест 1:2 не воспроизводит оригинальную стратегию выхода.
