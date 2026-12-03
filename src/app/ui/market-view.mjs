export function createMarketView({document,Date,fmtPrice,fmtUtc,clearLiveDataState,avwapChartSession,resetMtfReadOnly,resetMetricsUi,resetB2Panel,resetB7Panel,setRestStatus,renderReasonList,chart,journalUpdateCaptureAvailability,renderKvRows,freshLiveTicker,renderB2Panel,renderAvwapPanel,renderB7Panel,renderTechnicalVisionPanel,renderAdvancedAnalyticsPanel,reapplyLiveKlineAfterRest,OKX_PREVIEW,okxApplyFormingTicker,state,renderLivePrice,renderLiveDiagnostics,makeKey,B1QualityValidator,B1_QUALITY_POLICY,BasicAnalyticsEngine,renderSuccess,selectedMarketAdapter}){
    function tfLabel(interval) {
      if (interval === '5') return '5M';
      if (interval === '15') return '15M';
      if (interval === '60') return '1H';
      if (interval === '240') return '4H';
      if (interval === 'D') return '1D';
      return interval;
    }

    function setStaleBanner(message) {
      const banner = document.getElementById('staleBanner');
      if (message) {
        banner.textContent = message;
        banner.classList.add('visible');
      } else {
        banner.textContent = '';
        banner.classList.remove('visible');
      }
    }

    function clearDisplayForNewInstrument(symbol, interval, hasCachedSnapshot) {
      const tfText = tfLabel(interval);
      clearLiveDataState();
      avwapChartSession.reset();
      resetMtfReadOnly();
      setStaleBanner(null);
      resetMetricsUi();
      resetB2Panel('Загрузка...');
      resetB7Panel('Загрузка...');
      document.getElementById('chartTitle').textContent = `График — ${symbol} (${tfText})`;
      document.getElementById('lastUpdate').textContent = 'Загрузка...';
      setRestStatus(hasCachedSnapshot ? `обновление ${symbol} (${tfText})...` : `загрузка ${symbol} (${tfText})...`, 'status-warn');
      renderReasonList(document.getElementById('decisionReasons'), [
        hasCachedSnapshot
          ? `Загрузка свежих данных для ${symbol} (${tfText})...`
          : `Загрузка данных для ${symbol} (${tfText})...`
      ]);
      chart.setData([], 0, null, null);
      journalUpdateCaptureAvailability();
    }

    function renderMarketView({dataset,analysis,b2Result}) {
      const tfText = tfLabel(dataset.interval);
      document.getElementById('chartTitle').textContent = `График — ${dataset.symbol} (${tfText})`;
      setStaleBanner(null);

      const m = analysis.metrics || {};
      const pInfo = dataset.prices || {};

      document.getElementById('livePrice').textContent = fmtPrice(pInfo.currentMarketPrice);
      const srcEl = document.getElementById('priceSourceLabel');
      srcEl.textContent = `Источник цены: ${pInfo.currentPriceSource}`;
      srcEl.className = pInfo.priceWarning ? 'meta status-warn' : 'meta status-ok';

      document.getElementById('lastUpdate').textContent = `Обновлено: ${new Date(dataset.fetchedAtLocalMs).toLocaleTimeString('ru-RU')}`;
      setRestStatus(`OK · ${dataset.hostUsed}`, 'status-ok');

      const posEma = Number.isFinite(m.distEma20Pct)
        ? `${m.distEma20Pct >= 0 ? '+' : ''}${m.distEma20Pct.toFixed(2)}% к EMA20 (по закр.)`
        : '—';
      document.getElementById('tileTrend').textContent = analysis.decision === 'LONG' ? 'Восходящий (баз.)'
        : analysis.decision === 'SHORT' ? 'Нисходящий (баз.)'
        : 'Ожидание (WAIT)';
      document.getElementById('tileTrendSub').textContent = `EMA20: ${fmtPrice(m.lastEma20)} · ${posEma}`;

      document.getElementById('tileAtr').textContent = Number.isFinite(m.atrPct) ? `${m.atrPct.toFixed(2)}%` : '—';
      document.getElementById('tileAtrSub').textContent = `ATR(14): ${fmtPrice(m.lastAtr)} (${tfText})`;

      document.getElementById('tileVol').textContent = Number.isFinite(m.volRatio) ? `×${m.volRatio.toFixed(2)}` : '—';
      document.getElementById('tileVolSub').textContent = m.volBaselineCount
        ? `Закр. свеча к пред. ${m.volBaselineCount}`
        : 'Недостаточно свечей';

      const rTxt = Number.isFinite(analysis.levels.resistance) ? fmtPrice(analysis.levels.resistance) : '—';
      const sTxt = Number.isFinite(analysis.levels.support) ? fmtPrice(analysis.levels.support) : '—';
      document.getElementById('tileLevels').textContent = `SH ${rTxt} / SL ${sTxt}`;
      document.getElementById('tileLevelsSub').textContent = 'Локальные экстремумы (без оценки зон)';

      const badge = document.getElementById('decisionBadge');
      badge.className = `decision-pill decision-${analysis.decision}`;
      badge.textContent = analysis.decision;

      const reasonsToShow = Array.isArray(analysis.reasons) ? analysis.reasons.slice() : [];
      if (pInfo.priceWarning) {
        reasonsToShow.push(`Предупреждение по цене: ${pInfo.priceWarning}`);
      }
      renderReasonList(document.getElementById('decisionReasons'), reasonsToShow);

      const tickerStateText = dataset.tickerStatus && dataset.tickerStatus.available
        ? `${fmtPrice(pInfo.tickerLastPrice)} (доступен)`
        : `Недоступен (${dataset.tickerStatus && dataset.tickerStatus.error ? dataset.tickerStatus.error : 'ошибка'})`;

      renderKvRows(document.getElementById('scenarioMeta'), [
        { k: 'Текущая цена и источник', v: `${fmtPrice(pInfo.currentMarketPrice)} · ${pInfo.currentPriceSource}`, cls: pInfo.priceWarning ? 'status-warn' : 'status-ok' },
        { k: dataset.source + ' Ticker', v: tickerStateText, cls: dataset.tickerStatus && dataset.tickerStatus.available ? 'status-ok' : 'status-warn' },
        { k: 'Цена последней закрытой свечи', v: fmtPrice(pInfo.lastClosedPrice) },
        { k: 'Close незакрытой свечи', v: fmtPrice(pInfo.formingClosePrice), cls: 'status-warn' },
        { k: 'EMA(20) / EMA(50) (по закр.)', v: `${fmtPrice(m.lastEma20)} / ${fmtPrice(m.lastEma50)}` },
        { k: 'Ближайшие экстремумы SH / SL', v: `${rTxt} / ${sTxt}` }
      ]);

      const q = dataset.quality;
      const hasIssues = (
        q.gaps > 0 ||
        q.duplicates > 0 ||
        q.invalidRows > 0 ||
        q.invalidTimestamps > 0 ||
        q.anomalousIntervals > 0 ||
        q.misalignedTimestamps > 0
      );
      const issuesClass = hasIssues ? 'status-warn' : 'status-ok';

      const qualityReport = dataset.qualityReport || null;
      const qualityStatus = qualityReport ? qualityReport.status : 'UNASSESSED';
      const qualityReasonCodes = qualityReport && Array.isArray(qualityReport.reasons)
        ? qualityReport.reasons.map(reason => reason && reason.code).filter(Boolean).slice(0, 5)
        : [];
      const qualityGateBlocked = Boolean(analysis.qualityGate && analysis.qualityGate.blocked);
      renderKvRows(document.getElementById('dataQualityList'), [
        { k: 'Источник / Рынок', v: `${dataset.source} · ${dataset.marketType}` },
        { k: 'Закрытых свечей в расчёте', v: `${q.closedCount} (всего ${q.totalFetched})` },
        { k: 'Последняя закрытая (закр. UTC)', v: fmtUtc(q.lastClosedCloseTs) },
        { k: 'Текущая свеча (старт → закр.)', v: q.hasForming ? `${fmtUtc(q.formingOpenTs)} → ${fmtUtc(q.formingCloseTs)}` : 'Нет открытой свечи', cls: 'status-warn' },
        { k: 'Пропуски свечей / Аномал. инт.', v: `${q.gaps} / ${q.anomalousIntervals}`, cls: (q.gaps > 0 || q.anomalousIntervals > 0) ? 'status-warn' : 'status-ok' },
        { k: 'Дубли / Битые / Сдвиг UTC / Метки', v: `${q.duplicates} / ${q.invalidRows} / ${q.misalignedTimestamps} / ${q.invalidTimestamps}`, cls: issuesClass },
        { k: 'B1-фильтр перед анализом', v: qualityReport ? `${qualityStatus} · ${qualityReport.validator_version || 'validator'}` : 'UNASSESSED', cls: qualityStatus === 'VALID' ? 'status-ok' : 'status-warn' },
        { k: 'Причины B1-фильтра', v: qualityReasonCodes.length ? qualityReasonCodes.join(', ') : (qualityStatus === 'VALID' ? 'Нет' : 'Причины не указаны'), cls: qualityStatus === 'VALID' ? 'status-ok' : 'status-warn' },
        { k: 'Допуск аналитики', v: qualityGateBlocked ? 'Заблокирована · WAIT' : 'Допущена к расчёту', cls: qualityGateBlocked ? 'status-err' : 'status-ok' }
      ]);

      const live = freshLiveTicker(dataset.symbol);
      renderB2Panel(b2Result);
      renderAvwapPanel(b2Result);
      renderB7Panel(b2Result && b2Result.status === 'VALID' ? b2Result.setups : null);
      renderTechnicalVisionPanel(b2Result);
      renderAdvancedAnalyticsPanel(b2Result);
      chart.setData(dataset.allCandles, dataset.closedCandles.length, analysis,
        live ? live.lastPrice : pInfo.currentMarketPrice);
      chart.setMarketStructure(b2Result && b2Result.status === 'VALID' ? b2Result.projection : null);
      chart.setTrendlineStructure(b2Result && b2Result.status === 'VALID' ? b2Result.trendlines : null);
      chart.setAvwapStructure(b2Result && b2Result.status === 'VALID' ? b2Result.avwap : null);
      // REST refresh replaces the candle array. Replay a newer validated WS
      // kline first (including volume), then apply the newest ticker lastPrice.
      reapplyLiveKlineAfterRest(dataset);
      // Re-evaluate after replay: REST may prove that a cached WS kline is
      // older than the snapshot and clear it, making the latest ticker eligible.
      const liveAfterReplay = freshLiveTicker(dataset.symbol);
      if (liveAfterReplay) {
        const updated = OKX_PREVIEW ? okxApplyFormingTicker(liveAfterReplay) : chart.updateFormingCandleFromTicker(liveAfterReplay.lastPrice);
        state.lastCandleUpdate = {
          status: updated ? 'UPDATED_AFTER_REST' : (chart.candles.length && chart.candles.length - 1 < chart.closedCount ? 'BLOCKED_CLOSED_AFTER_REST' : 'UNCHANGED_AFTER_REST'),
          atMs: Date.now()
        };
      }
      renderLivePrice(false);
      renderLiveDiagnostics();
      journalUpdateCaptureAvailability();
    }

    function renderError(symbol, interval, errorMsg) {
      const tfText = tfLabel(interval);
      document.getElementById('chartTitle').textContent = `График — ${symbol} (${tfText})`;
      setRestStatus('ошибка связи', 'status-err');

      const cached = state.snapshotsByKey.get(makeKey(symbol, interval));
      if (cached) {
        const refreshedReport = B1QualityValidator.validate(cached.dataset.canonicalSnapshot, B1_QUALITY_POLICY, Date.now()).report;
        cached.dataset.qualityReport = {
          ...refreshedReport,
          status: refreshedReport.status === 'INVALID' ? 'INVALID' : 'STALE',
          reasons: [...refreshedReport.reasons, { code: 'REST_REFRESH_FAILED', severity: 'STALE', timeframe: null }]
        };
        cached.analysis = BasicAnalyticsEngine.analyze(cached.dataset);
        renderSuccess(cached.dataset, cached.analysis);
        setRestStatus('ошибка связи · показан устаревший снимок', 'status-err');
        const lastTime = new Date(cached.dataset.fetchedAtLocalMs).toLocaleTimeString('ru-RU');
        document.getElementById('lastUpdate').textContent = `Устарело (от ${lastTime})`;
        setStaleBanner(
          `Внимание: не удалось обновить данные для ${symbol} (${tfText}) (${errorMsg}). Отображается последний сохранённый снимок для ${symbol} (${tfText}) от ${lastTime} — данные могут быть неактуальны.`
        );
      } else {
        setStaleBanner(null);
        resetMetricsUi();
        resetB2Panel('Нет данных');
        document.getElementById('lastUpdate').textContent = 'Нет актуальных данных';
        renderReasonList(document.getElementById('decisionReasons'), [
          `Не удалось получить данные для ${symbol} (${tfText}): ${errorMsg}. Сохранённого снимка для этой пары и таймфрейма нет.`
        ]);
        renderKvRows(document.getElementById('dataQualityList'), [
          { k: 'Инструмент', v: `${symbol} (${tfText})` },
          { k: 'Источник', v: `${selectedMarketAdapter.source} (${selectedMarketAdapter.marketType})` },
          { k: 'Сохранённый снимок', v: 'Отсутствует' },
          { k: 'Причина ошибки', v: errorMsg, cls: 'status-err' }
        ]);
        chart.setData([], 0, null, null);
      }
      journalUpdateCaptureAvailability();
    }


    return Object.freeze({tfLabel,setStaleBanner,clearDisplayForNewInstrument,renderMarketView,renderError});
}
