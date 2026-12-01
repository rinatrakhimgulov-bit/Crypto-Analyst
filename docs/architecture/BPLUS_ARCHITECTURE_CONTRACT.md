# B+1 — Crypto Analyst 2.0: архитектурный контракт
Дата: 2026-12-01. Статус: архитектурный контракт; B+2 уже выделил отдельные factory boundaries, полная миграция legacy/global runtime еще не завершена.
Рабочая ветка: `architecture/crypto-analyst-v2`. Основа: `536d0ab93a2fbd33b487104e4ffd35e02ebc0f5c`.
Эталон: [Stage B backup](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/tree/backup/stage-b-baseline-2026-12-01), [PR 111](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/111). Дальнейшие исследования: [#117](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/issues/117).
Сохраняются принципы docs/ARCHITECTURE_DECISIONS_V1_2026-11-27.md; этот документ обновляет план архитектурной миграции, но не заменяет проверенные расчетные контракты.

## Проверенная исходная точка
По полному Git tree: HTML 1 069 422 байта, 47 файлов src (34 analysis, 2 data, 3 journal, 8 research), 77 файлов tests/*.cjs и 40 workflow-файлов. Это количество файлов, не количество независимых модулей или успешно пройденных тестов. Подробный manifest содержит Git blob SHA и размеры. Существующие тесты source/inline parity и browser integration подтверждают необходимость синхронизации дублированного кода; перед миграцией требуется полная инвентаризация inline-блоков, порядка инициализации, DOM, глобальных переменных, таймеров, хранилищ и внешних зависимостей. Данный документ не объявляет этот аудит завершенным.

## Решение: модульный монолит, а не микросервисы
Одна браузерная сборка и единый процесс приложения; явные интерфейсы между компонентами. Начальный вариант — существующий JS с минимальными адаптерами; ES modules для нового кода после проверки совместимости, сборщик с фиксированными версиями зависимостей выбирается после минимального прототипа. Не менять формулы и политики B, не переходить одновременно на TypeScript или большой UI-фреймворк без обоснования. Отдельная браузерная preview B+ после прохождения ворот; Stage B preview и backup не перезаписывать. При необходимости генерировать standalone HTML автоматически, не поддерживать вручную вторую копию источников.

## Границы и зависимости
| Компонент | Ответственность / входы и выходы | Запрещено |
|---|---|---|
| data | OKX REST/WS, идентификатор площадки, инструмент, TF, происхождение, timestamps, quality admission, canonical snapshot; display-only live tick | менять закрытые данные тиками, выбирать торговое направление |
| analysis | неизмененные движки src/analysis, B1 quality gates и структурный контекст из принятого snapshot; детерминированные результаты | сеть, DOM, storage, чтение неявного текущего времени |
| vision | существующая координация B7, Shadow, Technical Vision, Entry Readiness и BasicAnalyticsEngine с сохранением фактических полномочий | выдавать исследовательские оценки за торговые сигналы; менять текущую логику |
| application | явный composition root; жизненный цикл, выбранные symbol/TF, cancellation/generation, orchestration, dispatch | дублировать формулы модулей, смешивать snapshots |
| chart/ui | presentation/view models, управление слоями, layout, drawing; подписка на состояние | самостоятельно вычислять торговый сценарий или мутировать результат |
| journal/storage | immutable observation, версия, id, дедупликация, capture policy, IndexedDB, облачные adapters, экспорт | удалять или переписывать исторические записи; выдумывать пропущенные наблюдения |
| research | offline replay/validation, изолированные эксперименты | влиять на production decision без контролируемого допуска |
| scanner | позже: явный universe ликвидных контрактов, scheduler, ограничения REST/WS, freshness/coverage | запускать неограниченные запросы на все монеты |
| risk | зарезервированный отдельный калькулятор; см. ниже | исполнять ордера или влиять на решение ядра без отдельной спецификации |

Направление зависимостей: UI -> application -> interfaces -> data/analysis/vision/journal; application передает входы, analysis и vision не импортируют UI или I/O. Composition root связывает реализации; storage/provider adapters заменяемы. Research импортирует только чистые расчеты. Циклические зависимости запрещены. Существующие UMD/global engines оборачивать постепенно, не переписывать их ради стиля.

## Контракты миграции
- Сохранять существующие schema/field names, типы, snapshot identity, UTC epoch ms, source/availability time, closed vs forming, B1 quality gates, setup_id, evidence/invalidation и decision authority.
- Новые envelopes версионировать и адаптировать на границе; не удалять старые поля журнала. Обязательные scope: venue, instrument, timeframe, cutoff, source provenance; версия ядра и конфигурация. Не превращать missing/blocked в VALID; cancellation запрещает применение результата старого инструмента.
- Сохранить UI live tick независимо от аналитического closed-candle snapshot; WS reconnect/freshness/REST fallback. Не менять IndexedDB names/keys, localStorage keys, Supabase rows/auth or Google Drive OAuth/backup without migration and rollback test. Новый preview на том же origin не должен неожиданно писать в реальные пользовательские записи: режим миграции и тестовый namespace сначала, затем явная совместимость.
- UI layout: график стартовый, landscape на телефоне, отдельные вкладки график/скринер/анализ/журнал/меню; desktop split view. Видимость quality/STALE и разделение аналитического контекста и готовности входа сохраняются. Макет не является окончательным дизайном.

## Ворота и порядок работ
1. B+1: inventory inline scripts, global bindings, adapters, storage keys, order, async lifecycle, source-of-truth map, dependency graph; выбрать минимальный сборочный прототип на основании измерений. Manifest является начальной инвентаризацией, не результатом parity test.
2. B+2: сначала воспроизводимая сборка существующего поведения, затем отделять компоненты по одному: существующие source modules, data, pure analytical orchestration, journal adapters, presentation. После каждого переноса тесты; избегать массовой переписки.
3. B+3: pinned toolchain/lockfile, build artifact with build ID, source manifest and exact-head CI. Stage B preview unaffected. Одно место редактирования каждой формулы.
4. B+4: новый UI после надежного ядра. Сначала функциональный layout, затем визуальный дизайн. Тесты ширины, landscape, touch, layers, data labels, journal.
5. B+5: ликвидный universe и скринер; критерии объема, доступности USDT swaps, истории, limits. Не вводить новые сигналы ради увеличения частоты.
6. B+6: сравнение B и B+ на одинаковых входах. Golden fixtures включают BTC/ETH 1H/4H/1D, trend/range, invalid/missing/future inputs, provider swap, WS faults, reload, old journal, export/import. Сравнить outputs включая pivots, zones, rays, events, B7, BasicAnalyticsEngine, vision, readiness и quality flags; допускается исключать только явно перечисленные недетерминированные transport timestamps, не meaningful timestamps или data mismatches. Не подгонять ожидаемые результаты под B+. Нагрузочный тест с ограниченным числом активов, измерения cold start/memory/size. Независимая iPhone/Safari проверка, rollback. Не считать тесты на fixture proof of profitable trading. Без нового широкого исторического BTC/ETH replay только ради рефакторинга.

## Будущий модуль Risk Calculator — зафиксирован по требованию владельца
Не реализовывать в B+1; отдельная вкладка/панель после стабилизации архитектуры и согласования. Ручной ввод: баланс, риск в процентах/USDT, side LONG/SHORT, entry, stop, take-profit (возможны несколько целей), leverage, fee model, estimated slippage/funding, contract size/step/min quantity, available margin. Выходы: допустимый риск, количество/номинал позиции, требуемая начальная маржа, gross/net R:R, предполагаемые потери/прибыль при заданных ценах, проверка ограничений и предупреждение о ликвидации с учетом конкретной биржевой формулы и maintenance margin tier. Формула для линейного USDT контракта без издержек: risk_budget = balance * risk_pct / 100; base_qty = risk_budget / abs(entry-stop); при реальных расходах denominator включает консервативную оценку adverse execution and costs per unit, quantity rounds down. Leverage влияет на margin, а не увеличивает допустимый риск. Никаких обещаний точной ликвидационной цены без сведений о режиме маржи, tier и правилах биржи. Валидация неверной стороны stop/target, zero distance, missing values, margin constraints and liquidation risk. Инструмент планирования, не автоисполнение. Отдельный risk contract и тесты перед внедрением.

## Ограничения
Историческая точность и прибыльность Stage B не сертифицированы. Сборка технически зафиксирована; forward observations остаются неполными при закрытом приложении. C, probabilistic models, pattern recognition and self-learning deferred (#117); только предусмотреть interfaces. Никаких LLM внутри расчетного ядра. Main, эталон и опубликованная сборка B остаются неизменными. Решения по tooling и UX предварительные до прототипа и проверки.


## Актуализация 2026-12-01
Фактический план модульной миграции и обязательные dependency rules зафиксированы в `docs/architecture/MODULAR_ARCHITECTURE_V1.md`. Машинно-проверяемый реестр всех исходников находится в `src/app/module-registry.json`; его валидатор вызывается перед модульной сборкой. Текущая реализация смешивает UMD/global engines, CommonJS factories, browser scripts и 32 legacy fragments. Vite отложен до появления чистого ESM entry point, чтобы не создавать конкурирующие production build pipelines. Stage B baseline, `main`, формулы, журнал и cloud persistence не меняются.


## M2 update — 2026-12-01
`src/app/runtime/live-data-lifecycle.cjs` now owns the extracted live ticker/kline reconciliation and polling lifecycle. Its legacy function body is checked for exact source parity before composition. This is an incremental boundary extraction only; no data policy or analytical formula changed.

M2 follow-up 2026-12-01: chart controls are extracted into `src/app/ui/chart-controls.cjs` with exact legacy-body parity and isolated interaction tests.

M2 follow-up 2026-12-01: market adapter selection and OKX snapshot normalization are extracted behind `src/app/runtime/market-adapter-selection.cjs`; the scanner build forces OKX through an injected search context, not a global override.
