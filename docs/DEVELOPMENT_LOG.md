
# Crypto Analyst — Development Log

Журнал истории разработки проекта. Здесь фиксируются завершённые технические этапы, изменения исходного кода, результаты тестирования и ограничения.

**Дата создания документа:** 2026-11-26

---

## 1. Правила ведения журнала

Каждая запись должна содержать:

- Дату выполнения.
- Название этапа.
- Цель задачи.
- ИИ-исполнителя.
- Исходную версию.
- Итоговую версию.
- Git commit SHA.
- SHA-256 исходного файла, если вычислен.
- Изменённые файлы.
- Изменённые, добавленные или удалённые функции, классы и объекты.
- Результаты тестирования.
- Обнаруженные проблемы.
- Непроверенные ограничения.
- Итоговое решение о приёмке.

Запрещено:
- Записывать неподтверждённые результаты тестирования.
- Считать наличие тестов доказательством их успешного прохождения.
- Записывать спроектированные функции как реализованные.
- Удалять сведения о предыдущих версиях и существенных изменениях.
- Подменять фактические результаты заявлениями исполнителя без проверки.

---

## 2. Stage A — создание базового прототипа

**Исполнитель:** Claude.

**Цель:** создание первой рабочей версии Crypto Analyst.

### Результат

Подготовлен базовый HTML-прототип приложения.

В отчёте исполнителя указывались:
- 3844 строки кода.
- 29/29 пройденных браузерных тестов.
- Проверки на симулированных WebSocket и REST.

### Ограничения

Тестирование проводилось на симулированных данных и соединениях.

Реальная работа с Bybit и полноценный жизненный цикл iPhone Safari в рамках этих проверок не подтверждены.

Пользователь открыл HTML-прототип и подтвердил его работоспособность.

---

## 3. Stage S6 — исправление обработки WebSocket heartbeat

**Дата фиксации:** 2026-11-26.

**Исполнитель:** Grok.

**Цель:** исправить обработку pong без req_id, неоднозначных ответов и timeout, которые нельзя однозначно приписать конкретному ping.

### Исходная версия

Файл: `CryptoAnalyst_StageA_S6_updated.html`

SHA-256 исходника до изменений:

`5d031732b0d4ed208e16b28667f7aeed56f3bce08021437df0accf7b63d9dbee`

Размер: 202178 bytes.

### Основные изменения

1. Уточнена логика `_handlePong()`.
2. Устранено подтверждение ping только по отсутствию других кандидатов.
3. Pong без req_id классифицируется как ambiguous при активном ожидании.
4. Pong без req_id классифицируется как late, если активного ожидания нет.
5. Добавлено обновление `lastNoEchoPongAt`.
6. Добавлен счётчик `unattributedTimeouts`.
7. Уточнена обработка timeout в `_onPongTimeout()`.
8. Уточнена очистка записей через `_pruneTimedOutPings()`.
9. Поздний pong без req_id больше не удаляет запись из `timedOutPings`.
10. Удаление записи допускается при точном совпадении req_id или штатной очистке по сроку хранения.

### Проверки, заявленные исполнителем

- Проверка неоднозначного pong.
- Проверка позднего pong.
- Проверка unattributed timeout.
- Проверка сохранения статистики настоящих пропусков.
- Проверка ACK и reconnect.
- Проверка очистки timedOutPings.
- Проверка восстановления после тестирования.

Исполнитель сообщал о браузерном результате 44/44.

### Финальная сверка

Итоговый файл:

`CryptoAnalyst_StageA_S6_updated.html`

SHA-256:

`8783eae2466b2452adda2c23f167a5a6a352f17a42a9605318feac5499519d17`

Git Blob SHA:

`02cbfb60d1a562e7b73e2734d1ab49b4cf91e2bf`

Размер: 205755 bytes.

При независимой сверке SHA-256 итогового файла совпал с заявленным.

### Статус тестирования

В коде присутствуют 44 теста `StageASelfTest`.

Однако сохранённый полный лог, подтверждающий прохождение 44/44 именно на окончательной версии файла, отсутствует.

Поэтому официальный статус:

**44 теста присутствуют. Успешный прогон 44/44 на финальной сборке документально не подтверждён.**

Реальный Bybit WebSocket и iPhone Safari lifecycle не проверялись.

### Итог

S6 принят по независимой проверке логики и сверке идентичности итогового файла.

Приёмка не означает подтверждение работы всех сценариев в реальной среде.

---

## 4. Следующий этап — архитектурный аудит

**Статус:** запланирован, не начат.

Предполагаемый исполнитель: DeepSeek.

### Цель

Получить полную карту текущей архитектуры и подготовить безопасный план дальнейшего развития.

### Требования

- Инвентаризация всех функций, классов и объектов.
- Анализ зависимостей.
- Выявление дублирования и технического долга.
- Разделение фактически работающего функционала и элементов интерфейса.
- Предложение модульной архитектуры.
- План безопасной миграции.
- Оценка рисков и трудозатрат.

### Ограничения

На этапе аудита запрещено изменять исходник.

Сначала необходимо получить ответ на предварительный вопросительный промпт и оценить возможности исполнителя.

---

## 5. Последующие этапы

Пока не выполнены. Здесь будут появляться записи по мере фактического завершения работ.

Предполагаемые направления:

- Архитектурный аудит.
- Модульная архитектура.
- Унификация рыночных данных.
- Market Feature Engine.
- Market Regime Engine.
- Pattern Analysis.
- Market Research Engine.
- Validated Strategy Library.
- Trade Decision Engine.
- Trade Planning & Risk.
- Backtesting.
- News and Macro Context.

Наличие этих пунктов в журнале не означает, что соответствующие компоненты уже реализованы.

---

## 6. Обновление журнала

После каждого принятого технического этапа ChatGPT добавляет новую запись с проверенными сведениями.

Существующие записи не переписываются задним числом без явного исправления ошибки.

История должна оставаться последовательной и проверяемой.


---

## 4. Утверждение аналитически-ориентированного Roadmap

**Дата:** 2026-11-26  
**Тип изменения:** проектное решение и документация; исходный код приложения не изменялся.

### Решение

Утверждён единый план развития B0–B10 в файле `docs/ROADMAP.md`.

Главный приоритет — аналитическое ядро Crypto Analyst. Встроенный калькулятор риска обязателен, но переносится на этап B8 после основных аналитических этапов. Цель — сначала обеспечить качественные данные, анализ структуры и режимов рынка, паттерны, мультитаймфреймовый анализ, исследование исторических гипотез и формирование объяснимых торговых сценариев.

### Ближайшая задача

B0 — полный аудит существующего конвейера от рыночных данных до UI без изменения исходного кода. B0 должен определить фактическое состояние функций, дефекты, пробелы и точную спецификацию B1.

### Изменённые файлы

- Добавлен `docs/ROADMAP.md`.
- Обновлён `docs/PROJECT_STATE.md`.
- Обновлён `docs/DEVELOPMENT_LOG.md`.
- Обновлён `docs/CHANGE_INDEX.md`.
- Обновлён `docs/AI_HANDOVER.md`.

### Проверки и ограничения

- Это изменение документации и фиксация приоритетов.
- Исходный HTML не изменялся.
- Аналитические функции B0–B10 не реализованы этим коммитом.
- Тесты приложения не запускались, поскольку код приложения не менялся.
- Статусы Roadmap выставлены по имеющимся подтверждённым сведениям; B0 остаётся НЕ НАЧАТ.

**Итог:** документационный этап принят после проверки наличия файлов и коммита в отдельной ветке. Это не является технической приёмкой новых функций приложения.


## 7. B0 — предварительный аудит и изолированные вычислительные проверки

**Дата:** 2026-11-26. Исполнитель: ChatGPT (куратор/аудитор). Тип работы: аудит и документация; основной HTML не изменялся.

### Результаты
- Прослежен путь REST → нормализация → dataset → BasicAnalyticsEngine → UI.
- Зафиксированы отсутствие quality gate, stale-cache directional risk, отсутствие MTF, неполная структура рынка и необходимость causal timestamp для swing.
- Оба inline JavaScript script blocks канонического файла проходят синтаксический парсинг (2/2).
- Извлечённые из канонического исходника EMA и ATR исполнены на фиксированных синтетических данных и совпали с независимыми расчётами (максимальная абсолютная ошибка 0 для каждого тестового ряда).
- Прямой вызов BasicAnalyticsEngine с quality.status=INVALID, gaps=5, duplicates=2, invalidRows=3 вернул LONG. Отсутствие quality gate подтверждено исполнением функции.
- Полный браузерный StageASelfTest, UI и live REST пока не запускались.

### Документы
- `docs/audits/B0_AUDIT_2026-11-26.md`
- `docs/ROADMAP.md` (B0 — В РАБОТЕ)

### Статус
**B0 не завершён.** Изолированные проверки не заменяют полный браузерный runtime. Дефекты не исправлялись; основной HTML не менялся.

## 8. B2 — предварительный аудит внешнего кандидата pyvsmc

**Дата:** 2026-11-26. Тип работы: исследование внешнего кода; интеграции нет.

Проверены README, MIT LICENSE, `src/pyvsmc/swings.py`, `src/pyvsmc/structure.py`, тесты swing/structure и `pyproject.toml` проекта `Khaymat/pyvsmc`.

Обнаружен потенциальный look-ahead в связке swing → structure: fractal swing требует N правых свечей, но структура начинает использовать уровень со следующего бара, а не с фактического момента подтверждения. Дополнительно зафиксированы default tie='all' и bullish приоритет при одновременных пробоях в нейтральном состоянии. Заявленные автором 92 теста нами не запускались.

**Решение:** кандидат полезен для исследования B2/B4, но прямая интеграция HOLD до причинной коррекции и независимых тестов.

Подробности: `docs/research/B2_PYVSMC_CANDIDATE_AUDIT_2026-11-26.md`.


## 9. B0 — аудит завершён; B1 открыт

**Дата:** 2026-11-26. Тип: аудит, без изменения исходного HTML.

### Итоговые проверки
- `StageASelfTest.runAll()` на точном исходнике выполнен в изолированном DOM/runtime harness: 44/44, setupError отсутствует, cleanupErrors пуст.
- `renderSuccess()` сопоставлен с фактическими полями `analysis` и `dataset`; отображаются decision, reasons, EMA, ATR, volume, уровни и quality metadata.
- `renderError()` при наличии cached snapshot повторно вызывает `renderSuccess(cached.dataset, cached.analysis)`, то есть сохраняет старый LONG/SHORT при сетевой ошибке. D0-02 подтверждён статической трассировкой.
- D0-01 подтверждён исполняемым reproducer: `quality.status=INVALID` при gaps/duplicates/invalidRows не блокирует LONG.
- Изолированные проверки EMA и ATR совпали с независимыми формулами на выбранных synthetic fixtures.

### Ограничения
Это не запуск в настоящем Chrome/Safari и не проверка живого REST endpoint. Основной HTML не менялся. B0 принят как аудит текущего конвейера; открытые дефекты переданы в требования B1.

### Решение
B0 — DONE (audit only). B1 — READY TO START. Внешние библиотеки не интегрированы.


## 10. B1 — исследование кандидатов для Data Layer

**Дата:** 2026-11-26. Тип: исследование исходного кода; интеграции нет.

### rinng

Проверены Exchange Protocol, Binance/OKX adapters, canonical schemas, resampling, validation, pipeline runner и тесты adapters/store. Полезные идеи: provider protocol, UTC milliseconds, явные [start,end) интервалы, canonical OHLCV schema, exchange-specific pagination/timezone/error handling, backfill, polling overlap, raw/curated storage и mock tests.

Обнаружены проблемы: `CandleReport.ok` не учитывает missing bars; `resample_ohlcv()` может отметить агрегат закрытым без проверки полноты внутренних 1m свечей; `pipeline.run.analyze()` не вызывает обязательную quality validation; отдельные тесты на `validate.py` и `resample.py` в дереве не найдены. Заявленные/имеющиеся тесты проекта нами не запускались.

### CCXT

Проверены MIT LICENSE, README и реализация Bybit `fetch_ohlcv()` в Python. CCXT предоставляет unified OHLCV API, market/timeframe mapping, pagination option и поддержку обычных/mark/index/premium candles. Но это транспортный слой, не quality engine; некоторые дополнительные OHLCV поля и exchange closed flag не входят в базовый унифицированный ряд.

### Решение

- rinng: KEEP/ADAPT как архитектурный источник, но не копировать data-quality/resample логику без исправлений.
- CCXT: shortlist для source adapters, но не считать заменой собственного canonical contract и quality gate.
- Собственный контракт Candle/Snapshot/QualityReport и обязательный preflight quality gate остаются необходимыми.

Подробности: `docs/research/B1_DATA_LAYER_CANDIDATES_2026-11-26.md`.

B1 находится в исследовании. Основной HTML не изменён.


## 11. B1 — draft Data Contract подготовлен

**Дата:** 2026-11-26. Тип: спецификация; код приложения не изменён.

Подготовлен `docs/specs/B1_DATA_CONTRACT_DRAFT.md`. Документ описывает provider-neutral Candle/Snapshot/QualityReport, UTC timestamp semantics, source provenance, volume units, common MTF cutoff, closed/forming state, quality statuses, mandatory quality gate, stale-cache policy, resampling completeness rules и deterministic test matrix из 25 случаев.

Спецификация остаётся draft. Решения по runtime, второму provider adapter и точным freshness thresholds не приняты. B1 implementation не начата.


## 12. Предварительное исследование B2 — Market Structure candidates

**Дата:** 2026-11-26. Тип: source audit; B2 не открыт, приложение не менялось.

Изучен `market-mechanics-bot`: causal swing timing через `confirmed_idx`, left-to-right state, BOS/CHoCH по body close и тесты wick-only/body-close. Важное ограничение: GitHub license metadata отсутствует; код нельзя копировать без подтверждения лицензии. README проекта сообщает, что его механическая FX-стратегия не показала устойчивого edge.

Сопоставлены pyvsmc (MIT, но найден look-ahead risk), Forex-wws2277 (нет лицензии и нет confirm timestamp для pivot/OB/FVG), ICT_V4 (нет лицензии, causal replay требует отдельной проверки) и TradingAPP LuxAlgo port (CC BY-NC-SA-4.0, исключён для прямого копирования).

Подробности: `docs/research/B2_MARKET_STRUCTURE_CANDIDATES_2026-11-26.md`. B2 остаётся NOT STARTED; это подготовительный research only. Текущий этап — B1.


