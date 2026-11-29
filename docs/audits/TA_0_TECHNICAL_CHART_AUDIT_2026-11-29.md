# TA-0 — аудит технического чтения графика

**Дата:** 2026-11-29  
**Статус:** аудит завершён; карта пробелов и следующий этап зафиксированы.  
**Проверяемая рабочая база:** PR #67, ветка `integration/r2-causal-evidence-pipeline-2026-11-29`.  
**Проверенный HTML blob:** `86fca755d46137dfe5c7f4e3636cb0bbf2b4ed9d` (`CryptoAnalyst_StageA_S6_updated.html`, 767,124 символа / 13,887 строк на момент проверки).  
**Важно:** это аудит активной кандидатной ветки, а не утверждение, что все её изменения уже находятся в `main`. PR #67 и его зависимости остаются незавершёнными.

## 1. Краткий вывод

Повторно создавать B2 с нуля не нужно. В рабочей ветке уже присутствуют:

- B2-A…B2-G: причинные swing points, последовательность HH/HL/LH/LL, BOS/CHoCH/sweep, зоны S/R, breakout/retest lifecycle, изолированный MTF engine и chart projection;
- B7: объяснимые setup-кандидаты;
- B5/B9: локальный Market Journal с наблюдениями, follow-up событиями, ручным учётом фактических сделок и автоматической записью успешных циклов анализа;
- R2: read-only пакет доказательств, который не должен подменять или блокировать корректный основной анализ.

Однако приложение пока не умеет полноценно читать график в том смысле, который определён новой целью. Ключевые отсутствующие области — автоматические трендовые линии/лучи/каналы, графические формации и полноценные объёмные инструменты. Также есть проблема представления времени подтверждения некоторых уже существующих объектов.

**Решение TA-0:** сохранить существующие B1/B2/B5/B7 и исследовательские результаты. Следующий этап — не переписывание структуры, а устранение разрыва между причинными данными и их отображением, затем добавление отсутствующей геометрии графика.

## 2. Что уже существует в рабочей ветке

| Область | Фактическое состояние | Оценка |
|---|---|---|
| B1 data contract / quality gate | Канонический снимок, проверка качества, closed-candle admission и provenance | Реализовано; live-приёмка остаётся отдельным вопросом |
| Swing high / swing low | B2-A, правое подтверждение, causal timestamps, plateau/equality policy | Реализовано |
| Swing sequence | B2-B, alternating sequence, HH/HL/LH/LL/EQH/EQL, superseded/ambiguous evidence | Реализовано |
| BOS / CHoCH / sweep | B2-C, события по закрытию свечи и ранее доступным pivot-уровням | Реализовано |
| Support / resistance | B2-D, зоны-кластеры и candidate levels с provenance | Частично: нет полноценной freshness/decay классификации и ranking реакций |
| Breakout / retest | B2-E, lifecycle, pending/success/failure/expiry, role transition после успешного ретеста | Реализовано как исследовательское событие; параметры не откалиброваны для торговли |
| MTF structure | B2-F существует как отдельный движок | Не подключён в основном B2 runner: передаётся `b2f_result: null`; live provider-time spread не откалиброван |
| Chart projection | B2-G проецирует pivots, events, zones, candidate levels, retest lifecycle и MTF context | Реализовано, но часть полей не отображается в графическом слое |
| Chart controls | Clean / Structure / Full и независимые переключатели зон, pivots, events, retests, EMA, volume | Реализовано |
| B7 setup candidates | BREAKOUT_RETEST, FALSE_BREAKOUT_RECLAIM, TREND_CONTINUATION_AFTER_CORRECTION | Реализовано как объяснимые кандидаты, не как доказанные прибыльные стратегии |
| Market Journal | Локальные immutable observations, follow-ups, actual trades, JSON export/import, auto-capture | Реализовано в кандидатной ветке; не считать частью main до интеграции зависимости |
| Historical outcome research | B2 replay и B7 research artefacts существуют; B8 statistical validation вынесен в отдельную ветку/PR | Частично, не единая завершённая историческая лаборатория |

### 2.1. Точные границы B2

Ранее выполненный B6 аудит уже проверил B2-A…B2-G и source/inline parity. В нём зафиксировано 182 детерминированных теста (21 + 21 + 35 + 21 + 24 + 30 + 30), а также исторический replay на BTCUSDT/ETHUSDT, 1H/4H/1D. Это важная основа, но не доказательство торгового преимущества.

