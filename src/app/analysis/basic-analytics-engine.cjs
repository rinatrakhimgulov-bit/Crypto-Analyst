'use strict';

// Standalone factory: all nonstandard dependencies are explicit. The compatibility
// builder emits the frozen declaration only, preserving the original browser scope.
function createBasicAnalyticsEngine({B1QualityValidator, B1_QUALITY_POLICY, fmtPrice}) {
  if (!B1QualityValidator || typeof B1QualityValidator.VERSION !== 'string' ||
      !B1_QUALITY_POLICY || typeof B1_QUALITY_POLICY.version !== 'string' ||
      typeof fmtPrice !== 'function') throw new TypeError('Basic analytics dependencies required');
// @ca-compat-body:start
    // 2. БАЗОВОЕ АНАЛИТИЧЕСКОЕ ЯДРО (ЭТАП 1)
    // =========================================================================
    const BasicAnalyticsEngine = {
      volConfirmationThreshold: 1.0,

      calcEMA(values, period) {
        if (!values || values.length < period) return [];
        const k = 2 / (period + 1);
        const out = new Array(values.length).fill(null);
        let sum = 0;
        for (let i = 0; i < period; i++) sum += values[i];
        let ema = sum / period;
        out[period - 1] = ema;
        for (let i = period; i < values.length; i++) {
          ema = values[i] * k + ema * (1 - k);
          out[i] = ema;
        }
        return out;
      },

      calcATR(candles, period = 14) {
        if (!candles || candles.length < period + 1) return [];
        const tr = [null];
        for (let i = 1; i < candles.length; i++) {
          const cur = candles[i];
          const prevClose = candles[i - 1].close;
          const val = Math.max(
            cur.high - cur.low,
            Math.abs(cur.high - prevClose),
            Math.abs(cur.low - prevClose)
          );
          tr.push(val);
        }
        const atr = new Array(candles.length).fill(null);
        let sum = 0;
        for (let i = 1; i <= period; i++) sum += tr[i];
        let curAtr = sum / period;
        atr[period] = curAtr;
        for (let i = period + 1; i < candles.length; i++) {
          curAtr = (curAtr * (period - 1) + tr[i]) / period;
          atr[i] = curAtr;
        }
        return atr;
      },

      findSwings(candles, left = 3, right = 3) {
        const highs = [];
        const lows = [];
        const n = candles.length;
        for (let i = left; i < n - right; i++) {
          let isHigh = true;
          let isLow = true;
          for (let j = i - left; j <= i + right; j++) {
            if (j === i) continue;
            if (candles[j].high >= candles[i].high) isHigh = false;
            if (candles[j].low <= candles[i].low) isLow = false;
          }
          if (isHigh) {
            highs.push({ index: i, ts: candles[i].ts, price: candles[i].high, type: 'SH' });
          }
          if (isLow) {
            lows.push({ index: i, ts: candles[i].ts, price: candles[i].low, type: 'SL' });
          }
        }
        return { highs, lows };
      },

      analyze(dataset) {
        const qualityReport = dataset && dataset.qualityReport;
        const canonicalSnapshot = dataset && dataset.canonicalSnapshot;
        const timeframe = dataset && ({ '5': '5m', '15': '15m', '60': '1h', '240': '4h', D: '1d' })[dataset.interval];
        const canonicalCandles = canonicalSnapshot && canonicalSnapshot.candles_by_timeframe &&
          canonicalSnapshot.candles_by_timeframe[timeframe];
        const analyticsCandles = dataset && dataset.closedCandles;
        const candleSeriesMatches = Boolean(
          Array.isArray(canonicalCandles) && Array.isArray(analyticsCandles) &&
          canonicalCandles.length === analyticsCandles.length &&
          canonicalCandles.every((c, i) => {
            const a = analyticsCandles[i];
            return a && c &&
              a.ts === c.open_time_ms && a.closeTs === c.close_time_ms &&
              a.open === c.open && a.high === c.high && a.low === c.low && a.close === c.close &&
              a.volume === c.volume_base && (a.turnover ?? null) === (c.volume_quote ?? null);
          })
        );
        const canonicalLastClose = canonicalCandles && canonicalCandles.length
          ? canonicalCandles[canonicalCandles.length - 1].close : null;
        const lastClosedPriceMatches = Boolean(
          candleSeriesMatches && dataset.prices &&
          (canonicalCandles.length === 0
            ? dataset.prices.lastClosedPrice == null
            : Number.isFinite(canonicalLastClose) && dataset.prices.lastClosedPrice === canonicalLastClose)
        );
        const analysisInputValid = candleSeriesMatches && lastClosedPriceMatches;
        const snapshotIdentityMatches = Boolean(
          qualityReport && canonicalSnapshot &&
          typeof canonicalSnapshot.snapshot_id === 'string' &&
          qualityReport.snapshot_id === canonicalSnapshot.snapshot_id
        );
        const reportVersionValid = Boolean(
          qualityReport &&
          qualityReport.validator_version === B1QualityValidator.VERSION &&
          qualityReport.policy_version === B1_QUALITY_POLICY.version &&
          snapshotIdentityMatches &&
          analysisInputValid
        );
        if (!reportVersionValid || qualityReport.status !== 'VALID') {
          const prices = dataset && dataset.prices ? dataset.prices : {};
          const status = !qualityReport ? 'UNASSESSED' : !reportVersionValid ? 'INVALID' : (qualityReport.status || 'UNASSESSED');
          const codes = Array.isArray(qualityReport && qualityReport.reasons)
            ? qualityReport.reasons.map(reason => reason && reason.code).filter(Boolean).slice(0, 5)
            : [];
          if (qualityReport && !reportVersionValid) {
            codes.unshift(!snapshotIdentityMatches
              ? 'QUALITY_REPORT_SNAPSHOT_MISMATCH'
              : !analysisInputValid
                ? 'ANALYTICS_CANDLE_DATA_MISMATCH'
                : 'QUALITY_REPORT_VERSION_MISMATCH');
          }
          const detail = codes.length ? ` Причины: ${codes.join(', ')}.` : '';
          return {
            decision: 'WAIT',
            reasons: [`Направленный анализ заблокирован фильтром качества данных: ${status}.${detail}`],
            ema20: [], ema50: [], ema200: [], atr14: [],
            swings: { highs: [], lows: [] },
            levels: { resistance: null, support: null },
            qualityGate: { blocked: true, status, reasonCodes: codes },
            metrics: {
              lastClosedPrice: prices.lastClosedPrice ?? null,
              formingClosePrice: prices.formingClosePrice ?? null,
              tickerLastPrice: prices.tickerLastPrice ?? null,
              currentMarketPrice: prices.currentMarketPrice ?? null,
              currentPriceSource: prices.currentPriceSource ?? 'Нет данных',
              priceWarning: prices.priceWarning ?? null
            }
          };
        }
        const candles = dataset.closedCandles;
        const {
          lastClosedPrice,
          formingClosePrice,
          tickerLastPrice,
          currentMarketPrice,
          currentPriceSource,
          priceWarning
        } = dataset.prices;

        if (!candles || candles.length < 2 || !Number.isFinite(lastClosedPrice)) {
          return {
            decision: 'WAIT',
            reasons: ['Недостаточно закрытых свечей для расчёта базовых индикаторов (нужно минимум 50 свечей для EMA50).'],
            ema20: [],
            ema50: [],
            ema200: [],
            atr14: [],
            swings: { highs: [], lows: [] },
            levels: { resistance: null, support: null },
            qualityGate: { blocked: false, status: 'VALID', validatorVersion: B1QualityValidator.VERSION, policyVersion: B1_QUALITY_POLICY.version, reasonCodes: [] },
            metrics: {
              lastClosedPrice,
              formingClosePrice,
              tickerLastPrice,
              currentMarketPrice,
              currentPriceSource,
              priceWarning
            }
          };
        }

        const closes = candles.map(c => c.close);
        const ema20 = this.calcEMA(closes, 20);
        const ema50 = this.calcEMA(closes, 50);
        const ema200 = this.calcEMA(closes, 200);
        const atr14 = this.calcATR(candles, 14);
        const swings = this.findSwings(candles, 3, 3);

        const lastIdx = candles.length - 1;
        const lastClosed = candles[lastIdx];
        const lastEma20 = ema20[lastIdx];
        const prevEma20 = lastIdx >= 1 ? ema20[lastIdx - 1] : undefined;
        const lastEma50 = ema50[lastIdx];
        const lastEma200 = ema200[lastIdx];
        const lastAtr = atr14[lastIdx];
        const atrPct = Number.isFinite(lastAtr) ? (lastAtr / lastClosedPrice) * 100 : null;

        const prevVolSlice = candles.slice(-21, -1).map(c => c.volume);
        const avgPrevVol20 = prevVolSlice.length > 0
          ? prevVolSlice.reduce((a, b) => a + b, 0) / prevVolSlice.length
          : null;
        const volRatio = (Number.isFinite(avgPrevVol20) && avgPrevVol20 > 0)
          ? lastClosed.volume / avgPrevVol20
          : null;

        const resCandidates = swings.highs.map(h => h.price).filter(p => p > lastClosedPrice).sort((a, b) => a - b);
        const supCandidates = swings.lows.map(l => l.price).filter(p => p < lastClosedPrice).sort((a, b) => b - a);
        const nearestResistance = resCandidates.length ? resCandidates[0] : null;
        const nearestSupport = supCandidates.length ? supCandidates[0] : null;

        let decision = 'WAIT';
        const reasons = [];

        const indicatorsReady =
          Number.isFinite(lastEma20) &&
          Number.isFinite(prevEma20) &&
          Number.isFinite(lastEma50) &&
          Number.isFinite(lastAtr);

        if (!indicatorsReady) {
          decision = 'WAIT';
          const missing = [];
          if (!Number.isFinite(lastEma20) || !Number.isFinite(prevEma20)) {
            missing.push(`EMA(20) (нужно минимум 21 закрытая свеча, сейчас ${candles.length})`);
          }
          if (!Number.isFinite(lastEma50)) {
            missing.push(`EMA(50) (нужно минимум 50 закрытых свечей, сейчас ${candles.length})`);
          }
          if (!Number.isFinite(lastAtr)) {
            missing.push(`ATR(14) (нужно минимум 15 закрытых свечей, сейчас ${candles.length})`);
          }
          reasons.push(`Не рассчитаны обязательные индикаторы: ${missing.join('; ')}.`);
          reasons.push('При неполном наборе индикаторов система принудительно остаётся в режиме WAIT.');
        } else {
          const closedAbove20 = lastClosedPrice > lastEma20;
          const closedBelow20 = lastClosedPrice < lastEma20;
          const ema20Rising = lastEma20 > prevEma20;
          const ema20Falling = lastEma20 < prevEma20;
          const ema50Bullish = lastEma20 > lastEma50;
          const ema50Bearish = lastEma20 < lastEma50;
          const volConfirmed = Number.isFinite(volRatio) && volRatio >= this.volConfirmationThreshold;

          if (closedAbove20 && ema20Rising && ema50Bullish && volConfirmed) {
            decision = 'LONG';
            reasons.push(`Цена последней закрытой свечи (${fmtPrice(lastClosedPrice)}) выше EMA(20) (${fmtPrice(lastEma20)}), наклон EMA(20) направлен вверх.`);
            reasons.push(`EMA(20) (${fmtPrice(lastEma20)}) расположена выше EMA(50) (${fmtPrice(lastEma50)}).`);
            reasons.push(`Объём последней закрытой свечи составляет ×${volRatio.toFixed(2)} к среднему за предыдущие ${prevVolSlice.length} свечей (порог ×${this.volConfirmationThreshold.toFixed(2)}).`);
            if (nearestResistance) reasons.push(`Ближайший локальный пик SH выше закрытия: ${fmtPrice(nearestResistance)} (без оценки зон/ретестов).`);
          } else if (closedBelow20 && ema20Falling && ema50Bearish && volConfirmed) {
            decision = 'SHORT';
            reasons.push(`Цена последней закрытой свечи (${fmtPrice(lastClosedPrice)}) ниже EMA(20) (${fmtPrice(lastEma20)}), наклон EMA(20) направлен вниз.`);
            reasons.push(`EMA(20) (${fmtPrice(lastEma20)}) расположена ниже EMA(50) (${fmtPrice(lastEma50)}).`);
            reasons.push(`Объём последней закрытой свечи составляет ×${volRatio.toFixed(2)} к среднему за предыдущие ${prevVolSlice.length} свечей (порог ×${this.volConfirmationThreshold.toFixed(2)}).`);
            if (nearestSupport) reasons.push(`Ближайшая локальная впадина SL ниже закрытия: ${fmtPrice(nearestSupport)} (без оценки зон/ретестов).`);
          } else {
            decision = 'WAIT';
            const posText = closedAbove20 ? 'выше EMA(20)' : closedBelow20 ? 'ниже EMA(20)' : 'на уровне EMA(20)';
            const slopeText = ema20Rising ? 'растёт' : ema20Falling ? 'снижается' : 'плоская';
            reasons.push(`Цена последней закрытой свечи (${fmtPrice(lastClosedPrice)}) ${posText}, EMA(20) ${slopeText}.`);

            if ((closedAbove20 && !ema50Bullish) || (closedBelow20 && !ema50Bearish)) {
              reasons.push(`EMA(20) (${fmtPrice(lastEma20)}) и EMA(50) (${fmtPrice(lastEma50)}) не согласованы по направлению.`);
            }
            if (!Number.isFinite(volRatio)) {
              reasons.push('Недостаточно предыдущих закрытых свечей для оценки объёмного коэффициента.');
            } else if (volRatio < this.volConfirmationThreshold) {
              reasons.push(`Объём последней закрытой свечи ниже порога подтверждения: ×${volRatio.toFixed(2)} к среднему за предыдущие ${prevVolSlice.length} свечей (порог ×${this.volConfirmationThreshold.toFixed(2)}).`);
            }
            reasons.push('При отсутствии полного согласования условий по закрытым свечам система остаётся в режиме WAIT.');
          }
        }

        if (timeframe === '5m') { decision = 'WAIT'; reasons.unshift('5M: только детализация исполнения; самостоятельный вход не разрешён.'); }
        if (timeframe === '15m') { decision = 'WAIT'; reasons.unshift('15M: исследовательский контекст, самостоятельный вход не разрешён.'); }
        const distEma20Pct = Number.isFinite(lastEma20) ? ((lastClosedPrice - lastEma20) / lastEma20) * 100 : null;

        return {
          decision,
          reasons,
          ema20,
          ema50,
          ema200,
          atr14,
          swings,
          levels: { resistance: nearestResistance, support: nearestSupport },
          qualityGate: { blocked: false, status: 'VALID', reasonCodes: [] },
          metrics: {
            lastClosedPrice,
            formingClosePrice,
            tickerLastPrice,
            currentMarketPrice,
            currentPriceSource,
            priceWarning,
            lastEma20,
            lastEma50,
            lastEma200,
            distEma20Pct,
            lastAtr,
            atrPct,
            volRatio,
            volBaselineCount: prevVolSlice.length,
            lastClosedTs: lastClosed.ts
          }
        };
      }
    };

    // =========================================================================
// @ca-compat-body:end
  return BasicAnalyticsEngine;
}
module.exports = { createBasicAnalyticsEngine };