## 13. B1 — mapping текущего BybitAdapter к canonical contract

**Дата:** 2026-11-26. Тип: source mapping/specification; HTML не изменён.

Просмотрен `BybitAdapter` (строки 546–857). Подтверждено, что уже есть HTTP/API response checks, timeout/AbortSignal, host fallback, OHLC sanity checks, sort, quality counters, closed/forming split и server-time estimate.

Зафиксированы 11 разрывов: отсутствие canonical contract; неполная volume/provenance metadata; молчаливое разрешение duplicate conflicts; слишком широкое допущение future timestamps; fallback provider time к local Date.now без маркировки; time-derived closed state без отдельного типа; counters без quality status/gate; отсутствие expected coverage; нет pagination; нет общего MTF cutoff; stale cache может повторно показать старое directional решение.

Предложен минимальный план B1: сохранить текущий JS adapter как первый provider, добавить canonical mapping + pure validator + mandatory gate + stale suppression, затем common cutoff и только потом второй provider. Предварительная рекомендация: не мигрировать на Python backend до доказанной необходимости.

Подробности: `docs/specs/B1_CURRENT_ADAPTER_MAPPING.md`. Код приложения не изменён.



## 14. B1-A/B/C implementation and candidate verification — 2026-11-27

**Branch:** `b1/contract-review` (candidate only; `main` untouched).

**B1-A:** provider-neutral canonical snapshot mapping; explicit provenance and provider-time semantics; 500 ms finality safety lag; OPEN/TIME_DERIVED/UNKNOWN states; raw source-order evidence; identical duplicate counting; conflicting duplicate timestamp quarantine; strict seven-field Bybit V5 kline row validation; local fallback cannot certify legacy closed candles.

**B1-B:** pure deterministic `B1QualityValidator.validate(snapshot, policy, validationNowMs)`; explicit policy and clock; provenance/schema/OHLCV/time/finality/freshness/history/gap/duplicate/order checks; fail-closed status precedence. Latest suites: canonical contract 32/32 and validator 63/63.

**B1-C:** versioned policy `b1-quality-policy-2026-11-27-v1`; validation inserted between canonical mapping and analytics; only VALID permits directional calculations; all other/missing statuses produce WAIT. Cached data on failed REST refresh is revalidated, forced STALE unless INVALID, and cannot retain LONG/SHORT. UI exposes B1 status.

**Verification:** GitHub Actions Chromium run passed: StageASelfTest 44/44, B1 contract 32/32, B1 validator 63/63, B1 gate cases (five non-VALID statuses + missing report + VALID pass-through), cleanup restoration assertions, zero page errors. Manual iPhone Safari check by user passed for BTCUSDT/ETHUSDT and 1H/4H/1D switching and refresh.

**Live API limitation:** GitHub-hosted runner received HTTP 403 from both `api.bybit.com` and `api.bytick.com`; browser fetch also failed in that runner. Workflow reports `SKIPPED_PROVIDER_BLOCKED` rather than claiming live verification. The user's iPhone UI check (BTC/ETH, 1H/4H/1D, refresh) was performed before the B1-C gate/UI change; the latest B1-C build needs a final iPhone retest. CI has not independently sampled live Bybit candles.

Candidate not merged. Remaining acceptance work: independent review of B1-C diff and a fresh reproducible live REST capture from an environment not blocked by Bybit. No B2 work started.

Details: `docs/specs/B1C_ANALYTICS_QUALITY_GATE_SPEC_2026-11-27.md`.


### B1-C gate identity binding and end-to-end regression hardening — 2026-11-27

The mandatory gate now requires the current validator version and current policy version as well as status VALID. Mismatched or missing report identity fails closed as INVALID. The Playwright harness now exercises real normalization → canonical snapshot → validator → engine using deterministic synthetic Bybit-format rows: VALID yields 159 closed candles and populated EMA20/EMA50/ATR14; negative volume yields INVALID/WAIT with empty indicators; expired transport age yields STALE/WAIT with empty indicators. Latest Actions run passed Stage A 44/44, contract 32/32, validator 63/63, gate assertions, cleanup restoration, and zero page errors. Live API check was skipped because GitHub Actions receives HTTP 403 from both Bybit hosts. Candidate remains unmerged; latest UI still needs iPhone Safari verification.


### Chart visualization C1 — EMA200 and volume pane — 2026-11-27

**Branch:** `b1/contract-review` (candidate only; `main` untouched).

- Source inspection found EMA20/EMA50 overlays and SH/SL markers were already drawn by `CandleChart`; these were preserved rather than duplicated.
- Added EMA200 calculation to `BasicAnalyticsEngine` using closed candles only. The series is returned separately and does not alter existing LONG/SHORT/WAIT rules.
- Increased the active REST kline request from 160 to 400 rows so the app can obtain at least 200 closed candles for EMA200 initialization and additional smoothing history.
- Added EMA200 to the chart with its own legend entry. Visible EMA values are included in the price scale; EMA lines are clipped to the price pane.
- Added a synchronized lower volume pane using Bybit linear base-asset `volume`; bar direction follows candle direction and the forming candle is muted. Volume bars use the same visible candle slice and horizontal positions as price candles.
- Added Playwright checks for EMA200 warm-up (first valid value at index 199), EMA200 calculation, volume-bar rendering, muted forming-candle volume, and EMA200 alignment that excludes the forming candle.
- No changes to the quality gate, existing trade-decision conditions, WebSocket behavior, or `main`.

**Verification:** GitHub Actions run `45962613748` passed on the candidate: Stage A 44/44, B1 contract 32/32, B1 quality validator 63/63, EMA200 warm-up assertions passed (260 values; first valid index 199), chart renderer drew 79 closed-candle volume bars plus one muted forming-candle bar, EMA200 line was drawn only against closed-candle timestamps, mobile viewport 390 px rendered a 334×318 px canvas with 256 px plot width and 55.28 px volume pane, no page errors, cleanup restored. Live Bybit probe was skipped because both public hosts returned HTTP 403 to the GitHub runner. iPhone Safari verification of the new chart layout remains pending. Do not mark C1 accepted until CI and user-side Safari checks pass.


### B1-C UI transparency hardening — 2026-11-27

A source/spec consistency review found that the quality panel showed only validator status/version, while the B1-C specification promised visible reason codes. Corrected the candidate UI to show:
- B1 status and validator version;
- up to five validator reason codes (or an explicit no-reason/unknown-reason label);
- whether directional analysis is admitted or blocked with WAIT.

Added a real Chromium DOM-renderer assertion using an INVALID negative-volume fixture. It verifies the panel visibly contains INVALID, VOLUME_NEGATIVE, Заблокирована, and the decision badge WAIT.

CI run 45963443614 passed on candidate commit 4e5adf44.
- Stage A: 44/44.
- B1 Data Contract: 32/32.
- B1 Quality Validator: 63/63.
- UI gate assertions: all passed.
- Browser page errors: 0.
- Live Bybit probe: skipped because GitHub runner received HTTP 403 from both public hosts.

This fixes an observability gap; it does not change validation rules or signal logic. The newest panel-detail change still needs a brief iPhone Safari visual check. Independent review remains outstanding; do not merge B1 into main yet.




## Architecture baseline and B1 branch consolidation — 2026-11-27

Created `docs/ARCHITECTURE_DECISIONS_V1_2026-11-27.md` to fix the product/architecture baseline and close decisions that do not require speculative infrastructure. Created `docs/audits/B1_BRANCH_CONSOLIDATION_AUDIT_2026-11-27.md` after comparing the current B1/C1 candidate with the separate B1-A/B/E candidate.

Key finding: the older B1-E MTF implementation depends on legacy `DataQualityEngine` methods and schema. It cannot safely be copied into the current B1-A/B/C candidate, which uses `B1DataContract`, `B1QualityValidator`, and versioned B1-C report identity. The MTF semantics must be ported and tested against the current contract. No source HTML was modified in this documentation step.

The exact older B1-E artifact has an external conditional audit (33/33 MTF and 65/65 legacy quality tests). The reviewer withheld directional MTF approval pending real Bybit time-spread measurements, recorded response replay, abort testing, and a forming-candle non-consumption invariant. That review does not certify the newer B1/C1 artifact.

Working branch `integration/b1-mtf-architecture-2026-11-27` was created from `b1/contract-review`. Main remains unchanged. The user had previously confirmed the C1 chart on iPhone; the newest quality-panel detail row remains pending Safari visual verification. Live Bybit from GitHub Actions remains blocked by HTTP 403. B1 is not accepted and B2 has not started.




## B1-E current-contract MTF port and regression verification — 2026-11-27

Ported the common-cutoff MTF assembler from the older candidate design to the current B1 canonical contract. The previous implementation was not copied wholesale because it depended on legacy `DataQualityEngine` methods and schema.

Implementation details:
- Added isolated `B1MtfEngine` for required 1D/4H/1H datasets.
- Concurrently fetches each timeframe through the existing Bybit adapter; raw request limit is desired closed count + provider-spread rows + two safety rows, with Bybit's 1000-row cap enforced.
- Requires trusted provider time for all TFs; common cutoff is the minimum provider time; spread policy must be explicitly supplied and has no guessed production default.
- Reclassifies each response against the common cutoff and 500 ms finality lag.
- Excludes post-cutoff rows from canonical TF snapshots and preserves the count in new required `source_diagnostics.excluded_after_cutoff_count`; raw-row accounting subtracts only explicitly recorded exclusions.
- Validates each TF using the current B1 validator/policy identity; verifies exact closed-window start/end/count/interval; keeps forming context separate from closed-only `analysis_candles`.
- Aggregate permission is fail-closed and requires every timeframe report/version and exact coverage to be VALID.
- Adds deep immutability, sibling abort propagation, superseded-generation suppression.
- MTF remains isolated from UI and existing directional decision path.

Canonical contract and validator were incremented to 1.1.0. The validator now rejects unsupported canonical contract versions. Added regression for unsupported contract version.

**GitHub Actions run 45965680821 passed:** Stage A 44/44; B1 contract 32/32; B1 quality validator 64/64; B1 MTF 12/12; B1 gate/UI and C1 chart checks passed; zero browser page errors. Live Bybit probe was skipped/blocked because both public REST hosts returned HTTP 403 to the GitHub runner. This does not constitute live verification.

Added `docs/specs/B1E_MTF_CURRENT_CONTRACT_SPEC_2026-11-27.md`. Main remains unchanged. B1 is not accepted pending exact-artifact independent review, real concurrent Bybit capture/spread calibration, transport-level abort verification, latest Safari quality-panel check, and explicit owner acceptance.




## B1-E MTF regression expansion — 2026-11-27

Expanded `B1MtfSelfTest` from 12 to 16 cases. New tests verify:
- forming and pending-finality candles never enter the closed-only `analysis_candles` slice;
- provider-time spread one millisecond above configured policy fails closed;
- multiple post-cutoff normalized rows fail closed;
- missing measured provider-time spread policy fails closed.


The suite also contains async tests for aborting sibling timeframe requests after a failure and preventing a superseded generation from publishing late results.

**Latest GitHub Actions run 45966127523 passed:** Stage A 44/44, B1 contract 32/32, B1 validator 64/64, B1 MTF 16/16, B1 gate/UI and C1 chart checks passed, zero browser page errors. Live Bybit remained skipped/blocked because both public REST hosts returned HTTP 403 to GitHub Actions. Exact current HTML blob: `4abb9936c96ae19ff231edd86088c1f1b62a2dd0`.

The exact-artifact independent audit prompt was updated to this blob. Main remains unchanged; no merge or B1 acceptance has occurred.




## B1 report/snapshot identity hardening and MTF edge cases — 2026-11-27

Internal review identified that the B1-C gate checked validator and policy versions plus VALID status but did not prove the quality report belonged to the exact canonical snapshot currently being analyzed. Closed this gap:
- canonical contract requires a non-empty `snapshot_id`;
- B1QualityValidator includes `snapshot_id` in every report;
- B1-C requires exact report-to-`dataset.canonicalSnapshot` identity and blocks mismatch with `QUALITY_REPORT_SNAPSHOT_MISMATCH`;
- B1-E requires exact report-to-per-timeframe snapshot identity before aggregate permission.

Additional MTF hardening:
- explicit `closedCandleCount` is mandatory in `fetchAndAssemble()`; missing value rejects before adapter/network requests;
- pending-finality candles are preserved in `pending_finality_context`, never in the closed-only `analysis_candles`;
- added deterministic regressions for missing history count and pending-finality separation.

Browser harness fixtures now bind reports to their canonical snapshots and include a deliberate snapshot-ID mismatch case. Latest completed GitHub Actions run `45966700299`: Stage A 44/44, B1 contract 32/32, B1 validator 65/65, B1 MTF 18/18, gate/UI and C1 chart checks passed, zero browser page errors. Total across named self-test suites: 159/159. Live Bybit remains blocked by HTTP 403 from both public REST hosts.

Exact current HTML blob: `1cb41cfbc03534441774eeeaac08f36082f19ab9`; browser harness blob: `8700f7ebedf6f4091b37d5e7d4c04ba22c2d92a8`. Main unchanged. B1 not accepted pending independent exact-blob review, live concurrent capture/spread calibration, transport abort verification, latest Safari panel check and owner approval.



## B1-E hardening follow-up — 2026-11-27

Added an explicit required `closedCandleCount` contract to `fetchAndAssemble()`; omission now throws before any adapter/network request. Added a regression proving pending-finality candles remain visible only as context and cannot enter the closed-only analysis slice. The MTF result now exposes `pending_finality_context` separately from `forming_context` and `analysis_candles`.

Latest completed CI run `45966502044`: Stage A 44/44, B1 contract 32/32, B1 validator 64/64, MTF 18/18, gate/UI/chart checks passed, zero browser page errors; 158/158 named self-tests. Exact current HTML blob: `1cb41cfbc03534441774eeeaac08f36082f19ab9`, 299,978 bytes. Live Bybit remains blocked by HTTP 403 from both hosts on GitHub Actions. This is not live exchange verification.



## Full-suite verification supersession — 2026-11-27

The newest completed run `45966700299` supersedes the earlier 158-test report: Stage A 44/44, B1 contract 32/32, B1 validator 65/65, MTF 18/18; gate/UI/chart assertions passed, zero browser page errors; 159/159 named tests. The gate suite includes rejection of a VALID-looking report with mismatched `snapshot_id`. Candidate HTML blob remains `1cb41cfbc03534441774eeeaac08f36082f19ab9`. Live Bybit remains blocked by runner HTTP 403.




