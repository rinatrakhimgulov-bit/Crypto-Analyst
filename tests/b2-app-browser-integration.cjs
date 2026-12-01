'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const HTML = path.resolve(process.env.CA_TEST_HTML || 'CryptoAnalyst_StageA_S6_updated.html');
const PORT = 4174;

async function main() {
  if (!fs.existsSync(HTML)) throw new Error('Missing integrated application HTML');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    fs.createReadStream(HTML).pipe(res);
  });
  await new Promise(resolve => server.listen(PORT, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(`http://127.0.0.1:${PORT}?test=1&venue=bybit`, { waitUntil: 'domcontentloaded' });
    const expectedTabs = ['График', 'Структура', 'Сценарии', 'Данные', 'Решение', 'Журнал'];
    const actualTabs = await page.locator('.app-tabs [role="tab"]').allTextContents();
    if (JSON.stringify(actualTabs.map(x => x.trim())) !== JSON.stringify(expectedTabs)) {
      throw new Error('Unexpected workspace tabs: ' + JSON.stringify(actualTabs));
    }
    const placement = await page.evaluate(() => ({
      chart: document.getElementById('chartCanvas')?.closest('#analysisTabContent') !== null,
      journal: document.getElementById('journalCard') !== null,
      obsoleteRoadmapRemoved: !document.getElementById('analysisRoadmap')
    }));
    if (Object.values(placement).some(value => !value)) {
      throw new Error('Workspace panel placement failed: ' + JSON.stringify(placement));
    }
    for (const [button, panel] of [
      ['#structureTabBtn', '#structureTabContent'],
      ['#scenariosTabBtn', '#scenarioTabContent'],
      ['#dataTabBtn', '#dataTabContent'],
      ['#decisionTabBtn', '#decisionTabContent'],
      ['#journalTabBtn', '#journalCard'],
      ['#analysisTabBtn', '#analysisTabContent']
    ]) {
      await page.locator(button).click();
      await page.waitForFunction(selector => !document.querySelector(selector)?.hidden, panel);
      if (button === '#structureTabBtn') {
        const structurePlaced = await page.evaluate(() =>
          Boolean(document.getElementById('b2StructureCard')?.closest('#structureTabContent')) &&
          Boolean(document.getElementById('technicalVisionCard')?.closest('#structureTabContent')) &&
          Boolean(document.getElementById('avwapCard')?.closest('#structureTabContent')));
        if (!structurePlaced) throw new Error('Structure cards were not moved into the active Structure tab');
      }
      if (button === '#scenariosTabBtn') {
        const scenariosPlaced = await page.evaluate(() =>
          document.getElementById('b7SetupCard')?.closest('#scenarioTabContent') !== null);
        if (!scenariosPlaced) throw new Error('Scenario cards were not moved into the active Scenarios tab');
      }
      const otherVisible = await page.locator('#analysisTabContent:not([hidden]), #structureTabContent:not([hidden]), #scenarioTabContent:not([hidden]), #dataTabContent:not([hidden]), #decisionTabContent:not([hidden]), #journalCard:not([hidden])').count();
      if (otherVisible !== 1) throw new Error('More than one workspace panel is visible after ' + button);
    }
    const chartBox = await page.locator('#chartCanvas').boundingBox();
    if (!chartBox || chartBox.width < 300 || chartBox.height < 200) {
      throw new Error('Chart did not recover its visible layout after tab navigation: ' + JSON.stringify(chartBox));
    }
    await page.waitForFunction(() => window.__CryptoAnalystTestHooks?.runB2Analysis, { timeout: 15000 });
    const result = await page.evaluate(() => {
      const hooks = window.__CryptoAnalystTestHooks;
      const step = 3600000;
      const providerTime = Date.now();
      const lastClosedOpen = Math.floor((providerTime - 500) / step) * step - step;
      const count = 220;
      const rows = [];
      for (let i = 0; i < count; i++) {
        const ts = lastClosedOpen - (count - 1 - i) * step;
        const wave = Math.sin(i * 0.47) * 1.7 + Math.sin(i * 0.13) * 2.4;
        const trend = i * 0.035;
        const close = 50000 + trend + wave;
        const open = close - Math.sin(i * 0.31) * 0.8;
        const high = Math.max(open, close) + 0.7 + Math.abs(Math.sin(i * 0.17)) * 1.2;
        const low = Math.min(open, close) - 0.7 - Math.abs(Math.cos(i * 0.19)) * 1.1;
        rows.push([String(ts), open.toFixed(6), high.toFixed(6), low.toFixed(6), close.toFixed(6), String(10 + (i % 7)), String((10 + (i % 7)) * close)]);
      }
      rows.reverse(); // Bybit V5 returns newest first.
      const dataset = BybitAdapter.normalize(rows, {
        symbol: 'BTCUSDT', interval: '60', hostUsed: 'api.bybit.com',
        serverTimeMs: providerTime, providerServerTimeMs: providerTime,
        timeSource: 'provider', clockSkewMs: 0, requestedCount: count,
        tickerStatus: { available: false, price: null, timeMs: null, hostUsed: 'api.bybit.com', error: 'Synthetic browser fixture' }
      });
      dataset.canonicalSnapshot = B1DataContract.toSnapshot(dataset);
      dataset.qualityReport = B1QualityValidator.validate(dataset.canonicalSnapshot, B1_QUALITY_POLICY, Date.now()).report;
      const analysis = hooks.runB2Analysis(dataset);
      window.__avwapRestartFixture = {rows, providerTime, count, series: analysis.avwap?.series, display: analysis.avwap?.display};
      hooks.renderB2Panel(analysis);
      renderAvwapPanel(analysis);
      hooks.renderB7Panel(analysis.status === 'VALID' ? analysis.setups : null);
      hooks.renderTechnicalVisionPanel(analysis);
      const technicalVisionPanelAfterRender = {
        cardExists: Boolean(document.getElementById('technicalVisionCard')),
        statusExists: Boolean(document.getElementById('technicalVisionStatus')),
        listExists: Boolean(document.getElementById('technicalVisionList')),
        status: document.getElementById('technicalVisionStatus')?.textContent || '',
        text: document.getElementById('technicalVisionList')?.textContent || '',
        visibleTextContainsTitle: document.body.innerText.includes('Техническое зрение')
      };
      hooks.renderAdvancedAnalyticsPanel(analysis);
      const blockedDiagnostic = {
        ...analysis,
        causalEvidence: {
          status: 'BLOCKED', completeness: 'BLOCKED',
          admission: { reasons: [{ code: 'TEST_PIPELINE_BLOCK' }] },
          module_statuses: {}
        }
      };
      hooks.renderAdvancedAnalyticsPanel(blockedDiagnostic);
      const blockedPanelText = document.getElementById('advancedAnalyticsList')?.textContent || '';
      hooks.renderAdvancedAnalyticsPanel(analysis);
      if (analysis.status === 'VALID') {
        hooks.chart.setData(dataset.allCandles, dataset.closedCandles.length, {
          closedCandlesRef: dataset.closedCandles, ema20: [], ema50: [], ema200: [],
          swings: { highs: [], lows: [] }, levels: { support: null, resistance: null }
        }, dataset.prices.currentMarketPrice);
        hooks.chart.setMarketStructure(analysis.projection);
        hooks.chart.setTrendlineStructure(analysis.trendlines);
        hooks.chart.setAvwapStructure(analysis.avwap);
      }
      const trendlineDraw = { count: 0, status: analysis.trendlines?.status || null, lines: analysis.trendlines?.lines?.length || 0 };
      if (analysis.status === 'VALID' && dataset.closedCandles.length > 200) {
        const c1 = dataset.closedCandles[180], c2 = dataset.closedCandles[190];
        const fakeLine = {
          line_id:'B2H_BROWSER_RAY', type:'RISING_SUPPORT', state:'ACTIVE',
          anchor_source_times_ms:[c1.ts,c2.ts], anchor_price_1:c1.low, anchor_price_2:c2.low,
          slope_per_bar:(c2.low-c1.low)/10, available_at_ms:c2.closeTs+1000,
          events:[]
        };
        const chart = hooks.chart, ctx = chart.ctx, originalStroke = ctx.stroke.bind(ctx);
        chart.offsetFromEnd=0;
        chart.setTrendlineStructure({status:'VALID',analysis_as_of_ms:providerTime,lines:[],current_lines:[fakeLine]});
        chart.setDisplayLayer('trendlines',true);
        ctx.stroke = function(...args) {
          if (this.strokeStyle === '#38bdf8') trendlineDraw.count++;
          return originalStroke(...args);
        };
        try { chart.render(); } finally { ctx.stroke = originalStroke; }
        chart.setTrendlineStructure(analysis.trendlines);
        chart.setDisplayMode('clean');
      }
      const blockedDataset = {
        ...dataset,
        qualityReport: { ...dataset.qualityReport, status: 'STALE' }
      };
      const blocked = hooks.runB2Analysis(blockedDataset);
      const chart = hooks.chart;
      const zones = analysis.projection.zones || [];
      const zoneDraw = { count: 0, xs: [], expectedXs: [], visibleFromMs: zones.map(zone => zone.visible_from_ms) };
      if (zones.length) {
        const ctx = chart.ctx;
        const originalFillRect = ctx.fillRect.bind(ctx);
        const originalDisplayMode = chart.displayMode;
        chart.setDisplayMode('structure');
        const metrics = chart.getPlotMetrics();
        const endIdx = Math.max(1, chart.candles.length - chart.offsetFromEnd);
        const startIdx = Math.max(0, endIdx - chart.visibleCount);
        const stepX = metrics.plotW / (endIdx - startIdx);
        for (const zone of zones) {
          const visibleIdx = chart.candles.findIndex(c => c.ts <= zone.visible_from_ms && zone.visible_from_ms < c.closeTs);
          if (endIdx === chart.candles.length && zone.visible_from_ms >= chart.candles[endIdx - 1].closeTs &&
              zone.visible_from_ms === analysis.projection.analysis_as_of_ms) {
            zoneDraw.expectedXs.push(metrics.padLeft + metrics.plotW);
            continue;
          }
          if (visibleIdx < 0 || visibleIdx >= endIdx) continue;
          const candle = chart.candles[visibleIdx];
          const fraction = (zone.visible_from_ms - candle.ts) / (candle.closeTs - candle.ts);
          zoneDraw.expectedXs.push(Math.max(metrics.padLeft,
            metrics.padLeft + ((visibleIdx - startIdx) + fraction) * stepX));
        }
        const recordZoneX = x => {
          zoneDraw.count++;
          zoneDraw.xs.push(x);
        };
        ctx.fillRect = function(x, y, w, height) {
          if (String(this.fillStyle).includes('0.055')) recordZoneX(x);
          return originalFillRect(x, y, w, height);
        };
        const originalOffset = chart.offsetFromEnd;
        try {
          chart.render();
          const currentDrawCount = zoneDraw.count;
          chart.offsetFromEnd = 1;
          chart.render();
          if (zoneDraw.count !== currentDrawCount) throw new Error('Current-cutoff zone painted on an older viewport');
        } finally {
          chart.offsetFromEnd = originalOffset;
          ctx.fillRect = originalFillRect;
          chart.setDisplayMode(originalDisplayMode);
        }
      }
      const causalDraw = {
        pivotExpectedX: null, pivotObservedX: null,
        eventExpectedX: null, eventObservedX: null,
        pivotTagCount: 0, eventTagCount: 0
      };
      {
        const ctx = chart.ctx;
        const originalFillText = ctx.fillText.bind(ctx);
        const tags = [];
        ctx.fillText = function(text, x, y, ...rest) {
          if (text === 'P' || text === 'E') tags.push({ tag: text, x, y });
          return originalFillText(text, x, y, ...rest);
        };
        try {
          chart.setDisplayMode('structure');
          chart.render();
          const metrics = chart.getPlotMetrics();
          const endIdx = Math.max(1, chart.candles.length - chart.offsetFromEnd);
          const startIdx = Math.max(0, endIdx - chart.visibleCount);
          const stepX = metrics.plotW / (endIdx - startIdx);
          const pointAt = (timestampMs) => {
            const idx = chart.candles.findIndex(c => c.ts <= timestampMs && timestampMs < c.closeTs);
            if (idx < 0) return null;
            const candle = chart.candles[idx];
            const fraction = (timestampMs - candle.ts) / (candle.closeTs - candle.ts);
            return {
              idx,
              x: metrics.padLeft + ((idx - startIdx) + fraction) * stepX
            };
          };
          const markerCandidates = analysis.projection.swing_markers.filter(item => {
            const point = pointAt(item.visible_at_ms);
            return point && point.idx >= startIdx && point.idx < endIdx &&
              item.visible_at_ms <= analysis.projection.analysis_as_of_ms;
          }).slice(-14);
          causalDraw.pivotTagCount = tags.filter(item => item.tag === 'P').length;
          for (const marker of markerCandidates) {
            const point = pointAt(marker.visible_at_ms);
            const observed = tags.find(item => item.tag === 'P' && Math.abs(item.x - (point.x + 3)) < 0.75);
            if (observed) {
              causalDraw.pivotExpectedX = point.x + 3;
              causalDraw.pivotObservedX = observed.x;
              break;
            }
          }
          const eventCandidates = analysis.projection.structure_events.filter(item => {
            const point = pointAt(item.visible_at_ms);
            return point && point.idx >= startIdx && point.idx < endIdx &&
              item.visible_at_ms <= analysis.projection.analysis_as_of_ms;
          }).slice(-8);
          causalDraw.eventTagCount = tags.filter(item => item.tag === 'E').length;
          for (const event of eventCandidates) {
            const point = pointAt(event.visible_at_ms);
            const observed = tags.find(item => item.tag === 'E' && Math.abs(item.x - (point.x + 3)) < 0.75);
            if (observed) {
              causalDraw.eventExpectedX = point.x + 3;
              causalDraw.eventObservedX = observed.x;
              break;
            }
          }
        } finally {
          ctx.fillText = originalFillText;
          chart.setDisplayMode('clean');
        }
      }
      return {
        avwapStatus: analysis.avwap?.status || null,
        avwapReason: analysis.avwap?.reason || null,
        avwapLines: analysis.avwap?.display?.length || 0,
        avwapPanelText: document.getElementById('avwapList')?.textContent || '',
        avwapAttached: Boolean(hooks.chart.avwapStructure),
        squeezeStatus: analysis.avwap?.context?.squeeze?.status || null,
        volumeStatus: analysis.avwap?.context?.volume?.status || null,
        qualityStatus: dataset.qualityReport.status,
        closedCount: dataset.closedCandles.length,
        status: analysis.status,
        stage: analysis.stage || null,
        reasons: analysis.reasons || [],
        causalEvidenceStatus: analysis.causalEvidence?.status || null,
        causalEvidenceCompleteness: analysis.causalEvidence?.completeness || null,
        causalDecisionAuthority: analysis.causalEvidence?.decision_authority || null,
        entryReadinessModuleState: analysis.causalEvidence?.module_statuses?.entry_readiness?.state || null,
        causalPanelStatus: document.getElementById('advancedAnalyticsStatus')?.textContent || '',
        causalPanelText: document.getElementById('advancedAnalyticsList')?.textContent || '',
        blockedPanelText,
        pivots: analysis.projection?.swing_markers?.length ?? 0,
        events: analysis.projection?.structure_events?.length ?? 0,
        zones: analysis.projection?.zones?.length ?? 0,
        retests: analysis.projection?.retest_lifecycles?.length ?? 0,
        mtfContext: analysis.projection && Object.prototype.hasOwnProperty.call(analysis.projection, 'mtf_context') ? analysis.projection.mtf_context : 'MISSING',
        chartProjectionAttached: hooks.chart.marketStructure?.status === 'VALID',
        trendlineStatus: analysis.trendlines?.status || null,
        trendlineLayerAttached: hooks.chart.trendlineStructure?.status === 'VALID',
        trendlineDraw,
        zoneDraw,
        causalDraw,
        panelStatus: document.getElementById('b2Status')?.textContent,
        b2PanelText: document.getElementById('b2StructureList')?.textContent || '',
        setupStatus: analysis.setups?.status || null,
        setupCount: analysis.setups?.setup_candidates?.length ?? null,
        setupPanelStatus: document.getElementById('b7Status')?.textContent,
        setupEngineAvailable: typeof hooks.B7ExplainableSetupEngine?.analyze === 'function',
        technicalVisionCardExists: technicalVisionPanelAfterRender.cardExists,
        technicalVisionStatusExists: technicalVisionPanelAfterRender.statusExists,
        technicalVisionListExists: technicalVisionPanelAfterRender.listExists,
        technicalVisionVisibleTextContainsTitle: technicalVisionPanelAfterRender.visibleTextContainsTitle,
        technicalVisionStatus: technicalVisionPanelAfterRender.status,
        technicalVisionText: technicalVisionPanelAfterRender.text,
        technicalVisionResultStatus: analysis.technicalVision?.status || null,
        technicalVisionDecision: analysis.technicalVision?.vision_decision || null,
        blockedQualityStatus: blocked.status,
        blockedStage: blocked.stage
      };
    });
    if (result.qualityStatus !== 'VALID' || result.closedCount < 100 ||
        result.status !== 'VALID' || result.chartProjectionAttached !== true ||
        result.trendlineStatus !== 'VALID' || result.trendlineLayerAttached !== true || result.trendlineDraw.count < 1 ||
        !['VALID','PARTIAL'].includes(result.avwapStatus) || result.avwapLines < 1 || !result.avwapAttached ||
        !result.avwapPanelText.includes('Источник / доступность') || result.squeezeStatus !== 'VALID' || result.volumeStatus !== 'VALID' ||
        result.causalEvidenceStatus !== 'VALID' ||
        result.causalEvidenceCompleteness !== 'COMPLETE' ||
        result.causalDecisionAuthority !== 'READ_ONLY_NO_SIGNAL' ||
        result.entryReadinessModuleState !== 'VALID' ||
        !result.causalPanelStatus.includes('COMPLETE') ||
        !result.causalPanelText.includes('Entry Readiness') ||
        !result.causalPanelText.includes('Кандидаты: 0') ||
        !result.causalPanelText.includes('ручная проверка: 0') ||
        !result.causalPanelText.includes('ожидание: 0') ||
        !result.causalPanelText.includes('инвалидировано: 0') ||
        !result.causalPanelText.includes('не торговая команда') ||
        !result.blockedPanelText.includes('TEST_PIPELINE_BLOCK') ||
        !result.blockedPanelText.includes('Не оценено: конвейер заблокирован') ||
        result.blockedPanelText.includes('Все подключённые модули VALID') ||
        result.blockedPanelText.includes('Явных противоречий нет') ||
        result.panelStatus !== 'VALID · 1H' ||
        !result.b2PanelText.includes('P — подтверждение pivot') ||
        result.pivots === 0 || result.causalDraw.pivotExpectedX === null ||
        result.setupStatus !== 'VALID' ||
        !String(result.setupPanelStatus || '').startsWith('VALID · ') ||
        result.setupEngineAvailable !== true ||
        !result.technicalVisionStatus ||
        !result.technicalVisionText.includes('RESEARCH_ONLY') ||
        !result.technicalVisionText.includes('Оценено пробоев') ||
        !result.technicalVisionText.includes('Линии B2-H') ||
        !['VALID', 'BLOCKED'].includes(result.technicalVisionResultStatus) ||
        result.blockedQualityStatus !== 'BLOCKED' || result.blockedStage !== 'B1' ||
        result.mtfContext !== null ||
        (result.zones > 0 && (result.zoneDraw.count < result.zones ||
          result.zoneDraw.expectedXs.length !== result.zoneDraw.xs.length ||
          result.zoneDraw.expectedXs.some((expected, index) =>
            Math.abs(result.zoneDraw.xs[index] - expected) > 0.75))) ||
        (result.causalDraw.pivotExpectedX !== null &&
          (result.causalDraw.pivotObservedX === null ||
            Math.abs(result.causalDraw.pivotObservedX - result.causalDraw.pivotExpectedX) > 0.75)) ||
        (result.causalDraw.eventTagCount > 0 && result.causalDraw.eventExpectedX === null) ||
        (result.causalDraw.eventExpectedX !== null &&
          (result.causalDraw.eventObservedX === null ||
            Math.abs(result.causalDraw.eventObservedX - result.causalDraw.eventExpectedX) > 0.75))) {
      throw new Error('B2 browser integration assertions failed: ' + JSON.stringify(result));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#structureTabBtn').click();
    const structureLayout = await page.evaluate(() => {
      const card = document.getElementById('b2StructureCard');
      const dataCard = document.getElementById('connStatus')?.closest('.card');
      return {
        cardVisible: Boolean(card && card.getBoundingClientRect().height > 0),
        dataCardSeparated: Boolean(dataCard && dataCard.closest('#dataTabContent')),
        cardWidth: card?.getBoundingClientRect().width ?? 0,
        viewportWidth: window.innerWidth,
        noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1
      };
    });
    await page.locator('#scenariosTabBtn').click();
    const scenariosLayout = await page.evaluate(() => {
      const setupCard = document.getElementById('b7SetupCard');
      const decisionCard = document.getElementById('decisionBadge')?.closest('.card');
      return {
        setupCardVisible: Boolean(setupCard && setupCard.getBoundingClientRect().height > 0),
        decisionCardSeparated: Boolean(decisionCard && decisionCard.closest('#decisionTabContent'))
      };
    });
    await page.locator('#analysisTabBtn').click();
    const layout = await page.evaluate(() => {
      const chart = document.getElementById('chartCanvas');
      return {
        chartWidth: chart?.getBoundingClientRect().width ?? 0,
        chartHeight: chart?.getBoundingClientRect().height ?? 0,
        viewportWidth: window.innerWidth,
        noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1
      };
    });
    if (!structureLayout.cardVisible || !structureLayout.dataCardSeparated ||
        structureLayout.cardWidth < 250 || !structureLayout.noHorizontalOverflow ||
        !scenariosLayout.setupCardVisible || !scenariosLayout.decisionCardSeparated ||
        layout.chartWidth < 300 || !layout.noHorizontalOverflow || layout.chartHeight < 440) {
      throw new Error('Tabbed mobile layout assertions failed: ' + JSON.stringify({ structureLayout, scenariosLayout, layout }));
    }
    const displayChecks = await page.evaluate(async () => {
      const chart = window.__CryptoAnalystTestHooks.chart;
      const modes = [...document.querySelectorAll('[data-chart-mode]')];
      const layers = [...document.querySelectorAll('[data-chart-layer]')];
      const initial = {
        mode: chart.displayMode,
        zones: chart.displayLayers.zones,
        pivots: chart.displayLayers.pivots,
        events: chart.displayLayers.events,
        retests: chart.displayLayers.retests,
        emas: chart.displayLayers.emas,
        trendlines: chart.displayLayers.trendlines,
        avwap: chart.displayLayers.avwap,
        activeMode: document.querySelector('[data-chart-mode="clean"]')?.getAttribute('aria-pressed')
      };
      document.querySelector('[data-chart-mode="structure"]').click();
      const structure = {
        mode: chart.displayMode,
        events: chart.displayLayers.events,
        retests: chart.displayLayers.retests,
        trendlines: chart.displayLayers.trendlines,
        activeMode: document.querySelector('[data-chart-mode="structure"]')?.getAttribute('aria-pressed')
      };
      document.querySelector('[data-chart-layer="events"]').click();
      const custom = {
        mode: chart.displayMode,
        events: chart.displayLayers.events,
        eventsPressed: document.querySelector('[data-chart-layer="events"]')?.getAttribute('aria-pressed')
      };
      document.querySelector('[data-chart-layer="avwap"]').click();
      const avwapToggle = { enabled: chart.displayLayers.avwap, pressed: document.querySelector('[data-chart-layer="avwap"]')?.getAttribute('aria-pressed') };
      document.querySelector('[data-chart-mode="full"]').click();
      const full = {
        mode: chart.displayMode,
        legacyLevels: chart.displayLayers.legacyLevels,
        events: chart.displayLayers.events,
        retests: chart.displayLayers.retests,
        trendlines: chart.displayLayers.trendlines,
        avwap: chart.displayLayers.avwap
      };
      document.querySelector('[data-chart-mode="clean"]').click();
      const cleanHeight = document.getElementById('chartCanvas').getBoundingClientRect().height;
      return { initial, structure, custom, avwapToggle, full, cleanHeight, layerButtons: layers.length, modeButtons: modes.length };
    });
    if (displayChecks.initial.mode !== 'clean' || displayChecks.initial.zones !== false ||
        displayChecks.initial.pivots !== false || displayChecks.initial.events !== false || displayChecks.initial.emas !== false || displayChecks.initial.trendlines !== false ||
        displayChecks.initial.activeMode !== 'true' ||
        displayChecks.structure.mode !== 'structure' || displayChecks.structure.events !== true ||
        displayChecks.structure.retests !== true || displayChecks.structure.trendlines !== true || displayChecks.structure.activeMode !== 'true' ||
        displayChecks.custom.mode !== 'custom' || displayChecks.custom.events !== false ||
        displayChecks.custom.eventsPressed !== 'false' ||
        displayChecks.full.mode !== 'full' || displayChecks.full.legacyLevels !== true ||
        displayChecks.full.events !== true || displayChecks.full.retests !== true || displayChecks.full.trendlines !== true ||
        displayChecks.initial.avwap !== false || displayChecks.avwapToggle.enabled !== true || displayChecks.avwapToggle.pressed !== 'true' || displayChecks.full.avwap !== false ||
        displayChecks.layerButtons !== 8 || displayChecks.modeButtons !== 3 ||
        displayChecks.cleanHeight < 440) {
      throw new Error('B3 chart display control assertions failed: ' + JSON.stringify(displayChecks));
    }
    const toolbarChecks = await page.evaluate(() => {
      const chart = window.__CryptoAnalystTestHooks.chart;
      const step = 3600000;
      const now = Date.now();
      const fixtureCandles = Array.from({ length: 220 }, (_, index) => {
        const ts = now - (220 - index) * step;
        const open = 50000 + index * 0.2;
        const close = open + Math.sin(index * 0.3) * 2;
        return {
          ts, closeTs: ts + step, open,
          high: Math.max(open, close) + 1,
          low: Math.min(open, close) - 1,
          close, volume: 10 + (index % 5), confirmed: true
        };
      });
      chart.setData(fixtureCandles, fixtureCandles.length, {
        closedCandlesRef: fixtureCandles, ema20: [], ema50: [], ema200: [],
        swings: { highs: [], lows: [] }, levels: { support: null, resistance: null }
      }, null);
      const candleCount = chart.candles.length;
      const before = chart.visibleCount;
      document.querySelector('[data-ca-chart-action="zoom-in"]').click();
      const zoomIn = chart.visibleCount;
      document.querySelector('[data-ca-chart-action="zoom-out"]').click();
      const zoomOut = chart.visibleCount;
      chart.visibleCount = 45;
      chart.offsetFromEnd = 5;
      document.querySelector('[data-ca-chart-action="fit"]').click();
      const fit = { visibleCount: chart.visibleCount, offsetFromEnd: chart.offsetFromEnd };
      const details = document.querySelector('.chart-layer-details');
      details.open = false;
      document.querySelector('[data-ca-chart-action="layers"]').click();
      const layersOpened = details.open;
      document.querySelector('[data-ca-chart-action="cursor"]').click();
      const cursorActive = document.querySelector('[data-ca-chart-action="cursor"]').classList.contains('active');
      return { candleCount, before, zoomIn, zoomOut, fit, layersOpened, cursorActive };
    });
    if (toolbarChecks.candleCount !== 220 || !(toolbarChecks.zoomIn < toolbarChecks.before) ||
        !(toolbarChecks.zoomOut > toolbarChecks.zoomIn) ||
        toolbarChecks.fit.visibleCount !== 80 || toolbarChecks.fit.offsetFromEnd !== 0 ||
        !toolbarChecks.layersOpened || !toolbarChecks.cursorActive) {
      throw new Error('Chart toolbar action assertions failed: ' + JSON.stringify(toolbarChecks));
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(100);
    const landscapeLayout = await page.evaluate(() => {
      const chart = document.getElementById('chartCanvas');
      return {
        chartWidth: chart?.getBoundingClientRect().width ?? 0,
        chartHeight: chart?.getBoundingClientRect().height ?? 0,
        viewportWidth: window.innerWidth,
        noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1
      };
    });
    if (landscapeLayout.chartWidth < 700 || landscapeLayout.chartHeight < 220 ||
        !landscapeLayout.noHorizontalOverflow) {
      throw new Error('Landscape chart layout assertions failed: ' + JSON.stringify(landscapeLayout));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    const portraitAfterLandscape = await page.locator('#chartCanvas').boundingBox();
    if (!portraitAfterLandscape || portraitAfterLandscape.width < 300 || portraitAfterLandscape.height < 440) {
      throw new Error('Chart did not recover after landscape rotation: ' + JSON.stringify(portraitAfterLandscape));
    }
    const fixture = await page.evaluate(() => window.__avwapRestartFixture);
    const cached = await page.evaluate(() => {
      const raw=localStorage.getItem('crypto-analyst:avwap:checkpoint:v1');
      return {length:raw?.length||0,key:raw?JSON.parse(raw).key:null};
    });
    if(!cached.length||cached.length>384*1024||!fixture.series)throw new Error('VWAP checkpoint missing or too large');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.__CryptoAnalystTestHooks?.runB2Analysis, {timeout:15000});
    const restored=await page.evaluate(f=>{
      const dataset=BybitAdapter.normalize(f.rows,{
        symbol:'BTCUSDT',interval:'60',hostUsed:'api.bybit.com',
        serverTimeMs:f.providerTime,providerServerTimeMs:f.providerTime,
        timeSource:'provider',clockSkewMs:0,requestedCount:f.count,
        tickerStatus:{available:false,price:null,timeMs:null,hostUsed:'api.bybit.com',error:'Restart fixture'}
      });
      dataset.canonicalSnapshot=B1DataContract.toSnapshot(dataset);
      dataset.qualityReport=B1QualityValidator.validate(dataset.canonicalSnapshot,B1_QUALITY_POLICY,Date.now()).report;
      const a=window.__CryptoAnalystTestHooks.runB2Analysis(dataset).avwap;
      return {status:a?.status,reason:a?.reason,restore:a?.checkpoint_restore,mode:a?.session_mode,
        storage:a?.checkpoint_storage,seriesEqual:JSON.stringify(a?.series)===JSON.stringify(f.series),
        displayEqual:JSON.stringify(a?.display)===JSON.stringify(f.display)};
    },fixture);
    if(!['VALID','PARTIAL'].includes(restored.status)||restored.restore!=='RESTORED'||restored.mode!=='RESEARCH_RESTORED_LOCAL'||!restored.seriesEqual||!restored.displayEqual)throw new Error('VWAP restart mismatch: '+JSON.stringify(restored));
    // Exercise the real read-only MTF button and B1/B2 modules with deterministic provider fixtures.
    const mtfBefore=await page.evaluate(()=>{
      const old=BybitAdapter.fetchMarketSnapshot;
      window.__restoreMtfFixture=()=>{BybitAdapter.fetchMarketSnapshot=old};
      window.__mtfFixtureSpread=200;
      BybitAdapter.fetchMarketSnapshot=async (symbol,interval,signal,limit)=>{
        const step=BybitAdapter.intervalToMs(interval),tfIndex=['D','240','60'].indexOf(interval);
        const base=Date.now()-10000,providerTime=base+Math.round(tfIndex*window.__mtfFixtureSpread/2);
        // All three requests use a common synthetic close boundary.
        const last=Math.floor((base-500)/step)*step-step;
        const rows=Array.from({length:limit},(_,j)=>{
          const i=limit-1-j,ts=last-j*step,p=50000+i*.08+Math.sin(i*.47)*4;
          return [String(ts),p.toFixed(6),(p+2).toFixed(6),(p-2).toFixed(6),p.toFixed(6),'10',String(p*10)];
        });
        return BybitAdapter.normalize(rows,{symbol,interval,hostUsed:'api.bybit.com',serverTimeMs:providerTime,providerServerTimeMs:providerTime,timeSource:'provider',clockSkewMs:0,requestedCount:limit,tickerStatus:{available:false,price:null,timeMs:null,hostUsed:'api.bybit.com',error:'MTF fixture'}});
      };
      return document.getElementById('decisionBadge').textContent;
    });
    await page.locator('#structureTabBtn').click();
    await page.locator('#mtfReadOnlyBtn').click();
    await page.waitForFunction(()=>document.getElementById('mtfReadOnlyStatus').textContent.includes('исследовательский срез, не сигнал'),{timeout:10000});
    const mtfText=await page.locator('#mtfReadOnlyStatus').textContent();
    const profileText=await page.locator('#mtfProfileList').textContent();
    if(!profileText.includes('1D / 4H')||!profileText.includes('4H / 1H'))throw new Error('Missing profile pair diagnostics: '+profileText);
    await page.evaluate(()=>{window.__mtfFixtureSpread=4000});
    await page.locator('#mtfReadOnlyBtn').click();
    await page.waitForFunction(()=>document.getElementById('mtfReadOnlyStatus').textContent.includes('Нет допуска'),{timeout:10000});
    const mtfBlocked=await page.locator('#mtfReadOnlyStatus').textContent();
    const profileBlocked=await page.locator('#mtfProfileList').textContent();
    if(!profileBlocked.includes('Нет допуска MTF')||profileBlocked.includes('POC '))throw new Error('Stale profile after rejected MTF: '+profileBlocked);
    const mtfAfter=await page.evaluate(()=>{window.__restoreMtfFixture();return document.getElementById('decisionBadge').textContent});
    if(!['1D:','4H:','1H:'].every(x=>mtfText.includes(x))||!mtfBlocked.includes('MTF_PROVIDER_TIME_SPREAD_EXCEEDED')||mtfBefore!==mtfAfter)throw new Error('MTF read-only browser assertions failed: '+JSON.stringify({mtfText,mtfBlocked,mtfBefore,mtfAfter}));
    if (pageErrors.length) throw new Error('Browser page errors: ' + pageErrors.join(' | '));
    console.log(JSON.stringify({ b2: result, mobileLayout: layout, checkpointRestart:restored, mtfReadOnly:{mtfText,mtfBlocked,profileText,profileBlocked,decisionUnchanged:mtfBefore===mtfAfter}, pageErrors }, null, 2));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
