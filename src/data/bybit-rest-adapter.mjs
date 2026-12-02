
    // =========================================================================
    // 1. СЛОЙ ЗАГРУЗКИ И НОРМАЛИЗАЦИИ ДАННЫХ (Bybit V5 Linear Perpetual)
    // =========================================================================
    const B1_FINALITY_SAFETY_LAG_MS = 500;

    const BybitAdapter = {
      source: 'Bybit',
      marketType: 'Linear Perpetual',
      hosts: [
        'https://api.bybit.com',
        'https://api.bytick.com'
      ],

      intervalToMs(interval) {
        if (interval === '15') return 15 * 60 * 1000;
        if (interval === '60') return 60 * 60 * 1000;
        if (interval === '240') return 4 * 60 * 60 * 1000;
        if (interval === 'D') return 24 * 60 * 60 * 1000;
        return null;
      },

      parseProviderTime(value) {
        const parsed = typeof value === 'number' ? value :
          (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN);
        return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
      },

      isAlignedToUtcGrid(openTs, interval) {
        const stepMs = this.intervalToMs(interval);
        if (!Number.isFinite(openTs) || openTs <= 0 || !stepMs) return false;
        if (interval === 'D') {
          const d = new Date(openTs);
          return (
            d.getUTCHours() === 0 &&
            d.getUTCMinutes() === 0 &&
            d.getUTCSeconds() === 0 &&
            d.getUTCMilliseconds() === 0
          );
        }
        return openTs % stepMs === 0;
      },

      async fetchJsonWithTimeout(url, externalSignal, timeoutMs = 9000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(new DOMException('Таймаут запроса', 'TimeoutError')), timeoutMs);

        const onExternalAbort = () => controller.abort(externalSignal.reason || new Error('Запрос отменён'));
        if (externalSignal) {
          if (externalSignal.aborted) {
            clearTimeout(timeoutId);
            throw new DOMException('Aborted', 'AbortError');
          }
          externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }

        try {
          const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const json = await res.json();
          if (json.retCode !== 0 || !json.result) {
            throw new Error(`retCode=${json.retCode}: ${json.retMsg || 'ошибка API'}`);
          }
          return json;
        } finally {
          clearTimeout(timeoutId);
          if (externalSignal) {
            externalSignal.removeEventListener('abort', onExternalAbort);
          }
        }
      },

      async fetchTickerFromHost(baseHost, symbol, externalSignal) {
        const hostLabel = new URL(baseHost).host;
        try {
          const tickerUrl = `${baseHost}/v5/market/tickers?category=linear&symbol=${encodeURIComponent(symbol)}`;
          const tickerJson = await this.fetchJsonWithTimeout(tickerUrl, externalSignal, 9000);
          if (!tickerJson.result || !Array.isArray(tickerJson.result.list) ||
              tickerJson.result.list.length !== 1 || !tickerJson.result.list[0] ||
              tickerJson.result.list[0].symbol !== symbol) {
            return {
              available: false,
              price: null,
              timeMs: null,
              hostUsed: hostLabel,
              error: 'Ответ тикера не содержит ровно один инструмент с запрошенным symbol'
            };
          }
          const tItem = tickerJson.result.list[0];
          const lastPriceRaw = tItem && tItem.lastPrice;
          const parsedLast = typeof lastPriceRaw === 'string' &&
            /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(lastPriceRaw)
            ? Number(lastPriceRaw) : NaN;
          if (!Number.isFinite(parsedLast) || parsedLast <= 0) {
            return {
              available: false,
              price: null,
              timeMs: null,
              hostUsed: hostLabel,
              error: 'Некорректное значение lastPrice'
            };
          }
          const tickerTimeMs = this.parseProviderTime(tickerJson.time);
          return {
            available: true,
            price: parsedLast,
            timeMs: tickerTimeMs,
            hostUsed: hostLabel,
            error: null
          };
        } catch (err) {
          if (externalSignal && externalSignal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          return {
            available: false,
            price: null,
            timeMs: null,
            hostUsed: hostLabel,
            error: err && err.message ? err.message : 'Ошибка загрузки тикера'
          };
        }
      },

      async fetchMarketSnapshot(symbol, interval, externalSignal, limit = 160) {
        const errors = [];

        for (const baseHost of this.hosts) {
          if (externalSignal && externalSignal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }

          const hostLabel = new URL(baseHost).host;
          try {
            const klineUrl = `${baseHost}/v5/market/kline?category=linear&symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;

            const [klineJson, tickerStatus] = await Promise.all([
              this.fetchJsonWithTimeout(klineUrl, externalSignal, 9000),
              this.fetchTickerFromHost(baseHost, symbol, externalSignal)
            ]);

            if (!Array.isArray(klineJson.result.list)) {
              throw new Error('Некорректный формат списка свечей');
            }

            const providerServerTimeMs = this.parseProviderTime(klineJson.time);
            const timeSource = providerServerTimeMs !== null ? 'provider' : 'local_fallback';
            const serverTimeMs = providerServerTimeMs !== null ? providerServerTimeMs : Date.now();
            const clockSkewMs = providerServerTimeMs !== null ? providerServerTimeMs - Date.now() : null;

            return this.normalize(klineJson.result.list, {
              symbol,
              interval,
              hostUsed: hostLabel,
              serverTimeMs,
              providerServerTimeMs,
              timeSource,
              clockSkewMs,
              requestedCount: limit,
              tickerStatus
            });
          } catch (err) {
            if (externalSignal && externalSignal.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            const reason = err && err.message ? err.message : 'Ошибка сети';
            errors.push(`${hostLabel}: ${reason}`);
          }
        }

        throw new Error(`Нет доступа к Bybit API (${errors.join('; ')})`);
      },

      normalize(rawList, meta) {
        const { symbol, interval, hostUsed, serverTimeMs, providerServerTimeMs, timeSource, clockSkewMs, requestedCount, tickerStatus } = meta;
        const stepMs = this.intervalToMs(interval);
        const parsed = [];
        let invalidRows = 0;
        let invalidTimestamps = 0;

        for (let rawIndex = 0; rawIndex < rawList.length; rawIndex++) {
          const row = rawList[rawIndex];
          // Bybit V5 REST klines are arrays of seven fields. Reject malformed
          // entries before indexing so null/object payloads cannot abort the
          // whole normalization pass and erase otherwise usable diagnostics.
          if (!Array.isArray(row) || row.length !== 7) {
            invalidRows++;
            invalidTimestamps++;
            continue;
          }
          if (typeof row[0] !== 'string' || !/^\d+$/.test(row[0])) {
            invalidTimestamps++;
            invalidRows++;
            continue;
          }
          const numericFields = row.slice(1, 7);
          const numericStringPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
          if (numericFields.some(value => typeof value !== 'string' || !numericStringPattern.test(value))) {
            invalidRows++;
            continue;
          }

          const openTs = Number(row[0]);
          const open = Number(row[1]);
          const high = Number(row[2]);
          const low = Number(row[3]);
          const close = Number(row[4]);
          const volume = Number(row[5]);
          const turnover = Number(row[6]);

          if (!Number.isSafeInteger(openTs) || openTs <= 0 || openTs > serverTimeMs + 24 * 60 * 60 * 1000) {
            invalidTimestamps++;
            invalidRows++;
            continue;
          }

          const validOhlcv =
            Number.isFinite(open) && open > 0 &&
            Number.isFinite(high) && high > 0 &&
            Number.isFinite(low) && low > 0 &&
            Number.isFinite(close) && close > 0 &&
            Number.isFinite(volume) && volume >= 0 &&
            Number.isFinite(turnover) && turnover >= 0 &&
            high >= Math.max(open, close, low) &&
            low <= Math.min(open, close, high);

          if (!validOhlcv) {
            invalidRows++;
            continue;
          }

          const closeTs = stepMs ? openTs + stepMs : null;
          parsed.push({ ts: openTs, closeTs, open, high, low, close, volume, turnover, rawIndex });
        }

        // Preserve source-order and duplicate evidence BEFORE sorting.
        // Bybit V5 kline rows are expected newest-first (descending open time).
        let rawOutOfOrderCount = 0;
        for (let i = 1; i < parsed.length; i++) {
          if (parsed[i].ts > parsed[i - 1].ts) rawOutOfOrderCount++;
        }

        parsed.sort((a, b) => a.ts - b.ts || a.rawIndex - b.rawIndex);

        const deduped = [];
        let duplicates = 0;
        let identicalDuplicateCount = 0;
        let conflictingDuplicateCount = 0;
        const conflictingDuplicateTimestamps = [];
        for (let i = 0; i < parsed.length;) {
          let j = i + 1;
          while (j < parsed.length && parsed[j].ts === parsed[i].ts) j++;
          const group = parsed.slice(i, j);
          const extraRows = group.length - 1;
          if (extraRows > 0) {
            duplicates += extraRows;
            const first = group[0];
            const identical = group.every(c =>
              c.open === first.open &&
              c.high === first.high &&
              c.low === first.low &&
              c.close === first.close &&
              c.volume === first.volume &&
              c.turnover === first.turnover &&
              c.closeTs === first.closeTs
            );
            if (identical) {
              identicalDuplicateCount += extraRows;
              deduped.push(first);
            } else {
              conflictingDuplicateCount += extraRows;
              conflictingDuplicateTimestamps.push(first.ts);
              // Do not silently choose one conflicting provider row.
              // The entire timestamp is quarantined from the normalized series.
            }
          } else {
            deduped.push(group[0]);
          }
          i = j;
        }

        let gaps = 0;
        let anomalousIntervals = 0;
        let misalignedTimestamps = 0;

        if (stepMs && deduped.length > 0) {
          for (let i = 0; i < deduped.length; i++) {
            if (!this.isAlignedToUtcGrid(deduped[i].ts, interval)) {
              misalignedTimestamps++;
            }
            if (i > 0) {
              const diff = deduped[i].ts - deduped[i - 1].ts;
              if (diff <= 0) {
                invalidTimestamps++;
              } else if (diff > stepMs) {
                if (diff % stepMs === 0) {
                  gaps += (diff / stepMs) - 1;
                } else {
                  const approxMissing = Math.floor(diff / stepMs) - 1;
                  if (approxMissing > 0) gaps += approxMissing;
                  anomalousIntervals++;
                }
              } else if (diff < stepMs) {
                anomalousIntervals++;
              }
            }
          }
        }

        const finalityBufferMs = B1_FINALITY_SAFETY_LAG_MS;
        const closedCandles = [];
        const openCandles = [];
        const hasAuthoritativeProviderTime = timeSource === 'provider' &&
          Number.isSafeInteger(providerServerTimeMs) && providerServerTimeMs > 0;

        for (const c of deduped) {
          // Local wall-clock fallback may support display freshness, but it must
          // never certify candle finality for the legacy analytics consumer.
          if (hasAuthoritativeProviderTime && stepMs &&
              (c.ts + stepMs + finalityBufferMs) <= providerServerTimeMs) {
            closedCandles.push(c);
          } else {
            openCandles.push(c);
          }
        }

        const formingCandle = openCandles.length ? openCandles[openCandles.length - 1] : null;
        const lastClosedCandle = closedCandles.length ? closedCandles[closedCandles.length - 1] : null;

        const lastClosedPrice = Number.isFinite(lastClosedCandle && lastClosedCandle.close) ? lastClosedCandle.close : null;
        const formingClosePrice = Number.isFinite(formingCandle && formingCandle.close) ? formingCandle.close : null;
        const tickerAvailable = Boolean(tickerStatus && tickerStatus.available && Number.isFinite(tickerStatus.price));
        const tickerLastPrice = tickerAvailable ? tickerStatus.price : null;

        let currentMarketPrice = null;
        let currentPriceSource = 'Нет данных';
        let priceWarning = null;

        if (tickerAvailable) {
          currentMarketPrice = tickerLastPrice;
          currentPriceSource = `Bybit Ticker (${tickerStatus.hostUsed})`;
        } else if (formingClosePrice !== null) {
          currentMarketPrice = formingClosePrice;
          currentPriceSource = 'Резерв: close формирующейся свечи';
          priceWarning = `Ticker недоступен (${tickerStatus && tickerStatus.error ? tickerStatus.error : 'нет данных'}) — используется close формирующейся свечи.`;
        } else if (lastClosedPrice !== null) {
          currentMarketPrice = lastClosedPrice;
          currentPriceSource = 'Резерв: close последней закрытой свечи';
          priceWarning = `Ticker и формирующаяся свеча недоступны (${tickerStatus && tickerStatus.error ? tickerStatus.error : 'нет данных'}) — используется close последней закрытой свечи.`;
        }

        return {
          symbol,
          interval,
          source: this.source,
          marketType: this.marketType,
          hostUsed,
          fetchedAtLocalMs: Date.now(),
          serverTimeMs,
          providerServerTimeMs: Number.isFinite(providerServerTimeMs) ? providerServerTimeMs : null,
          timeSource: timeSource === 'provider' ? 'provider' : 'local_fallback',
          clockSkewMs,
          allCandles: deduped,
          closedCandles,
          formingCandle,
          tickerStatus: tickerStatus || { available: false, price: null, timeMs: null, hostUsed, error: 'Неизвестный статус тикера' },
          prices: {
            lastClosedPrice,
            formingClosePrice,
            tickerLastPrice,
            tickerTimeMs: tickerStatus ? tickerStatus.timeMs : null,
            currentMarketPrice,
            currentPriceSource,
            priceWarning
          },
          quality: {
            totalFetched: rawList.length,
            requestedCount: Number.isSafeInteger(requestedCount) && requestedCount > 0 ? requestedCount : null,
            responseShortfall: Number.isSafeInteger(requestedCount) && requestedCount > rawList.length ? requestedCount - rawList.length : 0,
            closedCount: closedCandles.length,
            hasForming: Boolean(formingCandle),
            invalidRows,
            invalidTimestamps,
            duplicates,
            identicalDuplicateCount,
            conflictingDuplicateCount,
            conflictingDuplicateTimestamps,
            rawOutOfOrderCount,
            rawOrderExpected: 'descending',
            rawOrderDirection: parsed.length < 2 ? 'insufficient_samples' : (rawOutOfOrderCount === 0 ? 'descending' : 'descending_with_violations'),
            gaps,
            anomalousIntervals,
            misalignedTimestamps,
            lastClosedOpenTs: lastClosedCandle ? lastClosedCandle.ts : null,
            lastClosedCloseTs: lastClosedCandle ? lastClosedCandle.closeTs : null,
            formingOpenTs: formingCandle ? formingCandle.ts : null,
            formingCloseTs: formingCandle ? formingCandle.closeTs : null
          }
        };
      }
    };

    // =========================================================================

export { BybitAdapter, B1_FINALITY_SAFETY_LAG_MS };