## B1 analytics series integrity and live capture utility — 2026-11-27

Internal review found a second trust boundary: B1-B validated `canonicalSnapshot`, while the existing BasicAnalyticsEngine consumed the parallel legacy `dataset.closedCandles` and `prices.lastClosedPrice`. The two representations were normally generated from the same adapter response, but this was not enforced. B1-C now compares the complete series (count, timestamps, OHLC, base volume, quote turnover) and last-closed price against the canonical validated series before directional analysis. Mismatch blocks with INVALID/WAIT and `ANALYTICS_CANDLE_DATA_MISMATCH`. A matching empty series preserves INSUFFICIENT rather than being mislabelled INVALID.

Added/expanded browser gate assertions for series mismatch and empty insufficient history. MTF suite now 20/20, including 1000-row cap and external abort. B1 validator suite 65/65.

Ported and hardened `tools/b1_live_probe.html` schema v3: strict positive safe-integer provider time; per-host attempt records retain response-header/body timing and HTTP status even on failed attempts; read-only raw 1D/4H/1H captures. Added iPhone Safari procedure using a Windows PC as a local HTTP host. CI smoke-checks the probe UI and confirms it does not auto-request Bybit on load.

Latest CI run `45967551538`: Stage A 44/44, B1 contract 32/32, B1 validator 65/65, B1 MTF 20/20, gate/UI/chart and probe smoke passed, zero browser page errors. Live Bybit remains blocked by HTTP 403 from both public hosts on GitHub Actions.

Current HTML blob `2af63d1bbfec766606325450819d8ddff14173a2`; harness `a23585f9688b9a04336c7f99da7a972513882f8e`; probe `3b5df8f0feda730c7e6564808f40ad4526f0e44a`. Main unchanged. B1 acceptance gates remain open.



## B1-C analytics-input integrity hardening — 2026-11-27

Added a fail-closed equivalence check between the canonical closed-candle series that passed B1 validation and the legacy candle series/last-closed price consumed by `BasicAnalyticsEngine`. If timestamps, OHLCV, turnover, count or last-closed price diverge, the engine returns WAIT and does not calculate directional indicators. Added handling so an empty but internally matching candle series preserves the validator's INSUFFICIENT status and `INSUFFICIENT_HISTORY` reason rather than being mislabeled INVALID.

Latest CI run `45967551538`: Stage A 44/44, B1 contract 32/32, validator 65/65, MTF 20/20; gate/UI/chart checks passed, zero browser page errors; 161/161 named tests. Current HTML blob `2af63d1bbfec766606325450819d8ddff14173a2` (303,499 bytes); browser harness blob `a23585f9688b9a04336c7f99da7a972513882f8e` (29,130 bytes). PR #8 draft head `f6cc90e51096e30bd524a6e883f3ca0ad1273d79`; main unchanged. Live Bybit remains blocked by HTTP 403 from both public hosts on GitHub Actions.



## Real browser transport cancellation verification — 2026-11-27

Changed fetch deadline abort reason from a generic Error to a named `TimeoutError`. Expanded the Playwright harness with a delayed local HTTP endpoint and exercised the real Chromium fetch stack through the actual `BybitAdapter.fetchMarketSnapshot` method. External AbortSignal cancels the concurrent kline and ticker requests; the independent deadline cancels the delayed request. The server observed 3 requests and 3 closed client connections. This is a real browser transport test, but it does not test the exchange's network or a live Bybit connection.

CI run `45968566553` passed: Stage A 44/44, B1 contract 32/32, validator 65/65, MTF 20/20; 161/161 named self-tests, gate/UI/C1/probe checks passed, zero browser page errors. Live Bybit remains blocked by HTTP 403 from both public hosts on GitHub Actions.

Current HTML blob `3d6a2fea8c4724d47a4d91bb73a53c6dedecd8cf` (303,522 bytes); test harness blob `70399a984b44f5f85024afcdf11289e4a73a6361` (32,071 bytes). PR #8 remains draft; main unchanged.


## B1-D live ticker and kline integration — 2026-11-27

Promoted the existing Bybit V5 WebSocket client from connection-health/log-only behavior to a live market-data transport for the currently selected symbol and timeframe.

- Ticker snapshot/delta callbacks emit validated lastPrice only when a snapshot or delta actually contains lastPrice; non-price-only deltas cannot refresh the last-price freshness clock. Events preserve provider event time, local receive time, sequence and connection generation. Mark/index prices are never substituted. The app requires an acknowledged active ticker subscription and a fresh snapshot before treating the WS price as live. The 10-second receive-age threshold causes an explicit stale indication and REST fallback.
- Kline callbacks validate topic symbol/interval, timestamp grid and interval end, positive OHLC prices, volume/turnover, OHLC relationships and boolean confirm. Invalid messages fail closed and request REST reconciliation.
- Chart now has dedicated live-price and live-candle update methods. Ticker updates the displayed price and horizontal price line; kline updates the forming candle without recalculating indicators or advancing the closed-candle analysis boundary. Closed REST candles are immutable to WS updates. A new candle is appended only after the prior forming candle is explicitly confirmed. Gaps, older candles, conflicts and missing base history request REST reconciliation.
- Confirmed kline schedules REST reconciliation after the existing 500 ms finality safety lag plus 250 ms. WS finality does not itself certify B1 analytics. REST remains the history/bootstrap/reconciliation/recovery source and keeps its 30-second background poll.
- Symbol/timeframe switches clear live display state. Switching symbols resets any previously cached ticker snapshot so an old delta cannot be mistaken for a fresh quote.
- Added six B1-D deterministic Stage A tests and browser-level integration checks that exercise the live ticker and kline handlers through the actual DOM and chart. Existing desktop/mobile chart, B1 gate and transport tests remain active.

Latest CI run 45981507604 passed: Stage A 50/50, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; 174/174 deterministic tests, browser live-handler/UI integration, desktop/mobile chart checks, REST cancellation/timeout checks, zero page errors. Live Bybit remains SKIPPED_PROVIDER_BLOCKED because GitHub Actions receives HTTP 403 from both public REST hosts; no live WebSocket success is claimed.

Exact candidate artifacts: HTML blob 39e42c223419bd8a599f6c513ef6e269df120fcc (329,008 bytes); browser harness blob 44b492f92ffbbbb58f6cb830375b6330a556d5c4 (35,635 bytes). PR #9 is draft and targets the B1 integration branch; PR #8 remains draft. Main unchanged. Real iPhone/Safari stream verification and independent review remain open.


## B2 — Market Structure specification design review

**Date:** 2026-11-27  
**Type:** documentation/research review; no application code changed  
**Branch:** `research/b2-market-structure-spec-2026-11-27`  
**PR:** https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/10  
**Base:** PR #9 branch `feature/b1-d-live-market-data-2026-11-27`

### Work completed
- Reviewed the existing B2 Market Structure Engine design baseline.
- Recorded unresolved rules that must be frozen before implementation: plateau handling, same-side pivot replacement, protected swing selection, initial trend state, break buffer, event order/lifecycle, and S/R/retest policy.
- Defined release-blocking causal invariants: prefix invariance, batch/online equivalence, availability-time correctness, no same-candle hindsight, immutable event history, forming-candle isolation, and fail-closed input quality.
- Recommended staged B2-A/B2-C implementation only after B1 acceptance.

### Verification and limitations
- Review is internal; no independent external reviewer was used.
- Documentation only. No application HTML, JavaScript, UI, or decision logic changed.
- B1 remains unaccepted; its live concurrent MTF capture and independent review gates remain open.
- No B2 production code or trading signals were added.

### Result
B2 design review is recorded with blockers. Production implementation remains NOT STARTED and is gated on B1 acceptance.

## B2 design policy freeze — 2026-11-27

### Work completed
- Added Section 15 to the B2 specification, freezing v1 rules for exact price equality, plateau confirmation, raw/sequence pivot handling, initial trend state, protected swings, strict close-based breaks, event order and consumed-level lifecycle.
- Explicitly limited the first implementation proposal to B2-A/B/C. Support/resistance zones, retests and chart integration remain separate later increments.
- Added a resolution pass to the internal design review mapping all seven blockers (R1–R7) to the frozen specification.

### Result and limits
- The seven previously identified design ambiguities are resolved at specification level.
- This remains an internal design review, not an independent external audit. The policy choices still require deterministic fixtures and historical replay before chart-facing use.
- No application code, HTML, UI, analytical decision path, or main branch changed.
- B1 acceptance gates remain open; B2 implementation remains blocked until explicit B1 acceptance.
- Changes are on research/b2-market-structure-spec-2026-11-27, in documentation-only PR #10 (draft, unmerged).

## B2-A isolated causal swing candidate — 2026-11-27

### Implemented
- Added a pure B2-A module at src/analysis/b2-causal-swing-engine.js.
- Added exact B1 snapshot/quality-report identity admission and required B1 quality-policy version binding.
- Added closed-candle, provenance, ordering, timestamp-grid, OHLC and finality-safety checks.
- Added symmetric plateau-aware swing-high/swing-low detection with rightmost plateau representative.
- Added source, plateau, confirmation and availability timestamps; availability includes the explicit B1 finality safety lag.
- Added deterministic tests for plateau handling, causal timestamps, prefix replay invariance, quality blocking, identity mismatch, forming-candle overlap, malformed time bounds, insufficient history, immutability and unsupported equality policy.
- Added a dedicated GitHub Actions workflow for the B2-A Node test file.

### Verification and limits
- 13/13 deterministic test cases passed.
- GitHub Actions run 46005202794 passed on commit f41c85a3d09cbbec602fe1eaef8902b5f52de685.
- This is isolated B2-A research code. It is not imported by the app HTML and does not affect current analytics or decisions.
- B2-B sequence labels, B2-C BOS/CHoCH, zones, retests and chart integration are not implemented.
- B1 formal acceptance remains required before production integration. No main branch changes or merges.


### B2-A exact B1 version-binding hardening — 2026-11-27

- Added explicit policy bindings for B1 canonical contract version 1.1.0 and validator version 1.1.0, alongside the exact B1 quality-policy version.
- The engine now rejects snapshots with a different contract version and reports with a different validator version. This closes the gap where any non-empty validator version could previously pass admission.
- Added two regression cases: unsupported canonical contract and mismatched validator version. Total B2-A tests: 13/13.
- GitHub Actions run 46005202794 passed on commit `f41c85a3d09cbbec602fe1eaef8902b5f52de685`.
- B2-A remains one-timeframe-per-invocation, isolated research code. No UI/HTML or LONG/SHORT connection. B1 formal acceptance remains mandatory before production integration.


## B2-A causal pivot edge-case hardening — 2026-11-27

**Branch:** `feature/b2a-causal-swing-engine-2026-11-27`  
**PR:** #12 (draft, unmerged)  
**Starting candidate commit:** `c7912236a819913f198a99d0570d9aeb3120f424`  
**Resulting commit:** `8583d5d58158a183a3185fb1397abb3cbe8cb233`

### Work completed
Expanded `tests/b2a-causal-swing-engine.test.cjs` from 13 to 20 deterministic cases. Added checks for:
- right-strength counting after the final candle of a longer equal-price plateau;
- equal highs in non-contiguous left and right comparison windows;
- no pivot emission before a complete right confirmation window;
- deep immutability of returned pivot evidence;
- duplicate candle timestamps;
- out-of-order closed candles.

### Verification
GitHub Actions run [46010999225](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46010999225) completed successfully. Job `b2a-unit-tests` passed. The test command completed successfully with the expanded suite (20 cases).

### Scope and limits
- Test-only change plus documentation updates; B2-A engine source and application HTML were not changed.
- No live Bybit, browser, or profitability test was performed.
- B1 remains NOT ACCEPTED. B2-A is isolated research code and is not connected to the running application or LONG/SHORT decisions.
- Stage 1 visual chart polish is deferred by owner decision; data-quality gates remain mandatory.


## B2-B isolated causal swing sequence candidate — 2026-11-27

**Branch:** `feature/b2b-swing-sequence-2026-11-27`  
**PR:** https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/13 (draft, unmerged)  
**Base:** `feature/b2a-causal-swing-engine-2026-11-27`  
**Verified commit:** `eefa675c5cacab59e7d3aa0c25757dd1c22bbbc8`

### Work completed
- Added `src/analysis/b2b-swing-sequence-engine.js`, a pure B2-B consumer of VALID B2-A output.
- Bound B2-B admission to exact B2-A engine/policy identity and the exact B1 validator/quality-policy identity embedded in B2-A's admission record.
- Preserved all raw pivots and derived a separate alternating sequence in B2-A availability order.
- Implemented symmetric same-side replacement, equality retention, initial labels and HH/LH/EQH/HL/LL/EQL comparisons.
- Added comparison pivot IDs, absolute and relative price deltas, explicit sequence-order basis and immutable diagnostics.
- Added 19 deterministic tests covering sequence labels, both replacement directions, equality, availability ordering, malformed identities/timestamps, duplicate IDs, input immutability and deterministic output.

### Verification
GitHub Actions run [46011622297](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46011622297) completed successfully; all 19/19 tests passed.

### Scope and limits
- Research-only isolated module; no app HTML/UI, chart, MTF or LONG/SHORT integration.
- No BOS/CHoCH, protected-swing state, zones, retests or trade recommendations.
- No live Bybit or profitability claims.
- B1 remains NOT ACCEPTED; production integration is prohibited until B1 acceptance and explicit owner approval.


---

## 2026-11-27 — B2-A–B2-G causal research chain and historical replay

**Исполнитель:** ChatGPT (GitHub candidate branch; no external AI review claimed).

**Цель:** завершить исследовательскую цепочку структурного анализа и проверить её на исторических рыночных данных до решения об интеграции в приложение.

### Изменения

- B2-B upgraded to 2.2.0 / policy v3. Added immutable sequence_history entries captured at pivot availability time; final active sequence remains separate.
- B2-C upgraded to 2.1.0 / policy v2. Structure events are replayed from causal sequence history, preventing later same-side replacement from erasing earlier events.
- Same-source-candle high/low pairs are retained as ambiguous raw pivots but excluded from alternating sequence and BOS/CHoCH source admission.
- B2-D accepts these ambiguous pivots only as explicitly tagged S/R evidence.
- B2-E and B2-G validate historical event source pivots against accepted-at-availability sequence history.
- B2-F and B2-G bind to the updated B2-B/B2-C engine and policy versions.
- Added `tools/b2_historical_replay.cjs` and `.github/workflows/b2-historical-replay.yml`.