Условия и ограничения B2:
- B2-A использует 2/2 pivot strength и exact-price plateau policy; это исследовательская настройка, а не доказанный оптимум.
- B2-C использует ZERO_BUFFER для закрытия за уровнем.
- B2-D использует минимум два независимых касания; ширина зоны в UI задаётся как 0.10% от медианной цены выбранного окна.
- B2-D не классифицирует freshness/decay зон; зоны могут накапливаться при увеличении lookback.
- B2-E использует touch tolerance 0.05% от медианной цены, окно ретеста 20 баров и окно подтверждения 3 бара. Это provisional display policy, не торговая калибровка.
- B2-F не используется в live runner до измерения provider-time spread.
- B2 остаётся evidence/projection layer и не является самостоятельной торговой стратегией.

Полный предыдущий аудит: `docs/audits/B6_ANALYTICS_CORE_AUDIT_2026-11-28.md` на ветке B6/B7 и PR #26.

### 2.2. B7 и журнал

B7 уже распознаёт три семейства сценариев: пробой+ретест, ложный пробой с возвратом и продолжение тренда после коррекции. Его свечные признаки включают wick/body ratio, close location, doji, объёмный lookback и короткий correction lookback. Это не каталог графических фигур и не универсальная стратегия.

В B7 historical sample из 30 rolling windows было 40 кандидатов (36 confirmed, 4 pending); в этой выборке не появился trend-continuation candidate. Это небольшая исследовательская выборка, а не доказательство качества или прибыльности.

Журнал в рабочей ветке сохраняет snapshot анализа B2/B7, запись WAIT и сценариев, follow-up и отдельный ручной учёт фактических сделок. Auto-capture не означает, что исход уже известен. Журнал должен остаться источником наблюдений для дальнейшего исследования, а не быть заменён новым Strategy Engine.

## 3. Что отсутствует или реализовано недостаточно

| Возможность из целевой модели | Состояние | Что требуется |
|---|---|---|
| Автоматические восходящие/нисходящие трендовые линии | Отсутствует | Геометрия по подтверждённым pivot anchors, причинный lifecycle, касания и пробои |
| Лучи / rays | Отсутствует | Продление линии вперёд от подтверждённых anchors без backdating |
| Параллельные каналы | Отсутствует | Правило построения второй границы и проверка касаний |
| Ручное рисование линий пользователем | Не найдено в проверенной ветке | Отдельный UI-инструмент, если будет подтверждена потребность |
| Графические формации | Отсутствует | Double top/bottom, triangles, flags, wedges, head-and-shoulders с геометрическими правилами |
| Полный свечной паттерн-детектор | Отсутствует | B7 использует отдельные candle features, но не предоставляет самостоятельную размеченную библиотеку паттернов |
| Volume Profile / POC / VAH / VAL | Отсутствует | Распределение объёма по ценовым уровням и правила сессии/окна |
| VWAP / Anchored VWAP | Отсутствует | Согласованные источники объёма и точка anchoring |
| Footprint / bid-ask imbalance | Отсутствует | Нужны сделки с aggressor side или полноценный order-flow источник; OHLCV недостаточно |
| Свежесть и затухание S/R | Частично/отсутствует | Измерять возраст, реакции, пробои и lifecycle зоны |
| Визуальная история подтверждения объектов | Частично | На графике различать source/anchor time и время, когда объект стал доступен |
| Полная визуализация candidate levels / ambiguous evidence | Частично | Отдельные состояния и объяснение, почему объект ещё не подтверждён |

## 4. Найденный разрыв: причинные метки и chart rendering

B2-G projection содержит отдельные поля source/anchor time и visible/available time. Для swing markers видимость задаётся временем подтверждения pivot; для structure events — временем доступности после закрытия breaking candle. Это правильно на уровне DTO и engine contract.

Но в текущем renderer рабочей ветки отбор и X-координата swing markers и structure events всё ещё привязаны к `anchor_time_ms`. Само поле `visible_at_ms` не используется при выборе позиции этих двух типов меток. Для зон renderer отдельно использует `visible_from_ms`, а для retest lifecycle — `visible_at_ms`.

Это не доказывает look-ahead внутри B2 engine: engine сохраняет causal timestamps и B2-G tests проверяют availability. Но визуализация не показывает пользователю разницу между:
- где на графике сформировался pivot / произошёл break;
- когда алгоритм получил право считать этот объект подтверждённым.

В результате исторический график может выглядеть так, будто метка была известна раньше фактического подтверждения. В текущем UI у меток нет полноценной карточки/tooltip с source, confirmed и available timestamps, которая сняла бы эту неоднозначность.

**Приоритет исправления:** до расширения графических объектов добавить причинно корректное представление: anchor остаётся на исходной цене/свече, но момент доступности также виден (например, подтверждающая отметка/соединитель и detail panel); исторический replay должен скрывать объект до `available_at <= asOf`. Добавить browser assertions для pivots и events, а не только для S/R zone start.

