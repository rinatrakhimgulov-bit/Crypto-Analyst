
# Crypto Analyst — Project State

**Дата актуализации:** 2026-12-03  
**Основная ветка:** `main`  
**Текущий этап:** F — историческая проверка 5M (B+ принят ранее, PR #122).  
**Единственная активная рабочая ветка этапа F:** `feature/risk-planner-2026-12-03`. Main и стабильный пользовательский релиз не изменены.

**Точка продолжения:** V22, исходный коммит `e0daa1065f75d78c81b986c50f963f4478d6d8d5`, исторический тест 47105874672 завершён успешно технически, но средний результат отрицательный. V23 — фиксированное повторение на новых для V22 периодах BTC/ETH без изменения правил. Источники: `tools/f_full_core_context_replay.mjs`, `tools/f_five_minute_comparison.mjs`, `tools/f_five_minute_archive.py`. Результаты и протокол: [F_OUTCOME_REVIEW_2026-12-03.md](F_OUTCOME_REVIEW_2026-12-03.md). Архив Bybit; в приложении OKX. Не переносить результаты автоматически на OKX или альткоины. Ни новых веток, ни новых каталогов без необходимости. Следующее действие: проверить CI V23, затем оценить парные результаты.

## 0. Текущий статус модульной архитектуры (2026-12-02)

- Modular monolith, один исходный граф и composition root `src/app/browser-entry.mjs`, автоматическая сборка `npm run build` через esbuild, закреплённый lockfile. HTML — артефакт, не источник редактирования.
- 118 записей реестра: 59 ESM, 28 isolated factories, 12 CommonJS, 14 build-only, 5 assets; активных global-compat/legacy нет. Замороженные файлы и старые сборщики остаются для регрессии и отката.
- M1–M3: физическое выделение и контроль слоёв реализованы; M4: единый исходный граф и три профиля сборки реализованы; M5: платформенные оболочки отложены до финального этапа; M6: приёмка B+ в процессе.
- Head `92b1510`: 17/18 workflows успешно, включая [архитектуру, Chromium и WebKit](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46812479272) и [живой OKX](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46812479283). Отдельная реальная проверка Bybit не прошла; OKX основной рабочий путь.
- Head `698153d`: проверка артефактов schema 2, модульные тесты и WebKit прошли на [run 46830151995](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46830151995); полный Chromium и live OKX ещё выполнялись при проверке.
- Новый CI gate: браузеры тестируют один и тот же артефакт verify; отдельная выдача browser-verified phone возможна только после успешных verify, Chromium и WebKit. Live OKX — отдельный обязательный для приёмки результат; физический iPhone требует ручной проверки владельцем. Новый gate пока не подтверждён запуском.
- Следующий этап F: независимая комплексная валидация аналитики, не автоматический переход по результатам архитектурных тестов. Торговая политика, журнал, формулы, стабильный релиз и main не изменены.

---

## 1. Назначение проекта

Crypto Analyst — аналитическая система для исследования криптовалютного рынка, выявления закономерностей и подготовки торговых сценариев.

Основная задача приложения:

- Автоматически собирать рыночные данные.
- Анализировать структуру рынка.
- Определять рыночные режимы.
- Выявлять и исследовать повторяющиеся рыночные закономерности.
- Проверять торговые гипотезы на исторических данных.
- Формировать сценарии LONG / SHORT / WAIT.
- Рассчитывать торговые риски и потенциальные параметры сделки.
- Объяснять пользователю основания аналитических выводов.

**Принципиальное ограничение:** окончательное решение о совершении сделки остаётся за пользователем. Приложение не является автотрейдером.

## 2. Продуктовые принципы

1. Приоритет — достоверность данных и проверяемость аналитики.
2. Не выдавать предположения за подтверждённые закономерности.
3. Не создавать стратегии без предварительного исследования исторических данных.
4. Учитывать комиссии, проскальзывание и другие торговые издержки.
5. Не использовать будущие данные при формировании исторических сигналов.
6. Разделять сбор данных, аналитическое ядро и интерфейс.
7. Сначала BTC и ETH, затем расширение списка активов.
8. Сохранять возможность замены поставщиков данных.
9. Не усложнять архитектуру без практической необходимости.
10. Завершать каждый технический этап интеграцией, тестированием и документированием.

## 3. Рабочий процесс разработки

### Роли

**Пользователь:**
- Владелец продукта.
- Определяет приоритеты.
- Утверждает существенные изменения.
- Принимает окончательные продуктовые решения.

**ChatGPT:**
- Технический куратор проекта.
- Разрабатывает архитектурные решения.
- Выбирает подходящего ИИ-исполнителя.
- Составляет предварительные вопросительные промпты.
- Проверяет результаты исполнения.
- Проводит независимый технический аудит.
- Координирует интеграцию изменений в GitHub.
- Ведёт проектную документацию.

**Внешние ИИ-исполнители:**
- Claude — основной исполнитель крупных изменений.
- Gemini — анализ и вспомогательная разработка.
- Grok — технические задачи и независимый аудит.
- DeepSeek — архитектура, алгоритмы и математические задачи.

### Обязательный порядок выполнения задач

1. Определить задачу и её практическую ценность.
2. Оценить сложность, риски, зависимости и реализуемость.
3. Выбрать подходящего исполнителя.
4. Отправить ему предварительный вопросительный промпт.
5. Оценить ответ и подтвердить возможность выполнения.
6. Передать актуальный исходник.
7. Получить результат исполнения.
8. Провести независимую проверку.
9. Выполнить интеграцию в GitHub.
10. Проверить итоговую сборку и зафиксировать результаты.

### Правила безопасности разработки

- Один ИИ-исполнитель одновременно изменяет конкретный исходник.
- Не допускать несогласованных изменений основной ветки `main`.
- По возможности использовать отдельные ветки и Pull Request.
- Не создавать параллельные версии основного HTML без необходимости.
- Перед существенными изменениями сохранять исходное состояние.
- Не интегрировать код без проверки.
- Не расширять задачу самостоятельно без согласования.
- Фиксировать полный SHA-256 проверенных файлов.

## 4. Текущая версия исходника

Основной файл:

`CryptoAnalyst_StageA_S6_updated.html`

Репозиторий:

`https://github.com/rinatrakhimgulov-bit/Crypto-Analyst`

Ветка: `main`

Последняя проверенная версия:

- Git Blob SHA: `02cbfb60d1a562e7b73e2734d1ab49b4cf91e2bf`
- SHA-256: `8783eae2466b2452adda2c23f167a5a6a352f17a42a9605318feac5499519d17`
- Размер при финальной сверке: 205755 bytes.
- Файл повторно прочитан через GitHub-интеграцию 26.11.2026.
- Полученный Git Blob SHA совпал с зафиксированным.

## 5. Stage A / S6 — текущее техническое состояние

### Что было сделано

Stage A создал базовую рабочую версию приложения.

S6 исправил обработку неоднозначных WebSocket pong и heartbeat timeout.

Основные изменения S6:

- Уточнена логика `_handlePong()`.
- Добавлена временная отметка `lastNoEchoPongAt`.
- Добавлен счётчик `unattributedTimeouts`.
- Уточнена логика `_onPongTimeout()`.
- Используется `_pruneTimedOutPings()` для штатной очистки устаревших записей.
- Pong без `req_id` больше не считается подтверждением конкретного ping.
- Поздний pong без `req_id` не удаляет запись из `timedOutPings`.
- Точное совпадение `req_id` позволяет сопоставить соответствующий поздний ответ.

### Логика heartbeat

- Точный `req_id` подтверждает конкретный ping.
- Pong без `req_id` свидетельствует об активности канала, но не подтверждает конкретный ping.
- Ambiguous pong не отменяет активный таймер и ожидание.
- При timeout проверяется наличие no-echo pong в соответствующем временном интервале.
- Unattributed timeout не увеличивает статистику настоящих пропусков heartbeat.
- Обычный timeout без признаков неоднозначности обрабатывается штатно.

### Что не следует считать реализованным

На основании имеющейся информации пока нельзя утверждать, что приложение содержит:

- Полноценный Market Regime Engine.
- Полноценный Market Research Engine.
- Библиотеку статистически проверенных стратегий.
- Полноценный мультитаймфреймовый аналитический движок.
- Полноценный риск-планировщик.
- Полноценный исторический бэктест.
- Полноценный order flow analysis.
- Полноценную новостную и макроэкономическую аналитику.

Эти направления остаются предметом последующего аудита и разработки.

## 6. Тестирование и ограничения

В коде присутствует набор `StageASelfTest`, содержащий 44 теста.

Важно различать наличие тестов и подтверждённое успешное прохождение.

- Исполнитель ранее сообщал о результате 44/44.
- При последующей сверке не удалось получить сохранённый полный лог, подтверждающий результат именно на окончательной версии файла с зафиксированным SHA-256.
- Поэтому корректный статус: 44 теста присутствуют, но прохождение 44/44 на финальной сборке документально не подтверждено.
- Тестирование использовало MockWebSocket и замоканные данные.
- Реальное подключение к Bybit WebSocket не подтверждено.
- Реальный жизненный цикл iPhone Safari и ограничения фонового режима ОС не проверены.

Не записывать неподтверждённые результаты как успешные.

## 7. Целевая архитектура

Следующие компоненты являются проектным направлением, а не утверждением об их текущей реализации.

1. Market Data / Data Adapters
2. Market Feature Engine
3. Market Regime Engine
4. Pattern Analysis
5. Market Research Engine
6. Validated Strategy Library
7. Trade Decision Engine
8. Trade Planning & Risk
9. News and Macro Context
10. UI / Visualization

### Принцип развития аналитики

Стратегии должны появляться в результате исследования исторических закономерностей, а не создаваться на основе субъективных предположений.

Market Research Engine должен:

- Исследовать исторические события.
- Извлекать измеримые признаки.
- Сравнивать похожие рыночные ситуации.
- Изучать последующее движение цены.
- Проверять достижение TP и SL.
- Учитывать торговые издержки.
- Рассчитывать математическое ожидание и просадки.
- Проверять результаты на независимых периодах.
- Выявлять переобучение и нестабильность закономерностей.

## 8. Приоритеты дальнейшего развития

### Первый приоритет

- Завершить B0: полный аудит конвейера от источника данных до UI.
- Подтвердить динамические/runtime результаты и уточнить спецификацию B1.
- Не менять основной HTML до принятия аудита и плана исправлений.

### Последовательность

Использовать `docs/ROADMAP.md` как единый план B0–B10. Начать B1 после завершения B0; затем B2 Market Structure, B3 Regime, B4 Pattern, B5 MTF, B6 Scenario, B7 validation, B8 risk, B9 news/macro, B10 monitoring.

Для каждого направления сначала исследовать существующие открытые алгоритмы и библиотеки, проверять математику, тесты, лицензии, causal timing и пригодность. Переписывать самостоятельно только при отсутствии качественного готового решения или необходимости адаптации.

## 9. Текущий этап — B1: надёжный аналитический набор данных

B0 завершён как аудит текущего исходника. Встроенный StageASelfTest выполнен на точном исходнике в изолированном DOM/runtime harness: 44/44. EMA/ATR сверены с независимыми расчётами на фиксированных рядах. UI mapping и stale-cache path прослежены статически. Реальный Chrome/Safari и live-source проверки не выполнялись. Подробности: `docs/audits/B0_AUDIT_2026-11-26.md`.

Подтверждены два дефекта, которые требуется устранить до доверия directional output: D0-01 — `BasicAnalyticsEngine.analyze()` возвращает LONG при `quality.status=INVALID`; D0-02 — stale-cache path может повторно отобразить прежний LONG/SHORT после ошибки обновления. См. B0 audit report.

B1: изучены `rinng` и `CCXT`; подготовлен draft provider-neutral data contract и quality gate (`docs/specs/B1_DATA_CONTRACT_DRAFT.md`). Текущий статус B1 — исследование и review спецификации; реализация не начата. Исследовательский отчёт: `docs/research/B1_DATA_LAYER_CANDIDATES_2026-11-26.md`.

Дополнительное предварительное исследование будущего B2 (без изменения последовательности roadmap): `docs/research/B2_PYVSMC_CANDIDATE_AUDIT_2026-11-26.md` и `docs/research/B2_MARKET_STRUCTURE_CANDIDATES_2026-11-26.md`.

## 10. Документация проекта

В репозитории используются три документа:

- `docs/PROJECT_STATE.md` — актуальное состояние проекта и принятые решения.
- `docs/DEVELOPMENT_LOG.md` — история завершённых этапов, изменения и результаты тестирования.
- `docs/CHANGE_INDEX.md` — навигация по функциям, классам, объектам и изменениям.

ChatGPT отвечает за подготовку и обновление документации после завершения и проверки технических этапов.

Документация должна отражать фактическое состояние GitHub, а не только содержание переписки.

## 11. Главное правило проекта

Мы не стремимся к максимальному количеству функций.

Наша цель — создать технически надёжную, проверяемую и действительно полезную аналитическую систему.

Каждый следующий этап должен опираться на проверенный результат предыдущего.


---

## Актуализация приоритетов — 2026-11-26

Этот раздел имеет приоритет над более ранними формулировками разделов 8–9 выше, если они расходятся с ним.

**Главный приоритет разработки — аналитическая часть Crypto Analyst.** Калькулятор риска обязателен как часть конечного торгового планирования, но не является первым самостоятельным этапом. Сначала необходимо улучшить способность приложения корректно анализировать рынок и формировать обоснованные сценарии.

Утверждён единый план работ: [`docs/ROADMAP.md`](ROADMAP.md), этапы B0–B10.

Актуальный статус на 26.11.2026:
- B0 — DONE (audit only; см. отчёт и ограничения).
- B1 — IN RESEARCH; draft provider-neutral data contract подготовлен, реализация не начата.
- B2–B7 — NOT STARTED; исследовательские заметки по отдельным B2-кандидатам не означают открытия этапа.
- B8 — после аналитического ядра.
- B9 — после устойчивого аналитического ядра.
- B10 — поздний этап.

Подтверждённое состояние Stage A/S6 не меняется этой записью. Планируемые компоненты не считаются реализованными. Калькулятор, Market Research Engine, Market Regime Engine, полноценный MTF и полноценный Trade Scenario Engine остаются целевыми компонентами, а не подтверждёнными функциями текущей сборки.

Документационный коммит с Roadmap не является реализацией аналитических функций и не меняет канонический HTML.


## Актуализация 26.11.2026 — provider-neutral аналитическая архитектура

Целевой продукт не привязан к Bybit. Bybit — текущий источник Stage A, но будущие данные могут поступать из любого подходящего провайдера через отдельные адаптеры. Аналитические алгоритмы должны получать единый нормализованный контракт и не зависеть от биржевого API.

Поиск готовых алгоритмов ведётся по функциональным задачам B0–B10, а не по брендам приложений или конкретным биржам. Внешний код сначала проходит аудит, затем решение KEEP / ADAPT / REWRITE / REJECT. Никакой внешний модуль не считается пригодным только на основании README или числа заявленных тестов.


B0 acceptance: StageASelfTest 44/44 в изолированном harness; EMA/ATR numerical spot-checks PASS; invalid-quality reproducer подтверждает блокирующий дефект; UI mapping и stale cache traced. Настоящий браузер и live exchange API не проверялись. Это ограничение явно сохранено в B0 audit report.


## B1 specification draft — 2026-11-26

Подготовлен `docs/specs/B1_DATA_CONTRACT_DRAFT.md`: provider-neutral Candle/Snapshot/QualityReport, closed/forming policy, MTF common cutoff, quality states, stale-cache gating, resampling completeness rules и 25 deterministic acceptance cases. Это draft для review, не реализация. Runtime/language choice (JS/TS vs Python backend) и конкретный provider adapter остаются открытыми решениями.


## B1 current adapter mapping — 2026-11-26

Подготовлен `docs/specs/B1_CURRENT_ADAPTER_MAPPING.md`: сопоставление BybitAdapter с canonical Candle/Snapshot/QualityReport и 11 конкретных разрывов (canonical contract, duplicates, future timestamps, provider-time fallback, closed-state, quality gate, coverage, pagination, MTF cutoff, stale cache). Предложен минимальный план B1 без переписывания приложения и предварительная рекомендация сохранить JavaScript на первом проходе; Python backend оставить открытой опцией при доказанной необходимости. Это спецификация, не реализация.



## Актуальное состояние B1 — 2026-11-27 (candidate, не слит в main)

* Ветка реализации и проверки: `b1/contract-review`. `main` не изменялся.
* B1-A: canonical snapshot mapping, provider provenance/time, closed/open/unknown candle states, raw-order diagnostics, duplicate conflict quarantine, strict Bybit 7-field row schema, no local-clock certification of closed candles.
* B1-B: deterministic pure validator with explicit policy and validation time; 63 regression cases. Canonical contract suite: 32 cases.
* B1-C: mandatory fail-closed gate is now connected to `BasicAnalyticsEngine.analyze()`. Only `VALID` with matching validator and policy versions permits directional calculation. Missing/mismatched report, `UNASSESSED`, `DEGRADED`, `INSUFFICIENT`, `STALE`, and `INVALID` produce WAIT.
* Cached snapshot after REST refresh failure is revalidated and forced to STALE (unless INVALID); stale chart may remain visible, directional analysis is suppressed.
* GitHub Actions Chromium run: Stage A 44/44, B1 contract 32/32, B1 validator 63/63; gate assertions pass; no page errors; cleanup restoration assertions pass.
* CI live Bybit requests were blocked by HTTP 403 from both public REST hosts on GitHub runner. This is recorded as skipped, not passed. User manually verified iPhone Safari BTC/ETH and 1H/4H/1D switching and refresh on the pre-B1-C candidate. The latest B1-C build still needs a short iPhone retest of the new B1 status row and WAIT behavior. Earlier capture artifacts documented 180 successful REST samples, but those captures predate the final candidate hardening.
* Candidate still requires independent code review and explicit acceptance before merge to main. Do not start B2 or claim trading-signal validation.

Canonical implementation spec: `docs/specs/B1C_ANALYTICS_QUALITY_GATE_SPEC_2026-11-27.md`.


### B1-C additional hardening and latest CI — 2026-11-27

* Gate verifies not only `status === VALID`, but also exact validator and policy versions. Missing/old/mismatched report identity is treated as INVALID (`QUALITY_REPORT_VERSION_MISMATCH`).
* Browser integration harness now tests the actual adapter → canonical snapshot → validator → engine path with synthetic Bybit rows. VALID produced 159 closed candles and populated EMA20/EMA50/ATR14; negative volume → INVALID/WAIT/no indicators; expired transport age → STALE/WAIT/no indicators.
* Latest Actions run passed: Stage A 44/44, B1 contract 32/32, B1 validator 63/63, gate tests, cleanup restoration, zero page errors.
* Live Bybit remains unverified from GitHub Actions because both hosts return HTTP 403 to the runner. Latest B1-C UI still needs the user's iPhone Safari retest of the new status row and blocked-data WAIT behavior.


### Chart visualization C1 — in progress (2026-11-27)

- Existing chart already rendered EMA20/EMA50 and local SH/SL markers; these were retained.
- Candidate branch now adds EMA200 to the analytical output and chart overlay. EMA200 is calculated from closed candles and has a 200-candle SMA seed; the active REST request is 400 rows to provide warm-up history.
- Candidate chart now has a lower volume histogram synchronized to the same candle slice. It uses Bybit linear base-asset `volume`; the forming candle's bar is visually muted.
- EMA lines are clipped to the price pane, and visible EMA values participate in price-axis scaling.
- This visualization work does not yet change the LONG/SHORT/WAIT decision rules and does not make the analytics a validated trading strategy.
- Candidate only: `b1/contract-review`; `main` remains unchanged. GitHub Actions run `45962613748` passed: Stage A 44/44, B1 contract 32/32, B1 validator 63/63, EMA200 warm-up, closed-candle line alignment, volume histogram and mobile layout checks all passed; zero browser page errors. Mobile CI viewport was 390 px with a 334×318 px chart canvas and no horizontal chart overflow. GitHub runner still cannot reach Bybit (HTTP 403 on both public REST hosts), so live provider verification is not claimed. User-side iPhone Safari verification of the new chart remains pending; C1 is under review, not accepted.


### B1-C UI transparency update — 2026-11-27

The candidate quality panel now exposes B1 status/version, up to five validator reason codes, and whether directional analysis is admitted or blocked with WAIT. A Chromium DOM test injects an INVALID negative-volume report and verifies the user-visible panel shows INVALID, VOLUME_NEGATIVE, blocked state, and WAIT. CI run 45963443614 passed: Stage A 44/44, B1 contract 32/32, B1 validator 63/63, UI gate checks passed, zero browser page errors. Live Bybit probe remains blocked on GitHub runners by HTTP 403. The user has confirmed the preceding C1 candidate works on iPhone; the latest added quality-panel detail row still needs a brief Safari visual check. Independent B1 review and formal acceptance remain outstanding; main is unchanged.




## Architecture baseline and B1 consolidation — 2026-11-27

**Current working branch:** `integration/b1-mtf-architecture-2026-11-27` (created from `b1/contract-review`). **Main remains unchanged.**

The global architecture decisions are now recorded in `docs/ARCHITECTURE_DECISIONS_V1_2026-11-27.md`. This is the baseline for product scope, data contracts, MTF synchronization, causal analytics, scenario output, testing, runtime, storage, deployment and deferred decisions. It does not claim planned features are implemented.

The branch comparison found two divergent B1 candidates. The current `b1/contract-review` HTML blob is `1c32696a7aa0751a33e628853df1a780aad7f76b`. The older B1-A/B/E HTML blob is `842c361a8386c358a68f22407814c376fd3bde1b`. They share merge base `e53f74cf814638d70f775366e88b6754c95b9e51`, but the older B1-E branch has a much larger divergent history. No wholesale branch merge is planned.

The older B1-E implementation depends on the legacy `DataQualityEngine` API and is not drop-in compatible with the current `B1DataContract` / `B1QualityValidator` / versioned B1-C gate. Its common-cutoff semantics will be ported deliberately into the current contract. The exact older B1-E artifact received an external conditional review (33/33 MTF tests, 65/65 older quality tests), but that review does not certify the current B1-C/C1 artifact or approve directional MTF use.

**Current evidence and remaining gates:**
- Candidate B1-A/B/C/C1 browser CI: Stage A 44/44, B1 contract 32/32, B1 validator 63/63, UI gate checks passed, no browser page errors in the recorded run.
- C1 chart display (EMA200 and synchronized volume pane) was subsequently checked by the user on iPhone and reported working. The latest B1-C quality-panel reason-code / blocked-WAIT detail row still needs a visual Safari check.
- GitHub Actions live Bybit probe is blocked by HTTP 403 from both public REST hosts. No current live verification is claimed.
- B1-E live provider-time spread calibration, replay of recorded responses, and transport-level cancellation testing remain open.
- B1 is not accepted; B2 implementation has not started; no merge to main is authorized or performed.

See `docs/audits/B1_BRANCH_CONSOLIDATION_AUDIT_2026-11-27.md` and `docs/ARCHITECTURE_DECISIONS_V1_2026-11-27.md`.




## B1-E current-contract MTF implementation — 2026-11-27

The integration branch now contains an isolated `B1MtfEngine` ported to the current B1 contract. It fetches 1D/4H/1H concurrently through the current Bybit adapter, uses the minimum trusted provider timestamp as the common analysis cutoff, applies the 500 ms finality lag, excludes post-cutoff rows with explicit raw-row accounting, validates each timeframe through the current `B1QualityValidator`, checks exact closed-candle coverage, and blocks aggregate directional permission unless all three reports and coverage checks are VALID. The result is deeply immutable. A request coordinator aborts superseded generations; a failed timeframe aborts sibling adapter requests.

The canonical contract and validator were incremented to 1.1.0. The canonical validator now rejects unsupported contract versions. `source_diagnostics.excluded_after_cutoff_count` is required and included in normalized-row accounting. The quality policy thresholds/version remain unchanged.

**Latest GitHub Actions run:** `45965680821` completed successfully on the integration candidate:
- Stage A: 44/44;
- B1 Data Contract: 32/32;
- B1 Quality Validator: 64/64 (one added unsupported-contract-version regression);
- B1 MTF: 12/12 (common cutoff, spread, trust, coverage, finality, immutability, sibling abort and superseded generation);
- B1 gate/UI and C1 chart assertions passed; zero browser page errors.
- Live Bybit remains SKIPPED/BLOCKED: both public REST hosts return HTTP 403 to GitHub Actions.

The MTF engine remains isolated: it is not connected to the chart, existing selected-timeframe analysis, or LONG/SHORT/WAIT decision path. The exact current-contract port has not yet received independent review. Live concurrent captures and spread calibration remain outstanding. Latest quality-panel reason-code/blocked-WAIT detail still needs Safari visual verification. B1 is not accepted; B2 has not started; main remains unchanged.

Specification: `docs/specs/B1E_MTF_CURRENT_CONTRACT_SPEC_2026-11-27.md`.




## CURRENT AUTHORITATIVE STATE — 2026-11-27 (supersedes stale header/status above)

**Current integration branch:** `integration/b1-mtf-architecture-2026-11-27`  
**Main:** unchanged; HTML blob `02cbfb60d1a562e7b73e2734d1ab49b4cf91e2bf`, 188,954 bytes.  
**Integration candidate HTML:** blob `3f1a739b90e3a187292b29cd9f0ca5c1beafbd5c`, 295,555 bytes.  
**Branch comparison:** 48 commits ahead of main, 0 behind.  
**Draft PR:** #8, integration consolidation; not merged.

### Implemented on the integration candidate
- B1-A canonical data contract and Bybit adapter.
- B1-B deterministic quality validator, current version 1.1.0.
- B1-C fail-closed analytics quality gate and visible reason/status panel.
- C1 EMA overlays and volume pane on the chart.
- B1-E isolated current-contract MTF assembler for 1D/4H/1H with common provider-time cutoff, 500 ms finality lag, explicit post-cutoff row accounting, exact closed-window coverage, per-timeframe validation, aggregate fail-closed status, deep immutability and request-generation cancellation.
- Architecture decision register and current-contract MTF specification.

### Latest recorded CI evidence
GitHub Actions run `45965680821`: Stage A 44/44; B1 contract 32/32; B1 validator 64/64; B1 MTF 12/12; B1 gate/UI and C1 chart assertions passed; zero browser page errors. The live Bybit check was blocked by HTTP 403 from both public REST hosts in GitHub Actions. This is a successful synthetic/browser regression run, not a live-exchange verification.

### Remaining B1 acceptance gates
1. Independent review of exact candidate HTML blob `3f1a739b90e3a187292b29cd9f0ca5c1beafbd5c` (review prompt saved under `docs/audits/PROMPT_B1_CURRENT_CONTRACT_INDEPENDENT_REVIEW_2026-11-27.md`).
2. Recorded concurrent live Bybit 1D/4H/1H responses and measured provider-time spread policy.
3. Actual browser transport-level abort/cancellation verification.
4. iPhone Safari visual check of the latest quality reason-code and blocked-WAIT panel. C1 chart layout was previously user-verified.
5. Explicit owner acceptance before merge to main.

**B1 is not yet accepted. B2 Market Structure has not started.** MTF is not connected to LONG/SHORT/WAIT and must not be described as a completed trading signal engine.

### Global product architecture decisions
The authoritative decision register is `docs/ARCHITECTURE_DECISIONS_V1_2026-11-27.md`. It fixes the initial product scope, Bybit/USDT linear market, BTC/ETH, 1D/4H/1H, REST-first + WS LOG-ONLY, closed-candle directional analysis, provider-neutral layered architecture, causal market-structure sequence, browser-first JavaScript runtime and no auto-execution. Backend/database/hosting vendor, framework migration, additional exchanges, news and order-flow are explicitly deferred until justified by a real requirement. These are deliberate deferrals, not blockers to building the analytical core.




### B1-E regression expansion — latest verification 2026-11-27

The MTF test suite was expanded from 12 to 16 cases. New assertions cover closed-only analysis slices (no forming/pending-finality candle leakage), provider-time spread exactly one millisecond above policy, multiple post-cutoff rows, and missing measured spread policy. Async tests cover sibling abort and superseded generation.

Latest GitHub Actions run `45966127523` passed: Stage A 44/44, B1 Data Contract 32/32, B1 Quality Validator 64/64, B1 MTF 16/16, B1 gate/UI and C1 chart assertions passed, zero browser page errors. Live Bybit remains skipped/blocked by HTTP 403 from both public REST hosts.

Exact current candidate HTML blob: `4abb9936c96ae19ff231edd86088c1f1b62a2dd0`. Independent audit prompt has been pinned to this exact blob. No code change was made to main. B1 remains unaccepted; independent review, live spread calibration, actual network abort verification, latest quality-panel Safari check and owner acceptance remain open.




## Latest B1 hardening — 2026-11-27

The current integration candidate adds exact quality-report-to-snapshot binding. Canonical snapshots require a non-empty `snapshot_id`; the validator records it in the report; B1-C rejects a VALID report whose ID differs from the dataset's canonical snapshot; B1-E applies the same per-timeframe check. Missing MTF `closedCandleCount` now fails before network access instead of defaulting silently. Pending-finality candles are exposed separately as context and excluded from `analysis_candles`.

Latest completed GitHub Actions run `45966700299`: Stage A 44/44, B1 contract 32/32, B1 validator 65/65, B1 MTF 18/18, B1 gate/UI and C1 chart assertions passed, zero browser page errors. Live Bybit remains blocked by HTTP 403 from both public REST hosts. Exact current HTML blob: `1cb41cfbc03534441774eeeaac08f36082f19ab9` (299,978 bytes). Test harness blob: `8700f7ebedf6f4091b37d5e7d4c04ba22c2d92a8`.

This does not change release status: B1 remains unaccepted pending independent review of this exact blob, recorded live concurrent Bybit capture and spread calibration, transport-level abort test, latest iPhone Safari quality-panel check, and explicit owner acceptance. Main is unchanged; B2 remains not started.



## Latest verification refresh — 2026-11-27

After the preceding state entry, the MTF suite was expanded with explicit tests for required closed-candle history count and pending-finality context isolation. Latest candidate HTML blob is now `1cb41cfbc03534441774eeeaac08f36082f19ab9` (299,978 bytes). Latest completed CI run `45966502044`: Stage A 44/44, B1 Data Contract 32/32, B1 Quality Validator 64/64, B1 MTF 18/18, B1 gate/UI and C1 chart assertions passed, zero browser page errors. Total named self-tests: 158/158. Live Bybit remains blocked by HTTP 403 from both public REST hosts on GitHub Actions. Current branch comparison: 66 commits ahead, 0 behind main. Main remains unchanged.



## CI record correction — 2026-11-27

A newer completed run, `45966700299`, supersedes the earlier run recorded above. It reports Stage A 44/44, B1 Data Contract 32/32, B1 Quality Validator 65/65, B1 MTF 18/18, B1 gate/UI and C1 chart assertions passed, zero browser page errors; 159/159 named deterministic self-tests. The gate harness now also exercises a VALID-looking report with a mismatched `snapshot_id` and verifies it is rejected. Exact HTML blob remains `1cb41cfbc03534441774eeeaac08f36082f19ab9` (299,978 bytes); current branch comparison is 85 ahead / 0 behind main. Live Bybit remains blocked by HTTP 403 from both REST hosts on GitHub Actions. This does not constitute live validation.




## Latest B1 integrity work — 2026-11-27

B1-C now verifies the exact legacy candle array used by the analytical engine is identical to the canonical closed-candle series validated by B1-B, including timestamps, OHLCV, quote turnover and last-closed price. Snapshot ID mismatch or candle-series mismatch blocks with INVALID/WAIT. A matching empty series preserves INSUFFICIENT. MTF suite is now 20 tests and covers the Bybit 1000-row cap and external cancellation.

Added `tools/b1_live_probe.html` schema v3 and `docs/specs/B1_LIVE_CAPTURE_PROCEDURE.md` with Windows-host/iPhone-Safari steps. The probe is read-only and stores captures locally. Chromium CI verifies its initial UI without contacting Bybit. Live capture is still pending because GitHub Actions receives HTTP 403 from both public hosts.

Latest CI run `45967551538`: Stage A 44/44, contract 32/32, validator 65/65, MTF 20/20, gate/UI/chart/probe smoke passed, zero page errors. Current HTML blob `2af63d1bbfec766606325450819d8ddff14173a2`, harness `a23585f9688b9a04336c7f99da7a972513882f8e`, probe `3b5df8f0feda730c7e6564808f40ad4526f0e44a`.

B1 remains not accepted: exact-blob independent review, real concurrent Bybit captures and spread calibration, real transport-level abort test, latest iPhone Safari quality panel check, and explicit owner acceptance remain open. Main unchanged; B2 not started.



## Latest candidate state — 2026-11-27 (supersedes prior artifact hashes/counts)

- PR #8 remains **DRAFT / NOT MERGED**; head commit `f6cc90e51096e30bd524a6e883f3ca0ad1273d79`.
- Current HTML blob: `2af63d1bbfec766606325450819d8ddff14173a2` (303,499 bytes).
- Current browser harness blob: `a23585f9688b9a04336c7f99da7a972513882f8e` (29,130 bytes).
- Branch comparison: 101 commits ahead, 0 behind main. Main HTML remains `02cbfb60d1a562e7b73e2734d1ab49b4cf91e2bf` (188,954 bytes), unchanged.
- Latest CI run `45967551538` passed: Stage A 44/44, B1 contract 32/32, B1 validator 65/65, B1 MTF 20/20; gate/UI/chart assertions passed, zero browser page errors; 161/161 named tests.
- Recent B1-C hardening: the legacy candle series and last-closed price consumed by the analytics engine must exactly match the canonical snapshot that passed validation; divergence forces WAIT. Empty but matching series preserve INSUFFICIENT status/reason rather than being mislabeled INVALID.
- MTF remains isolated from the chart and directional decision path. Live Bybit is blocked by HTTP 403 from both public hosts on the GitHub runner. Independent review, live concurrent capture/spread calibration, transport abort verification, Safari panel check, and explicit owner acceptance remain open. Main unchanged.



## Browser transport abort verification — 2026-11-27 (latest)

- Fixed fetch deadline classification: `fetchJsonWithTimeout` now aborts with `DOMException('Таймаут запроса', 'TimeoutError')`, distinguishing deadline expiry from user/supersession cancellation.
- Browser CI now exercises the actual Chromium `fetch` stack against a delayed local HTTP endpoint and the actual `BybitAdapter.fetchMarketSnapshot` path. It confirms external cancellation aborts both parallel kline/ticker requests and the timeout aborts the pending request; Node HTTP server observed all 3 client sockets close.
- Latest CI run `45968566553` passed: Stage A 44/44, B1 contract 32/32, validator 65/65, MTF 20/20; 161/161 named tests, gate/UI/C1/probe checks passed, zero browser page errors. Transport cancellation: 3 requests started / 3 sockets closed. Live Bybit remains SKIPPED because both public hosts return HTTP 403 to GitHub Actions.
- Current HTML blob `3d6a2fea8c4724d47a4d91bb73a53c6dedecd8cf` (303,522 bytes); test harness blob `70399a984b44f5f85024afcdf11289e4a73a6361` (32,071 bytes); probe blob `3b5df8f0feda730c7e6564808f40ad4526f0e44a` (12,446 bytes). Current branch head `c9d207d6dd3f8194bcc97a4d600e284a85594e04`, 124 ahead / 0 behind main. Main HTML unchanged at `02cbfb60d1a562e7b73e2734d1ab49b4cf91e2bf`.
- PR #8 remains draft and unmerged. Independent review, live Bybit captures/spread calibration, iPhone Safari panel check, and explicit owner acceptance remain open. MTF remains isolated from UI/directional decisions.



## Final branch-position refresh — 2026-11-27

After the documentation sync, PR #8 head is `5e94c29d1f5734e8b46200c04b6da51996ca9726`, still DRAFT / NOT MERGED. The code artifact remains HTML blob `3d6a2fea8c4724d47a4d91bb73a53c6dedecd8cf` (303,522 bytes); test harness `70399a984b44f5f85024afcdf11289e4a73a6361`. Branch comparison is now 131 ahead / 0 behind main (the additional commits are documentation/PR metadata refreshes; no change to the tested HTML/harness after CI run `45968566553`). Main HTML remains `02cbfb60d1a562e7b73e2734d1ab49b4cf91e2bf` (188,954 bytes), unchanged.


## B1-D live market-data integration — 2026-11-27 (latest)

- New draft PR #9: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/9. Base is the B1 integration candidate branch; PR #8 remains a dependency and is still draft/unmerged. PR #9 is also draft/unmerged. No merge was performed.
- Implementation branch: feature/b1-d-live-market-data-2026-11-27; tested source commit 1b013781a8a7e507915bf73ae760d6ecbbbca0be; subsequent PR commits are documentation-only. Use PR #9 for the current branch head.
- Candidate HTML blob: 39e42c223419bd8a599f6c513ef6e269df120fcc (329,008 bytes; 6,166 lines). Browser harness blob: 44b492f92ffbbbb58f6cb830375b6330a556d5c4 (35,635 bytes). B1-D spec blob: 459d94bc05cbf226f7abd40f9c2d50a2ff702256.
- B1-D promotes the existing Bybit V5 public WS client from connection-health/log-only to validated ticker/kline callbacks. Ticker uses lastPrice only; non-price-only deltas do not refresh lastPrice freshness. Kline validates active symbol/timeframe, aligned timestamps, OHLCV invariants and explicit confirm. Live chart updates do not recalculate closed-candle analytics. REST remains history/bootstrap/reconciliation/recovery with the existing 30-second background poll.
- Closed REST candles cannot be mutated by WS events. A forming candle can be updated; a next candle can be appended only after its predecessor is confirmed. Gaps, conflicts, older events and invalid payloads trigger REST reconciliation. Confirmed candles schedule delayed REST refresh after the 500 ms finality lag plus 250 ms; WS confirm never directly promotes data into B1 analytics.
- Latest CI run 45981507604 passed: Stage A 50/50, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; 174/174 deterministic tests. Browser-level live-handler-to-UI checks, desktop/mobile chart checks, transport cancellation/timeout checks and zero-page-error assertion passed.
- Real exchange connectivity is still NOT VERIFIED. GitHub Actions REST requests to both public Bybit hosts are blocked with HTTP 403; CI reports SKIPPED_PROVIDER_BLOCKED. The new browser test uses controlled events and does not prove a real Bybit WebSocket session. A real iPhone/Safari run must confirm live lastPrice and forming-candle updates, symbol/timeframe switching and reconnect/fallback behavior.
- main remains unchanged. Do not merge PR #8 or #9 automatically. B1-D automated implementation is complete; live browser acceptance and independent review remain open. B2 remains gated.


## Current verified status — 2026-11-27 (supersedes older status text above)

### Source of truth and branch status
- `main` remains unchanged.
- PR #8 (`integration/b1-mtf-architecture-2026-11-27`) is the B1 canonical contract / quality / MTF candidate; draft and unmerged.
- PR #9 (`feature/b1-d-live-market-data-2026-11-27`) is the B1-D live Bybit ticker/kline candidate stacked on PR #8; draft and unmerged.
- Latest PR #9 diagnostic patch commit: `0b4fdc9a4e6e837d144690854e4a87a4dcae6cbd`.
- Latest fetched HTML blob on that branch: `bb31ad9a7bc1f2ae0d4d55fc6fe423543b230baa`.
- PR #10 (`research/b2-market-structure-spec-2026-11-27`) is a documentation-only B2 design-review branch stacked on PR #9; draft and unmerged.

### B1 candidate status
- Candidate implementation includes provider-neutral canonical data, quality validation/gating, synchronized MTF assembly, and live Bybit WS ticker/kline chart updates.
- Latest recorded CI run for the diagnostic patch: `45987648219`; 174/174 deterministic tests passed and browser pageErrors were 0.
- GitHub Actions could not perform live Bybit REST verification because its runner received HTTP 403. This does not establish an exchange outage.
- User-provided iPhone diagnostics on 2026-11-27 show WS lastPrice freshness age 0.0s, a REST/WS price delta of 5.7 USDT at the captured instant, forming-candle OHLC, and `ticker→свеча UPDATED`. This supports that the handler applied a ticker update; it does not prove complete live-feed acceptance.
- User reports that price changes and candle color changes, but smooth visible OHLC animation is absent. This is explicitly deferred as non-critical; do not spend the next implementation cycle polishing animation.
- B1 is **NOT ACCEPTED**. Remaining gates: independent review of exact candidate source; real concurrent Bybit 1D/4H/1H captures with measured provider-time spread and documented fail-closed policy; real iPhone/Safari switch/reconnect/background/fallback verification; explicit owner acceptance.
- No B1 candidate has been merged into `main`.

### B2 Market Structure
- Existing design baseline: `docs/specs/B2_MARKET_STRUCTURE_ENGINE_SPEC_2026-11-27.md`.
- Internal design review: `docs/audits/B2_SPEC_DESIGN_REVIEW_2026-11-27.md`.
- Review identified unresolved implementation rules for plateau confirmation, same-side pivot replacement, protected swings, initial trend semantics, break buffer, event ordering, and S/R/retest policies.
- B2 production code and UI integration have **NOT STARTED**. B2 remains blocked from implementation/live integration until B1 acceptance.
- The next permitted B2 step after B1 acceptance is B2-A: pure causal swing detection with explicit pivot/confirmation/availability timestamps, prefix-invariance, and batch/online equivalence tests.

### Current operating rule
Do not merge PR #8, #9, or #10 automatically. Keep `main` untouched. Treat all branch candidates as unaccepted until their stated gates are closed.

## B2 design policy freeze — 2026-11-27 (latest; supersedes prior B2 blocker status)

The B2 specification now has Section 15, "Frozen implementation policy — v1", resolving the seven design ambiguities recorded in the internal review:
- plateau detection uses a maximal contiguous equal-price run, rightmost representative, and right-strength candles counted after the plateau ends;
- exact-price equality is explicitly versioned as EXACT_PRICE_V1; no guessed tick/ATR/percentage tolerance;
- raw pivots remain immutable; same-side sequence replacement is deterministic and symmetric;
- initial trend state, initial break naming, protected swing initialization/advancement, and provenance are explicit;
- break policy is ZERO_BUFFER_V1, strict close beyond level; equality is not a break;
- fixed per-candle event order prevents same-candle hindsight; consumed levels cannot emit duplicate break events;
- S/R zones and retest/failure logic are explicitly deferred beyond B2-A/B/C.

The design review has a resolution pass mapping R1–R7 to the new policy. This is an internal design closure, NOT an independent external audit and not empirical validation. Exact equality and zero buffer are baseline choices to be examined in replay fixtures.

Current status remains unchanged at the release boundary:
- B1 is NOT ACCEPTED. Its exact-source independent review, real concurrent Bybit 1D/4H/1H capture and spread calibration, actual iPhone/Safari lifecycle verification, and explicit owner acceptance remain open.
- B2 production implementation remains NOT STARTED and blocked by B1 acceptance. After B1 acceptance, B2-A/B/C can be proposed as separate increments; no B2-D/E/F scope is bundled.
- PR #10 remains documentation-only, draft and unmerged. main and the application HTML are unchanged.

## B2-A isolated implementation candidate — 2026-11-27 (latest)

The user explicitly directed work to move beyond repeated B1 UI checks. Do not ask the user to repeat timeframe-switching or live-price checks already completed. Candle animation polish is deferred to the chart UI stage.

An isolated B2-A candidate has now been created on branch feature/b2a-causal-swing-engine-2026-11-27:
- src/analysis/b2-causal-swing-engine.js — pure, provider-neutral causal raw swing-high/swing-low detector.
- tests/b2a-causal-swing-engine.test.cjs — deterministic regression fixtures.
- .github/workflows/b2a-causal-pivots.yml — dedicated Node test workflow.
- B2 spec clarification: pivot confirmedAt is the right-window candle close boundary; availableAt includes the explicit B1 finality safety lag and must be <= analysis_as_of_ms.

The engine requires a VALID B1 quality report whose snapshot_id, symbol, timeframe, analysis_as_of_ms and B1 policy version exactly match the canonical snapshot and explicit B2 policy. It rejects non-VALID/mismatched input, invalid provenance, out-of-order/duplicate/misaligned candles, non-closed candles, and forming/unknown overlap. It emits only confirmed raw pivots, with rightmost plateau representative and causal timestamps. No swing sequence, BOS/CHoCH, zones, retests, chart integration or LONG/SHORT connection is included.

Local deterministic harness verification in the development environment: 11/11 B2-A tests passed. This is not yet a reported GitHub Actions run. The PR remains draft/unmerged; no application HTML or main branch changed.

B1 release acceptance is still a separate gate for production integration. This isolated B2-A candidate is research/verification code only; it does not activate B2 in the running app.


## B2-A version-binding hardening and CI verification — 2026-11-27

The isolated B2-A candidate now requires exact B1 version identity, not merely non-empty strings:
- policy declares `b1_contract_version`, `b1_validator_version`, and `b1_quality_policy_version`;
- canonical snapshot `contract_version` must match the declared B1 contract version;
- quality report `validator_version` and `policy_version` must match the declared accepted B1 versions exactly;
- missing or mismatched versions fail closed.

The B2-A input remains one canonical timeframe snapshot per invocation. This is intentional and matches the B2 design contract; it does not mean the engine accepts an unsynchronized outer MTF object. MTF synthesis remains gated on B1 acceptance.

Regression suite: 13/13. GitHub Actions run [46005202794](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46005202794) completed successfully on commit `f41c85a3d09cbbec602fe1eaef8902b5f52de685`. Candidate remains isolated, draft and unmerged. No application HTML or `main` changes.


## Stage transition decision — 2026-11-27 (latest)

The owner approved deferring Stage 1 visual/live-chart polish and prioritizing the fundamental analytical stage.

- Stage 1 is **FROZEN FOR FEATURE WORK**, not abandoned. The live chart animation, exact live-price comparison, and remaining iPhone/Safari market-data diagnostics are deferred for a later return.
- Data-integrity safeguards are not deferred: analytical modules must continue to require validated, closed-only B1 input and fail closed on non-VALID data.
- Stage 2 / B2 Market Structure is the active research-development priority.
- B1 remains **NOT ACCEPTED**. B2 candidates may be developed and tested in isolated research branches only; they must not be wired into the live app or directional LONG/SHORT path until B1 acceptance and explicit owner approval.
- B2-A remains isolated in PR #12, draft and unmerged. Its 13-test baseline was expanded with seven edge-case regressions. GitHub Actions run 46010999225 passed **20/20** on commit `8583d5d58158a183a3185fb1397abb3cbe8cb233`.
- The expanded B2-A suite now explicitly checks longer plateaus, equal highs in non-contiguous left/right windows, incomplete right confirmation, deep immutability, duplicate timestamps, and out-of-order candles.
- No application HTML, main branch, live decision path, or production analytics was changed by this test expansion.

Next B2 work must remain staged: independently review B2-A's exact source and tests; only after that, develop B2-B swing-sequence labels as an isolated consumer of immutable B2-A pivots. BOS/CHoCH, zones, retests, MTF decision integration and UI remain later increments.


## B2-B isolated swing-sequence candidate — 2026-11-27

- New pure module: `src/analysis/b2b-swing-sequence-engine.js`.
- Consumes only a VALID B2-A result and requires exact B2-A engine/policy identity plus the exact B1 validator and quality-policy identities carried by B2-A admission.
- Retains every raw pivot. Produces a separate alternating sequence in B2-A `available_at_ms` order; it rejects non-monotonic availability rather than sorting by visual source time.
- Implements symmetric same-side replacement: higher highs and lower lows replace the active same-side sequence pivot; less-extreme/equal pivots remain in raw evidence as `SUPERSEDED_FOR_SEQUENCE`.
- Emits `INITIAL_HIGH`, `INITIAL_LOW`, `HH`, `LH`, `EQH`, `HL`, `LL`, `EQL`, comparison pivot IDs, price delta and relative delta percentage.
- Output is deeply immutable without freezing nested objects owned by the upstream B2-A input.
- GitHub Actions run 46011622297 passed **19/19** deterministic B2-B tests on commit `eefa675c5cacab59e7d3aa0c25757dd1c22bbbc8`.
- PR #13 is draft and unmerged, based on the B2-A candidate branch. This code is research-only; it is not wired into the app or LONG/SHORT path. B1 remains NOT ACCEPTED.

Next: independent review of exact B2-A/B2-B source and tests; then B2-C protected swings and BOS/CHoCH only as a separate isolated increment, still gated from production by B1 acceptance.


---

## 18. Current verified state — B2-A through B2-G (2026-11-27)

**Candidate branch:** `feature/b2g-chart-projection-contract-2026-11-27`  
**Draft PR:** #20, base `feature/b2f-mtf-structure-confluence-2026-11-27`  
**Scope:** isolated analytical modules and research harness only. No application HTML or `main` changes.

### Implemented candidate modules

- B2-A: causal swing pivot detection, exact-price plateau policy, rightmost plateau representative, availability timestamps and fail-closed B1 admission.
- B2-B 2.2.0: alternating swing sequence, explicit same-candle dual-pivot exclusion, immutable sequence history at availability time, final active sequence kept separately.
- B2-C 2.1.0: HH/HL/LH/LL state, BOS/CHoCH/sweep event replay from causal sequence history, final active pivots separated from historical event pivots.
- B2-D: support/resistance zones and candidate levels, with ambiguous dual pivots allowed only as explicitly tagged raw S/R evidence.
- B2-E: breakout/retest lifecycle; source pivot provenance validated against accepted-at-availability history.
- B2-F: 1D/4H/1H structure confluence against an MTF snapshot contract.
- B2-G: causal chart-neutral projection DTOs; active, superseded and ambiguous pivots are distinct; event sources are checked against sequence history.

### Verified test and historical replay evidence

- Integrated GitHub Actions run `46031937203`: **181/181** deterministic tests passed (B2-A 21, B2-B 21, B2-C 35, B2-D 21, B2-E 24, B2-F 30, B2-G 29).
- Historical replay run `46032038435`: full B2-A/B/C on BTCUSDT and ETHUSDT 1H/4H/1D archive series; 30 sampled 160-candle B2-A–B2-E windows; synchronized MTF B2-F/B2-G execution for both symbols.
- Prefix invariance: 18/18 checks passed across the six symbol/timeframe series, comparing B2-A pivot availability and B2-C event history at three historical cutoffs.
- The historical report is recorded in `docs/audits/B2_PRELIMINARY_HISTORICAL_REPLAY_2026-11-27.md`; CI artifact name: `b2-historical-replay-report`.

### Critical limitations

- Archive ends 2025-12-05; it is not current 2026 market data.
- Historical replay used a synthetic B1-valid wrapper, not the production B1 REST/WS adapters.
- MTF provider-time spread was synthetic zero; live Bybit spread calibration is still open.
- Zone/retest tolerances and 2/2 pivot strength are exploratory settings, not calibrated production parameters.
- Exact-source independent audit and iPhone/Safari acceptance remain outstanding.
- B1 remains NOT ACCEPTED. B2 is not approved for production or app integration.
- Do not merge PR #20 or change `main` without explicit owner approval.

### Next gates before app integration

1. Independent exact-source review of the current B2-A–B2-G branch and historical harness.
2. Review and calibrate pivot strength, zone span and retest parameters on additional/out-of-sample data.
3. Complete B1 live concurrent Bybit 1D/4H/1H capture and provider-time spread policy.
4. Verify the current candidate on iPhone/Safari, including symbol/timeframe switches, reconnect and stale/fallback handling.
5. Prepare a separate integration candidate only after all gates pass.



## 19. B2 application integration candidate — 2026-11-27

**Integration branch:** `integration/b2-market-structure-ui-2026-11-27`  
**Base for the integration candidate:** B1-D candidate `feature/b1-d-live-market-data-2026-11-27` (not `main`).  
**Current integration commit:** `32bb3a875c4031bb171b935120ef174b68b828cc`.

### App changes

- Inlined B2-A through B2-G browser-compatible modules into the single-file HTML prototype, preserving the existing single-file delivery model.
- Added a B2 Market Structure panel with structure state, active/ambiguous pivots, last BOS/CHoCH event, confirmed/candidate S/R counts, retest lifecycle summary and explicit MTF-disabled status.
- Added chart overlays for causal swing markers, structure events and confirmed S/R zones.
- Confirmed zones are rendered only from the first chart candle at or after `visible_from_ms`; they are not backdated onto candles that predate confirmation.
- B2 remains display-only. It does not modify the existing LONG/SHORT/WAIT decision path.
- B2-F MTF is deliberately not called by the app until live provider-time spread is measured and calibrated. B2-G emits an explicit null MTF context for this single-timeframe view.
- Zone span and retest tolerances are explicitly exploratory display parameters, not calibrated trading settings.

### Verified CI

- B2 application integration run [46034275312](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46034275312): all seven B2 module suites and the browser/mobile integration job passed.
- Browser fixture: 220 closed synthetic 1H candles; B1 quality VALID; B2 output VALID; 33 swing markers, 65 structure events, 2 confirmed zones and 2 retest lifecycles; MTF context null as intended; projection attached to chart; B1 STALE input correctly blocked at B1 admission.
- Mobile viewport check at 390×844: B2 panel visible, card width 366 px, chart width 334 px, no horizontal overflow; zero browser page errors.
- B1 browser/data verification run [46034276646](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46034276646) passed. Live Bybit REST check was explicitly SKIPPED_PROVIDER_BLOCKED because both public REST hosts returned HTTP 403 from the GitHub runner. This is not a live Bybit success.
- B2 research suite run [46034274801](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46034274801) passed all seven module test steps.

### Remaining gates before owner iPhone review / production acceptance

1. Re-run the exact latest integration commit through CI after the final chart availability-time overlay regression.
2. Provide an iPhone/Safari preview of this branch and verify the actual Bybit feed, chart overlays, symbol/timeframe switching and reconnect/fallback behavior.
3. Calibrate MTF provider-time spread from concurrent live Bybit 1D/4H/1H captures before enabling B2-F in the app.
4. Review/calibrate 2/2 pivot strength, S/R zone span and retest tolerances on current and out-of-sample market data.
5. Keep B2 display-only until a separate validation supports any later connection to directional decisions.

No merge to `main` has been made. The integration branch and any PR remain unmerged pending owner review.


## 2026-11-27 — B2 application integration preview

A separate integration-preview branch now embeds B2-A through B2-G into the single-file HTML prototype. This is a research/visualization preview, not production acceptance.

- Branch: `integration/b2-market-structure-ui-2026-11-27`.
- B2-A/B/C/D/E run against the existing B1 canonical snapshot and quality report for the selected chart timeframe.
- B2-G creates the chart projection. The UI renders causal swing labels, structure events, and confirmed support/resistance zones; a separate panel summarizes structure, events, zones, and retest lifecycle.
- B2-F remains embedded as a research module but is not invoked in the live UI. The B2-G projection contract now permits an explicit null MTF result and returns `mtf_context: null`; this is not MTF approval and does not create directional permission.
- Zone span (0.1% of median close) and retest tolerance/buffers (0.05%) are provisional visualization parameters only. They are not optimized or validated trading parameters.
- B2 output does not feed the Stage A LONG/SHORT/WAIT decision. The panel explicitly identifies the B2 layer as research-only.

### Verified integration evidence

- B2 research suite run `46034125614`: 182/182 deterministic tests passed (B2-A 21, B2-B 21, B2-C 35, B2-D 21, B2-E 24, B2-F 30, B2-G 30).
- B2 app integration run `46034125941`: passed. Browser fixture used 220 closed synthetic candles and produced 33 active swing markers, 65 structure events, 2 confirmed zones and 2 retest lifecycles. Invalid/stale B1 quality blocked B2 at the B1 admission gate.
- Mobile viewport check at 390×844: B2 card visible, chart width 334 px, no horizontal overflow.
- B1 browser suite run `46034125888`: passed with zero browser page errors. Live Bybit capture was explicitly skipped because the GitHub runner was denied by the provider (HTTP 403); this is not a live-market pass.
- Historical replay remains separate: run `46032038435`, six BTC/ETH timeframe series, 18/18 prefix-invariance checks. Archive ends 2025-12-05 and the replay uses a synthetic B1-valid wrapper.

### Remaining acceptance gates

1. Owner visual/functional verification on iPhone Safari.
2. Live concurrent Bybit 1D/4H/1H provider-time capture and measured spread policy before enabling B2-F.
3. Independent exact-source review of the final integrated HTML and modules.
4. Calibration/out-of-sample review of pivot, zone and retest parameters before any trading-decision use.

`main` remains unchanged. No PR has been merged. This preview must not be treated as an approved trading signal source.


### Clean integration PR snapshot

- Clean preview branch based directly on current `main`: `integration/b2-clean-preview-2026-11-27`.
- Draft PR #22: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/22
- PR base is current `main`; branch is one snapshot commit ahead before CI workflow updates, with no main changes or merges.
- This clean branch preserves the newer main-branch B2-F spec and the main `docs/Screenshots.md` file.
- PR #22 remains draft. Merge only after iPhone/Safari acceptance, live MTF calibration, independent review and explicit owner approval.

### Clean integration branch verification (latest)

- Current draft PR #22 head: `3d6c721044118f5a04f5498e60f03c1e13b7597b`.
- Base `main`: `bc8af9270dfa5f3d475ae928731476b6dae87b2a`; comparison is 9 commits ahead / 0 behind.
- B2 app integration run 46034803848: success; all seven B2 module test steps and Chromium/mobile integration passed.
- B2 suite run 46034803544: success, 182/182 deterministic tests.
- B1 browser/data run 46034808544: success; deterministic groups 50/50, 32/32, 72/72, 20/20; zero browser page errors.
- Live Bybit REST was skipped as `SKIPPED_PROVIDER_BLOCKED` because GitHub runner requests to both public REST hosts received HTTP 403. No live Bybit pass is claimed.
- Synthetic mobile viewport 390px: no horizontal overflow. iPhone Safari remains untested.
- PR #22 is still draft and unmerged. `main` is unchanged.


### Clean PR #22 verification refresh

- Clean-branch B2 research suite: run `46034803544`, passed.
- Clean-branch B2 app browser/mobile integration: run `46034803848`, passed. The browser test also verifies that a confirmed S/R zone starts at its causal `visible_from_ms` position rather than being backdated across the chart.
- Clean-branch B1 browser suite: run `46034803715`, passed with zero page errors. Live Bybit capture was skipped due GitHub runner HTTP 403.


- Clean-branch full historical replay: run `46035136810`, passed on the final B2 module set. The report explicitly identifies the replay as archive-based with a synthetic B1-valid wrapper and no live-provider or trading-edge claim.


### Full B2 historical replay completed

- Report: `docs/audits/B2_HISTORICAL_REPLAY_RESULT_2026-11-27.md`.
- Workflow: [46035136810](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46035136810), successful; artifact ID 15216436698.
- Full-series B2-A/B/C replay completed on six BTCUSDT/ETHUSDT 1H/4H/1D series; integrity checks found zero invalid rows, duplicates, gaps or off-grid timestamps.
- 18/18 prefix-invariance checks passed.
- B2-D/B2-E were tested on five sampled 160-candle windows per series plus final synchronized MTF windows; this was not a full-series zone/retest replay.
- Synthetic synchronized MTF outputs were UP|UP|DOWN / MIXED for BTC and ETH. Provider-time spread was artificially set to zero in the historical wrapper; live spread calibration remains open.
- No profitability, expectancy, win-rate or current-2026 regime adaptation was tested. Archive ends 2025-12-05.


## 2026-11-27 — B2 merge и старт B3

- Исправлена устаревшая запись в заголовке документа: PR #22 действительно merged в `main`; merge commit `d2b8220572ec407a62c5a359af3c0264919932b1`.
- Main HTML включает B2-A…B2-G и B2 chart projection. B2-F остаётся отключённым до live provider-time calibration; B2 не подключён к LONG/SHORT/WAIT.
- B3 начат в ветке `feature/b3-chart-ui-redesign-2026-11-27`, созданной от merge commit выше.
- Цель B3: увеличить мобильную рабочую область графика, добавить режимы Clean/Structure/Full и независимые переключатели слоёв, снизить плотность меток без изменения B1/B2 output.
- Спецификация: `docs/specs/B3_CHART_UI_REDESIGN_SPEC_2026-11-27.md`.
- Ветка-кандидат содержит изменения HTML, browser integration test и workflow trigger. Оба inline JavaScript script проходят syntax check. На commit `c8a79a2429f10fafdca28987c28e384ecba467db` GitHub Actions прошёл: B1 browser/live-data verification SUCCESS, B2 application integration SUCCESS (включая B2-A…G и мобильные browser assertions). После небольшой очистки диагностического тестового вывода повторный CI для текущего HEAD ожидается. iPhone Safari acceptance пока не подтверждён.
- B3 не merged; `main` остаётся неизменным относительно merge commit #22.


### B3 browser/CI verification — 2026-11-27

- B2 application integration workflow [46038517628](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46038517628): SUCCESS. B2-A…B2-G deterministic suites passed; browser integration and mobile chart UI assertions passed; zero browser page errors.
- B1 candidate browser/data workflow [46038517602](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46038517602): SUCCESS. Stage A 50/50, B1 contract 32/32, quality 72/72, MTF 20/20; browser chart/volume and mobile layout checks passed; zero page errors.
- B3 browser test verified Clean/Structure/Full presets, manual layer toggle/custom mode, 390×844 mobile viewport, chart height >=440 px, no horizontal overflow, and causal S/R zone positioning.
- Live Bybit REST probe was skipped as `SKIPPED_PROVIDER_BLOCKED`: GitHub Actions runner received HTTP 403 from both `api.bybit.com` and `api.bytick.com`. This is not a live Bybit pass or evidence of provider unavailability elsewhere.
- The first CI attempt exposed mobile horizontal overflow from chart controls and an old B1 visual test assumption that EMA200 was always visible. Both were corrected: chart grid/control containers now constrain width, and the EMA regression explicitly enables the EMA layer before testing it.
- PR #23 was merged into `main` as `7d34a3539c9a655bca546bbb7b0c8ff2293b80ee`. iPhone/Safari owner visual acceptance remains pending after integration.


## B3 — завершение реализации и интеграция (2026-11-27)

- PR #23 merged в `main`: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/23.
- Merge commit: `7d34a3539c9a655bca546bbb7b0c8ff2293b80ee`; проверенный PR HEAD: `e65715efea1fa97527f03ccb7e883cc8d6737e58`.
- Основной HTML в `main`: blob `6b5521195454bc3d3be3e18cc7f4fb10682ee48b`, 511,597 bytes. B3 UI присутствует в основном файле.
- На точном PR HEAD успешно завершились B1 browser/live-data workflow `46039070502` и B2 application integration workflow `46039070648`. B2 job включает B2-A…B2-G deterministic suites и Chromium/mobile browser checks; B1 job завершился SUCCESS.
- Проверки включали 390×844 mobile viewport, высоту canvas не менее 440 px, отсутствие горизонтального переполнения, Clean/Structure/Full presets, ручное переключение слоёв и причинное позиционирование S/R.
- Live Bybit REST probe пропущен/заблокирован на GitHub runner из-за HTTP 403 от `api.bybit.com` и `api.bytick.com`. Это не подтверждает live Bybit connectivity.
- iPhone/Safari acceptance остаётся следующим пользовательским этапом после интеграции. B3 меняет представление графика; B1/B2 engine и LONG/SHORT/WAIT не подключались к новым UI переключателям.

---
## Актуальное продуктовое решение и план после B3 — 2026-11-27

Этот раздел — актуальная фиксация решения владельца проекта и имеет приоритет над более ранними, неактуальными статусами и очередностью этапов в этом документе. Фактический код и merge-статусы сверять с GitHub main.

- B3 интегрирован в main через PR #23; пользователь сообщил, что график стал значительно лучше.
- Следующий технический этап — **B4: надёжный Live Data Path**. До изменения кода провести аудит текущего main; обеспечить согласованный REST/WS, обновление last price и forming candle, finality/reconciliation, reconnect/fallback и fail-closed quality gate. Синтетические проверки не заменяют реальную проверку Bybit на iPhone/Safari.
- **Market Journal утверждён как B5**, проектирование его схемы допускается параллельно B4. Первая версия: локальное хранение + JSON export/import, без backend. Журнал записывает market snapshot, data quality/provenance, структуру и доступные на момент снимка события, решение LONG/SHORT/WAIT/skip, необязательный план и последующий исход. Записывать также WAIT и пропуски, не только сделки. Различать paper observations и реальные сделки; неизвестный исход хранить как pending.
- После этого: B6 — развитие/проверка аналитического ядра; B7 — максимум 2–3 объяснимых setup-сценария; B8 — проверка на журнале и независимых исторических/out-of-sample данных; B9 — объяснимые решения и риск-контекст.
- Не добавлять много индикаторов, не строить автотрейдинг и не мигрировать стек ради моды. Сначала доказать практическую необходимость.
- Архитектурная цель: отделять data, quality, analytics, journal и UI, чтобы будущий переход на TypeScript/React и/или backend не требовал выбрасывать проверенные алгоритмы и тесты. Переписывание интерфейса при миграции возможно.

Единая актуальная дорожная карта: docs/ROADMAP.md, раздел «Актуализация продуктового направления и ближайших этапов — 2026-11-27».


## 2026-11-28 — B4 начат, аудит фактического main

- Создана draft PR #24: `B4: harden live candle finality and REST/WS reconciliation`; ветка `feature/b4-live-data-hardening-2026-11-28`.
- Аудированный main HTML blob до изменений: `6b5521195454bc3d3be3e18cc7f4fb10682ee48b` (511,597 bytes, 9,514 lines).
- Важное уточнение: текущий main уже содержит реальную интеграцию Bybit ticker+kline WebSocket в UI, REST bootstrap/history, 30s polling, REST reconciliation и reconnect. Старые описания LOG-ONLY / unmerged для этого кода устарели.
- Найден и исправляется дефект finality: подтверждённая WS-свеча могла измениться до REST reconciliation. Патч запрещает ticker и поздним same-ts WS delta менять `confirmed:true`; точный повтор считается duplicate; подтверждённая свеча отображается как закрытая.
- Stage A B1-D тест расширен на ticker-after-confirm, late delta и exact duplicate.
- B4 остаётся IN PROGRESS. CI на точном финальном PR HEAD, полный аудит race/recovery/fallback и реальный iPhone/Safari acceptance ещё обязательны. Live Bybit на GitHub runner не подтверждён.
- Подробности: `docs/audits/B4_MAIN_AUDIT_2026-11-28.md`.

- Дополнительно закрывается REST/WS race: REST refresh раньше восстанавливал только ticker lastPrice, теряя более свежий WS kline OHLCV. Добавлен versioned/freshness-aware replay последней kline только если она новее provider time REST snapshot; добавлен детерминированный regression. См. B4 audit.

- Добавлена защита от межтопикового out-of-order: provider timestamps не позволяют старому ticker перезаписать более новую kline; старая kline может обновить накопленный OHLCV, но не регрессировать close относительно более нового ticker. Regression проверяет оба порядка.

- Последняя проверка B4 PR #24, head 42f0511679167714e2a35c873ae0fc970502923c: B1 browser/live-data CI SUCCESS (run 46102775403), B2 app integration SUCCESS (run 46102775296), pageErrors отсутствуют. Live Bybit probe пропущен из-за HTTP 403 с GitHub runner. PR не слит; нужны дальнейший аудит и iPhone/Safari acceptance.
- Дополнительно защищён порядок WS-событий: более старый event time для той же свечи не откатывает OHLCV; более свежий ticker восстанавливает close после kline; старый ticker не перезаписывает более свежую kline. Сравнение same-candle event time ограничено тем же connGen.


## B4 exact-head CI checkpoint — 2026-11-28

- Tested app source blob: `c9711ffdd65c9667bfa7447b92ec05d73e60135f`, commit `01068b47736e9e1d9a206ae919accd8a6cea7255`, PR #24.
- B1 run 46103008965 SUCCESS: Stage A 50/50, B1 contract 32/32, quality 72/72, MTF 20/20, zero browser page errors.
- B2 run 46103008967 SUCCESS: B2-A…B2-G and browser/mobile integration passed.
- Live Bybit runner probe skipped because both REST hosts returned HTTP 403 from GitHub Actions. Not a live-provider pass.
- PR #24 remains open/unmerged. iPhone/Safari real-provider acceptance and exact-source review are still required.


## B4 lifecycle test update — 2026-11-28

B4 PR #24 adds Stage A regression `16d` for actual `pagehide`/`pageshow` listeners. It checks old WebSocket generation invalidation, close-state cleanup, new recovery generation, and fresh subscription ACK gating. The test is deterministic browser-side coverage only; actual iPhone/Safari background/foreground behavior remains an acceptance gate. Code commit: `1783a8e0b8294973366a61d32e75bb40458e338a`; exact-head CI pending at the time of this note.

## B4 provider timestamp guard — 2026-11-28

The B4 branch now requires a valid provider event timestamp (`msg.ts`) on each incoming kline message. Missing/invalid event time is rejected before chart mutation, with invalid-stream diagnostics. This prevents unorderable OHLCV events from entering the live chart and later diverging from REST reconciliation. Regression added. Commit `730917fb52a33064b204f425dfd57bd9ab2f0490`; exact-head CI pending. This does not establish live provider acceptance.

B4 also requires valid provider `msg.ts` on ticker messages before mutating ticker cache or emitting live-price updates. Missing/invalid timestamps are counted as invalid stream messages and rejected. Regression added alongside the kline timestamp guard. Latest code commit: `c5be074817dcee28cb7a7df3e095939150579de7`; exact-head CI pending.

Ticker integration fixtures now provide provider timestamps as required by the stricter B4 contract; the missing-timestamp negative test remains explicit. Latest source commit `109048c38bcaaabf18663e3897e87ecfdbe313d4`; exact-head CI pending.

B4 adds a stale-stream regression: stale ticker and kline caches are ignored, the visible price falls back to REST, and the UI marks the WS ticker stale. Source commit `4f5e369b52b4262dbad88d9ba54a3fc6d7378301`; exact-head CI pending.

B4 now includes a same-socket subscription-switch regression: delayed messages from the old timeframe/symbol are dropped, and new ETHUSDT/60 ticker/kline messages are accepted only after fresh ACKs. Source commit `67dfd2f36d46c58e66b5fcb2f233cca61626da69`; exact-head CI pending.

B4 now scopes live ticker/kline events and cached updates to both `connGen` and `recoveryGen`. This closes a reconnect edge where automatic reconnect could retain `connGen` while advancing `recoveryGen`, allowing a previous-cycle kline cache to appear current after new topic ACKs. Added regression. Latest source commit `d916e9a05b38ccb12758225e28f0a03fb82da3fe`; exact-head CI pending.

Recovery-generation regression fixture now primes ticker readiness explicitly so the test distinguishes topic ACK from ticker snapshot readiness. Latest source commit `40a36c90233c5bcd5186f1d0322620f99bd78939`; exact-head CI pending.

## B4 exact-head verification checkpoint — 2026-11-28

- PR #24 head: `94513b348a36ed3a91385d56ef52f4df4569326d`.
- Application HTML blob: `fffaa8c6c7448350c6db81bbdf6bee4d3a34504d`.
- B1 browser/live-data CI run `46105030207`: SUCCESS. Stage A 58/58, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; browser page errors 0.
- B2 application integration CI run `46105030212`: SUCCESS. B2-A through B2-G and browser/mobile integration passed.
- Live Bybit probe: `SKIPPED_PROVIDER_BLOCKED`; GitHub Actions received HTTP 403 from `api.bybit.com` and `api.bytick.com`. Do not treat this as live-provider verification.
- PR #24 remains open and unmerged. Remaining acceptance: real Bybit REST/WS behavior on iPhone/Safari, including timestamp payloads, forming candle, confirmed candle finality, REST/WS reconciliation, reconnect and prior-recovery cache invalidation, stale REST fallback, BTC/ETH plus 1H/4H/1D switching, and background/foreground recovery. Independent review of exact source also remains required.

### B4 latest verified checkpoint — 2026-11-28

- PR #24 head: fb3152f1a1d778f6f95f246fd1c77a0ef90fbf60; app HTML blob 3faed8d77a85df864ecf5eecc1bf2b55c53b85f9.
- Invalid kline events now invalidate the previous WS kline cache before REST reconciliation; dedicated Stage A regression added.
- B1 run 46109011261 SUCCESS: Stage A 59/59, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; browser page errors 0.
- B2 run 46109011273 SUCCESS: B2-A…B2-G and browser/mobile integration passed.
- Live Bybit REST remains unverified because the Actions runner received HTTP 403 from both public REST hosts. Do not interpret this as an iPhone connectivity result.
- PR #24 remains open/unmerged. Remaining gates: exact-source review and owner iPhone/Safari acceptance of real REST+WS behavior, reconnect, forming/final candles, stale fallback and instrument/timeframe switching.


### B4 latest code checkpoint — 2026-11-28

- Source commit: 86bf04418a9f270755a86c6e400565f0b6398978; HTML blob e29b50bb76c7b5dc2114bb002e5afb4ff50d2ba8.
- Kline cache is cleared before REST reconciliation when a new event is invalid or cannot be applied due to candle continuity/finality conflict; older out-of-order events do not erase a newer valid cache.
- B1 run 46109176498 SUCCESS: Stage A 59/59, B1 contract 32/32, quality 72/72, MTF 20/20; browser pageErrors 0.
- B2 run 46109176611 SUCCESS: B2-A…B2-G and browser/mobile integration passed; pageErrors 0.
- Live Bybit remains unverified by Actions because both REST hosts returned HTTP 403. iPhone/Safari acceptance remains required.

## B5 active implementation — 2026-11-28

B5 PR #25 is a draft stacked on B4 PR #24. Current feature slice includes immutable LONG/SHORT/WAIT observations, local browser persistence, explicit JSON import/export, append-only follow-ups, and separate completed actual trades. Snapshot records preserve quality reasons, B2 context, engine versions and a bounded candle window with finality; no future candle is included. Storage/import validation fails closed and does not overwrite prior valid records on errors. Dedicated browser contract suite and B1/B2 regressions are green on the latest code candidate; iPhone Safari acceptance remains required. Spec: `docs/specs/B5_MARKET_JOURNAL_SPEC_2026-11-28.md`.

## B5 exact-head checkpoint — 2026-11-28

- B5 PR #25 head: `8f77ff6427e5c5d8021286d971c6a82bfc7f41b5`, base `feature/b4-live-data-hardening-2026-11-28` (B4 PR #24 candidate).
- B5 browser contract run `46106500180`: SUCCESS. Immutable snapshots, all decision states, no-look-ahead candle window, follow-ups, completed actual trades, JSON export/import, collision handling, storage failure and corrupt-storage recovery passed. Browser pageErrors: 0.
- B1 run `46106500094`: SUCCESS. Stage A 58/58; B1 contract 32/32; quality 72/72; MTF 20/20. Live Bybit probe remains skipped due runner HTTP 403.
- B2 run `46106500087`: SUCCESS. B2-A through B2-G and browser/mobile integration passed.
- B5 implementation is functionally ready for independent review. iPhone Safari acceptance remains outstanding; open-position tracking is deferred.

## B6 audit checkpoint — 2026-11-28

B2-A through B2-G passed static contract review, source/inline parity, unit/integration tests and pinned historical replay. Exact source/inline parity is now enforced in CI. Historical replay uses BTC/ETH USDT-M perpetual archive pinned to `9ca04178df06ce649f00779a49e11094fe5b1c70`; all six series have zero invalid rows, duplicates, gaps and off-grid timestamps. At final archive cutoff, the 160-bar structure state matched full-history output across all six series and 160/400/800/1600 lookbacks. Longer lookbacks add many old zones, so retain 160 bars until freshness/relevance logic is implemented. B2-F remains display/research context only, not a directional signal. Audit: `docs/audits/B6_ANALYTICS_CORE_AUDIT_2026-11-28.md`. CI: B2 app/parity `46107248773` SUCCESS; replay `46107248819` SUCCESS.

## B7 Setup Engine checkpoint — 2026-11-28

- B7 implementation is on draft PR #27, branch `feature/b7-setup-engine-2026-11-28`, stacked on B6 PR #26. Do not merge directly to `main` ahead of B4/B5/B6 dependencies.
- Added deterministic `B7ExplainableSetupEngine` for BREAKOUT_RETEST, FALSE_BREAKOUT_RECLAIM and TREND_CONTINUATION_AFTER_CORRECTION. It consumes same-snapshot B1-valid closed candles and B2-A/B/C/D/E outputs; validates B2-C breakout provenance for B2-E lifecycles and confirmation-candle finality.
- Integrated the engine into the production HTML with a separate Russian-language B7 setup panel. Existing LONG/SHORT/WAIT decisions are unchanged. B2-F MTF is not a directional gate. B5 observation snapshots preserve the B7 result inside the captured B2 analysis object.
- B7 exact source/inline parity is enforced by `tests/b2-inline-source-parity.test.cjs`. B7 unit suite: 22 deterministic tests. CI run `46115303655` SUCCESS: B2-A..G + B7 parity, B7 unit tests, B2 regression suite, pinned historical B7 replay, browser integration and mobile layout. Browser fixture reported B7 VALID with zero candidates and pageErrors 0.
- Historical B7 replay passed on the pinned BTC/ETH USDT-M archive (`9ca04178df06ce649f00779a49e11094fe5b1c70`): 30 production-equivalent 160-bar windows and 18 prefix cutoffs across BTCUSDT/ETHUSDT on 1H/4H/1D. Every emitted candidate/confirmation was available by its cutoff and repeated prefix runs were deterministic. Remaining: independent review and owner iPhone Safari acceptance. B7 candidates are research evidence, not trade signals or proof of profitability. B8 statistical validation remains required before B9 directional integration.


### B7 historical replay checkpoint — 2026-11-28

- B7 pinned historical replay now passes in CI run `46115303655`: BTCUSDT/ETHUSDT on 1h/4h/1d, five 160-candle windows per series (30 total) plus 18 historical prefix-cutoff runs. All B7 candidates and confirmation evidence in each prefix run are causal to its cutoff and deterministic on repeat.
- Rolling-window replay detected 40 research candidates: 36 confirmed and 4 pending. Scenario counts: 20 BREAKOUT_RETEST and 20 FALSE_BREAKOUT_RECLAIM. No TREND_CONTINUATION_AFTER_CORRECTION occurred in these 30 windows; synthetic positive/negative unit tests cover its logic, but historical occurrence is not demonstrated in this sample.
- Full details and limitations: `docs/audits/B7_HISTORICAL_REPLAY_2026-11-28.md`. This is not a strategy backtest and provides no evidence of profitability.
- CI also passed 22 B7 unit tests, B2-A..G regressions, source/inline parity and browser/mobile integration. Remaining: owner iPhone Safari acceptance and a second-person review. B7 still does not affect LONG/SHORT/WAIT.


## Owner acceptance and UI scope decision — 2026-11-28

The owner tested the B7 application branch on the target device and confirmed that the application works and the new B7 panel provides detailed explanations. This is functional owner acceptance of the current B7 presentation, not a final UX/UI sign-off.

Usability, wording refinement, menu structure, navigation model and visual redesign are explicitly deferred. They will be handled together in a dedicated UX/UI design stage, when the menu and overall interaction model can be redesigned coherently. Do not spend current analytics-engineering time polishing or restructuring the existing menu/panel UI, and do not treat the current layout as the final product design.

Current development priority remains analytical functionality, correctness, validation and evidence quality. Keep the interface changes minimal where needed to expose and test analytical capabilities. Revisit UX/UI as a consolidated later stage.


## B8 — Statistical Validation (2026-11-28)

**Status: IN PROGRESS.** Work is isolated in draft branch `feature/b8-statistical-validation-2026-11-28`, based on B7 candidate head `46820a743fc1c08eb34b6c1851315d8b57ef8e1d`.

B8-A schema audit and draft methodology are recorded in:
- `docs/specs/B8_STATISTICAL_VALIDATION_SPEC_2026-11-28.md`
- `docs/audits/B8_OPENING_SCHEMA_AUDIT_2026-11-28.md`

Confirmed B5 path: `observation.analysisSnapshot.b2.setups.setup_candidates`. B5 stores up to 160 candles with explicit `closed` / `forming` finality. Prospective journal validation requires an explicit user-exported JSON file; browser-localStorage is not accessible to repository CI.

Initial B8-B implementation adds pure research modules:
- `src/research/b8-outcome-evaluator.js`
- `src/research/b8-statistics.js`
- `tests/b8-outcome-evaluator.test.cjs`
- `.github/workflows/b8-statistical-validation.yml`

Baseline entry is the first candle close whose finality availability is strictly later than candidate availability. The evaluator computes forward returns/MFE/MAE and optional conservative barriers. Net fee/slippage output remains unavailable unless all four explicit cost inputs are supplied; funding is not applied. The evaluator is research-only and does not change the app HTML or LONG/SHORT/WAIT.

Historical candidate generation/deduplication, chronological out-of-sample validation, B5 JSON import, dependence-aware uncertainty and independent review remain open. No profitability claim is permitted.


B8 checkpoint: B8-A schema/methodology audit and B8-B deterministic evaluator + B5 import adapter are implemented in draft PR #28. Exact CI runs `46116869096` (evaluator/statistics) and `46116871532` (journal adapter) passed. This is not completion of B8: historical candidate census, deduplication, chronological out-of-sample validation, dependence-aware inference and prospective journal evaluation remain open.


### B8-C exploratory historical checkpoint — 2026-11-28

The pinned exploratory B8 historical pipeline ran successfully in CI run `46117156657` on code head `cf16dd38e9b8cc7fb7f923d7999add2c4a46b0e5`. It generated a report from 40 unique sampled candidate IDs: 36 confirmed and 4 pending; all 36 confirmed candidates had a causal entry proxy. Chronological split counts were TRAIN 22 / VALIDATION 8 / TEST 6. The test sample is far too small for statistical validation; the descriptive test returns were negative, but neither a positive nor negative performance conclusion is justified. Full details: `docs/audits/B8_HISTORICAL_OUTCOME_EXPLORATION_2026-11-28.md`.

B8-C exploratory pipeline — PASS. B8-C statistical validation remains INCOMPLETE. The five-window sample is not an exhaustive event census, confidence intervals are not cluster-aware, costs/funding are not observed, and no prospective B5 export has been evaluated.


## B9 — Automatic Market Journal Capture (2026-11-28)

**Status: implementation candidate; CI and iPhone Safari acceptance pending.** Work is isolated in `feature/b9-automatic-market-journal-2026-11-28`, based on B8. The application now attempts to append an observation after a current successful analysis cycle. Capture includes LONG/SHORT/WAIT and B2/B7 context, including zero-candidate outcomes. Deterministic capture keys suppress repeated identical snapshots across both automatic and manual capture. Stale/error/aborted request paths are excluded. Existing localStorage and JSON export/import remain; no backend or closed-app execution is included. See `docs/specs/B9_AUTOMATIC_MARKET_JOURNAL_SPEC_2026-11-28.md`. Do not merge until exact-head CI and owner iPhone Safari checks pass.


## 11. B10 — Cloud Journal Sync checkpoint (2026-11-28)

B10 PR #30 remains draft on `feature/b10-supabase-journal-sync-2026-11-28`, based on B9 candidate head `28b7101bdd0ba999ff7396c49d07215ccb4fd911`. B9 PR #29 also remains draft. B10-A auth bootstrap is committed at `683529dc10a2495bf2b310d2fe464f3cc7e3a4bd`: pinned Supabase JS UMD, GitHub sign-in/sign-out UI, PKCE, persisted session and exact current HTTPS return URL. It uses only the publishable key and performs no database writes. Three inline scripts passed syntax parsing. Live OAuth/provider setup and iPhone acceptance remain pending.

The currently published GitHub Pages app is still the `main` version. Its HTML was checked and does not contain the B9 journal or Supabase Auth. The B10 candidate is not yet deployed to Pages. Do not treat the user's successful opening of Pages as a test of B9/B10. No local journal data was migrated or deleted, and Supabase journal tables remain empty at the last verified audit.


---

## 2026-11-28 — старт Market Regime Engine v1

- Создана отдельная аналитическая ветка feature/market-regime-engine-2026-11-28 от текущей рабочей ветки feature/b11-google-drive-backup-2026-11-28, чтобы сохранить существующую сборку и не менять main.
- Начат новый изолированный компонент src/analysis/market-regime-engine.js.
- Первая версия различает UPTREND, DOWNTREND, RANGE, IMPULSE, TRANSITION и UNKNOWN.
- Вход привязан к точному B1 snapshot/quality report и, если передан, к тому же snapshot/cutoff B2-C result.
- Расчёт использует только закрытые свечи, EMA20/50/200, ATR14, нормализованные наклоны/разрывы EMA, ширину диапазона и недавнее импульсное смещение.
- Несовпадение B1 quality, происхождения свечей, finality, непрерывности или B2-C identity приводит к fail-closed результату.
- Политика обязательная, версионированная и с явными параметрами. Первичные пороги не откалиброваны и предназначены только для детерминированных fixtures.
- Добавлены tests/market-regime-engine.test.cjs, docs/specs/MARKET_REGIME_ENGINE_SPEC_2026-11-28.md и отдельный GitHub Actions workflow.
- Локальная проверка точного исходного кандидата: 19/19 детерминированных тестов PASS; syntax parse PASS.
- Компонент пока не встроен в HTML, не отображается в UI и не влияет на LONG/SHORT/WAIT. Никаких торговых выводов или утверждений о прибыльности не делается.
- Следующие обязательные шаги: exact-head CI, независимый source review, replay на закреплённом BTC/ETH архиве 1H/4H/1D с prefix cutoffs и анализ чувствительности порогов. Только после этого решать вопрос о read-only UI интеграции.


---

## 2026-11-28 — analytical engine source audit and exact-head CI

- GitHub Actions run 46164808349 completed successfully on exact candidate head a8b1f4bc1bb7a96801a52317a303716129ac1ed3: syntax parse PASS, deterministic tests 19/19 PASS.
- Corrected the Market Regime Engine spec to report 19/19 tests; thresholds remain uncalibrated and the module remains isolated from the production HTML and LONG/SHORT/WAIT path.
- Audited the existing application pipeline. The HTML already executes B2-A → B2-B → B2-C → B2-D → B2-E → B2-G and B7. Do not create duplicate support/resistance or breakout engines.
- B2-F source exists but the current HTML does not invoke it; B2-G currently receives b2f_result: null.
- B2-D currently creates zones from causal swing-pivot clusters, but zone width is a percentage-of-median-price setting in the HTML rather than ATR-normalized; freshness is NOT_CLASSIFIED and no active-zone strength ranking exists.
- B2-E already handles close-confirmed structural breaks, historical-zone boundary clearance, retest lifecycle, failed retest and role reversal. Its buffers are also percentage-of-median-price-derived absolute values; volume/range expansion quality is not part of its break admission.
- Added docs/specs/ANALYTICAL_ENGINE_AUDIT_2026-11-28.md as the source-of-truth audit and next implementation order.
- Next code work: B2-D zone quality/freshness/ATR normalization, then B2-E breakout-quality/buffer improvements, then a dedicated bearish impulse/selloff classifier. No UI or LONG/SHORT/WAIT integration until historical replay and sensitivity validation.


## 2026-11-28 — B2-D/B2-E evidence layers and Market Impulse Event Engine

- B2-D zone-context candidate: PR #34, branch `feature/b2d-zone-context-engine-2026-11-28`; exact-head GitHub Actions run 46165819188 succeeded. Deterministic suites: zone context 15/15, existing B2-D 21/21, existing B2-E 24/24. Candidate remains Draft and unmerged.
- B2-E breakout-quality candidate: PR #35, branch `feature/b2e-breakout-quality-engine-2026-11-28`; exact-head GitHub Actions run 46166190540 succeeded. Deterministic suites: breakout quality 16/16, B2-D zone context 15/15, B2-E retest 24/24. Candidate remains Draft and unmerged.
- Market Impulse Event Engine: PR #36, branch `feature/bearish-impulse-selloff-engine-2026-11-28`; exact-head GitHub Actions run 46166752868 succeeded. Deterministic suites: impulse/selloff 16/16, B2-D zone context 15/15, B2-E breakout quality 16/16 (47 assertions total). Candidate remains Draft and unmerged.
- Impulse engine separates strong selloff, partial-evidence selloff, bearish/bullish impulse, unconfirmed directional move and no impulse. B2-E retest outcomes are reported separately: successful bearish retest means broken support held as resistance; failed retest means support was reclaimed and the breakdown invalidated.
- Initial thresholds are engineering defaults only. No historical calibration, predictive edge, production HTML integration or LONG/SHORT/WAIT change has been established.
- An accidental duplicate B3 impulse implementation was removed from this branch. Keep `market-impulse-event-engine.js` as the single impulse/selloff candidate.
- Next work: audit the current production decision path and historical replay contracts; build a reproducible prefix-only BTC/ETH replay harness for the regime, zone, breakout and impulse candidates. Do not integrate uncalibrated labels into live trade decisions.


## 2026-11-28 — read-only analytical engine integration candidate

- PR #37: `feature/analytical-engine-integration-2026-11-28`, Draft, based on the current analytical candidate stack. It modifies only the single-file application HTML, an integration regression test, and a dedicated workflow.
- Embedded the Market Regime, B2-D Zone Context, B2-E Breakout Quality and Market Impulse Event engines into `CryptoAnalyst_StageA_S6_updated.html`.
- `runB2Analysis` now computes these four research outputs from the same B1 snapshot/cutoff and the corresponding B2 upstream results.
- Added a read-only UI card showing regime, nearest active support/resistance, latest breakout evidence/retest status and impulse/selloff classification.
- The existing `BasicAnalyticsEngine` LONG/SHORT/WAIT calculation is unchanged. The new research outputs are not passed into it and cannot alter the decision.
- Exact current integration head: `6284b355b89094816fc198bc9bd1eaed0bf0e47a`. GitHub Actions run 46166985164: SUCCESS.
- Integration assertions: 4/4 PASS; B2-D existing 21/21; B2-D zone context 15/15; B2-E retest 24/24; B2-E breakout quality 16/16; Market Impulse 16/16. Market Regime test workflow step also passed. Total explicitly logged PASS assertions: 96.
- Candidate remains Draft and is not deployed to GitHub Pages/main. Historical BTC/ETH prefix replay, threshold sensitivity, iPhone/PC browser acceptance and owner approval remain required before merge or any decision-path integration.


## 2026-11-29 — Shadow Decision Layer candidate

- Added a read-only shadow decision engine that evaluates confirmed B7 setup candidates against Market Regime and Market Impulse outputs.
- Requires exact snapshot ID, symbol, timeframe and analysis cutoff identity across upstream outputs; blocks mismatched or unavailable evidence.
- Classifies each candidate as ALIGNED, WATCH, CONFLICT, UNCONFIRMED or PENDING. These are research states, not LONG/SHORT signals.
- Exposes aggregate diagnostics in the advanced analytics panel and retains the result in the B2 analysis object captured by the journal.
- Existing production LONG/SHORT/WAIT logic is unchanged. No probability, profitability or execution behavior is added.
- Candidate branch: `feature/shadow-decision-layer-2026-11-29`, based on PR #37 head. Pending CI and owner browser acceptance; not merged or deployed.


**CI update 2026-11-29:** exact PR head `1c65b1834e13e75e8bc9fda8552588a46aa492dc`; GitHub Actions run [46223106233](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46223106233) SUCCESS. Shadow engine unit tests 7/7 PASS; inline HTML parsing and integration assertions PASS; existing Market Regime, B2-D, B2-E, breakout-quality and impulse suites PASS. Browser/mobile owner acceptance is still pending.


## 2026-11-29 — Shadow Context Enrichment candidate

- Candidate branch: `feature/shadow-context-enrichment-2026-11-29`, stacked directly on the exact PR #53 head; no merge to main and no deployment.
- Upgraded the read-only Shadow Decision Engine to consume same-snapshot B2-D zone context and B2-E breakout-quality/retest evidence.
- LONG evaluates nearest active resistance; SHORT evaluates nearest active support. Distance bands are initial descriptive research buckets (0.35 / 0.75 ATR), not calibrated thresholds.
- Same-direction breakout evidence is selected only when its candle close is no later than the analysis cutoff. Retest success/failure/waiting/expiry is exposed separately.
- Missing optional context is explicitly UNAVAILABLE; valid scope mismatch blocks. No production LONG/SHORT/WAIT path is changed.
- Added deterministic tests for opposing zones, breakout quality, retest outcomes, cutoff filtering and unavailable optional inputs. Exact-head CI and source/browser review are pending.


## 2026-11-29 — Shadow Context Enrichment validation update

- Candidate branch now includes neutral-regime guard: directional impulse alone cannot promote a candidate when regime bias is NEUTRAL.
- Standalone engine and embedded HTML engine were checked for exact source parity after the guard fix.
- Added deterministic boundary tests for 0.35 / 0.75 ATR, neutral-regime behavior, and latest same-direction breakout selection.
- First PR #54 regression attempt exposed the neutral-regime promotion defect. The implementation and test were corrected. A fresh exact-head CI result has not yet been obtained; do not mark validation complete.
- PR #54 remains Draft and stacked on PR #53. No main merge or Pages deployment.


## Exact-head regression result — 2026-11-29

- Validation PR #55 was opened from an exact copy of PR #54's corrected head `1fa557d3d403dac0758eda81571a96d4098efdeb` to obtain a fresh pull_request-triggered run after the connector's direct branch updates.
- GitHub Actions run `46224928000`: SUCCESS on that exact candidate head. All 9 workflow steps completed successfully, including HTML integration, B7, Shadow Decision, Market Regime, B2-D support/resistance, B2-D zone context, B2-E retest, B2-E breakout quality and Market Impulse.
- Shadow Decision suite: 19/19 PASS, including neutral-regime guard and ATR boundary tests. No failures in the workflow log.
- PR #54 remains the implementation PR and Draft. PR #55 is validation-only and must not be merged.
- This confirms deterministic regression and source integration only. It does not establish threshold calibration, predictive value, browser acceptance or trading performance.


## 2026-11-29 — Shadow historical replay candidate

- Follow-on branch: `feature/shadow-context-historical-replay-2026-11-29`, stacked on the validated Shadow Context Enrichment implementation PR #54.
- ShadowDecisionEngine accepts optional research-only zone threshold overrides; default app behavior remains 0.35 / 0.75 ATR.
- Added a causal replay harness using the pinned BTC/ETH Bybit archive through 2025-12-05, six instrument/timeframe series, 260-candle windows and approximately 14-day sampling.
- Eight threshold variants compare candidate-state transitions and descriptive forward close returns at 5/10/20 bars, normalized by pre-cutoff ATR.
- Research helper intentionally uses Market Regime v1 available in this candidate base; Market Regime v2 is not imported.
- Historical replay, exact-head CI, and report generation are pending. No production decision-path change or parameter promotion.

- The historical replay workflow definition is also present on the PR #54 base branch so pull-request validation can execute against this candidate.


## Exact-head historical replay results — 2026-11-29

- Candidate head: `d815a822317e68888c37d88262138fdcfeedc12e`.
- Full analytical regression: GitHub Actions run `46225399090` — SUCCESS; 139 PASS log assertions, 0 FAIL.
- Shadow historical replay and report validation: run `46225399140` — SUCCESS; all replay, report-check and artifact-upload steps completed.
- Dataset: pinned Bybit archive commit `9ca04178df06ce649f00779a49e11094fe5b1c70`, BTC/ETH × 1h/4h/1d, 780 sampled snapshots.
- Baseline 0.35/0.75 ATR: 2,288 candidate appearances; 2,230 confirmed; 58 pending. States: CONFLICT 928, UNCONFIRMED 966, WATCH 333, ALIGNED 3, PENDING 58.
- Baseline zone labels: CLEAR 1,940, NEAR 188, VERY_NEAR 160.
- Threshold sensitivity: very-near 0.20 changes 32/2,288 candidate states (29 CONFLICT→UNCONFIRMED, 3 CONFLICT→WATCH); very-near 0.50 changes 41/2,288 (39 UNCONFIRMED→CONFLICT, 2 WATCH→CONFLICT). Changing the NEAR boundary from 0.50 to 0.75 to 1.00 changes zone labels but did not change aggregate shadow-state counts in this sample.
- Baseline forward direction-adjusted close returns (ATR units): VERY_NEAR n=157, median -0.24282 / +0.01360 / +0.29315 at 5/10/20 bars; NEAR n=185, -0.09169 / +0.11196 / -0.19182; CLEAR n=1,871, +0.01134 / +0.01563 / +0.17461. Positive rates are near 40–55% and differ by horizon/series; this is not a demonstrated trading edge.
- Interpretation: retain 0.35/0.75 as the unpromoted baseline. Historical evidence does not justify changing thresholds. The near-boundary has no observed impact on final state distribution because only three candidates were ALIGNED. The strict regime/impulse conjunction merits separate diagnostic review before any threshold or decision-path change.
- Report artifact: workflow run `46225399140`, artifact `15295179430`.
- Limitations remain: overlapping sampled windows, synthetic B1 VALID wrapper, fixed 500ms research finality lag, archive ends 2025-12-05, and forward close returns are not simulated trades.


## Alignment diagnostic addendum — 2026-11-29

- Latest diagnostic replay head: `af75314d08eaf516ae1295a581466b3d9f64e919`; historical workflow `46225551630` SUCCESS; analytical regression `46225551631` SUCCESS.
- Regime alignment across 2,288 candidate appearances: ALIGNED 467, NEUTRAL 1,446, CONFLICT 375.
- Impulse alignment: SUPPORTS 19, CONFLICTS 17, NO_CONFIRMATION 2,252.
- Regime/impulse pair counts: ALIGNED + SUPPORTS 4; ALIGNED + NO_CONFIRMATION 463; NEUTRAL + NO_CONFIRMATION 1,418; CONFLICT + NO_CONFIRMATION 371; remaining pairs 32.
- Dominant reason counts: regime direction not established 966; regime opposes setup 375; partial directional alignment 333; impulse opposes setup 17; regime and impulse both support 3. Other reasons record opposing-zone proximity and breakout/retest evidence.
- Critical sampling caveat: the impulse engine evaluates a short recent event window, but this replay samples snapshots only every ~14 days. The low observed SUPPORTS count is therefore not a valid estimate of impulse frequency and may be heavily under-sampled. It must not be interpreted as evidence that the live impulse engine rarely confirms.
- Next research requirement: run a dense recent-window replay at a stride aligned to the impulse event window, preferably using a fresh 2026 futures archive, before drawing conclusions about impulse/regime confluence.

- Historical replay diagnostics now report forward outcomes by zone state, Shadow state, regime alignment, impulse alignment, combined alignment pair and retest assessment. This is descriptive research only; no production threshold or LONG/SHORT/WAIT behavior changed.


## 2026-11-29 — Dense recent Shadow Context replay (2026 futures data)

- Exact candidate head: `bbc0570d935678f1926c77b67a6bf054d0337f4c`.
- Exact-head CI: analytical regression run `46226147220` SUCCESS; historical replay `46226147253` SUCCESS; dense recent replay `46226147237` SUCCESS.
- Dense report artifact: `15296241877` (`shadow-context-dense-recent-replay-report`).
- Data source: Binance official public USD-M futures archive, each ZIP SHA-256 verified. BTCUSDT and ETHUSDT, 1H/4H/1D. Recent data is distinct from the older Bybit archive used in the sparse replay.
- 2,840 every-closed-candle snapshots; 12,701 B7 candidate appearances (12,384 confirmed, 317 pending).
- Baseline Shadow states: UNCONFIRMED 5,319; CONFLICT 4,674; WATCH 2,366; ALIGNED 25; PENDING 317.
- Regime alignment: ALIGNED 3,070; NEUTRAL 7,177; CONFLICT 2,454.
- Impulse alignment: SUPPORTS 110; CONFLICTS 112; NO_CONFIRMATION 12,479. Dense every-candle sampling removes the earlier 14-day sampling gap as an explanation for the low confirmation count. This points to a policy-sensitivity question, not a proven engine defect.
- Reason counts include REGIME_DIRECTION_NOT_ESTABLISHED 5,319; REGIME_OPPOSES_SETUP 2,454; PARTIAL_DIRECTIONAL_ALIGNMENT 2,366; SAME_DIRECTION_BREAKOUT_RETEST_FAILED 1,914; opposing zones VERY_NEAR 773 / NEAR 1,156.
- Only 25 candidate appearances reached ALIGNED. Their sample is too small and forward close outcomes are mixed by horizon; no predictive edge is established.
- No production LONG/SHORT/WAIT logic, thresholds, or UI behavior changed. No merge or deployment.
- Next research gate: impulse-policy sensitivity grid in a separate research-only PR. Compare confirmation frequency, shadow-state transitions and descriptive forward close outcomes without promoting any parameter.


## Dense replay exact-head correction — 2026-11-29

The first dense replay artifact had stale descriptive metadata: its JSON scope named Bybit and its limitations still described 14-day sampling. The actual workflow used Binance USD-M public archive candles, SHA-256 verified, sampling every closed candle. The report generator and acceptance test were corrected to prevent this mismatch.

- Current code/test head: `16e50ec361bc944628ea615a5f0e423bc70ffd59`.
- Analytical regression `46226420691`: SUCCESS.
- Sparse replay `46226420664`: SUCCESS.
- Dense replay `46226420648`: SUCCESS.
- Corrected artifact: `15295618221`; initial artifact `15296241877` is superseded.
- The 2,840 snapshot / 12,701 candidate summary is unchanged. Only 25 cases reached final ALIGNED; forward close outcomes are mixed and do not demonstrate an edge.
- PR #57 remains Draft, based on the Shadow Context branch. No merge to `main`, deployment or production decision-path change.


## Dense replay provider provenance correction — 2026-11-29

Dense replay snapshots now carry the actual archive source identity `binance-um-archive` / `binance`; sparse historical snapshots retain `bybit-v5-rest-archive` / `bybit`. The report exposes these fields and CI validates the mapping. Exact code/test head `0753a0a3c7b9b7aed207ebd07af8f7941a4263cd`; dense run `46226737904` SUCCESS; corrected artifact `15295683510`. No production decision logic, merge or deployment changed.


## 2026-11-29 — Impulse policy sensitivity results

- PR #60: `feature/shadow-impulse-policy-sensitivity-2026-11-29`, exact head `de778848b1abb6d7b78416f0204621b58631e979`.
- Exact-head CI: analytical regression `46226520150` SUCCESS; impulse sensitivity `46226520149` SUCCESS; historical replay `46226520128` SUCCESS; dense recent replay `46226520147` SUCCESS.
- Report artifact: `15296455773`.
- 2,840 snapshots; 12,701 candidate appearances across BTC/ETH × 1H/4H/1D. Every policy receives the same candidates and the same 260-bar breakout-quality context; only the impulse policy changes.
- Baseline 3-bar: SUPPORTS 110, CONFLICTS 112, NO_CONFIRMATION 12,479; Shadow ALIGNED 25.
- Strict 3-bar: SUPPORTS 57, CONFLICTS 57; ALIGNED 8.
- Balanced 3-bar: SUPPORTS 1,196, CONFLICTS 1,095; ALIGNED 243. ALIGNED forward median close return was negative at 5/10/20 bars (-0.461/-0.623/-0.817 ATR).
- Lenient 3-bar: SUPPORTS 1,727, CONFLICTS 1,623; ALIGNED 359. ALIGNED forward median close return remained negative (-0.454/-0.367/-0.889 ATR).
- Baseline 5-bar: SUPPORTS 82, CONFLICTS 105; ALIGNED 27; forward outcomes mixed and underpowered.
- Balanced/lenient 5-bar variants raised impulse confirmations and ALIGNED counts, but ALIGNED outcomes remained weak/negative overall.
- Interpretation: increasing confirmation frequency by relaxing thresholds did not improve descriptive forward outcomes in this sample. Do not loosen the baseline. Strict 3-bar outcomes have small n=54 SUPPORTS; insufficient for production promotion. Five-bar baseline also lacks convincing evidence.
- All forward returns are descriptive, overlapping and non-independent; no strategy/PnL evidence.
- No production impulse policy, LONG/SHORT/WAIT path or UI changed.


## 2026-11-29 — Entry Readiness Engine v1 (research-only)

- PR #62 is open Draft on \`feature/entry-readiness-engine-2026-11-29\`, stacked on PR #60. No merge/deployment.
- The first Entry Readiness gate consumes B1/B7/Shadow/B2-D at one exact snapshot cutoff. It only returns MANUAL_REVIEW when the candidate is confirmed, Shadow is ALIGNED, structural invalidation is valid and an opposing active zone exists. It does not produce trade entries, SL/TP or production signals.
- Exact-head code/test validation: Analytical Integration run \`46228655037\` SUCCESS; dense replay + Entry Readiness report run \`46228655034\` SUCCESS; artifact \`15296533952\`.
- Dense replay: 2,720 snapshots, 12,369 candidate appearances, 25 ALIGNED appearances, zero MANUAL_REVIEW. Every ALIGNED appearance lacked a non-stale opposing B2-D zone; 17 waited for zone context and 8 were invalidated.
- B2-A swing-pivot fallback was tested only as a research reference. Of 19 pivots, 11 were already touched in the signal candle; only six untouched pivots had positive structural room/risk, and all six ratios were below 1:1. No fallback promotion.
- Next: research higher-timeframe opposing zones and alternative causal structure references. Production logic remains unchanged.


## Entry Readiness follow-up — extended history and target-reference research (2026-11-29)

- Extended Binance USD-M research windows to 1H 90d, 4H 180d, 1D 365d.
- Dense replay + Entry Readiness + MTF + rolling-extreme report validation: workflow run \`46229675332\` SUCCESS; artifact \`15297248945\`. Analytical integration tests: \`46229675316\` SUCCESS.
- 7,530 snapshots; 38,039 candidate appearances; 68 ALIGNED appearances; zero MANUAL_REVIEW. Twelve structurally invalidated; 56 ALIGNED candidates waited because no usable same-timeframe opposing zone was available.
- Same-timeframe zone diagnosis: 30/68 had opposing zones but all stale; 38/68 had no opposing-side zone.
- MTF: 97 same-cutoff higher-timeframe checks; one fresh 1D support zone for an ETHUSDT 1H SHORT (5 daily bars since last touch, 2.960 ATR room, structural room/risk 2.724). Other 96 checks found no non-stale opposing zone.
- B2-A pivots: 54/68 had an opposing pivot; 21 already touched on signal candle; 27 had positive room and invalidation distance. All per-series median room/risk ratios <1 (BTC 1H 0.291 n=15; BTC 4H 0.085 n=4; BTC 1D 0.117 n=1; ETH 1H 0.253 n=5; ETH 4H 0.132 n=2).
- Rolling prior-candle extremes:
  - 20 bars: 5 eligible references, all room/risk <1; none touched within 20 bars.
  - 50 bars: 23 eligible; per-series median room/risk 0.093–0.920.
  - 100 bars: 32 eligible; only BTC 1D median >1 (1.209, n=3), but none of those three targets touched within 20 bars.
- Decision: no stale-zone, swing-pivot, MTF-zone or rolling-extreme fallback is promoted. Do not weaken freshness filters to force MANUAL_REVIEW.
- Next: inspect B2-D zone-generation/freshness behavior and consider higher-timeframe structural context only with more evidence. Entry Readiness remains research-only, no HTML/UI, no merge/deployment.


## Exact-head research and branch-stack reconciliation — 2026-11-29

### Branch stack
- PR #54 → PR #57 → PR #60 → PR #62 is now a linear, mergeable review stack.
- PR #60 validated head: `bfbba5e424dde2a41c10ae9273ffe62d8b549091`, based on PR #57 head `71e2c607ceae0954bff277e1eca2c1fcde40915a`.
- PR #62 validated code/test head: `347edc45b14f7907a92b7e96125e1ab1b57e7c33`, based on PR #60 head `bfbba5e424dde2a41c10ae9273ffe62d8b549091`.
- The merge commits preserve both sides of the former divergent branch histories. The corrected Binance archive provenance, report validation and Entry Readiness work are retained.
- All PRs remain Draft and unmerged. No main, HTML, production decision path, GitHub Pages or deployment change.

### Exact-head CI
- PR #54 analytical regression: run `46230685795` SUCCESS.
- PR #57 dense replay: run `46230688084` SUCCESS; analytical integration: `46230688093` SUCCESS.
- PR #60 exact head: analytical integration `46231238307`, dense replay `46231238301`, impulse sensitivity `46231238303`; all SUCCESS. Dense artifact `15298515602`.
- PR #62 exact code/test head: analytical integration `46231251912`, dense replay plus Entry Readiness `46231251918`, impulse sensitivity `46231251861`; all SUCCESS.
- PR #62 dense/Entry Readiness artifact `15297813226`; impulse sensitivity artifact `15298575541`.
- The dense replay report test initially caught a real metadata mismatch: report scope still said Bybit although the archive was Binance USD-M. The replay generator was corrected to use the provider-neutral source identity, Binance scope and SHA-256 provenance. The exact-head rerun passed.

### Entry Readiness extended replay
- Binance official public USD-M archive; SHA-256 verified. Windows: 1H 90 days, 4H 180 days, 1D 365 days. Every closed candle; 260-bar warmup.
- 7,530 Entry Readiness snapshots; 38,039 candidate appearances; 68 ALIGNED appearances; zero MANUAL_REVIEW.
- Statuses: 38,027 WAIT; 12 INVALIDATED. Of 68 ALIGNED appearances, 56 waited because no usable same-timeframe opposing zone existed; 12 were structurally invalidated.
- Same-timeframe zone pipeline: 30 appearances had opposing-side zones but all were stale; 38 had no opposing-side zone.
- Freshness sensitivity is a diagnostic age filter, not a full rerun of the B2-D zone state machine. At 20/40 bars it selected zero targets; at 60 bars 8; at 100 bars 9; at 150/180 bars 14. At 150 bars, per-series median structural room/risk remained below 1: BTC 1H 0.239 (n=5), BTC 1D 0.403 (n=3), ETH 1H 0.207 (n=2), ETH 4H 0.356 (n=4). The 20-bar first-touch labels for those 14 observations were 10 opposing-zone first, 2 ambiguous same-candle, 2 structural invalidation first. These are overlapping candidate appearances, not independent trades.
- Higher-timeframe fallback: 97 same-cutoff checks; one fresh 1D support reference for an ETHUSDT 1H SHORT (2.724 structural room/risk), but structural invalidation was touched first within 20 bars. The other 96 checks had no non-stale opposing zone. No HTF fallback promoted.
- Swing pivots: 27 measurable references; first-touch outcomes at 5/10/20 bars were 22 pivot first, 1 ambiguous same candle, 4 neither. Per-series median room/risk remained below 1.
- Rolling prior-candle extremes: 5 eligible references at 20 bars; 23 at 50 bars; 32 at 100 bars. Only BTC 1D at 100 bars had median room/risk above 1 (1.209, n=3); two of those three reached the extreme first within 20 bars, one touched neither. Sample is too small and not sufficient to promote this as a fallback.
- Decision: do not relax B2-D freshness or promote stale zones, HTF zones, swing pivots or rolling extremes as automatic substitute targets. Entry Readiness remains research-only.

### Extended impulse sensitivity
- Binance USD-M dense replay: 7,650 snapshots, 38,371 candidate appearances, 6 series (BTC/ETH × 1H/4H/1D).
- Baseline 3-bar: 497 SUPPORTS, 484 CONFLICTS, 68 ALIGNED.
- Strict 3-bar: 281 SUPPORTS, 253 CONFLICTS, 38 ALIGNED.
- Balanced 3-bar: 4,081 SUPPORTS, 3,760 CONFLICTS, 581 ALIGNED.
- Lenient 3-bar: 5,648 SUPPORTS, 5,235 CONFLICTS, 804 ALIGNED.
- Baseline 5-bar: 605 SUPPORTS, 553 CONFLICTS, 91 ALIGNED.
- Balanced 5-bar: 3,693 SUPPORTS, 3,363 CONFLICTS, 610 ALIGNED.
- Lenient 5-bar: 5,136 SUPPORTS, 4,654 CONFLICTS, 867 ALIGNED.
- Relaxed 3-bar ALIGNED median directional close returns at 5/10/20 bars were negative: Balanced -0.402/-0.643/-1.031 ATR; Lenient -0.395/-0.612/-0.971 ATR. Relaxed 5-bar variants also had negative medians overall. Baseline 5-bar had only 91 ALIGNED observations and mixed outcomes (+0.039/+0.145/-0.078 ATR).
- Decision: retain baseline 3-bar impulse policy. Higher confirmation counts do not establish better decisions. Forward returns are descriptive, overlapping, and not PnL.

### Method and limitations
- Archive replay is not the app's live feed. B1 quality uses a synthetic VALID wrapper after CSV integrity checks and a fixed 500ms research lag.
- First-touch handling is conservative: if target and invalidation are both touched in one candle, result is `AMBIGUOUS_SAME_CANDLE`.
- Forward close returns are not executable fills, trade results or profitability evidence. No fees, funding, slippage, leverage, sizing or drawdown are modeled.
- Freshness sensitivity does not re-run the full B2-D state machine at each age threshold.
- No production signal or threshold was changed.

### Correction to earlier rolling-extreme note — 2026-11-29

The exact-head 7,530-snapshot replay supersedes the earlier preliminary statement that none of the three BTC 1D 100-bar rolling-extreme references were touched within 20 bars. In the corrected report, two of three were touched first at the rolling extreme and one touched neither. The sample remains n=3 and is not sufficient to promote this reference as a production target fallback.

## Final exact-head verification — 2026-11-29

- Latest code/test head: `1c843a5f210569219ff05fc40bafb20ae578381a`. The current branch may receive documentation-only commits after this validated code/test head.
- Analytical Engine Integration Candidate `46231635259`: SUCCESS.
- Shadow Context Dense Recent Replay + Entry Readiness replay/report validation `46231635241`: SUCCESS; final artifact `15298571242` (includes shadow report, Entry Readiness report and source metadata).
- Shadow Impulse Policy Sensitivity `46231635237`: SUCCESS; final artifact `15298635485`.
- The final Entry Readiness report now includes aggregate `freshness_sensitivity_exclusions`: `ALIGNED_INVALIDATED = 12`, matching the per-series exclusions. The report explicitly states that freshness sensitivity does not rerun the B2-D zone state machine.
- PR #62 remains Draft and unmerged. Its base is PR #60's validated head `bfbba5e424dde2a41c10ae9273ffe62d8b549091`. No production code, HTML, main branch or deployment changed.

## R2 Causal Evidence Pipeline — 2026-11-29

- Draft PR #67: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/67
- Branch: `integration/r2-causal-evidence-pipeline-2026-11-29`; base branch: `feature/entry-readiness-engine-2026-11-29` at `720656741fa9fd5f62e1b4e401f70ea353fc48ea`.
- Added `src/analysis/causal-evidence-pipeline.js`, embedded byte-for-byte in `CryptoAnalyst_StageA_S6_updated.html`, and connected it to `runB2Analysis()`.
- The read-only panel now reports B1 provenance, pipeline completeness, unavailable/blocked modules and explicit regime/impulse/setup conflicts.
- The pipeline requires the real B1 snapshot/report contract (Data Contract 1.1.0, validator 1.1.0, policy `b1-quality-policy-2026-11-27-v1`), exact snapshot/symbol/timeframe/cutoff binding, provider host/time provenance, canonical symbol normalization, finality, closed-candle continuity and nested availability cutoff checks.
- Module outputs are classified VALID / BLOCKED / UNAVAILABLE. Duplicate setup IDs and orphan Shadow/Entry records block the packet. Input objects are not mutated.
- No probability, directional score, trade signal or production LONG/SHORT/WAIT change is made. Entry Readiness is now embedded and invoked only when B7 setups and Shadow decisions are VALID; it produces research-only assessments, not executable instructions.
- Exact verified code/test head: `b45f20fbb4afba437563945dff0373d9376fa3e5`.
- R2 Causal Evidence Pipeline CI `46235780233`: SUCCESS; Analytical Engine Integration Candidate `46235780262`: SUCCESS; Chromium browser/mobile `46235776015`: SUCCESS.
- Browser used 220 synthetic closed candles through the real B1 Data Contract and Quality Validator; R2 returned `VALID / COMPLETE`, Entry Readiness `VALID`, zero candidates/assessments, chart projection and zone drawing passed, 390px mobile viewport had no horizontal overflow and zero page errors.
- This is integration/rendering verification, not live-feed validation, directional accuracy or profitability evidence. Dense historical replay remains a separate running workflow.
- All changes remain in a draft PR stacked on an unmerged feature branch. `main`, GitHub Pages and deployment were not changed.
## R2 second-pass audit — 2026-11-29

- Current draft PR #67 remains stacked on `feature/entry-readiness-engine-2026-11-29`, not main.
- Contract hardening: non-empty engine/policy versions for VALID modules; one-to-one candidate coverage for Shadow and Entry Readiness; strict candidate direction/status binding.
- R2 is non-gating: a blocked evidence packet cannot block otherwise valid core B2 analysis or chart display. UI shows blocked reasons and does not imply unassessed modules/conflicts are clear.
- Code checkpoint `2e6a8c3a7dd8bb80be34ba1b7c71ed7f72d7808c`: R2 21/21, parity/integration 5/5, analytical regression 19/19, Chromium/mobile SUCCESS.
- BasicAnalyticsEngine function body is byte-for-byte unchanged vs PR base.
- Replay evidence remains negative for predictive selection; see `docs/audits/R2_DENSE_RECENT_REPLAY_2026-11-29.md`.
- Internal audit file: `docs/audits/R2_SECOND_PASS_AUDIT_2026-11-29.md`. External independent reviewer has not yet reviewed PR #67. Do not merge/deploy.


## R2 final verification status — 2026-11-29

- Validated code/test commit: `c053d6e9b5eec88d1c7d5b6ff6b4f860de44664e`; current PR head `2e6a8c3a7dd8bb80be34ba1b7c71ed7f72d7808c` differs only by a documentation update.
- R2 contract/parity: workflow `46236757240` SUCCESS (21 contract tests + 5 parity/integration tests).
- Analytical regression: `46236757191` SUCCESS. Chromium/mobile: `46236757161` SUCCESS, no page errors or 390px horizontal overflow.
- Dense replay + Entry Readiness replay: `46236757168` SUCCESS, artifact `15299757879`.
- Replay results remain negative for the 68 ALIGNED subset; no predictive edge or PnL demonstrated. Entry Readiness yielded 38,027 WAIT, 12 INVALIDATED, 0 MANUAL_REVIEW across 38,039 candidate appearances.
- R2 is read-only and cannot block valid core B2 output. No production LONG/SHORT/WAIT changes. PR #67 is draft/unmerged and stacked on the Entry Readiness feature branch. Main and Pages untouched.


## 2026-11-29 — TA-0 technical chart-reading audit

- Product priority reset: technical reading of the chart is the main development objective; historical research and own strategy development follow from reliable technical evidence.
- Audited active candidate branch PR #67 (`integration/r2-causal-evidence-pipeline-2026-11-29`), not only `main`. The candidate contains B2-A…G, B7, local Market Journal and automatic observation capture. These changes remain in an unmerged dependency chain and must not be described as deployed in `main`.
- Reuse existing B2 structure engines. The main missing capabilities are trendlines/rays/channels, graphical formation recognition, Volume Profile/VWAP and trade-level order-flow data. B2-F MTF remains disconnected pending live provider-time calibration.
- TA-0 findings: `docs/audits/TA_0_TECHNICAL_CHART_AUDIT_2026-11-29.md`.
- Next design increment: B2-H Trendline/Ray/Channel Geometry Engine, consuming existing causal B2 pivots rather than duplicating swing detection. Spec: `docs/specs/B2H_TRENDLINE_CHANNEL_ENGINE_SPEC_2026-11-29.md`.
- Before new overlays, correct the visual distinction between source/anchor time and object availability time for pivots and structure events. The projection contains both; the current renderer still positions these annotations by anchor time and lacks a user-visible confirmation-time detail.
- No changes to LONG/SHORT/WAIT, B1/B2/B7 algorithms or production deployment in this documentation checkpoint.


## 2026-11-29 — TA-1 causal chart annotations (implementation candidate)

- TA-1 now maps pivot/event availability timestamps to the exact candle interval containing the timestamp.
- Swing pivot source labels remain at their anchor candles; separate `P` confirmation markers and dashed connectors show when pivots became knowable.
- Structure event source labels remain at the break candle; separate `E` markers show event availability after close finality.
- Confirmed zones start at their exact availability point; retest lifecycle marks use their availability point.
- Browser integration test now checks the x-coordinate of zone start and pivot/event confirmation markers. B2 app integration workflow includes the TA branch filters.
- V8 syntax checks passed for all 6 inline script blocks and the browser integration test. Browser CI and iPhone Safari verification are still pending.
- Spec: `docs/specs/TA1_CAUSAL_CHART_ANNOTATIONS_SPEC_2026-11-29.md`.
- This candidate changes chart rendering only. B1/B2/B7 analytics, journal records and LONG/SHORT/WAIT logic are unchanged.


## 2026-11-29 — TA-1 exact-head CI verification

- Exact candidate head: `6f69600975770c41e83ad07b8271775ddca6567c`.
- B2 application integration workflow `46245337721`: SUCCESS. Source/inline parity, B2-A 21/21, B2-B 21/21, B2-C 35/35, B2-D 21/21, B2-E 24/24, B2-F 30/30, B2-G 30/30 and Chromium browser/mobile integration all passed (182 deterministic engine tests total).
- R2 causal evidence workflow `46245337728`: SUCCESS. R2 browser/mobile integration `46245337686`: SUCCESS.
- Browser test verifies every visible S/R zone availability x-position and pivot/event confirmation marker positions; 390px mobile layout and zero page errors passed.
- This verifies the exact PR candidate under synthetic B1-valid fixtures, not live market data or iPhone Safari. Owner Safari visual acceptance remains pending.
- No B1/B2/B7 analytics, journal schema, LONG/SHORT/WAIT or order execution logic changed.


## 2026-11-29 — TA-1 current-head CI complete

- Current exact PR #83 head: `0a22e273281db364bd1a26edce9c41f0256bde1c`; mergeable with its TA-0 base branch.
- B2 application integration `46245433566`: SUCCESS, including source/inline parity, all 182 B2-A…G tests, and Chromium browser/mobile integration.
- Analytical regression `46245433502`: SUCCESS.
- R2 causal evidence `46245433562`: SUCCESS.
- R2 Browser and Mobile Integration `46245433501`: SUCCESS.
- The initial browser test failure was corrected; current head passes. Manual iPhone Safari visual acceptance is the remaining UI check. No live feed or profitability claim is made.


## 2026-11-29 — TA-1 documentation-head verification

- After the code/test checkpoint, only documentation updates were added. Current branch head before this state-log update: `1a04d29fa3e08066718b44b6b123b65db159c547`.
- Workflows on that head all completed SUCCESS: B2 application integration `46245542193`, R2 causal evidence `46245542169`, analytical regression `46245542156`, R2 browser/mobile `46245542159`.
- This confirms the current code and documentation candidate; iPhone Safari visual acceptance is still a manual owner check.


## 2026-11-29 — TA-2 tabbed workspace UI candidate

- Draft PR #84: `feature/ta2-tabbed-workspace-2026-11-29`, stacked on PR #83.
- Default landing panel is now the full-width chart. Navigation separates Chart, Structure, Scenarios and Journal.
- B1 data quality, B2 structure and advanced analytics are moved to Structure; baseline decision and B7 setup candidates are moved to Scenarios; existing journal panel is preserved.
- Clean chart preset now starts without S/R zones, swing labels, events, retests or EMA overlays; volume remains visible. Overlay controls are collapsed under “Слои графика и индикаторы”.
- No analytical calculations, decision rules, journal schema or execution behavior changed.
- V8 syntax checks passed for all 6 inline scripts and the browser integration test. First browser CI on earlier candidate head failed because old mobile assertions expected B2 and B7 cards to be visible simultaneously; test has been updated to switch tabs and assert each panel in its own tab. Exact corrected-head CI is pending. iPhone Safari review pending.
- Historical replay is not shown as an active tab until implemented.


## 2026-11-29 — TA-2 tabbed workspace candidate

- Draft PR #84 adds four tabs: Chart, Structure, Scenarios, Journal. Chart is the default full-width panel; B1/B2/advanced context moves to Structure; baseline decision and B7 setup move to Scenarios; existing journal remains its own panel.
- Added a workspace specification at `docs/specs/TA2_TABBED_WORKSPACE_UI_SPEC_2026-11-29.md`.
- Browser tests now assert tab order, panel placement, exclusive visibility, mobile layout and chart recovery after tab switching.
- First browser run exposed a test assumption: S/R zones were measured while chart was in Clean mode. Test instrumentation now temporarily selects Structure display mode when measuring zones, then restores the previous mode. Awaiting current-head CI.
- UI-only change. No analytical calculations, signal logic or journal schema changed. Historical replay remains a future implementation step and is not shown as an active tab.

## 2026-11-29 — B2-H causal trendline/ray candidate

- Draft PR #85 adds a read-only B2-H engine for rising support and falling resistance rays from causally available B2-A/B2-B swing pivots. It is stacked on TA-2 PR #84 and is not merged.
- The engine validates upstream identities, pivot provenance, final candle state and contiguous candles; ray availability begins only when the later anchor is available. Inter-anchor close violations are rejected, and independent touch episodes are distinguished from consecutive candles.
- Standalone fixture suite: **33/33 PASS** in an isolated V8 harness, including cutoff/provenance, future-pivot, sequence-history completeness, inter-anchor episode spacing, reclaim, invalidation and expiry cases.
- B2-H is embedded in the single-file app with exact source/inline parity. The chart has an independent “Линии тренда” layer, draws the causal forward ray separately from its dotted anchor segment, stops the ray at the first close-through/expiry, and reports line/state counts in Structure. A blocked B2-H packet does not gate B2-C…G, B7 or LONG/SHORT/WAIT.
- The historical harness replays every closed candle with a 260-bar rolling window on BTCUSDT/ETHUSDT at 1h/4h/1d. It includes prefix injection, policy/pivot/touch/cap sensitivity and lifecycle metrics. The first complete run passed; all 18 per-series prefix comparisons were true. Its aggregate counter referenced an old field name and incorrectly displayed zero; this is fixed. A stricter exact-current-head run now compares full candidate/lifecycle output and is pending.
- The archive is third-party Bybit perpetual OHLCV, not live capture. The B1 quality wrapper is synthetic in this harness. Geometry/frequency/causality evidence is not predictive edge, win rate or profitability.
- Specification: `docs/specs/B2H_TRENDLINE_RAY_GEOMETRY_SPEC_2026-11-29.md`. Do not connect B2-H to B7 or LONG/SHORT/WAIT, and do not merge/deploy, before historical evidence and explicit review.


## 2026-12-02 — M3 analytical migration checkpoint

Previous exact code head `25802aec23f611f0e9669161836c61d561207b8a`: all five CI jobs SUCCESS, including browser, verify, browser-integration, analytical-regression and live-analysis. First ESM group (Market Regime, Market Impulse Event, Squeeze) enters the candidate build through lexical bindings with exact frozen-source parity; new head CI pending. No changes to formulas, journal, scenario authority or main. Continue M3, then M4–M6. Owner-approved next product milestone after modular migration is comprehensive validation (F), before further feature expansion. See MODULAR_ARCHITECTURE_V1.md.


## 2026-12-02 — analytical and data/journal ESM checkpoint
34/34 analytical modules and 6 data/journal modules now have native ESM sources, emitted through the transitional parity-checked browser builder. Frozen UMD/Stage B untouched. Registry: 40 ESM, 28 isolated factories, 4 global-compat, 31 legacy fragments. Head 37b472a passed verify and REST parity; browser failed a stale UMD-presence test. Browser source checks updated; exact-head CI pending. Remaining: real legacy boundaries, UI/scanner composition, single production build, full parity and acceptance. F precedes feature expansion. See MODULAR_ARCHITECTURE_V1.md.


## 2026-12-02 — B1 and shared workspace checkpoint
34/34 analytic, 6 OKX/journal ESM boundaries, seven B1/policy/format/self-test ESM modules and three UI bootstraps. B1 bb51419 verify passed 32/32 contract, 72/72 quality, 20/20 MTF. Shared workspace controller now composed for both chart and scanner; no full scanner UI duplicate in builder. Registry standalone global-compat zero; remaining 24 legacy fragments and true single ESM build still open. Full exact-head CI pending; earlier 2f7a9ba browser passed, Bybit observation 403. No main changes. F next only after B+ acceptance.


## 2026-12-02 — runtime and presentation checkpoint
2794411 main candidate checks passed. 72bf52a connection/MTF extraction verify passed; this commit extracts panels/market view with parity and an explicit OKX REST replay callback. Active legacy fragment count 11 (Stage A mocks and final host wiring). Single ESM build and final acceptance remain open. Exact-head tests pending; Bybit diagnostic HTTP 403 remains an external blocker. No feature or algorithm changes.


## 2026-12-02 — final legacy host checkpoint
Stage A diagnostic suite and dynamic socket/timer host extracted, final host composition imports journal/cloud/bootstrap factories. Zero active legacy/global-compat entries (original sources preserved as frozen compatibility inputs). New exact-head CI pending. Full Stage A suite and native ESM single build remain to be verified; do not treat registry count as final B+ acceptance. F next only after B+.


## 2026-12-02 — native ESM entry candidate
57 ESM modules and 28 factories at previous a1c8e25, zero active legacy/global-compat; all five main checks passed. Native browser entry and single esbuild pipeline introduced, with graph/source hash verification and native core/scanner/phone candidate tests. Lockfile CI generation pending; full browser parity and physical phone acceptance not completed. Stable version/main unchanged. F remains next milestone.

## F V24 research continuation (2026-12-03)

Canonical branch remains `feature/risk-planner-2026-12-03`. Existing runner `tools/f_full_core_context_replay.mjs --five-minute --core-case-audit` captures the fixed 372-case V14 cohort and compares net positive, stopped-then-target, and no-return groups using causal multi-frame evidence; writes `f-core-case-audit.jsonl` and `f-core-case-summary.txt` to the existing five-minute workflow artifact. Pending CI and analysis; no promotion or core changes. See `docs/F_OUTCOME_REVIEW_2026-12-03.md`.

## F V25 (B7 v2 R1) continuation — 2026-12-03

Canonical branch remains `feature/risk-planner-2026-12-03`. Research-only B7 v2 lifecycle module in existing src/analysis, fixtures in tests, replay via existing `tools/f_full_core_context_replay.mjs mtf_data --five-minute --b7-v2-research`. Four independent context routes, frozen barriers, optional candle labels, no production decision authority. V24 succeeded; V25 results pending. Target 55% with gross 2R is aspirational, not established. See F_OUTCOME_REVIEW_2026-12-03.md. Next: review fixtures and development replay, compare against frozen legacy, inspect missing route/context cases before independent validation.

V25 continuation: six lifecycle fixtures passed; compatibility inventory rejected the unregistered new research source. Registered it as a standalone ESM analysis module without production dependencies and included its fixtures in `test:analysis-esm`. No changes to B7 v2 rules. Compatibility rerun and historical outcome review remain pending.

V26 continuation: extend existing V25 replay with optional `--b7-v2-decomposition`. Frozen directions/entries and explicit paired stop models for legacy and R1; path labels, fixed versus reset TP, 5m timing. Existing workflow invokes the flag and emits F_B7_V26 / per-event JSONL. Pending CI. No modification to B2, R1 scenario rules or production application.

V24 original aggregate results remain valid. RETRACTION: previously added individual-case candle × route, volume, squeeze, AVWAP and 4H-relative tables were not verified against the raw artifact and must not be used. Recompute from artifact 15725822846 before using them.

## 2026-12-03 — dedicated B7 decision-core research branch (user approved)

**Current canonical branch for B7 research:** `feature/b7-decision-core-2026-12-03`, forked from `feature/risk-planner-2026-12-03` at `341ae3be7164eb8c2c99edba818adc40311e3449`. This supersedes the earlier branch pointer for B7 work only. Continue all B7 experiments here; do not create further branches or directories unless explicitly approved. Original branch and main are unchanged; no merge or deployment. V25 R1 scenario engine, V26 paired diagnostics, historical reports, existing tests and prior analytical modules are inherited in full. Keep B1/B2 and the legacy B7 baseline unchanged. B2 technical correctness is supported by previous tests; complete market-recognition accuracy and trading profitability are not established.

Approved design direction: a small decision core inside B7 coordinating versioned, independently testable scenario hypotheses rather than a single rule chain. Context, event sequence, competing hypotheses, calibrated evidence, entry timing, risk feasibility, and final manual decision remain distinct responsibilities. Scenarios may coexist across horizons and directions; never interpret a 15m correction as automatic 1D reversal. No arbitrary confidence weights or extra mandatory filters. WAIT remains valid when evidence or data are inadequate. See decision-core charter in F_OUTCOME_REVIEW_2026-12-03.md.

Immediate continuation: retrieve actual numerical V25/V26 reports from original runs 47119483590 and 47120665680. Do not treat successful replay steps as profitability. Compare frozen legacy/R1 per symbol and route, inspect omitted events and risk/timing diagnostics, then choose experiments. If weak, reverse-discover event sequences from the full historical market-state universe with matched unsuccessful and neutral examples, no future input or selection on test data. Target >=55% net-positive event rate with gross 2R initial target and positive after-cost expectancy, credible sample size and independent validation, not a guarantee or optimization target. No new decision-core code in this branch checkpoint; R1/V26 are inherited research, not production.

## 2026-12-03 — B7 browser integration / native 5M candidate
Parent `29ede86b77ba0d96e1ad9551f074c78641f0dae6`; preserve main, risk-planner and previous releases. R1 is now wired to the native MTF read-only UI on consecutive admitted 15m closes with repeat/gap/revision handling. Old B7 unchanged. 5M main chart is OKX-only; B1 data mapping and quality validation admit actual five-minute bars (no lag allowed); selected chart and ticker support 5M; basic direction remains WAIT, B2 remains unsupported on 5M, journal capture on 5M disabled. No changes to B2 analytic algorithms, historical R1 or risk planner. Source changes are not a tested or deployed build. Existing deployment branch filter needs an authorized change; prior write attempt involving workflows was blocked. Build only from exact commit with input hashes. No more local hand-edited releases.

## 2026-12-03 — B7 Small Core v1 / R2 candidate (user approved)
Accepted browser checkpoint `72d65ccbe2c7e7a6bd77f5aec7b93e2331bc5ec5`, successful Pages run 47136993673, remains live. Continue only on the dedicated B7 branch; preserve R1 and legacy B7 byte-for-byte, all B1/B2 modules, timeframes, risk planner and journal. R2 introduces two separate scenario families (PULLBACK and RANGE_REJECTION) and a generic manager: scoped session memory, distinct closed-15m lifecycle WATCHING/FORMING/CANDIDATE/READY, terminal expiry/invalidation, trace, no probabilities, one unopposed READY research hypothesis or conflict/insufficient/block. First selection reported once; no actual order authority (decision always WAIT). Explicit policy choices: use prior observed geometry, frozen invalidation, 48 closed-bar lifetime inherited from R1, separate confirmation close and causal B2 event after formation, range requires active frozen context. Simultaneous ready same-side candidates remain unresolved. All are experimental, not calibrated; session-only memory, manual MTF sampling, gaps terminate hypotheses, no learning or journal schema changes. The R2 read-only browser panel runs alongside frozen R1. Automatic Pages promotion disabled for B7 pushes; test and artifact assembly still run; explicit release required. First fixtures check lifecycle, duplicate/gap/revision, independent symbols, stop precedence, competing hypotheses, symmetry. Historical efficacy not yet tested. Next: frozen replay against R1 under identical outcome assumptions; do not promote for trading.

R2 implementation commit `3c075c2b15f38dd8f7d6e3666c36ffa948e4db9e`: architecture/native build and all 8 dedicated R2 fixtures passed in run 47148793468 (verified job 144404126363); browser tests were running at the time of this record. R2 replay protocol committed before outcome inspection; use `node tools/f_full_core_context_replay.mjs mtf_data --b7-small-core-replay`, see F_OUTCOME_REVIEW_2026-12-03.md. Existing research workflow switches to fixed R2 profile on B7 branch and retains baseline profile for explicit reruns. No new branches or production promotion.