### Verification

- Integrated deterministic CI run 46031937203: 181/181 tests passed.
- Historical replay run 46032038435: passed.
- Six historical series: BTCUSDT/ETHUSDT 1H/4H/1D.
- Full B2-A/B/C replay, 30 sampled B2-A–B2-E windows, synchronized MTF B2-F/B2-G execution for both symbols.
- 18/18 prefix-invariance checks passed for B2-A pivot availability and B2-C event history.
- The historical replay report is stored in the CI artifact `b2-historical-replay-report` and summarized in the B2 preliminary replay audit.

### Problems found and corrected

1. Same-candle dual high/low pivots had been ordered by a deterministic type sort even though OHLC cannot reveal their intrabar order. Both are now marked AMBIGUOUS_FOR_SEQUENCE and excluded from the active structure sequence.
2. B2-C had consumed only B2-B's final active sequence, allowing future same-side replacement to alter earlier event history. B2-B now preserves sequence_history at availability time, and B2-C replays events from that history. B2-E/B2-G validate event sources against it.

### Limitations / acceptance

- Historical archive ends 2025-12-05 and is third-party data claiming Bybit USDT-M perpetual provenance.
- Replay uses synthetic B1-valid wrappers and synthetic zero MTF provider-time spread; it does not replace B1 live acceptance.
- Zone/retest settings and pivot strength are exploratory, not production-calibrated.
- Independent exact-source audit and iPhone/Safari verification remain open.
- B1 remains NOT ACCEPTED. No app HTML or main-branch changes. PR #20 remains draft/unmerged.



## 2026-11-27 — B2 app integration candidate

**Branch:** `integration/b2-market-structure-ui-2026-11-27`  
**Base:** B1-D candidate branch, not `main`.

### Implementation

- Inlined the B2-A…B2-G browser modules into the single-file HTML application.
- Added a separate B2 panel and chart overlays for swing pivots, BOS/CHoCH events and S/R zones.
- Added a fail-closed B2 runner: it requires the selected timeframe's B1 canonical snapshot and VALID quality report; B2-F MTF remains intentionally disconnected pending live provider-time calibration.
- Kept B2 out of the existing LONG/SHORT/WAIT calculation path.
- Fixed B2-D call wiring to pass `zone_policy: zonePolicy`.
- Fixed B2-G optional MTF projection handling so a single-timeframe chart projection can be VALID with explicit null MTF context.
- Fixed a chart look-ahead issue: confirmed S/R zones now begin at their causal `visible_from_ms` timestamp, not at the left edge of the chart.
- Added browser regression coverage for single-timeframe projection, B1 stale fail-closed behavior, mobile layout and causal zone start position.

### Verification

- B2 app integration run [46034275312](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46034275312) passed: B2-A…B2-G suites, browser integration and mobile layout checks.
- Synthetic browser result: 220 closed candles, B1 VALID, B2 VALID, 33 pivots, 65 structure events, 2 zones, 2 retest lifecycles; projection attached; stale B1 input blocked.
- Mobile viewport 390×844: B2 panel visible; no horizontal overflow; zero page errors.
- B1 browser/data suite [46034276646](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46034276646) passed. Live Bybit REST was skipped because GitHub Actions received HTTP 403 from both Bybit hosts.

### Limits

- Synthetic browser fixtures prove runtime wiring, not live market correctness or trading effectiveness.
- MTF remains disabled in the application until provider-time spread calibration.
- Zone/retest thresholds and pivot sensitivity remain exploratory.
- No iPhone/Safari verification has been performed on this integration branch yet.
- No merge to `main` was made.


## 2026-11-27 — B2 application integration preview

- Created isolated branch `integration/b2-market-structure-ui-2026-11-27`; did not modify `main`.
- Inlined B2-A through B2-G source modules into the single-file app so the prototype remains usable as one HTML file.
- Connected B2-A/B/C/D/E to the current B1 canonical snapshot and quality report for the selected chart timeframe.
- Connected B2-G to the chart as a causal projection DTO. Added HH/HL/LH/LL markers, BOS/CHoCH event labels, confirmed S/R zones, and a B2 summary panel.
- Added a fail-closed UI path: stale/non-valid B1 quality prevents B2 analysis; runtime exceptions are isolated from the existing Stage A render path.
- B2-G now accepts an explicit null B2-F result and emits `mtf_context: null`. B2-F remains disabled in the live UI pending empirical provider-time spread calibration.
- Added browser/mobile integration tests using synthetic B1-valid candles. The tests verify the complete B2 selected-timeframe pipeline, projection attachment, stale-quality blocking, and mobile overflow behavior.
- Provisional zone/retest thresholds are marked exploratory in the UI and are not used for trading decisions.

### Verification

- B2 research suite run 46034125614: 182/182 passed.
- B2 app integration run 46034125941: passed; 220 closed synthetic candles, 33 swing markers, 65 structure events, 2 zones, 2 retest lifecycles; stale quality blocked at B1.
- Mobile 390×844: no horizontal overflow.
- B1 browser suite run 46034125888: passed; live Bybit verification skipped due runner-side HTTP 403.
- Historical replay run 46032038435 remains a separate archive-based research result, not live Bybit proof.

### Remaining limitations

- iPhone/Safari visual and functional acceptance is pending.
- MTF provider-time spread has not been empirically calibrated; B2-F remains disabled in the app.
- Historical archive ends 2025-12-05 and uses a synthetic B1-valid wrapper.
- Pivot strength, zone span and retest tolerance are not production-calibrated.
- No B2 output is connected to LONG/SHORT/WAIT.


### Clean PR packaging

- Created `integration/b2-clean-preview-2026-11-27` from the current `main` tree and overlaid the integrated B1/B2 preview snapshot, preserving newer main-only documentation.
- Opened draft PR #22: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/22.
- No merge performed. `main` remains unchanged.

### Latest clean-branch verification

- PR #22 clean branch head `3d6c721044118f5a04f5498e60f03c1e13b7597b`, based on current main commit `bc8af9270dfa5f3d475ae928731476b6dae87b2a`; 9 commits ahead, 0 behind.
- B2 integration workflow 46034803848 passed, including all module steps and Chromium/mobile integration.
- B2 research suite 46034803544 passed: 182/182 deterministic tests.
- B1 browser/data workflow 46034808544 passed; deterministic groups 50/50, 32/32, 72/72 and 20/20; zero page errors.
- Live Bybit REST probe was skipped because GitHub runner requests to api.bybit.com and api.bytick.com returned HTTP 403. This remains unverified on live exchange from this environment.
- Synthetic browser test covered 220 closed candles and 390px viewport without horizontal overflow. This is not a substitute for iPhone Safari owner verification.


### Clean PR #22 CI refresh

- B2 research suite run 46034803544: passed.
- B2 app integration run 46034803848: passed. Causal S/R zone start-position assertion passed; stale B1 quality blocked the B2 pipeline; mobile 390×844 layout passed without horizontal overflow.
- B1 browser run 46034803715: passed with zero page errors; live Bybit was skipped due runner HTTP 403.


- Final clean-branch historical replay run 46035136810: passed with the current B2-A–B2-G source set; report uploaded as the `b2-historical-replay-report` artifact. This remains archive-based synthetic-B1 replay, not live-provider validation.


### Full historical B2 replay

- Added `docs/audits/B2_HISTORICAL_REPLAY_RESULT_2026-11-27.md` based on successful workflow run 46035136810.
- Replayed full B2-A/B/C over BTCUSDT and ETHUSDT on 1H/4H/1D historical archive series.
- All six series passed archive integrity checks; 18/18 prefix-invariance checks passed.
- B2-D/E lifecycle behavior was exercised across five sampled 160-candle windows per series and a final synchronized MTF window. Do not describe this as a full-series B2-D/E replay.
- Synthetic MTF fixture used zero provider-time spread; this does not calibrate live Bybit timing.
- The archive ends 2025-12-05. No trading edge, profitability or 2026 adaptation has been established.


## 2026-11-27 — B3 chart UI redesign started

- Created branch `feature/b3-chart-ui-redesign-2026-11-27` from main after PR #22 merge commit `d2b8220572ec407a62c5a359af3c0264919932b1`.
- Updated `CryptoAnalyst_StageA_S6_updated.html`: responsive 440–640 px mobile chart area; Clean/Structure/Full display presets; independent controls for S/R zones, extrema, BOS/CHoCH, retests, EMA and volume; custom mode after manual layer changes.
- Clean preset hides EMA overlays and BOS/CHoCH/retest labels, limits recent B2 extrema to six and softens zone fills/labels. Structure limits extrema to 14 and events/retests to eight; Full exposes all supported overlays and legacy levels.
- Retest annotations are placed at the first candle at or after lifecycle `visible_at_ms`, preserving causal availability rather than backdating the status to breakout.
- Updated `tests/b2-app-browser-integration.cjs` with assertions for mobile chart height, all three presets, custom layer toggles and button state. Updated `.github/workflows/b2-app-integration.yml` to run on the B3 branch.
- Added `docs/specs/B3_CHART_UI_REDESIGN_SPEC_2026-11-27.md`.
- JavaScript syntax check: both inline scripts PASS. Browser test/CI and owner iPhone Safari review are not yet confirmed. Candidate only; no merge.


### B3 browser/CI verification — 2026-11-27

- B2 application integration workflow [46038517628](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46038517628): SUCCESS. B2-A…B2-G deterministic suites passed; browser integration and mobile chart UI assertions passed; zero browser page errors.
- B1 candidate browser/data workflow [46038517602](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46038517602): SUCCESS. Stage A 50/50, B1 contract 32/32, quality 72/72, MTF 20/20; browser chart/volume and mobile layout checks passed; zero page errors.
- B3 browser test verified Clean/Structure/Full presets, manual layer toggle/custom mode, 390×844 mobile viewport, chart height >=440 px, no horizontal overflow, and causal S/R zone positioning.
- Live Bybit REST probe was skipped as `SKIPPED_PROVIDER_BLOCKED`: GitHub Actions runner received HTTP 403 from both `api.bybit.com` and `api.bytick.com`. This is not a live Bybit pass or evidence of provider unavailability elsewhere.
- The first CI attempt exposed mobile horizontal overflow from chart controls and an old B1 visual test assumption that EMA200 was always visible. Both were corrected: chart grid/control containers now constrain width, and the EMA regression explicitly enables the EMA layer before testing it.
- Candidate remains in `feature/b3-chart-ui-redesign-2026-11-27`, draft PR #23. No merge. iPhone/Safari owner visual acceptance remains pending.


### B3 verification update

- Initial browser run exposed a real regression: the existing EMA200 visual regression test expected EMA overlays while the Clean preset intentionally hid them. The test was made explicit about enabling the EMA layer before checking EMA200 rendering; no production chart logic was weakened to satisfy the test.
- The first mobile browser run also exposed horizontal overflow from the new layer controls. CSS was corrected with min-width:0/minmax(0,1fr) constraints and a full-width horizontally scrollable layer strip.
- GitHub Actions on commit `c8a79a2429f10fafdca28987c28e384ecba467db`: B1 browser/live-data verification SUCCESS; B2 application integration SUCCESS. The latter includes B2-A…G deterministic suites and mobile browser integration/layout assertions.
- A follow-up test-only cleanup commit `931d29fea93dc144520a2a94db680b6a072963bd` removed temporary diagnostics while retaining an explicit assertion that EMA visibility is enabled during its regression check. Its workflow runs passed.
- The final PR HEAD `e65715efea1fa97527f03ccb7e883cc8d6737e58` contains only subsequent documentation updates beyond the tested code; B1 run `46039070502` and B2 run `46039070648` both completed SUCCESS on this exact HEAD.
- PR #23 was merged into `main` as `7d34a3539c9a655bca546bbb7b0c8ff2293b80ee`. iPhone/Safari visual acceptance remains pending after integration.


## 2026-11-27 — B3 completed and integrated

- Merged PR #23, `B3: Responsive chart UI and display layers`, into `main` using merge commit `7d34a3539c9a655bca546bbb7b0c8ff2293b80ee`.
- Final PR HEAD: `e65715efea1fa97527f03ccb7e883cc8d6737e58`. The two commits after the last application/test change were documentation-only.
- Exact final-HEAD CI: B1 browser/live-data run `46039070502` SUCCESS; B2 application integration run `46039070648` SUCCESS. B2-A…B2-G deterministic suites and browser/mobile integration completed successfully.
- Main HTML blob after merge: `6b5521195454bc3d3be3e18cc7f4fb10682ee48b` (511,597 bytes).
- Implemented: responsive 440–640 px mobile chart area; Clean/Structure/Full presets; independent layer controls; reduced label density; custom mode; causal retest marker placement; mobile overflow fixes.
- A real regression found during validation (EMA200 test assumed EMA was visible by default) was corrected in the test by explicitly enabling the EMA layer. A first-run mobile overflow issue was corrected in CSS and retained in browser assertions.
- Live Bybit REST verification was not completed: GitHub Actions runner returned HTTP 403 from both public REST hosts. No live-feed validation is claimed.
- B3 is integrated, but user iPhone/Safari visual acceptance is still pending. No claim is made that mobile rendering has been accepted by the user or that B3 changes trading performance.

## 2026-11-27 — решение о следующих этапах после B3

По итогам пользовательского обсуждения и независимой инженерной оценки Grok зафиксировано изменение приоритетов. Это планирование, не реализация новых функций.

- B3 подтверждён пользователем как заметное улучшение читаемости графика и уже интегрирован в main.
- Следующим техническим этапом назначен B4 — надёжный Live Data Path: аудит фактического main-кода, согласование REST/WS, realtime last price и forming candle, finality/reconciliation, reconnect/fallback, fail-closed quality handling и реальная проверка на iPhone/Safari.
- Утверждён B5 Market Journal. Проектирование схемы может идти параллельно B4; первая версия предполагает локальное хранение и JSON export/import, без backend. Записывать полные snapshots, качество/происхождение данных, доступную на момент снимка структуру, решение LONG/SHORT/WAIT/skip, необязательный план и outcome.
- Журнал должен включать WAIT и пропущенные сценарии, а не только сделки; отличать paper observation от фактической сделки; pending outcome не считать результатом.
- Далее B6 аналитическое ядро, B7 ограниченные 2–3 setup-сценария, B8 статистическая проверка с out-of-sample и учётом издержек, B9 объяснимые решения/риск-контекст.
- Подчёркнуто: исторические/synthetic тесты не доказывают edge или live-connectivity; никакой автоторговли и необоснованного расширения фич.
- Принят архитектурный принцип постепенного разделения data, quality, analytics, journal и UI для возможной будущей миграции без потери проверенной логики.