## 5. Граница между техническим чтением и торговым решением

В рабочей ветке B2 и B7 формируют evidence и setup candidates. R2 собирает read-only evidence packet. PR #67 явно сохраняет текущий `BasicAnalyticsEngine` без изменения: существующие LONG/SHORT/WAIT правила по-прежнему основаны на EMA20/EMA50, наклоне EMA20 и volume ratio. Они не становятся качественной стратегией только потому, что рядом отображаются B2/B7/R2.

Это допустимо на текущем этапе, потому что приоритет сейчас — техническое чтение графика. Не следует подключать новые технические объекты к LONG/SHORT до их определения, исторической проверки и отдельного решения о допуске.

## 6. Исторические доказательства и ограничения

- B2 historical replay использовал архив BTC/ETH 1H/4H/1D, заканчивающийся 2025-12-05. B2-A/B/C проверялись на полных сериях; B2-D/E — на ограниченных sampled windows, а не на полном непрерывном event replay.
- Historical B1 VALID wrapper и нулевой provider-time spread для MTF были синтетическими допущениями; это не live Bybit validation.
- B7 replay проверял обнаружение setup candidates на ограниченных rolling windows. Это не симуляция сделок и не PnL backtest.
- B8 statistical validation находится в отдельной ветке/PR и не является частью проверенной HTML-кандидатной базы PR #67.
- В этих работах нет доказательства положительного net expectancy после fees, slippage и funding.

Отрицательные результаты directional research не обесценивают журнал или B2. Они показывают, что технические признаки и setup candidates пока нельзя считать доказанным edge.

## 7. Рекомендуемая последовательность реализации

### TA-1 — причинное и объяснимое отображение существующей структуры
1. Сохранить anchor/source location pivot и event на графике.
2. Отдельно показать confirmation/availability point и timestamps.
3. Добавить detail panel для pivot, structure event, zone, candidate level и retest lifecycle.
4. Показать HH/HL/LH/LL/EQH/EQL без визуального переноса метки до момента её доступности.
5. Добавить browser tests на причинную видимость pivots/events/candidates/retests при прокрутке и историческом as-of.
6. Не менять B2 math и BasicAnalyticsEngine LONG/SHORT/WAIT.

### TA-2 — B2-H Trendline / Ray / Channel Engine
- Использовать уже подтверждённые B2-A/B2-B pivots, не искать экстремумы заново.
- Строить candidate support/resistance lines из двух causal anchors; line availability не раньше доступности второго anchor.
- Сохранять anchor points, slope, formula, source pivot IDs, policy version и availability.
- Третье касание считать отдельным evidence event, а не гарантией силы линии.
- Отслеживать wick touch, close-through, false break/reclaim и invalidation раздельно.
- Каналы добавлять после воспроизводимого правила для параллельной второй границы.
- Проверять prefix invariance и отсутствие look-ahead.

### TA-3 — формации
Начать с малого набора: double top/bottom, ascending/descending/symmetrical triangle, flag/wedge. Для каждой формации заранее задать измеримую геометрию, confirmation, invalidation и false-positive tests.

### TA-4 — volume / price tools
Сначала реализовать VWAP/Anchored VWAP и Volume Profile только при наличии достаточных OHLCV/trade-volume данных. Footprint/order flow не имитировать из обычных свечей; сначала найти и проверить источник trade-level data.

### TA-5 — historical technical research
Собирать события и контекст из B2-H/B2-I и volume tools, связывать их с journal observations/follow-ups, сравнивать исходы на разных горизонтах и режимах. Сохранять отрицательные результаты, использовать chronological holdout и realistic costs.

## 8. Запреты и критерии приёмки

- Не переписывать B2-A…G и не создавать дублирующий swing/zone engine.
- Не включать B2-F в live decisions без измеренной provider-time spread policy.
- Не подменять causal availability визуальным backdating.
- Не выдавать касание линии/зоны или найденную фигуру за торговый сигнал.
- Не называть параметры оптимальными без независимого исследования.
- Не утверждать, что Footprint/ликвидность восстановлены из OHLCV.
- Не менять legacy LONG/SHORT/WAIT в TA-1/TA-2.
- Каждый этап должен иметь unit tests, prefix-invariance/no-lookahead tests, browser integration, точный source/inline parity и проверку iPhone Safari перед принятием видимых изменений.

**Итог TA-0:** фундамент структуры и журнала уже существует в рабочей кандидатной ветке. Главный недостающий объём — геометрическое чтение графика (трендовые линии/лучи/каналы), формации и объёмные инструменты. Сначала исправляем объяснимость времени подтверждения, затем добавляем новые технические объекты поверх существующих B2 pivots и structure evidence.
