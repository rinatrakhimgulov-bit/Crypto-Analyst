# Crypto Analyst

Личный аналитический инструмент для технического чтения крипторынка, исследования исторических данных и разработки проверяемых торговых сценариев. Автоматическое исполнение сделок не предусмотрено.

## Рабочие разделы интерфейса
- График — основной чистый экран.
- Структура — хаи/лои, уровни, структура и технические признаки.
- Сценарии — объяснимые аналитические кандидаты.
- Журнал — наблюдения, фактические сделки и результаты.
- Исторический режим появится после реализации причинно-корректного replay.

## Текущая спецификация
- `docs/TECHNICAL_ANALYSIS_VISION.md`
- `docs/specs/TA2_TABBED_WORKSPACE_UI_SPEC_2026-11-29.md`
- `docs/ROADMAP.md`


## Workspace redesign (TA-2)

The current UI redesign candidate is tracked in [PR #84](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/84). It separates the app into Chart, Structure, Scenarios and Journal tabs, with a clean full-width chart as the default screen. See `docs/specs/TA2_TABBED_WORKSPACE_UI_SPEC_2026-11-29.md`. This is a draft candidate pending exact-head browser CI and iPhone Safari visual acceptance; it is not merged into main.