Детальная спецификация планирования: docs/ROADMAP.md, актуализация от 2026-11-27.


## 2026-11-28 — B4 audit and first finality hardening

- Audited actual `main` HTML blob `6b5521195454bc3d3be3e18cc7f4fb10682ee48b`, 511,597 bytes / 9,514 lines.
- Confirmed current main already integrates Bybit ticker+kline WebSocket callbacks into live price and forming-candle UI, alongside REST bootstrap, 30-second polling, reconciliation and reconnect/recovery. Historical LOG-ONLY / unmerged statements in older handover sections are stale and must not be used as current state.
- Found a closed-candle immutability defect: between WS `confirm:true` and REST reconciliation, ticker and same-timestamp kline updates could still mutate the confirmed candle; chart styling also continued to call it forming.
- Opened draft PR #24, branch `feature/b4-live-data-hardening-2026-11-28`.
- Patched confirmed-candle immutability in ticker and kline upsert paths, exact duplicate handling, closed candle/volume styling, and extended Stage A B1-D regression coverage.
- B4 remains in progress pending exact-head deterministic/browser CI, further source audit, independent review and live iPhone/Safari acceptance. GitHub runner HTTP 403 does not count as a live-provider test.

- Второй найденный race: 30s REST refresh заменял chart candles и повторно применял только ticker price, теряя более свежие WS kline high/low/volume. Добавлен cache последней валидной kline с provider/receive timestamps и connGen; replay выполняется только при подтверждённой подписке и provider event time новее REST snapshot. Добавлен regression для replay и запрета старого WS поверх нового REST.

- Добавлена provider-time ordering защита между независимыми WS ticker и kline topics. Older ticker не заменяет более новую kline; older kline после более нового ticker обновляет cumulative OHLCV, затем сохраняет более новый ticker close. Regression добавлен в Stage A B1-D suite.

- Event ordering: отброшен out-of-order same-candle kline event по provider event time в рамках того же connection generation. Если kline приходит после более свежего ticker, OHLCV кумулятивно обновляется, затем более свежий ticker close применяется поверх. Если ticker приходит после более свежей kline, старый ticker отбрасывается.
- PR head 42f0511679167714e2a35c873ae0fc970502923c: B1 workflow 46102775403 SUCCESS, B2 workflow 46102775296 SUCCESS, browser pageErrors отсутствуют. Live Bybit check skipped due HTTP 403 on GitHub runner. PR #24 remains unmerged pending remaining audit and iPhone/Safari acceptance.


## Exact-head verification checkpoint — 2026-11-28

- Current tested application source blob: `c9711ffdd65c9667bfa7447b92ec05d73e60135f` in commit `01068b47736e9e1d9a206ae919accd8a6cea7255` (PR #24).
- B1 browser/live-data workflow run `46103008965`: SUCCESS. Stage A 50/50, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; browser page errors 0.
- B2 application integration workflow run `46103008967`: SUCCESS. B2-A through B2-G and browser/mobile integration all completed successfully.
- Live Bybit REST verification was `SKIPPED_PROVIDER_BLOCKED`: GitHub Actions runner received HTTP 403 from both `api.bybit.com` and `api.bytick.com`. This is not a live Bybit pass and does not prove that the user's iPhone is blocked.
- Current remaining acceptance: real Bybit WebSocket + REST behavior on iPhone/Safari, including live lastPrice, forming-candle OHLCV, closed-candle immutability, REST reconciliation, disconnect/reconnect, stale fallback, BTC/ETH and 1H/4H/1D switching, background/foreground recovery.
- PR #24 remains open and unmerged. Do not merge before owner iPhone/Safari acceptance and exact-source review.


- B4 lifecycle coverage: added Stage A test `16d` for actual `pagehide`/`pageshow` listeners. It verifies old-socket invalidation, clean close state, fresh connection/recovery generations, and that new topics are not marked confirmed until ACK. Code commit: `1783a8e0b8294973366a61d32e75bb40458e338a`. CI for this exact code commit is pending; no real iPhone/Safari acceptance is claimed.

- B4 fail-closed metadata fix: kline messages without a valid provider `msg.ts` are now rejected before entering the chart bridge, because they cannot be ordered against REST or ticker events. Added Stage A regression for missing `msg.ts`. Code commit: `730917fb52a33064b204f425dfd57bd9ab2f0490`. Exact-head CI pending; real Bybit/iPhone acceptance remains outstanding.

- B4 ticker metadata guard: ticker `msg.ts` is now required and validated before any ticker-state mutation or live-price callback. Added Stage A regression proving missing provider time is rejected without changing readiness/state. Code commit: `c5be074817dcee28cb7a7df3e095939150579de7`. Exact-head CI pending.

- Updated valid ticker integration fixtures to include provider `ts` after introducing the fail-closed ticker timestamp contract; the dedicated missing-timestamp regression remains intentionally timestamp-free. Source commit `109048c38bcaaabf18663e3897e87ecfdbe313d4`; exact-head CI pending.

- B4 stale-stream coverage: added deterministic regression for stale ticker/kline rejection and REST price fallback with an explicit WS-stale label. Source commit: `4f5e369b52b4262dbad88d9ba54a3fc6d7378301`. Exact-head B1/B2 CI pending.

- B4 subscription transition coverage: added deterministic integration regression for in-flight ticker/kline messages arriving from the previous timeframe or symbol after same-socket subscription changes. Old topics must be dropped; new ETHUSDT/60 topics must work after ACK. Source commit: `67dfd2f36d46c58e66b5fcb2f233cca61626da69`. Exact-head CI pending.

- B4 recovery-cycle isolation: live ticker/kline events and caches now carry both connection and recovery generations. Freshness, bridge acceptance and same-candle/cross-topic ordering reject caches from a prior recovery cycle, including normal automatic reconnects that retain `connGen`. Added deterministic regression for this case. Code commits: `6e06eb472d9fb750fc9c8a9bacc2575b7768a5bb`, `d916e9a05b38ccb12758225e28f0a03fb82da3fe`. Exact-head CI pending.

- Recovery-generation test fixture corrected to establish a valid ticker snapshot/readiness before testing prior-cycle cache invalidation. Source commit `40a36c90233c5bcd5186f1d0322620f99bd78939`; exact-head CI pending.

- Recovery regression setup now explicitly initializes its ticker entry through `_getTickerEntry` before setting snapshot readiness. Source commit `a822133fc1b58356d39c2814a462314aa70fcb17`; exact-head CI pending.

- Added `recoveryGen` to invalid-kline callbacks as well as valid events, preserving the generation guard while allowing invalid events to trigger REST reconciliation. Source commit `ff3fa83f59883fbe8f32864369dec7e5b697bc95`; exact-head CI pending.

- Updated B1 Playwright live-UI synthetic ticker/kline events to include both current `connGen` and `recoveryGen`, matching the production event contract. The prior browser test failure was a fixture mismatch, not a runtime regression. Test commit `d5979626c38b51cd20decd5ab58cb92b510462c5`; exact-head CI pending.

## B4 exact-head verification checkpoint — 2026-11-28

- PR #24 head: `94513b348a36ed3a91385d56ef52f4df4569326d`.
- Application HTML blob: `fffaa8c6c7448350c6db81bbdf6bee4d3a34504d`.
- B1 browser/live-data CI run `46105030207`: SUCCESS. Stage A 58/58, B1 contract 32/32, B1 quality 72/72, B1 MTF 20/20; browser page errors 0.
- B2 application integration CI run `46105030212`: SUCCESS. B2-A through B2-G and browser/mobile integration passed.
- Live Bybit probe: `SKIPPED_PROVIDER_BLOCKED`; GitHub Actions received HTTP 403 from `api.bybit.com` and `api.bytick.com`. Do not treat this as live-provider verification.
- PR #24 remains open and unmerged. Remaining acceptance: real Bybit REST/WS behavior on iPhone/Safari, including timestamp payloads, forming candle, confirmed candle finality, REST/WS reconciliation, reconnect and prior-recovery cache invalidation, stale REST fallback, BTC/ETH plus 1H/4H/1D switching, and background/foreground recovery. Independent review of exact source also remains required.

- B4 second-pass audit found that invalid kline events did not invalidate the previous WS candle cache. Fixed in fb3152f1a1d778f6f95f246fd1c77a0ef90fbf60; added Stage A regression. Exact-head B1/B2 workflows passed (runs 46109011261 and 46109011273). Live Bybit probe remains provider-blocked by Actions HTTP 403; iPhone/Safari acceptance is pending.


- Extended B4 cache invalidation from malformed kline events to structural continuity failures (gap/conflict/closed candle/unconfirmed predecessor/no base/invalid). Older out-of-order events preserve the latest accepted cache. Source commit 86bf04418a9f270755a86c6e400565f0b6398978; B1 59/59 and B2 integration passed on exact head.

## B5 Market Journal — 2026-11-28

- Added B5 spec and local-first journal UI on branch `feature/b5-market-journal-2026-11-28`.
- Observation capture preserves LONG/SHORT/WAIT, data-quality reasons, B2 snapshot and up to 160 candles with explicit closed/forming status; future candles are excluded.
- Added append-only follow-up records and separate manually entered completed actual trades with entry/exit timestamps, prices, quantity, fees, funding and optional net PnL.
- Added localStorage persistence, schema validation, JSON export/import, merge-by-ID, idempotent duplicates, collision rejection, corrupt-storage read-only handling and write-failure preservation.
- Dedicated B5 browser contract run `46106254098` SUCCESS; B1 `46106254092` SUCCESS; B2 `46106254088` SUCCESS on code head `6eca8e06e1c0d9f0e8b1059113998a9b4d8092da`. Latest head adds explicit corrupt-storage recovery coverage and must retain green exact-head CI. iPhone Safari acceptance remains pending.

### B5 exact-head verification — 2026-11-28

- B5 PR #25 head `8f77ff6427e5c5d8021286d971c6a82bfc7f41b5` is stacked on B4 PR #24 candidate branch.
- B5 browser contract run `46106500180` SUCCESS: immutable observation snapshot, LONG/WAIT/quality-blocked WAIT, no future candle inclusion, follow-up and completed trade linkage, PnL arithmetic, import validation/collision/idempotency, storage write failure, JSON export/file import and corrupt-storage recovery all passed; pageErrors 0.
- B1 run `46106500094` SUCCESS: Stage A 58/58, contract 32/32, quality 72/72, MTF 20/20; GitHub runner Bybit probe blocked by HTTP 403 on both public REST hosts.
- B2 run `46106500087` SUCCESS: B2-A…B2-G and browser/mobile integration passed.
- Remaining: iPhone Safari acceptance and independent review. B5 is still draft; open-position tracking deferred.

## B6 Analytics Core Audit — 2026-11-28

- Added exact source/inline parity test for B2-A..G; all seven production HTML modules match their tested `src/analysis` implementations.
- Pinned B2 historical archive to immutable source commit `9ca04178df06ce649f00779a49e11094fe5b1c70` and made synthetic B1/MTF assumptions explicit in replay output.
- Added 160/400/800/1600 candle lookback sensitivity. At the archive final cutoff, all 24 symbol/timeframe/lookback combinations matched the full-history B2-C state. Longer windows accumulate substantially more zones, so keep production 160-bar limit until zone freshness/relevance exists.
- Audit report: `docs/audits/B6_ANALYTICS_CORE_AUDIT_2026-11-28.md`.
- B2 app/parity run `46107248773` SUCCESS; historical replay run `46107248819` SUCCESS. Historical archive ends 2025-12-05 and does not prove current live-market accuracy or trading edge.

## B7 Explainable Setup Engine — 2026-11-28

- Implemented `src/analysis/b7-explainable-setup-engine.js` and synchronized the exact implementation into `CryptoAnalyst_StageA_S6_updated.html`.
- Added three deterministic setup families: breakout + retest; false breakout + reclaim (direction opposite the failed breakout); trend continuation after correction (structure + protected level + zone interaction + closed-candle rejection).
- Added strict B1/B2 version and snapshot binding, closed-candle/finality checks, B2-C event-to-B2-E lifecycle provenance checks, causal confirmation timestamps, deterministic IDs, duplicate suppression, immutable evidence output, and explicit unavailable candle/volume features.
- Added separate B7 panel. B7 does not modify BasicAnalyticsEngine LONG/SHORT/WAIT, does not use B2-F as a hard gate, and does not produce probabilities, leverage, entry/SL/TP or orders.
- Added 22 deterministic B7 tests and expanded source/inline parity. Browser integration checks B7 admission/panel and mobile layout. CI run `46115303655` SUCCESS: B2-A..G + B7 parity, 22 B7 tests, B2 regression suite, pinned historical replay, browser/mobile integration, pageErrors 0. Synthetic browser fixture returned B7 VALID / 0 candidates, which is an expected neutral result, not a setup-generation positive test.
- Historical replay passed on pinned archive commit `9ca04178df06ce649f00779a49e11094fe5b1c70`: 30 production-equivalent 160-bar windows and 18 cutoff replays across BTC/ETH 1H/4H/1D; all candidates and confirmations were causal at cutoff and repeated prefix outputs deterministic. Remaining: independent review and iPhone Safari owner acceptance. B7 is not a validated trading strategy.


## B7 pinned historical replay — 2026-11-28

- Added B7 to the pinned B2 historical replay workflow. Each of six BTC/ETH timeframe series was checked across five 160-candle rolling windows and three historical prefix cutoffs.
- CI `46115303655` SUCCESS. 30 rolling windows produced 40 research candidates (36 confirmed, 4 pending): 20 breakout+retest and 20 false-breakout+reclaim. No trend-continuation candidate occurred in this sample; this is not evidence that the scenario is profitable or invalid.
- All 18 prefix runs passed deterministic repeatability and candidate/confirmation cutoff checks. B2 prefix invariance, B2 regression suite, 22 B7 unit tests, source/inline parity, browser/mobile integration all passed.
- Detailed report: `docs/audits/B7_HISTORICAL_REPLAY_2026-11-28.md`. Historical wrapper/finality limitations remain; no fees, slippage, trade outcomes or expectancy are measured.


## Owner acceptance and UI scope decision — 2026-11-28

The owner tested the B7 application branch on the target device and confirmed that the application works and the new B7 panel provides detailed explanations. This is functional owner acceptance of the current B7 presentation, not a final UX/UI sign-off.

Usability, wording refinement, menu structure, navigation model and visual redesign are explicitly deferred. They will be handled together in a dedicated UX/UI design stage, when the menu and overall interaction model can be redesigned coherently. Do not spend current analytics-engineering time polishing or restructuring the existing menu/panel UI, and do not treat the current layout as the final product design.

Current development priority remains analytical functionality, correctness, validation and evidence quality. Keep the interface changes minimal where needed to expose and test analytical capabilities. Revisit UX/UI as a consolidated later stage.


## B8 opening — schema audit and first evaluator implementation — 2026-11-28

Branch: `feature/b8-statistical-validation-2026-11-28` (draft; based on B7 head `46820a743fc1c08eb34b6c1851315d8b57ef8e1d`).

- Audited B5 journal specification and actual capture implementation. Confirmed B5 stores the B7 result at `analysisSnapshot.b2.setups`, and the B7 candidate list at `analysisSnapshot.b2.setups.setup_candidates`.
- Confirmed B5 candle window uses `ts`, `closeTs`, OHLCV, and explicit `finality`; B8 must exclude `forming` candles.
- Added B8 methodology specification and opening schema audit.
- Added pure causal outcome evaluator: post-availability closed-candle entry proxy, directional forward return, MFE/MAE, optional invalidation/target barriers, conservative stop-first same-bar ambiguity and adverse gap-stop proxy.
- Added descriptive statistics with Wilson proportion intervals explicitly labelled as naive-independence intervals.
- Added deterministic tests and a dedicated GitHub Actions workflow.
- No production HTML, B1/B2/B7 engine, live decision path or UI was changed.

Current limitations: historical candidate census/deduplication and chronological out-of-sample report are not implemented yet; prospective B5 validation requires explicit JSON export; funding is not applied; current historical archive ends 2025-12-05. This work does not establish profitability.


### B8-B deterministic evaluator and journal adapter checkpoint — 2026-11-28

- PR #28 opened as draft, stacked on B7 branch.
- CI run `46116869096`: evaluator/statistics syntax and deterministic tests SUCCESS.
- CI run `46116871532`: evaluator + B5 journal adapter syntax and deterministic tests SUCCESS.
- Corrected test fixtures after CI exposed two mistakes: the forward-return fixture expected the wrong candle close, and barrier fixtures initially placed touches inside the entry candle. The evaluator's causal entry rule was retained; test data was moved to candles after entry.
- Cost arithmetic now charges entry costs on entry notional and exit costs on exit notional.
- B5 importer validates journal envelope/reference structure, preserves WAIT and no-setup coverage, filters candidates against both capturedAt and B7 analysis cutoff, excludes forming candles, keeps actual trades separate, and deep-clones/freezes its normalized output.
- Historical candidate census, deduplication, chronological OOS, cluster-aware uncertainty and prospective journal outcome study are still NOT IMPLEMENTED.


### B8-C first historical outcome exploration — 2026-11-28

- Added stable `setup_id` to compact B7 historical replay output.
- Added deterministic candidate deduplication by symbol/timeframe/setup ID and explicit pending-to-confirmed lifecycle reconciliation.
- Added chronological 60/20/20 TRAIN/VALIDATION/TEST assignment per historical series.
- Added `tools/b8_historical_validation.cjs` and artifact generation in the B8 workflow.
- Exact CI run `46117156657` on code head `cf16dd38e9b8cc7fb7f923d7999add2c4a46b0e5`: SUCCESS. B7 pinned replay, B8 deterministic tests, historical outcome generation and artifact upload all passed.
- Result: 40 unique sampled candidates, 36 confirmed, 4 pending. All 36 confirmed candidates received a causal entry proxy. Split counts: TRAIN 22, VALIDATION 8, TEST 6.
- The TEST cohort is too small to support inference. Its descriptive returns are negative, but no conclusion about setup quality is justified. No fees/funding/slippage are observed or applied. The five-window candidate population is not exhaustive.
- Detailed audit: `docs/audits/B8_HISTORICAL_OUTCOME_EXPLORATION_2026-11-28.md`.

B8-C exploratory pipeline passed; B8-C statistical validation is still incomplete. B8-D prospective journal outcomes and B8-E independent audit remain open.


## B9 Automatic Market Journal Capture — 2026-11-28

- Opened isolated candidate branch `feature/b9-automatic-market-journal-2026-11-28` on top of B8. No merge to main.
- Added deterministic observation capture keys and duplicate suppression shared by automatic and manual capture.
- Added automatic capture after a current, non-superseded REST analysis cycle completes and renders successfully. Stale-cache/error/aborted paths are excluded.
- Captures LONG/SHORT/WAIT and retains B1 quality state plus B2/B7 result, including zero-candidate/no-setup outcomes. Invalid quality is retained as WAIT with reasons.
- Preserved local-only storage, manual trade/follow-up workflows, and JSON envelope version. Background operation while the page is closed remains explicitly deferred.
- Extended the Playwright journal contract to test AUTO capture, repeated-snapshot idempotency, WAIT/no-setup, and invalid-quality capture. CI status is pending at this documentation checkpoint; do not claim tests passed until exact-head runs are read.
- iPhone Safari acceptance remains required before merge.
- Specification: `docs/specs/B9_AUTOMATIC_MARKET_JOURNAL_SPEC_2026-11-28.md`.


### B9 exact-head verification checkpoint — 2026-11-28

Candidate head: `42d4e6b64cf1622d1937d03af67113dead19b34d`.

- B5 Market Journal browser contract run `46122848453`: SUCCESS. AUTO capture, duplicate suppression, WAIT capture, invalid-quality WAIT capture, existing manual/follow-up/trade workflows, JSON export/import, storage corruption recovery and zero page errors passed.
- B2 application integration run `46122848390`: SUCCESS. B2-A..G regression and browser/mobile integration passed; B7 panel was VALID with zero candidates in the deterministic fixture, which is a valid no-setup result.
- B7 setup engine run `46122848466`: SUCCESS. B1/B2/B7 source parity, deterministic B7 tests, B2 regression and pinned historical replay passed.
- B1 browser/live-data run `46122848461`: SUCCESS. Browser/self-test and data-quality checks passed with zero page errors. Live Bybit probe was explicitly skipped because GitHub Actions received HTTP 403 from both public REST hosts; this is not a live-provider success claim.
- B8 statistical workflow run `46122848380`: still in progress at this checkpoint; syntax and deterministic evaluator tests passed, pinned replay generation remained active.
- No merge performed. Owner iPhone Safari acceptance remains mandatory.


## B10 Supabase Cloud Journal Sync — 2026-11-28

- Opened dependent branch `feature/b10-supabase-journal-sync-2026-11-28` from the current B9 candidate head; no changes to `main`.
- Audited the live Supabase project: project is ACTIVE_HEALTHY; the three journal tables exist with RLS enabled; authenticated-only grants and owner-scoped policies are present; record tables are empty; Security Advisor returned no lints.
- Confirmed a modern Supabase publishable key exists. No secret/service-role key is needed or permitted in the browser app.
- Defined B10 architecture in `docs/specs/B10_SUPABASE_CLOUD_JOURNAL_SYNC_SPEC_2026-11-28.md`.
- Authentication is a separate app-level Supabase Auth session. The owner's preferred GitHub OAuth sign-in requires a configured GitHub OAuth App in Supabase Auth Providers; the repository's GitHub App connection is not proof this is configured.
- Critical storage constraint: B9's localStorage envelope is capped at 3.8 MB and the owner already encountered iPhone quota errors. Full cloud history must not be blindly loaded into localStorage. B10 requires an offline outbox, bounded cache and full-cloud export before any local cleanup.
- Owner must export the current iPhone JSON journal before first migration. Existing browser-local records are not visible to GitHub CI or the Supabase connector.
- B10 implementation and live sync have NOT started. No rows were written to Supabase. B9 remains unmerged and still requires owner iPhone Safari acceptance.


## B10-A — GitHub OAuth client bootstrap (2026-11-28)

**Status:** implementation committed to the B10 candidate branch; static checks passed; live OAuth not yet accepted.

- Branch: `feature/b10-supabase-journal-sync-2026-11-28`.
- Commit: `683529dc10a2495bf2b310d2fe464f3cc7e3a4bd`.
- Updated file: `CryptoAnalyst_StageA_S6_updated.html`.
- Added a minimal GitHub sign-in/sign-out panel to the B9 journal UI.
- Added pinned Supabase JS UMD CDN dependency `@supabase/supabase-js@2.119.2`.
- Initialized Supabase Auth with PKCE, persisted session, auto refresh and URL callback detection.
- Embedded only the modern publishable key. No service-role/secret key is present.
- OAuth redirect target is the exact current HTTPS app URL; non-HTTPS origins cannot initiate sign-in.
- Auth state is displayed separately from the journal status. The UI explicitly says cloud journal sync is not connected yet.
- No database writes, device registration, journal push/pull, localStorage migration or local journal cleanup were added.

**Verification:** GitHub read-back returned blob `296e21794fbf0697bf0f06ec944bb59f583a1d0e`; all 3 inline script blocks passed V8 syntax parsing; auth UI/CDN/OAuth call presence confirmed; no service-role/secret key markers or journal table write calls found. No Actions run was returned. Browser/iPhone OAuth, callback restoration and actual provider credentials remain unverified.

**Deployment distinction:** GitHub Pages currently serves the `main` file, which was independently checked and contains neither the B9 journal nor Supabase Auth. B9 PR #29 and B10 PR #30 remain draft; no merge or production deployment was performed.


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


## 2026-11-29 — Shadow Decision Layer (candidate)

**Цель:** проверить совместную интерпретацию B7 setup-кандидатов с режимом рынка и импульсным контекстом, не изменяя действующее решение LONG/SHORT/WAIT.

**Изменения:** добавлен `src/analysis/shadow-decision-engine.js`, встроена копия движка в HTML, добавлена строка состояния в панель расширенной аналитики. Результат включён в объект B2 и тем самым доступен для последующего сохранения в наблюдении журнала.

**Правила:** строгая привязка B7, Regime и Impulse к одному snapshot ID, symbol, timeframe и analysis cutoff; несовпадение блокирует расчёт. Выходные состояния: ALIGNED, WATCH, CONFLICT, UNCONFIRMED, PENDING. Это исследовательская оценка, не торговый сигнал.

**Проверки:** добавлены unit-тесты и шаг CI. Результат CI и браузерная проверка владельцем должны быть внесены после выполнения. PR остаётся draft, не merged и не deployed.


**Результат exact-head CI:** commit `1c65b1834e13e75e8bc9fda8552588a46aa492dc`, run [46223106233](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46223106233) — SUCCESS. Shadow Decision Engine: 7/7 PASS; HTML inline scripts parse и integration assertions PASS; все включённые регрессионные наборы Market Regime, B2-D, B2-E, breakout quality и Market Impulse прошли. Проверка владельцем на реальном браузере/iPhone не выполнялась.


## 2026-11-29 — Shadow Context Enrichment implementation start

- Created isolated branch `feature/shadow-context-enrichment-2026-11-29` from PR #53 exact head `70c5d354dc603b484fe58e6378b696df61ffd354`.
- Implemented Shadow Decision Engine v1.1: opposing-zone proximity, same-direction breakout quality, retest interpretation and reason codes.
- Integrated the engine into the candidate HTML and exposed context availability plus concise scenario explanations in the existing read-only analytical panel.
- Added deterministic coverage for LONG/resistance and SHORT/support conflicts, successful/failed/expired retests, quality classes, analysis-cutoff filtering and missing optional context.
- Initial 0.35/0.75 ATR zone-distance bands are engineering hypotheses only. No historical calibration or predictive-performance claim is made.
- Production decision path remains unchanged. Exact-head CI, static source parity, and browser acceptance remain pending.


## 2026-11-29 — Shadow Context Enrichment correction and coverage

- Corrected state precedence so a directional impulse cannot turn a NEUTRAL regime into WATCH; WATCH requires an aligned regime without impulse confirmation.
- Synchronized the embedded HTML module with the standalone source and verified exact text parity.
- Added tests for exact ATR distance boundaries, neutral regime plus directional impulse, and selecting the newest same-direction breakout event.
- Initial PR #54 CI failed one test before the guard correction. Latest commit is not yet backed by a fresh exact-head CI run; browser acceptance and historical replay remain pending.


## Exact-head regression result — 2026-11-29

- Validation PR #55 was opened from an exact copy of PR #54's corrected head `1fa557d3d403dac0758eda81571a96d4098efdeb` to obtain a fresh pull_request-triggered run after the connector's direct branch updates.
- GitHub Actions run `46224928000`: SUCCESS on that exact candidate head. All 9 workflow steps completed successfully, including HTML integration, B7, Shadow Decision, Market Regime, B2-D support/resistance, B2-D zone context, B2-E retest, B2-E breakout quality and Market Impulse.
- Shadow Decision suite: 19/19 PASS, including neutral-regime guard and ATR boundary tests. No failures in the workflow log.
- PR #54 remains the implementation PR and Draft. PR #55 is validation-only and must not be merged.
- This confirms deterministic regression and source integration only. It does not establish threshold calibration, predictive value, browser acceptance or trading performance.


## 2026-11-29 — Shadow historical replay and threshold sensitivity implementation

- Added optional threshold override to ShadowDecisionEngine; omitted options preserve app baseline 0.35 / 0.75 ATR. Output records exact thresholds and validates ordering.
- Added deterministic tests for override behavior, output immutability and invalid policy rejection.
- Added replay adapter and report tests using pinned `mestoness/btc-eth-candles-history` commit `9ca04178df06ce649f00779a49e11094fe5b1c70`.
- Replay design: BTC/ETH × 1h/4h/1d, 260 closed candles, ~14-day stride, causal same-cutoff B7/regime/zone/breakout/impulse inputs, eight threshold variants, forward close outcomes at 5/10/20 bars in ATR units.
- These are overlapping sampled observations, not independent trades; no PnL, fees or strategy edge is evaluated.
- Historical workflow run and report validation are pending.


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


## Dense recent Shadow Context replay — 2026-11-29

- Added a runtime ingestion path for Binance's official USD-M futures public archive after Bybit REST returned HTTP 403 and Binance REST did not return valid JSON from GitHub Actions.
- Archive ZIPs are SHA-256 verified against their published checksum files before extraction. The replay consumes only complete closed candles; the newest daily archive may lag the wall clock.
- Exact-head dense replay run `46226147237` on `bbc0570d935678f1926c77b67a6bf054d0337f4c`: SUCCESS. Full analytical regression `46226147220`: SUCCESS. Sparse historical replay `46226147253`: SUCCESS.
- Artifact `15296241877` contains the JSON report and exact archive provenance/checksums.
- Dense mode samples every closed candle rather than every ~14 days. It produced 2,840 snapshots and 12,701 candidate appearances across BTC/ETH × 1H/4H/1D.
- The impulse engine returned SUPPORTS for only 110 candidate appearances, CONFLICTS for 112 and NO_CONFIRMATION for 12,479. Because sampling now matches the three-bar impulse window, this is no longer explained by the sparse snapshot cadence.
- Only 25 candidates were finally ALIGNED. The 5/10/20-bar forward close outcomes are mixed and underpowered; they are not trades or PnL. Repeated snapshots overlap and are not independent.
- Keep baseline thresholds unchanged. Next research-only step is a controlled impulse-policy sensitivity grid; do not alter production policy from frequency counts alone.
- No merge, deployment or production decision-path change.


## Dense replay report metadata correction — 2026-11-29

- Review of the first dense artifact found stale report text: the JSON scope incorrectly named Bybit and the limitations retained the sparse 14-day sampling caveat, although the workflow actually ingested Binance USD-M archive candles at every closed-candle stride.
- Corrected the report generator and strengthened report tests to enforce the Binance USD-M source, SHA-256 archive provenance, `every_closed_candle` mode and stride 1 for all six series.
- Corrected exact code/test head: `16e50ec361bc944628ea615a5f0e423bc70ffd59`. Analytical regression `46226420691`, sparse replay `46226420664`, and dense replay `46226420648` all SUCCESS.
- Corrected dense artifact: `15295618221`. The earlier artifact `15296241877` is superseded because its report caveats were stale; its computed summary counts were unchanged.
- Dense sample remains 2,840 snapshots / 12,701 candidate appearances. Final ALIGNED n=25; forward directional close outcomes remain mixed and do not establish predictive edge.
- No production behavior, main branch, merge or deployment changed.


## Dense replay provider provenance correction — 2026-11-29

- The dense replay had reused the historical helper's default synthetic Bybit provider identity even though the candles came from Binance USD-M archives. The replay now explicitly stamps dense snapshots as `binance-um-archive` / `binance`; sparse historical replay retains its Bybit archive identity.
- Report output includes provider_id and venue per series, and acceptance tests enforce the source mapping.
- Exact code/test head `0753a0a3c7b9b7aed207ebd07af8f7941a4263cd`: analytical regression `46226737916`, sparse replay `46226737913`, dense replay `46226737904`, all SUCCESS. Corrected dense artifact `15295683510`.
- No production decision path, main branch, merge or deployment changed.


## Impulse policy sensitivity — final exact-head results (2026-11-29)

- Exact head `de778848b1abb6d7b78416f0204621b58631e979`.
- CI success: `46226520150` analytical regression; `46226520149` impulse sensitivity; `46226520128` historical replay; `46226520147` dense recent replay.
- Artifact `15296455773` records all seven variants and archive provenance.
- Baseline 3-bar output matches the prior dense replay exactly after fixing the B2-E breakout context window to 260 bars across every policy. This parity check caught and corrected an earlier replay methodology mismatch before interpretation.
- Relaxed 3-bar variants materially increased SUPPORTS / ALIGNED counts, but the additional ALIGNED appearances had negative median direction-adjusted close returns across 5/10/20 bars. Relaxed 5-bar variants showed the same general problem.
- Strict 3-bar variant reduced confirmations and had only 54 confirmed SUPPORTS outcomes; sample too small to promote.
- Baseline 5-bar variant modestly changed counts but did not establish a stable advantage.
- Decision: retain the existing baseline impulse policy. Do not promote any variant. A larger independent out-of-sample study would be required before reconsidering.
- This PR is research tooling only; no production code path, HTML, decision signal or UI was changed.


## Entry Readiness Engine v1 — dense research gate (2026-11-29)

- PR #62: https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/pull/62
- Branch: \`feature/entry-readiness-engine-2026-11-29\`; latest PR head \`7f5083a2b546b67708ed87484181b3b4c9955cf3\`. Draft, stacked on PR #60, not merged or deployed.
- Research-only module: \`src/analysis/entry-readiness-engine.js\`. It requires a confirmed B7 setup, ALIGNED Shadow Decision, matching snapshot/cutoff, valid structural invalidation and an opposing B2-D zone. It reports structural risk/room and descriptive ratio only. It never emits an executable entry, SL or TP.
- Tests: Analytical Engine Integration Candidate run \`46228655037\` SUCCESS. Dense recent replay and Entry Readiness report-validation run \`46228655034\` SUCCESS. Artifact \`15296533952\`.
- Dataset: Binance official public USD-M archive with SHA-256 verification; BTC/ETH × 1H/4H/1D; 2,720 causal every-closed-candle snapshots; 12,369 candidate appearances.
- Shadow state counts: UNCONFIRMED 5,196; CONFLICT 4,498; WATCH 2,335; PENDING 315; ALIGNED 25.
- Entry Readiness: 0 MANUAL_REVIEW. Of 25 ALIGNED appearances, 17 remained WAIT because no non-stale opposing B2-D zone existed; 8 were already structurally invalidated. All 25 lacked a non-stale opposing B2-D zone.
- Swing-pivot diagnostic: 19/25 had a confirmed opposing B2-A pivot; 11 had already been touched in the signal candle; 8 were untouched; only 6 had positive structural room and positive distance to invalidation. All six pivot-reference room/risk ratios were below 1:1 (BTC 1H median 0.350, n=3; BTC 4H 0.159, n=2; BTC 1D 0.117, n=1). Two pivot references were touched first within 5 bars; four touched neither boundary within 20 bars.
- Decision: do not promote B2-A pivots as substitute targets. No threshold relaxation, production LONG/SHORT/WAIT change, HTML/UI integration, merge or deployment.
- Next research direction: inspect higher-timeframe opposing zones and other causal structural references before considering any entry-readiness promotion. Do not invent fixed lookback/age thresholds without a controlled replay.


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

## 2026-11-29 — R2 Causal Evidence Pipeline

- Created draft PR #67 on `integration/r2-causal-evidence-pipeline-2026-11-29`, stacked on `feature/entry-readiness-engine-2026-11-29`.
- Added a read-only, versioned evidence aggregator with B1 snapshot/report provenance checks, exact scope binding, finality/cutoff checks, module-state separation, candidate identity checks and direct conflict reporting.
- Embedded the module byte-for-byte in the standalone HTML and connected it to `runB2Analysis()`; advanced analytics UI displays `VALID/PARTIAL`, B1 provenance, unavailable modules and conflicts.
- Browser testing caught a real schema mismatch: provider symbol is compact (`BTCUSDT`) while canonical symbol is slash-form (`BTC/USDT`); provider metadata has host/time source but no market_type field. Adapter and fixtures were aligned to the actual B1 contract.
- Chromium run `46235443240` SUCCESS on `6c524a9430d17ef49c73343f06adb63d2e2cf97c`: 220 closed fixture candles passed real B1 validation, R2 returned VALID/PARTIAL, chart zones rendered at expected coordinates, 390px viewport had no horizontal overflow, no page errors.
- Standalone/embedded source parity was restored at `d4bc525a57e99298f73ff3530f5f4f3cb7bf74d9`. Exact-head R2 tests are pending at log time.
- No production decision conditions, main branch or GitHub Pages deployment changed. Entry Readiness is embedded and invoked separately when B7 and Shadow are VALID. Exact verified code/test head `b45f20fbb4afba437563945dff0373d9376fa3e5`: R2 CI `46235780233`, analytical integration `46235780262` and Chromium browser/mobile `46235776015` all SUCCESS. The browser used 220 synthetic candles through real B1 validation; R2 `VALID / COMPLETE`, Entry Readiness `VALID`, zero candidates/assessments, chart projection and zone draw passed, 390px mobile no overflow, zero page errors. This is not predictive or PnL evidence.


- Follow-up hardening: corrected R2 B1 validation to match the real v1.1.0 canonical contract (compact provider symbol vs slash-form canonical symbol, host provenance, optional null quote volume, candle provider/normalizer/source-reference provenance, positive open timestamps). Replaced the synthetic-shaped test fixture with production-shaped B1 fields.
- Embedded R2 source is synchronized byte-for-byte with the standalone module. The exact-source parity test now checks both R2 and Entry Readiness.
- Embedded the existing Entry Readiness engine and wired it into `runB2Analysis()` only when B7 and Shadow are VALID. The result remains separate, read-only and uncalibrated; `MANUAL_REVIEW` is not a trade command and never changes production LONG/SHORT/WAIT.
- Latest exact-head CI after this change is pending. Earlier browser run `46235443240` passed before Entry Readiness was embedded; it is not evidence for the newest head.


- R2 verification on exact head `b45f20fbb4afba437563945dff0373d9376fa3e5`: Causal Evidence contract + embedded parity + integration SUCCESS (`46235780233`); full analytical regression including Entry Readiness tests SUCCESS (`46235780262`). Browser/mobile Chromium run is pending at log update (`46235780187`). Dense historical replay and Entry Readiness replay are also pending (`46235780213`).
- Browser result on prior code head `fc894fe5f945315aa5274767c763558831169592` passed: B1 VALID, 220 closed candles, causal packet VALID/COMPLETE, Entry Readiness VALID with zero candidates in this synthetic fixture, chart projection/zone rendering correct, 390px mobile viewport no horizontal overflow, zero page errors. This fixture validates wiring, not trading edge or candidate quality.
- Setup identity metric is explicitly scoped WITHIN_SNAPSHOT_ONLY. Cross-snapshot event deduplication remains future work; no global event independence is claimed.
- Main branch, GitHub Pages, and production LONG/SHORT/WAIT conditions remain unchanged. PR #67 remains draft/unmerged/undeployed.


## 2026-11-29 — R2 dense recent replay completed

- Workflow run `46235828529` completed SUCCESS; report artifact `15300465681` contains Shadow Context, Entry Readiness and archive metadata JSON.
- Six Binance USD-M series (BTC/ETH × 1H/4H/1D), SHA-256 verified archives, no missing archives, zero invalid/duplicate/gapped/off-grid rows. Evaluation windows: 1H ~90 days, 4H ~180 days, 1D 365 days; 260-bar warmup; every available closed candle.
- Shadow replay: 7,650 snapshots, 38,371 candidate appearances, only 68 ALIGNED. Their directional close-return medians were −0.26132 / −0.78831 / −0.81799 ATR at 5/10/20 bars; positive rates 38.24% / 35.29% / 44.12%. No directional edge demonstrated.
- Entry Readiness: 7,530 snapshots, 38,039 appearances; 38,027 WAIT, 12 INVALIDATED, 0 MANUAL_REVIEW. All 68 ALIGNED appearances had no usable non-stale opposing zone; 56 WAIT, 12 invalidated.
- This is not a new independent holdout: windows overlap the recent research data already used in PR #60/#62. It is reproducibility/regression validation.
- Historical B1 remains a synthetic VALID wrapper, Binance not live Bybit, 500ms time-derived finality; overlapping appearances are not independent; no PnL/fill/fee/funding/slippage model.
- Full interpretation and caveats: `docs/audits/R2_DENSE_RECENT_REPLAY_2026-11-29.md`. No thresholds promoted; no production/main/Pages changes.
## 2026-11-29 — R2 second-pass hardening

- Added non-empty engine/policy version requirements for every VALID module result.
- Added exact one-to-one Shadow decision and Entry Readiness assessment coverage for setup candidates, with matching identity/direction and Shadow setup status.
- Kept duplicate-specific validation ahead of aggregate coverage checks so duplicate records return the precise binding failure.
- Corrected integration boundary: R2 BLOCKED is diagnostic only and cannot change an otherwise valid core B2 result or suppress chart rendering.
- Corrected blocked-state panel wording: when R2 is blocked, module/conflict state is “not assessed,” not “all valid” or “no conflicts.”
- Added browser coverage for the blocked R2 panel state and parity assertions for the non-gating core B2 contract.
- Exact code checkpoint `2e6a8c3a7dd8bb80be34ba1b7c71ed7f72d7808c`: R2 contract 21/21, parity/integration 5/5, analytical regression 19/19, browser/mobile SUCCESS (220 closed fixture candles, real B1 validator, no overflow/page errors).
- `BasicAnalyticsEngine` object body compared against PR base and matched byte-for-byte.
- Internal audit: `docs/audits/R2_SECOND_PASS_AUDIT_2026-11-29.md`. External independent review is still outstanding. PR #67 remains draft/unmerged/undeployed.


## 2026-11-29 — R2 final exact-code validation

- Validated code/test commit: `c053d6e9b5eec88d1c7d5b6ff6b4f860de44664e`; current branch head subsequently advanced to `2e6a8c3a7dd8bb80be34ba1b7c71ed7f72d7808c` with documentation-only changes.
- R2 workflow `46236757240`: SUCCESS, 21/21 contract tests and 5/5 parity/integration tests.
- Analytical regression `46236757191`: SUCCESS. Chromium/mobile integration `46236757161`: SUCCESS, 220 closed synthetic candles, B1 VALID, R2 VALID/COMPLETE, Entry Readiness VALID, 390px viewport no overflow, zero page errors.
- Dense replay + Entry Readiness replay `46236757168`: SUCCESS; artifact `15299757879`. 7,650 snapshots / 38,371 candidate appearances / 68 ALIGNED; ALIGNED median directional returns -0.26132/-0.78831/-0.81799 ATR at 5/10/20 bars. Entry Readiness: 7,530 snapshots / 38,039 appearances; WAIT 38,027, INVALIDATED 12, MANUAL_REVIEW 0.
- Replay is not independent holdout or PnL: overlapping windows already used by PR #60/#62, synthetic B1 VALID wrapper over Binance archive data, no fills/costs/funding/slippage. No threshold promotion.
- R2 blocked status is diagnostic-only and cannot gate a valid B2 result or chart. No production LONG/SHORT/WAIT changes. PR #67 remains draft/unmerged; main/Pages/deploy untouched.


## 2026-11-29 — TA-0 audit and B2-H design

- Audited the active PR #67 candidate branch, including B2-A…G, B7 setup candidates, local Market Journal and automatic observation capture.
- Reused the prior B6 audit instead of duplicating the B2 module review. B2 remains structure evidence, not a proven trading edge; MTF remains disconnected; zone/retest parameters remain exploratory.
- Identified missing chart-reading capabilities: trendlines/rays/channels, graphical formations, Volume Profile/VWAP and order-flow data.
- Identified a UI causality gap: pivot/event projections preserve availability timestamps, but chart annotations are positioned using source anchors without an explicit visible confirmation point/detail.
- Added TA-0 audit and B2-H design specification. No source logic or LONG/SHORT/WAIT behavior changed in this checkpoint.


## 2026-11-29 — TA-1 causal chart annotations

- Added a causal time-to-chart coordinate helper that maps availability timestamps into the candle interval that contains them.
- Confirmed swing pivots and structure events retain their source anchors while displaying separate P/E confirmation markers and a subtle connector to the availability point.
- Confirmed support/resistance zones now begin at their exact availability position; retest lifecycle marks use their availability position rather than the next candle after it.
- Extended browser integration assertions to check zone start and pivot/event confirmation x-coordinates. CI workflow branch filters now include the TA candidate branches.
- Spec: `docs/specs/TA1_CAUSAL_CHART_ANNOTATIONS_SPEC_2026-11-29.md`. Exact-head CI and owner iPhone Safari verification remain pending.


## 2026-11-29 — TA-1 exact-head verification passed

- Candidate head `6f69600975770c41e83ad07b8271775ddca6567c` passed B2 application integration workflow `46245337721`: source/inline parity, all 182 B2-A…G deterministic tests, and Chromium browser/mobile integration.
- R2 contract workflow `46245337728` and R2 browser/mobile workflow `46245337686` also passed.
- The initial browser failure exposed two genuine verification gaps: the test compared a single zone when multiple zones were drawn, and event-level prices could fall outside the chart scale. The revised test checks each visible zone; visible causal evidence contributes to scale only if it was available by the visible viewport end.
- Owner iPhone Safari visual review remains outstanding. No live-feed or profitability claim is made.


## 2026-11-29 — TA-1 current-head verification complete

- Current PR #83 head `0a22e273281db364bd1a26edce9c41f0256bde1c` is mergeable and all relevant CI passed.
- B2 app integration `46245433566`: SUCCESS (source/inline parity, 182 B2-A…G deterministic tests, Chromium browser/mobile).
- Analytical regression `46245433502`, R2 causal evidence `46245433562`, and R2 browser/mobile `46245433501`: SUCCESS.
- TA-1 remains draft until the owner checks the chart in iPhone Safari. The current code changes only chart presentation; analysis and decision logic remain unchanged.


## 2026-11-29 — TA-1 documentation-head CI

- Documentation-only follow-up after TA-1 code/test checkpoint passed on branch head `1a04d29fa3e08066718b44b6b123b65db159c547`.
- B2 application integration `46245542193`, R2 causal evidence `46245542169`, analytical regression `46245542156`, and R2 browser/mobile `46245542159` all SUCCESS.
- Manual iPhone Safari visual acceptance remains the only outstanding TA-1 check.


## 2026-11-29 — TA-2 workspace navigation implementation

- Implemented four tabs in draft PR #84: Chart, Structure, Scenarios and Journal.
- Moved B1/B2/advanced context into Structure and base decision/B7 candidates into Scenarios. Chart is full-width and default; journal controls remain intact.
- Clean chart now starts with S/R, pivots, events, retests and EMA hidden; volume remains visible. Detailed layer toggles are collapsed by default.
- First browser run on the initial TA-2 head failed because a legacy test asserted that B2 and B7 cards were simultaneously visible. The test was revised to navigate each tab and verify panel placement and chart canvas recovery. The corrected head has passed syntax checks; CI result is pending.
- No analysis logic or journal data schema was changed.


## 2026-11-29 — TA-2 tabbed workspace implementation

- Draft PR #84 created on top of TA-1.
- Added Chart / Structure / Scenarios / Journal navigation. The default chart is full-width; technical analysis panels are separated from the chart view; existing journal is retained.
- Added browser checks for tabs, panel ownership, one-visible-panel behavior and chart resize after tab return.
- First CI surfaced stale mobile layout assumptions, followed by a zone instrumentation issue caused by measuring S/R zones while Clean mode hid them. Updated the instrumentation to temporarily use Structure mode and restore the original mode. Exact-head browser CI is pending.
- No analytical engine or journal behavior changed.

## 2026-11-29 — B2-H causal trendline/ray implementation candidate

- Draft PR #85 created on top of TA-2 PR #84. Added `src/analysis/b2h-trendline-engine.js`, a read-only causal geometry module for rising support and falling resistance rays.
- Admission fails closed on B1/B2-A/B2-B identity or provenance mismatch, future/unavailable pivots, forming/unfinalized candles and candle gaps. Candidate rays start at the later confirmed anchor; inter-anchor close violations are rejected.
- Added independent inter-anchor contact-episode filtering and deterministic candidate ranking/caps. Lifecycle records near-line, wick/contact, close-hold, close-through, reclaim, third-touch and expiry events. These are chart evidence, not trade recommendations.
- Expanded the standalone fixture suite to 33 cases; isolated V8 execution: 33/33 PASS. Exact-head GitHub Actions and current replay rerun remain pending.
- Embedded the source module in the single-file app with exact source/inline parity. Added a trendline layer toggle, causal ray/anchor rendering, lifecycle termination marks and B2-H summary in Structure. B2-H remains read-only and non-gating.
- Added every-closed-candle rolling replay (260-bar window) for BTC/ETH at 1h/4h/1d, plus prefix future-pivot injection and policy, pivot-strength, touch-threshold and line-cap sensitivity. The first full run completed successfully; all 18 prefix comparisons were true, while an aggregate field-name bug incorrectly reported 0 passed. Fixed the counter and added stricter output comparison; awaiting current-head replay.
- Historical source is a third-party Bybit perpetual archive, with synthetic B1 quality admission. Results are descriptive geometry evidence only, not a trading-edge or profitability test.
- PR #85 remains draft and unmerged; Safari visual verification and historical acceptance are still open.


## 2026-11-29 — B2-H causal trendline/ray engine and chart integration

**Исполнитель:** ChatGPT (GitHub branch workflow).  
**PR:** #85, Draft, stacked on TA-2 branch `feature/ta2-tabbed-workspace-2026-11-29`.  
**Источник:** `src/analysis/b2h-trendline-engine.js`; embedded copy in `CryptoAnalyst_StageA_S6_updated.html`.

### Выполнено
- Causal rising-support and falling-resistance rays from admitted B2-A/B2-B evidence.
- Strict B1/B2-A/B2-B identity, pivot provenance, source candle, confirmation and availability checks.
- No forming candles, candle gaps or future pivots.
- Inter-anchor close-violation rejection; independent touch episodes; ATR-normalized slope; deterministic candidate ranking and per-side display cap.
- Lifecycle is evaluated for all accepted candidates before display selection.
- B2-H output is diagnostic only and does not gate B2-C…G, B7 or LONG/SHORT/WAIT.
- Single-file app integration: trendline layer, causal source-segment/ray rendering, break/expiry clipping, Structure summary and source/inline parity test.

### Проверки
- Standalone B2-H fixture suite: 33/33 PASS in isolated V8 harness.
- Exact source/inline parity: PASS.
- Exact-head GitHub Actions browser/mobile and full historical replay: pending at this log update.
- Historical research uses pinned third-party Bybit perpetual OHLCV for BTCUSDT/ETHUSDT, 1H/4H/1D, every closed candle, 260-bar rolling window, future-pivot prefix injection and policy/pivot/touch/cap sensitivity.
- Archive B1 admission is synthetic. Historical metrics are descriptive and cannot establish trading edge or profitability.

### Ограничения
- Manual chart annotation agreement and live Safari visual confirmation remain outstanding.
- Parallel channels, manual drawing tools, geometric formations, expanded candle/volume analysis and hidden-future historical UI are not included in this PR.
- PR #85 remains Draft and unmerged.


## 2026-12-01 — B+ Bybit live-hook ownership extraction

**Branch:** `architecture/modular-core-2026-12-01`  
**Scope:** modular application composition only; frozen Stage B source remains unchanged.

- Added `createBybitLiveHooksController` as a separate application-layer factory. It owns the four Bybit callback bindings and their attach/detach lifecycle.
- Moved `onStatus`, `onRecovered`, `onTicker` and `onKline` registration out of the legacy inline host and into the modular composition root.
- Hook detach restores the previous callback only when the controller still owns the slot; a later owner is not overwritten.
- Added isolated unit tests and expanded application-bootstrap integration tests.
- No WebSocket protocol, candle handling, data-quality rules, B1/B2 logic, scenario logic or journal schema changed.
- Exact-head B+ compatibility/browser, R2 browser/mobile, analytical regression and live OKX scanner CI passed on code head `29bc0c25`.


## 2026-12-01 — B+ chart refresh/reset action extraction

- Moved the Refresh and Reset View DOM bindings into `createChartControlsController`.
- Refresh continues to call `loadAndAnalyze(false)`; Reset View continues to call `chart.resetView()`.
- Both bindings now share the chart controller's attach/detach lifecycle, with isolated unit tests and bootstrap callback verification.
- Removed the corresponding direct event listeners from the modular host transform.
- No chart drawing, market-data, B1/B2, scenario or journal behavior was changed.
- Exact-head B+ compatibility/browser, R2 browser/mobile, analytical regression and live OKX scanner CI passed on code head `29bc0c25`.


## 2026-12-01 — B+ application startup composition

- Added `createApplicationStartupController` for auth initialization, journal initialization, initial analysis, periodic polling and provider startup/shutdown.
- Composed the startup controller through `createApplicationBootstrap`, making the market-workspace root responsible for explicit initialize/attach/start sequencing.
- Startup is idempotent; stop is idempotent; failed polling/stream startup attempts trigger cleanup.
- Removed the corresponding direct initialization and startup calls from the modular legacy host transform.
- Added isolated startup tests and expanded bootstrap integration coverage.
- No B1/B2 algorithms, data contracts, WebSocket protocol, candle finality or journal schema changed.
- Exact-head B+ compatibility/browser, R2 browser/mobile, analytical regression and live OKX scanner CI passed on code head `29bc0c25`.


## 2026-12-01 — B+ Stage B MTF action binding

- Moved the Stage B MTF button listener into the application composition root.
- Preserved the original `runStageBMtf(event)` callback and its execution order.
- Added attach/detach and post-detach regression assertions.
- Removed the direct event listener from the modular fragment transform.
- The underlying MTF calculations and B2 logic were not modified.


## 2026-12-01 — B+ Stage B MTF diagnostic execution extraction

- Added `createStageBMtfController` to own the MTF probe's B1-MTF fetch, B2A/B2B/B2C structure analysis and B2F confluence orchestration.
- Preserved existing policy versions, finality safety lag and the `DIAGNOSTIC_ONLY` authority.
- Moved generation-based cancellation, progress/status output and stale-result rejection into the isolated controller.
- The application composition root delegates its existing MTF button action and resets the controller on market changes.
- Added isolated pipeline, error, cancellation and bootstrap regression coverage.
- No trading scenario or decision authority changed.
- Exact-head CI is pending for this checkpoint.


## 2026-12-01 — M2 application composition acceptance

- Accepted the M2 application composition boundary after exact-head B+ compatibility/browser, R2 browser/mobile, analytical regression and live OKX scanner workflows passed on code head `29bc0c25`.
- The browser release invokes 25 runtime factories. The registry contains 93 modules, 26 isolated factories, 45 global-compat modules, 3 build-only entries, 6 assets, 12 CommonJS modules and one quarantined legacy module.
- Live OKX scanner admission completed 169 requests with zero transport/page errors: 25/25 4H, 3/3 1H, 3/4 1D; ZEC 1D was blocked for insufficient listing history.
- MTF diagnostic authority remains `DIAGNOSTIC_ONLY`; no B1/B2 formulas, LONG/SHORT/WAIT policy, journal schema or Stage B compatibility baseline changed.
- Hardening commit `f9f49d4` removes implicit global fallbacks from new Bybit/MTF factories. Architecture/unit/build verification passed; its full browser rerun is still pending.
- Next phase: M3 migration of remaining global-compat browser modules and ordered legacy fragments.


## 2026-12-01 — M3 future workspace controller extraction

- Added `ui.future-workspace-controller` as an isolated CommonJS factory used by the modular visual browser release.
- Injected `window`, `document`, `journalState`, `Event`, `MutationObserver`, `Date` and `requestAnimationFrame`; no hidden `globalThis` dependencies.
- Preserved the original `future-workspace.js` for the frozen compatibility path.
- Added Git blob fingerprint and extracted-body parity checks so the modular controller cannot silently drift from the compatibility source.
- Kept the scanner-core candidate's dynamic OKX catalogue workspace override intact.
- Registry: 94 modules, 27 isolated factories; base modular core 25 runtime factories; visual browser release 26.
- B+ compatibility/browser suite passed on `8fbff3e` with all 22 functional browser steps. R2 mobile integration and live OKX scanner admission were still in progress at the time of this entry.

## 2026-12-01 — M3 scanner UI lifecycle controller

- Added isolated `ui.scanner-controller` and moved the scanner UI into a dependency-injected factory.
- Kept `scanner-ui.js` and `scanner-ui-bootstrap.js` unchanged as build-only parity sources; the scanner-core builder checks both Git blob fingerprints and exact extracted-body parity.
- Added explicit injection for DOM, window, AbortController, MutationObserver, CustomEvent, Date and interval functions.
- Added idempotent mount/unmount; unmount cancels the active scan, aborts pending requests, disconnects observers, clears the 15-second refresh interval, removes event listeners and restores the host's original child nodes.
- Added isolated dependency/fail-closed tests and a real-browser lifecycle regression that verifies all tracked resources return to zero after unmount.
- No scanner scheduling, OKX pacing, B1/B2/Squeeze logic, market universe, B7 interpretation, chart decisions, journal schema or Stage B compatibility baseline changed.
- Scanner-core candidate runtime composition increases from 26 to 27 factories. Exact-head CI is pending.
