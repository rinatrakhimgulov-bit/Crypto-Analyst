export function createStageASelfTest({window,document,navigator,Date,console,Event,DOMException,BybitAdapter,BybitWsClient,state,chart,stopPeriodicPoll,startPeriodicPoll,renderConnStatus,loadAndAnalyze,renderLivePrice,freshLiveTicker,freshLiveKline,handleLiveTicker,handleLiveKline,reapplyLiveKlineAfterRest,LIVE_TICKER_STALE_MS,LIVE_KLINE_STALE_MS,makeKey,fmtPrice,OKX_PREVIEW}){
    // 5. ДИАГНОСТИЧЕСКИЙ НАБОР MOCK-ТЕСТОВ STAGE A (запуск вручную: StageASelfTest.runAll())
    //    Все WS- и REST-ответы здесь — СИМУЛЯЦИЯ (MockWebSocket, управляемый fetchMarketSnapshot).
    //    Набор не обращается к Bybit и не запускается автоматически. Проверяется настоящий код
    //    BybitWsClient и настоящий loadAndAnalyze(); подменяются только транспорт (WebSocket, fetchMarketSnapshot)
    //    и время (fake clock). Тесты работают на ИЗОЛИРОВАННОМ состоянии клиента, оригинальное состояние восстанавливается.
    // =========================================================================
    const STAGE_A_PRISTINE = (() => {
      const o = {};
      for (const [k, v] of Object.entries(BybitWsClient.state)) {
        if (v instanceof Map) o[k] = { t: 'map' };
        else if (v instanceof Set) o[k] = { t: 'set' };
        else if (typeof WeakSet !== 'undefined' && v instanceof WeakSet) o[k] = { t: 'weakset' };
        else if (Array.isArray(v)) o[k] = { t: 'arr', v: v.slice() };
        else o[k] = { t: 'val', v };
      }
      return o;
    })();

    return {
      async runAll(opts = {}) {
        if (OKX_PREVIEW) return { rejected: true, reason: 'Stage A Bybit mock suite requires the Bybit adapter', results: [], totals: { total: 0, passed: 0, failed: 0 } };
        // Блокировка: второй (в том числе параллельный) вызов отклоняется, не затрагивая работающий прогон.
        if (state.selfTestRunning) {
          return { rejected: true, reason: 'StageASelfTest уже выполняется', results: [], totals: { total: 0, passed: 0, failed: 0 } };
        }
        state.selfTestRunning = true;

        const results = [];
        const cleanupErrors = [];
        let setupError = null;
        let loadAfterCleanup = false;
        const post = {};

        // ---- Сохранение исходного окружения (до любых изменений; сами сохранения не имеют побочных эффектов) ----
        const OrigWS = window.WebSocket;
        const origFetch = BybitAdapter.fetchMarketSnapshot;           // исходная ссылка, без bind
        const origHooks = { onStatus: BybitWsClient.hooks.onStatus, onRecovered: BybitWsClient.hooks.onRecovered, onTicker: BybitWsClient.hooks.onTicker, onKline: BybitWsClient.hooks.onKline };
        const CFG_KEYS = ['pingIntervalMs', 'pongTimeoutMs', 'streamAliveMs', 'stallMs', 'degradedMisses', 'timerGapMs', 'resumeGraceMs',
          'connectTimeoutMs', 'stableResetMs', 'lateWindowMs', 'maxTimedOutPings', 'subAckTimeoutMs', 'subRetryMax',
          'reconnectBaseMs', 'reconnectMaxMs', 'maxAbandonedTracked'];
        const origCfg = {};
        for (const k of CFG_KEYS) origCfg[k] = BybitWsClient[k];
        const origClientState = BybitWsClient.state;
        const origSnapshots = state.snapshotsByKey;
        const origToken = state.pendingSyncToken;
        const origSymbol = state.symbol;
        const origInterval = state.interval;
        const origWasRecovering = origClientState.recovering;
        const origEverOpened = origClientState.everOpened;
        const origDateNow = Date.now;
        const origTimers = { setTimeout: window.setTimeout, clearTimeout: window.clearTimeout, setInterval: window.setInterval, clearInterval: window.clearInterval };
        const origVisDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
        const origOnLineDesc = Object.getOwnPropertyDescriptor(navigator, 'onLine');
        let clockInstalled = false;
        let envChanged = false;

        // ---- Mock WebSocket ----
        class MockWebSocket {
          static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
          constructor(url) {
            this.url = url;
            this.readyState = MockWebSocket.CONNECTING;
            this.sent = [];
            this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
            MockWebSocket.instances.push(this);
          }
          send(data) { this.sent.push(JSON.parse(data)); }
          // closeMode: 'sync' — onclose сразу; 'manual' — CLOSING, onclose только по emitClose();
          //            'silent' — CLOSED, onclose не придёт; 'hang' — CLOSING навсегда, onclose не придёт
          close(code = 1000, reason = '') {
            if (this.readyState === MockWebSocket.CLOSED) return;
            const mode = MockWebSocket.closeMode;
            if (mode === 'sync') { this.readyState = MockWebSocket.CLOSED; if (typeof this.onclose === 'function') this.onclose({ code, reason, wasClean: true }); }
            else if (mode === 'silent') { this.readyState = MockWebSocket.CLOSED; }
            else { this.readyState = MockWebSocket.CLOSING; }
          }
          emitClose(code = 1000) { this.readyState = MockWebSocket.CLOSED; if (typeof this.onclose === 'function') this.onclose({ code, reason: '', wasClean: true }); }
          dropConnection() { this.readyState = MockWebSocket.CLOSED; if (typeof this.onclose === 'function') this.onclose({ code: 1006, reason: '', wasClean: false }); }
          triggerOpen() { this.readyState = MockWebSocket.OPEN; if (typeof this.onopen === 'function') this.onopen(); }
          triggerMessage(payload) { if (typeof this.onmessage === 'function') this.onmessage({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) }); }
        }
        MockWebSocket.instances = [];
        MockWebSocket.closeMode = 'sync';
        const lastWs = () => MockWebSocket.instances[MockWebSocket.instances.length - 1];
        const ackAll = (ws) => {
          for (const m of ws.sent) {
            if ((m.op === 'subscribe' || m.op === 'unsubscribe') && !m._acked) {
              m._acked = true;
              ws.triggerMessage({ op: m.op, req_id: m.req_id, success: true });
            }
          }
        };

        // ---- Fake clock (только на время прогона; восстанавливается в cleanup) ----
        const clock = {
          now: 0, seq: 0, timers: [],
          reset() { this.timers = []; this.now = origDateNow.call(Date); },
          install() {
            const c = this;
            Date.now = () => c.now;
            window.setTimeout = (fn, ms = 0) => { const id = ++c.seq; c.timers.push({ id, at: c.now + Math.max(0, ms || 0), fn, every: null }); return id; };
            window.setInterval = (fn, ms = 0) => { const id = ++c.seq; const e = Math.max(1, ms || 1); c.timers.push({ id, at: c.now + e, fn, every: e }); return id; };
            window.clearTimeout = window.clearInterval = (id) => { c.timers = c.timers.filter((t) => t.id !== id); };
            clockInstalled = true;
          },
          uninstall() {
            Date.now = origDateNow;
            window.setTimeout = origTimers.setTimeout; window.clearTimeout = origTimers.clearTimeout;
            window.setInterval = origTimers.setInterval; window.clearInterval = origTimers.clearInterval;
            clockInstalled = false;
          },
          // Имитация «замёрзших» таймеров (пауза страницы): время прыгает вперёд, просроченные таймеры срабатывают с опозданием
          starve(ms) {
            const newNow = this.now + ms;
            for (const t of this.timers) if (t.at < newNow) t.at = newNow;
            this.now = newNow;
          },
          advance(ms) {
            const target = this.now + ms;
            for (;;) {
              let next = null;
              for (const t of this.timers) if (t.at <= target && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
              if (!next) break;
              this.now = next.at;
              if (next.every) next.at += next.every; else this.timers = this.timers.filter((t) => t !== next);
              try { next.fn(); } catch (e) { console.error('[StageASelfTest] fake timer', e); }
            }
            this.now = target;
          }
        };
        const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

        // ---- Управляемый REST mock (подменяет только BybitAdapter.fetchMarketSnapshot; loadAndAnalyze — настоящий) ----
        const rest = { calls: [], script: [], ignoreAbort: false };
        const makeDataset = (symbol, interval) => {
          const step = BybitAdapter.intervalToMs(interval);
          const nowMs = Date.now();
          const lastOpen = Math.floor(nowMs / step) * step;
          const rows = [];
          for (let i = 0; i < 160; i++) {
            const ts = lastOpen - i * step;
            const base = 60000 + 400 * Math.sin((159 - i) / 7) + (159 - i) * 3;
            const o = base, c = base + 50 * Math.cos((159 - i) / 3);
            const volume = 100;
            rows.push([String(ts), o.toFixed(2), (Math.max(o, c) + 40).toFixed(2), (Math.min(o, c) - 40).toFixed(2), c.toFixed(2), String(volume), (volume * c).toFixed(2)]);
          }
          return BybitAdapter.normalize(rows, {
            symbol, interval, hostUsed: 'selftest-mock (СИМУЛЯЦИЯ)', serverTimeMs: nowMs,
            providerServerTimeMs: nowMs, timeSource: 'provider', clockSkewMs: 0, requestedCount: 160,
            tickerStatus: { available: false, price: null, timeMs: null, hostUsed: 'selftest-mock', error: 'симуляция StageASelfTest' }
          });
        };
        const mockFetch = (symbol, interval, signal) => {
          const call = { symbol, interval, signal, status: 'pending', token: state.pendingSyncToken ? Object.assign({}, state.pendingSyncToken) : null };
          rest.calls.push(call);
          const mode = rest.script.length ? rest.script.shift() : 'ok';
          return new Promise((resolve, reject) => {
            call.resolve = () => { if (call.status !== 'pending') return; call.status = 'resolved'; resolve(makeDataset(symbol, interval)); };
            call.reject = (e) => { if (call.status !== 'pending') return; call.status = 'rejected'; reject(e); };
            if (!rest.ignoreAbort && signal) {
              signal.addEventListener('abort', () => { if (call.status === 'pending') { call.status = 'aborted'; reject(new DOMException('Aborted', 'AbortError')); } });
            }
            if (mode === 'ok') call.resolve();
            else if (mode === 'err') call.reject(new Error('mock REST error'));
            else if (mode === 'abort') call.reject(new DOMException('Aborted', 'AbortError'));
            // 'defer' — ждём ручного call.resolve()/call.reject()
          });
        };

        const spyOn = (obj, name, log) => {
          const orig = obj[name];
          obj[name] = function (...a) { log.push(a); return orig.apply(this, a); };
          return () => { obj[name] = orig; };
        };
        const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
        const freshClientState = () => {
          const st = {};
          for (const [k, d] of Object.entries(STAGE_A_PRISTINE)) {
            if (d.t === 'map') st[k] = new Map();
            else if (d.t === 'set') st[k] = new Set();
            else if (d.t === 'weakset') st[k] = new WeakSet();
            else if (d.t === 'arr') st[k] = d.v.slice();
            else st[k] = d.v;
          }
          return st;
        };
        const resetPerTest = () => {
          try { BybitWsClient.stop(true); } catch (_) {}
          clock.reset();
          MockWebSocket.instances.length = 0;
          MockWebSocket.closeMode = 'sync';
          BybitWsClient.state = freshClientState();
          BybitWsClient.hooks.onStatus = null;
          BybitWsClient.hooks.onTicker = null;
          BybitWsClient.hooks.onKline = null;
          BybitWsClient.hooks.onRecovered = origHooks.onRecovered;     // настоящий хук приложения → настоящий loadAndAnalyze
          for (const k of CFG_KEYS) BybitWsClient[k] = origCfg[k];
          BybitWsClient.configure({ pingIntervalMs: 20000, pongTimeoutMs: 5000, stallMs: 30000, reconnectBaseMs: 100, reconnectMaxMs: 1000, subAckTimeoutMs: 2000, subRetryMax: 2, timerGapMs: 3000, resumeGraceMs: 0 });
          if (state.activeController) { try { state.activeController.abort(new Error('StageASelfTest')); } catch (_) {} state.activeController = null; }
          state.pendingSyncToken = null;
          state.snapshotsByKey = new Map();
          state.symbol = 'BTCUSDT';
          state.interval = '240';
          rest.calls.length = 0; rest.script.length = 0; rest.ignoreAbort = false;
        };
        const record = async (name, fn) => {
          const restoreList = [];
          try {
            resetPerTest();
            await fn(restoreList);
            results.push({ name, passed: true });
          } catch (err) {
            results.push({ name, passed: false, error: err && err.message ? err.message : String(err) });
          } finally {
            for (const r of restoreList.reverse()) { try { r(); } catch (_) {} }
            try { BybitWsClient.stop(true); } catch (_) {}
          }
        };
        // Реальный сценарий: соединение установлено и подтверждено → обрыв → переподключение → новый сокет открыт (ACK не отправлен)
        const connectAndDrop = () => {
          BybitWsClient.start('BTCUSDT', '240');
          const ws1 = lastWs(); ws1.triggerOpen(); ackAll(ws1);
          ws1.dropConnection();
          clock.advance(BybitWsClient.reconnectMaxMs + 10);
          const ws2 = lastWs();
          assert(ws2 !== ws1, 'После обрыва должен создаться новый сокет');
          ws2.triggerOpen();
          return ws2;
        };
        const S = () => BybitWsClient.state;

        try {
          // ---- Подготовка окружения (всё под try/finally: любая ошибка здесь не оставит блокировку) ----
          envChanged = true;
          const realSockets = [origClientState.ws, ...Array.from(origClientState.abandoned)].filter(Boolean);
          BybitWsClient.hooks.onStatus = null;
          BybitWsClient.hooks.onTicker = null;
          BybitWsClient.hooks.onKline = null;
          if (state.activeController) { state.activeController.abort(new Error('Запущен StageASelfTest')); state.activeController = null; }
          stopPeriodicPoll();
          BybitWsClient.stop(true);
          // события close настоящих сокетов не должны попасть в изолированное тестовое состояние
          for (const w of realSockets.concat(Array.from(origClientState.abandoned))) { try { w.onclose = null; } catch (_) {} }
          if (opts.inject === 'setup') throw new Error('inject: ошибка подготовки');
          window.WebSocket = MockWebSocket;
          BybitAdapter.fetchMarketSnapshot = mockFetch;
          clock.reset();
          clock.install();

          // ===================== B1-D: live market-data transport =====================
          await record('B1-D. Symbol switch requires a new ticker snapshot', () => {
            const events = [];
            BybitWsClient.hooks.onTicker = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const cachedEth = BybitWsClient._getTickerEntry('ETHUSDT');
            cachedEth.state = { symbol: 'ETHUSDT', lastPrice: '5000' };
            cachedEth.snapshotReceived = true;
            cachedEth.ready = true;
            cachedEth.csLast = 99;
            BybitWsClient.setSubscription('ETHUSDT', '240');
            assert(cachedEth.state === null && !cachedEth.snapshotReceived && !cachedEth.ready && cachedEth.csLast === null,
              'Кэш предыдущей подписки ETH должен быть сброшен');
            ws.triggerMessage({
              topic: 'tickers.ETHUSDT', type: 'delta', cs: 100, ts: Date.now() + 1,
              data: { lastPrice: '5001' }
            });
            assert(events.length === 0, 'Delta до нового snapshot не должна оживить старую цену');
            ws.triggerMessage({
              topic: 'tickers.ETHUSDT', type: 'snapshot', cs: 1, ts: Date.now() + 2,
              data: { symbol: 'ETHUSDT', lastPrice: '5002' }
            });
            assert(events.length === 1 && events[0].lastPrice === 5002, 'Новый snapshot должен открыть поток ETH');
          });

          await record('B1-D. Ticker snapshot and delta emit only validated lastPrice', () => {
            const events = [];
            BybitWsClient.hooks.onTicker = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 10, ts: Date.now() + 1,
              data: { symbol: 'BTCUSDT', lastPrice: '60000', markPrice: '60010', indexPrice: '60020' }
            });
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'delta', cs: 11, ts: Date.now() + 2,
              data: { volume24h: '12345' }
            });
            assert(events.length === 1, 'Delta без lastPrice не должна создавать новое событие цены');
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'delta', cs: 12, ts: Date.now() + 3,
              data: { lastPrice: '60001' }
            });
            assert(events.length === 2, 'Ожидались snapshot и delta с новым lastPrice');
            assert(events[0].lastPrice === 60000 && events[1].lastPrice === 60001, 'В callback должен попадать lastPrice');
            assert(events[1].symbol === 'BTCUSDT' && events[1].connGen === S().connGen, 'Должны сохраняться symbol и generation');
          });

          await record('B1-D. Older ticker provider event time is rejected even when cs increases', () => {
            const events = [];
            BybitWsClient.hooks.onTicker = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const now = Date.now();
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 10, ts: now + 2,
              data: { symbol: 'BTCUSDT', lastPrice: '60010' }
            });
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'delta', cs: 11, ts: now + 1,
              data: { lastPrice: '59990' }
            });
            const entry = BybitWsClient._getTickerEntry('BTCUSDT');
            assert(events.length === 1 && events[0].lastPrice === 60010,
              'Older provider-time ticker must not reach the live bridge even with a larger cs');
            assert(entry.state.lastPrice === '60010' && entry.providerEventTimeMs === now + 2,
              'Older provider-time ticker must not roll back cached price or event-time watermark');
            assert(S().invalidStreamMessages === 1,
              'Out-of-order provider event time must be counted as an invalid stream message');
          });

          await record('B1-D. Ticker without provider event timestamp is rejected before state mutation', () => {
            const events = [];
            BybitWsClient.hooks.onTicker = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 1,
              data: { symbol: 'BTCUSDT', lastPrice: '60001' }
            });
            const entry = BybitWsClient._getTickerEntry('BTCUSDT');
            assert(events.length === 0 && entry.state === null && entry.ready === false,
              'Ticker without provider msg.ts must not reach the live bridge or mutate ticker state');
            assert(S().invalidStreamMessages === 1,
              'Missing ticker provider event time must be counted as an invalid stream message');
          });

          await record('B1-D. Ticker delta before snapshot is not emitted', () => {
            const events = [];
            BybitWsClient.hooks.onTicker = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'delta', cs: 1, ts: Date.now() + 1,
              data: { lastPrice: '60001' }
            });
            assert(events.length === 0, 'Delta до snapshot не должна попасть в live bridge');
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 2, ts: Date.now() + 2,
              data: { symbol: 'BTCUSDT', lastPrice: '60002' }
            });
            assert(events.length === 1 && events[0].lastPrice === 60002, 'После snapshot должен прийти валидный ticker');
          });

          await record('B1-D. Valid kline event is normalized with finality but not promoted to analytics', () => {
            const events = [];
            BybitWsClient.hooks.onKline = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const step = BybitAdapter.intervalToMs('240');
            const start = Math.floor(Date.now() / step) * step;
            ws.triggerMessage({
              topic: 'kline.240.BTCUSDT', type: 'snapshot', ts: Date.now(),
              data: [{ start: String(start), end: String(start + step - 1), interval: '240',
                open: '60000', high: '60100', low: '59900', close: '60050',
                volume: '12', turnover: '720600', confirm: false }]
            });
            assert(events.length === 1 && events[0].valid, 'Валидная свеча должна быть передана');
            assert(events[0].candle.ts === start && events[0].candle.confirmed === false, 'Нужны timestamp и явный статус незакрытой свечи');
            assert(events[0].candle.closeTs === start + step, 'closeTs должен быть эксклюзивной границей свечи');
          });

          await record('B1-D. Kline without provider event timestamp is rejected fail-closed', () => {
            const events = [];
            BybitWsClient.hooks.onKline = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const step = BybitAdapter.intervalToMs('240');
            const start = Math.floor(Date.now() / step) * step;
            ws.triggerMessage({
              topic: 'kline.240.BTCUSDT', type: 'snapshot',
              data: [{ start: String(start), end: String(start + step - 1), interval: '240',
                open: '60000', high: '60100', low: '59900', close: '60050',
                volume: '12', turnover: '720600', confirm: false }]
            });
            assert(events.length === 1 && events[0].valid === false,
              'Kline without provider msg.ts must be rejected before reaching the live chart bridge');
            assert(events[0].reason.includes('provider event timestamp') && S().invalidStreamMessages === 1,
              'Missing provider event time must be diagnosed and counted as an invalid stream message');
          });

          await record('B1-D. In-flight messages from the previous symbol/timeframe are dropped', () => {
            const tickerEvents = [];
            const klineEvents = [];
            BybitWsClient.hooks.onTicker = (event) => tickerEvents.push(event);
            BybitWsClient.hooks.onKline = (event) => klineEvents.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);

            BybitWsClient.setSubscription('BTCUSDT', '60');
            ackAll(ws);
            const droppedAfterTfSwitch = S().staleMessagesDropped;
            ws.triggerMessage({ topic: 'kline.240.BTCUSDT', type: 'snapshot', ts: Date.now(), data: [] });
            assert(S().staleMessagesDropped === droppedAfterTfSwitch + 1 && klineEvents.length === 0,
              'A delayed kline from the previous timeframe must be dropped after timeframe switch');

            BybitWsClient.setSubscription('ETHUSDT', '60');
            ackAll(ws);
            const droppedAfterSymbolSwitch = S().staleMessagesDropped;
            ws.triggerMessage({
              topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 2, ts: Date.now(),
              data: { symbol: 'BTCUSDT', lastPrice: '65000' }
            });
            ws.triggerMessage({ topic: 'kline.60.BTCUSDT', type: 'snapshot', ts: Date.now(), data: [] });
            assert(S().staleMessagesDropped === droppedAfterSymbolSwitch + 2 && tickerEvents.length === 0 && klineEvents.length === 0,
              'Delayed ticker and kline messages from the previous symbol must be dropped');

            const step = BybitAdapter.intervalToMs('60');
            const start = Math.floor(Date.now() / step) * step;
            ws.triggerMessage({
              topic: 'tickers.ETHUSDT', type: 'snapshot', cs: 1, ts: Date.now(),
              data: { symbol: 'ETHUSDT', lastPrice: '3000' }
            });
            ws.triggerMessage({
              topic: 'kline.60.ETHUSDT', type: 'snapshot', ts: Date.now(),
              data: [{ start: String(start), end: String(start + step - 1), interval: '60',
                open: '2990', high: '3010', low: '2980', close: '3000',
                volume: '5', turnover: '15000', confirm: false }]
            });
            assert(tickerEvents.length === 1 && tickerEvents[0].symbol === 'ETHUSDT',
              'The current symbol ticker must work after switching');
            assert(klineEvents.length === 1 && klineEvents[0].valid && klineEvents[0].symbol === 'ETHUSDT' &&
              klineEvents[0].interval === '60',
              'The current symbol/timeframe kline must work after switching');
          });

          await record('B1-D. Live caches from the previous recovery cycle are invalidated after reconnect', (restoreList) => {
            const savedTicker = state.liveTicker;
            const savedKline = state.liveKline;
            restoreList.push(() => { state.liveTicker = savedTicker; state.liveKline = savedKline; });
            BybitWsClient.start('BTCUSDT', '240');
            const ws1 = lastWs(); ws1.triggerOpen(); ackAll(ws1);
            const wsState = BybitWsClient.state;
            const oldRecoveryGen = wsState.recoveryGen;
            const oldConnGen = wsState.connGen;
            const now = Date.now();
            state.liveTicker = Object.freeze({
              symbol: 'BTCUSDT', lastPrice: 60000,
              providerEventTimeMs: now, receivedAtMs: now,
              connGen: oldConnGen, recoveryGen: oldRecoveryGen
            });
            state.liveKline = Object.freeze({
              symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ts: 1, closeTs: 2, open: 10, high: 11, low: 9, close: 10, volume: 1, turnover: 10, confirmed: false }),
              providerEventTimeMs: now, receivedAtMs: now,
              connGen: oldConnGen, recoveryGen: oldRecoveryGen
            });
            const initialTickerEntry = BybitWsClient._getTickerEntry('BTCUSDT');
            initialTickerEntry.ready = true;
            initialTickerEntry.snapshotReceived = true;
            initialTickerEntry.state = { symbol: 'BTCUSDT', lastPrice: '60000' };
            assert(freshLiveTicker() === state.liveTicker && freshLiveKline() === state.liveKline,
              'Current recovery-cycle caches should be fresh while their socket/topics are active');

            ws1.dropConnection();
            assert(wsState.recoveryGen > oldRecoveryGen, 'A normal socket close must advance recoveryGen');
            clock.advance(BybitWsClient.reconnectMaxMs + 10);
            const ws2 = lastWs();
            assert(ws2 !== ws1, 'Reconnect must create a new WebSocket instance');
            ws2.triggerOpen(); ackAll(ws2);
            assert(wsState.connGen === oldConnGen,
              'This regression specifically covers automatic reconnects that retain connGen');
            const tickerEntry = wsState.tickerBySymbol.get('BTCUSDT');
            tickerEntry.ready = true;
            tickerEntry.snapshotReceived = true;
            tickerEntry.state = { symbol: 'BTCUSDT', lastPrice: '60001' };
            assert(freshLiveTicker() === null,
              'A ticker cache from the previous recovery cycle must not become fresh after new topic ACK');
            assert(freshLiveKline() === null,
              'A kline cache from the previous recovery cycle must not be replayed after reconnect');
          });

          await record('B1-D. Stale WS ticker and kline are ignored; REST price fallback is shown', (restoreList) => {
            const wsState = BybitWsClient.state;
            const saved = {
              liveTicker: state.liveTicker,
              liveKline: state.liveKline,
              snapshotsByKey: state.snapshotsByKey,
              tickerBySymbol: wsState.tickerBySymbol,
              status: wsState.status,
              connGen: wsState.connGen, recoveryGen: wsState.recoveryGen,
              confirmedTopics: new Set(wsState.confirmedTopics),
              livePriceText: document.getElementById('livePrice').textContent,
              sourceText: document.getElementById('priceSourceLabel').textContent,
              sourceClass: document.getElementById('priceSourceLabel').className
            };
            restoreList.push(() => {
              state.liveTicker = saved.liveTicker;
              state.liveKline = saved.liveKline;
              state.snapshotsByKey = saved.snapshotsByKey;
              wsState.tickerBySymbol = saved.tickerBySymbol;
              wsState.status = saved.status;
              wsState.connGen = saved.connGen;
              wsState.confirmedTopics.clear();
              for (const topic of saved.confirmedTopics) wsState.confirmedTopics.add(topic);
              document.getElementById('livePrice').textContent = saved.livePriceText;
              document.getElementById('priceSourceLabel').textContent = saved.sourceText;
              document.getElementById('priceSourceLabel').className = saved.sourceClass;
            });
            wsState.status = 'open';
            wsState.tickerBySymbol = new Map();
            wsState.confirmedTopics.add('tickers.BTCUSDT');
            wsState.confirmedTopics.add('kline.240.BTCUSDT');
            const entry = BybitWsClient._getTickerEntry('BTCUSDT');
            entry.ready = true;
            entry.state = { symbol: 'BTCUSDT', lastPrice: '70000' };
            const now = Date.now();
            state.liveTicker = Object.freeze({
              symbol: 'BTCUSDT', lastPrice: 70000,
              providerEventTimeMs: now - LIVE_TICKER_STALE_MS - 1,
              receivedAtMs: now - LIVE_TICKER_STALE_MS - 1,
              connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            state.liveKline = Object.freeze({
              symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ts: 1, closeTs: 2, open: 10, high: 11, low: 9, close: 10, volume: 1, turnover: 10, confirmed: false }),
              providerEventTimeMs: now - LIVE_KLINE_STALE_MS - 1,
              receivedAtMs: now - LIVE_KLINE_STALE_MS - 1,
              connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            const restPrice = 65000;
            state.snapshotsByKey = new Map([[makeKey('BTCUSDT', '240'), {
              dataset: { prices: { currentMarketPrice: restPrice, currentPriceSource: 'Bybit REST' } }
            }]]);
            assert(freshLiveTicker() === null, 'Ticker older than the live freshness limit must not be treated as current');
            assert(freshLiveKline() === null, 'Kline older than the live freshness limit must not be replayed');
            renderLivePrice(false);
            assert(document.getElementById('livePrice').textContent === fmtPrice(restPrice),
              'When WS ticker is stale, the displayed price must fall back to the latest REST price');
            assert(document.getElementById('priceSourceLabel').textContent.includes('Bybit REST') &&
              document.getElementById('priceSourceLabel').textContent.includes('WS устарел'),
              'The fallback source must identify REST and explicitly mark the WS ticker as stale');
          });

          await record('B1-D. REST reconciliation re-evaluates ticker after discarding an older WS kline', (restoreList) => {
            const wsState = BybitWsClient.state;
            const saved = {
              liveTicker: state.liveTicker,
              liveKline: state.liveKline,
              tickerBySymbol: wsState.tickerBySymbol,
              status: wsState.status,
              connGen: wsState.connGen, recoveryGen: wsState.recoveryGen,
              confirmedTopics: new Set(wsState.confirmedTopics)
            };
            restoreList.push(() => {
              state.liveTicker = saved.liveTicker;
              state.liveKline = saved.liveKline;
              wsState.tickerBySymbol = saved.tickerBySymbol;
              wsState.status = saved.status;
              wsState.connGen = saved.connGen;
              wsState.confirmedTopics.clear();
              for (const topic of saved.confirmedTopics) wsState.confirmedTopics.add(topic);
            });
            wsState.status = 'open';
            wsState.tickerBySymbol = new Map();
            wsState.confirmedTopics.add('tickers.BTCUSDT');
            wsState.confirmedTopics.add('kline.240.BTCUSDT');
            const entry = BybitWsClient._getTickerEntry('BTCUSDT');
            entry.ready = true;
            entry.snapshotReceived = true;
            const now = Date.now();
            state.liveTicker = Object.freeze({
              symbol: 'BTCUSDT', lastPrice: 60050,
              providerEventTimeMs: now - 1500,
              receivedAtMs: now - 100,
              connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            state.liveKline = Object.freeze({
              symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ts: 1, closeTs: 2, open: 60000, high: 60100, low: 59900, close: 60020, volume: 1, turnover: 60000, confirmed: false }),
              providerEventTimeMs: now - 1000,
              receivedAtMs: now - 100,
              connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            assert(freshLiveTicker() === null,
              'Ticker older than cached WS kline must initially be ineligible');
            const result = reapplyLiveKlineAfterRest({
              symbol: 'BTCUSDT', interval: '240',
              providerServerTimeMs: now - 500
            });
            assert(result === null && state.liveKline === null,
              'A REST snapshot newer than the cached kline must discard that kline');
            const latestTicker = freshLiveTicker('BTCUSDT');
            assert(latestTicker && latestTicker.lastPrice === 60050,
              'After discarding the old kline, the still-fresh ticker must become eligible');
          });

          await record('B1-D. Malformed kline is rejected and requests reconciliation', () => {
            const events = [];
            BybitWsClient.hooks.onKline = (event) => events.push(event);
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const step = BybitAdapter.intervalToMs('240');
            const start = Math.floor(Date.now() / step) * step;
            ws.triggerMessage({
              topic: 'kline.240.BTCUSDT', type: 'snapshot', ts: Date.now(),
              data: [{ start: String(start), end: String(start + step - 1), interval: '240',
                open: '60000', high: '59900', low: '60100', close: '60050',
                volume: '12', turnover: '720600', confirm: false }]
            });
            assert(events.length === 1 && events[0].valid === false, 'OHLC contradiction must be rejected');
            assert(S().invalidStreamMessages === 1, 'Invalid stream counter must increase');
          });

          await record('B1-D. Invalid kline invalidates the previous WS candle cache before REST reconciliation', (restoreList) => {
            const savedLiveKline = state.liveKline;
            const savedReconcileTimer = state.liveReconcileTimer;
            if (savedReconcileTimer !== null) clearTimeout(savedReconcileTimer);
            state.liveReconcileTimer = null;
            restoreList.push(() => {
              if (state.liveReconcileTimer !== null) clearTimeout(state.liveReconcileTimer);
              state.liveReconcileTimer = savedReconcileTimer;
              state.liveKline = savedLiveKline;
            });
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const now = Date.now();
            state.liveKline = Object.freeze({
              symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ts: 1, closeTs: 2, open: 60000, high: 60100, low: 59900, close: 60020, volume: 1, turnover: 60000, confirmed: false }),
              providerEventTimeMs: now - 100,
              receivedAtMs: now - 50,
              connGen: S().connGen,
              recoveryGen: S().recoveryGen
            });
            handleLiveKline({
              valid: false, symbol: 'BTCUSDT', interval: '240',
              reason: 'invalid provider event timestamp',
              receivedAtMs: now, connGen: S().connGen, recoveryGen: S().recoveryGen
            });
            assert(state.liveKline === null,
              'An invalid kline event must invalidate the previously cached WS candle before REST reconciliation');
            assert(state.liveReconcileTimer !== null,
              'An invalid kline event must still schedule REST reconciliation');

            // A structurally unapplyable gap must also invalidate the cache.
            const savedChart = {
              candles: chart.candles,
              closedCount: chart.closedCount,
              analysis: chart.analysis,
              marketPrice: chart.marketPrice
            };
            restoreList.push(() => {
              chart.candles = savedChart.candles;
              chart.closedCount = savedChart.closedCount;
              chart.analysis = savedChart.analysis;
              chart.marketPrice = savedChart.marketPrice;
              chart.render();
            });
            const step = BybitAdapter.intervalToMs('240');
            const base = { ts: 1, closeTs: 1 + step, open: 60000, high: 60100, low: 59900, close: 60020, volume: 1, turnover: 60000, confirmed: true };
            chart.candles = [base];
            chart.closedCount = 1;
            state.liveKline = Object.freeze({
              symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ...base }),
              providerEventTimeMs: now - 50,
              receivedAtMs: now - 25,
              connGen: S().connGen,
              recoveryGen: S().recoveryGen
            });
            handleLiveKline({
              valid: true, symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ...base, ts: base.ts + step * 2, closeTs: base.closeTs + step * 2 }),
              providerEventTimeMs: now, receivedAtMs: now,
              connGen: S().connGen, recoveryGen: S().recoveryGen
            });
            assert(state.liveKline === null,
              'A kline gap must invalidate the previous WS candle cache before REST reconciliation');
          });

          await record('B1-D. Chart live upsert changes forming candle without changing closed count', (restoreList) => {
            const saved = {
              candles: chart.candles.slice(), closedCount: chart.closedCount, analysis: chart.analysis,
              marketPrice: chart.marketPrice, visibleCount: chart.visibleCount, offsetFromEnd: chart.offsetFromEnd
            };
            const savedLiveKline = state.liveKline;
            const savedLiveTicker = state.liveTicker;
            const wsState = BybitWsClient.state;
            const savedTickerBySymbol = wsState.tickerBySymbol;
            const savedWsStatus = wsState.status;
            const savedWsConnGen = wsState.connGen;
            const savedConfirmedTopics = new Set(wsState.confirmedTopics);
            restoreList.push(() => {
              chart.setData(saved.candles, saved.closedCount, saved.analysis, saved.marketPrice);
              chart.visibleCount = saved.visibleCount;
              chart.offsetFromEnd = saved.offsetFromEnd;
              chart.render();
              state.liveKline = savedLiveKline;
              state.liveTicker = savedLiveTicker;
              wsState.tickerBySymbol = savedTickerBySymbol;
              wsState.status = savedWsStatus;
              wsState.connGen = savedWsConnGen;
              wsState.confirmedTopics.clear();
              for (const topic of savedConfirmedTopics) wsState.confirmedTopics.add(topic);
            });
            const base = [
              { ts: 1000, closeTs: 2000, open: 10, high: 11, low: 9, close: 10, volume: 1, turnover: 10 },
              { ts: 2000, closeTs: 3000, open: 10, high: 11, low: 9, close: 10, volume: 1, turnover: 10 }
            ];
            chart.setData(base, 1, null, 10);
            const tickerMoved = chart.updateFormingCandleFromTicker(11.5);
            assert(tickerMoved && chart.candles[1].close === 11.5 && chart.candles[1].high === 11.5,
              'Ticker price must update the visible forming candle close/high');
            assert(chart.candles[1].volume === 1 && chart.closedCount === 1,
              'Ticker fallback must preserve REST volume and the closed-candle boundary');
            const tickerLowMoved = chart.updateFormingCandleFromTicker(8.5);
            assert(tickerLowMoved && chart.candles[1].low === 8.5 && chart.candles[1].close === 8.5,
              'Ticker price must extend the forming candle low and update close');
            const formingBullStyle = chart.candleVisualStyle({ open: 10, close: 11 }, true);
            const formingBearStyle = chart.candleVisualStyle({ open: 10, close: 9 }, true);
            assert(formingBullStyle.bodyColor.includes('34,197,94') && formingBearStyle.bodyColor.includes('239,68,68'),
              'Forming candle must use live bullish/bearish colors instead of muted neutral brown/gray');
            // Restore the REST baseline before testing an independent kline update.
            chart.setData(base, 1, null, 10);
            const updated = chart.upsertLiveCandle({
              ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 11, volume: 2, turnover: 22, confirmed: false
            }, 1000);
            assert(updated.status === 'updated' && chart.candles[1].close === 11, 'Текущая свеча должна обновиться');
            assert(chart.closedCount === 1, 'WS update не должен менять число закрытых свечей для аналитики');
            wsState.status = 'open';
            wsState.confirmedTopics.add('kline.240.BTCUSDT');
            const replayEvent = Object.freeze({
              symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 11, volume: 2, turnover: 22, confirmed: false }),
              providerEventTimeMs: 5000, receivedAtMs: Date.now(), connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            state.liveKline = replayEvent;
            chart.setData(base, 1, null, 10);
            handleLiveKline({
              valid: true, symbol: 'BTCUSDT', interval: '240',
              candle: Object.freeze({ ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 10.5, volume: 2, turnover: 21, confirmed: false }),
              providerEventTimeMs: 4500, receivedAtMs: Date.now(), connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            assert(chart.candles[1].close === 10 && state.liveKline.providerEventTimeMs === 5000,
              'An older same-candle WS event time must not roll back the accepted OHLCV state');
            const replayed = reapplyLiveKlineAfterRest({ symbol: 'BTCUSDT', interval: '240', providerServerTimeMs: 4000 });
            assert(replayed && replayed.status === 'updated' && chart.candles[1].volume === 2 && chart.candles[1].high === 12,
              'A newer WS kline must restore its OHLCV after an older REST snapshot replaces chart data');
            chart.setData(base, 1, null, 10);
            const notReplayed = reapplyLiveKlineAfterRest({ symbol: 'BTCUSDT', interval: '240', providerServerTimeMs: 6000 });
            assert(notReplayed === null && chart.candles[1].volume === 1 && state.liveKline === null,
              'A WS kline older than the REST provider time must not overwrite the REST candle and must be discarded');
            state.liveKline = replayEvent;
            const noProviderTime = reapplyLiveKlineAfterRest({ symbol: 'BTCUSDT', interval: '240' });
            assert(noProviderTime === null && chart.candles[1].volume === 1,
              'A WS kline must not be replayed when the REST snapshot has no provider time for ordering');
            state.liveKline = null;
            // Ticker and kline topics can be delivered out of order. Provider
            // timestamps keep an older event from regressing the forming close.
            wsState.tickerBySymbol = new Map();
            const tickerEntry = BybitWsClient._getTickerEntry('BTCUSDT');
            tickerEntry.ready = true;
            tickerEntry.state = { symbol: 'BTCUSDT', lastPrice: '11.5' };
            wsState.confirmedTopics.add('tickers.BTCUSDT');
            state.liveTicker = Object.freeze({
              symbol: 'BTCUSDT', lastPrice: 11.5, providerEventTimeMs: 6000,
              receivedAtMs: Date.now(), connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            chart.setData(base, 1, null, 10);
            const olderKline = {
              valid: true, symbol: 'BTCUSDT', interval: '240',
              candle: { ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 11.2, volume: 3, turnover: 33, confirmed: false },
              providerEventTimeMs: 5500, receivedAtMs: Date.now(), connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            };
            handleLiveKline(olderKline);
            assert(chart.candles[1].close === 11.5 && chart.candles[1].volume === 3,
              'An older kline event may update cumulative volume but must not regress a newer ticker close');
            state.liveKline = Object.freeze({
              symbol: 'BTCUSDT', interval: '240', candle: replayEvent.candle,
              providerEventTimeMs: 7000, receivedAtMs: Date.now(), connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            const tickerBeforeOlderEvent = state.liveTicker;
            assert(freshLiveTicker('BTCUSDT') === null,
              'A ticker older than the current kline provider time must not be surfaced as the current live price');
            handleLiveTicker({
              symbol: 'BTCUSDT', lastPrice: 10.5, providerEventTimeMs: 6500,
              receivedAtMs: Date.now(), connGen: wsState.connGen, recoveryGen: wsState.recoveryGen
            });
            assert(state.liveTicker === tickerBeforeOlderEvent,
              'An older ticker event must not overwrite a newer kline state');
            // Restore the original chart baseline before the independent
            // confirmed-candle immutability assertions below.
            chart.setData(base, 1, null, 10);
            state.liveKline = null;
            const confirmed = chart.upsertLiveCandle({
              ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 11, volume: 2, turnover: 22, confirmed: true
            }, 1000);
            assert(confirmed.status === 'updated' && chart.closedCount === 1, 'confirm не должен напрямую продвигать аналитическую границу закрытых свечей');
            const confirmedClose = chart.candles[1].close;
            assert(chart.updateFormingCandleFromTicker(12.5) === false && chart.candles[1].close === confirmedClose,
              'Ticker must not mutate a provider-confirmed candle before REST reconciliation');
            const lateDelta = chart.upsertLiveCandle({
              ts: 2000, closeTs: 3000, open: 10, high: 12.5, low: 9, close: 11.5, volume: 3, turnover: 33, confirmed: false
            }, 1000);
            assert(lateDelta.status === 'closed-candle' && chart.candles[1].close === confirmedClose && chart.candles[1].volume === 2,
              'Late same-candle WS delta must not rewrite a provider-confirmed candle');
            const confirmedDuplicate = chart.upsertLiveCandle({
              ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 11, volume: 2, turnover: 22, confirmed: true
            }, 1000);
            assert(confirmedDuplicate.status === 'duplicate' && chart.candles[1].close === confirmedClose,
              'An exact repeat of the confirmed candle should be harmless');
            const appended = chart.upsertLiveCandle({
              ts: 3000, closeTs: 4000, open: 11, high: 12, low: 10, close: 11.5, volume: 1, turnover: 11.5, confirmed: false
            }, 1000);
            assert(appended.status === 'appended' && chart.candles.length === 3, 'Следующая последовательная свеча должна добавиться');
            assert(chart.closedCount === 1, 'Добавление новой свечи не должно продвигать аналитическую границу закрытых свечей');
            chart.setData(base, 2, null, 10);
            const closedAttempt = chart.upsertLiveCandle({
              ts: 2000, closeTs: 3000, open: 10, high: 12, low: 9, close: 11, volume: 2, turnover: 22, confirmed: true
            }, 1000);
            assert(closedAttempt.status === 'closed-candle' && chart.candles[1].close === 10, 'Закрытая REST-свеча не должна изменяться WebSocket-событием');
            assert(chart.upsertLiveCandle({
              ts: 5000, closeTs: 6000, open: 11.5, high: 12, low: 11, close: 11.7, volume: 1, turnover: 11.7, confirmed: false
            }, 1000).status === 'gap', 'Пропуск свечи должен потребовать REST reconciliation');
          });

          // ===================== 1–4: ACK =====================
          await record('1. ACK с правильным req_id и op подтверждает подписку', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            const sub = ws.sent.find((m) => m.op === 'subscribe');
            assert(sub && sub.req_id, 'Не найден исходящий subscribe');
            const acksBefore = S().subAcks;
            ws.triggerMessage({ op: 'subscribe', req_id: sub.req_id, success: true });
            assert(!S().pendingSubs.has(sub.req_id), 'Запись должна удалиться из pendingSubs');
            assert(S().confirmedTopics.has('tickers.BTCUSDT') && S().confirmedTopics.has('kline.240.BTCUSDT'), 'Оба топика должны подтвердиться');
            assert(S().subAcks === acksBefore + 1, 'subAcks должен вырасти на 1');
          });

          await record('2. ACK с правильным req_id, но неправильным op игнорируется', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            const sub = ws.sent.find((m) => m.op === 'subscribe');
            const acksBefore = S().subAcks;
            ws.triggerMessage({ op: 'unsubscribe', req_id: sub.req_id, success: true });
            assert(S().pendingSubs.has(sub.req_id), 'Запись не должна удаляться при неверном op');
            assert(S().confirmedTopics.size === 0, 'Подписка не должна подтверждаться');
            assert(S().subAcks === acksBefore, 'subAcks не должен расти');
          });

          const ackWithoutReqId = (multi) => {
            const calls = [];
            BybitWsClient.hooks.onRecovered = (...a) => calls.push(a);
            // реальный путь: обрыв → recovery → новый сокет, чтобы проверить и отсутствие вызова recovery-обработчика
            const ws2 = connectAndDrop();
            if (multi) BybitWsClient._sendSub(ws2, 'subscribe', ['tickers.ETHUSDT']);
            const pendingBefore = Array.from(S().pendingSubs.keys());
            const confirmedBefore = Array.from(S().confirmedTopics);
            const acksBefore = S().subAcks;
            assert(pendingBefore.length === (multi ? 2 : 1), `Ожидалось pending=${multi ? 2 : 1}, получено ${pendingBefore.length}`);
            ws2.triggerMessage({ op: 'subscribe', success: true });
            ws2.triggerMessage({ op: 'unsubscribe', success: true });
            assert(JSON.stringify(Array.from(S().pendingSubs.keys())) === JSON.stringify(pendingBefore), 'pendingSubs не должен измениться');
            assert(JSON.stringify(Array.from(S().confirmedTopics)) === JSON.stringify(confirmedBefore), 'confirmedTopics не должен измениться');
            assert(S().subAcks === acksBefore, 'subAcks не должен расти');
            assert(calls.length === 0, 'Recovery-обработчик не должен вызываться');
            assert(S().resyncRequested === false, 'resyncRequested не должен выставляться');
          };
          await record('3. ACK без req_id игнорируется (одна pending-запись)', () => ackWithoutReqId(false));
          await record('4. ACK без req_id игнорируется (несколько pending-записей)', () => ackWithoutReqId(true));

          await record('4b. ACK с неизвестным req_id игнорируется', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            const before = S().pendingSubs.size, acks = S().subAcks;
            ws.triggerMessage({ op: 'subscribe', req_id: 'unknown-req', success: true });
            assert(S().pendingSubs.size === before && S().subAcks === acks && S().confirmedTopics.size === 0, 'Неизвестный req_id не должен ничего менять');
          });

          await record('4c. ACK от устаревшего subGen игнорируется', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            const sub = ws.sent.find((m) => m.op === 'subscribe');
            BybitWsClient.setSubscription('ETHUSDT', '60');      // subGen увеличивается, старый pending снимается
            const acks = S().subAcks;
            ws.triggerMessage({ op: 'subscribe', req_id: sub.req_id, success: true });
            assert(S().subAcks === acks, 'ACK устаревшего subGen не должен засчитываться');
            assert(!S().confirmedTopics.has('tickers.BTCUSDT'), 'Топик старой подписки не должен подтвердиться');
          });

          // ===================== 5–7: heartbeat (политика не менялась) =====================
          await record('5. Pong с корректным req_id подтверждает heartbeat', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            const ping = ws.sent.find((m) => m.op === 'ping');
            ws.triggerMessage({ op: 'ping', ret_msg: 'pong', req_id: ping.req_id, success: true });
            assert(S().awaitingPong === false && S().pongsConfirmed === 1, 'pong должен быть подтверждён по req_id');
          });

          await record('6. Pong без req_id при чистой истории — ambiguous, не подтверждает ping', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            assert(S().awaitingPong === true && S().lastPingReqId !== null, 'После open ожидается pong на первый ping');
            const beforeTimer = S().pongTimer;
            const beforeReqId = S().lastPingReqId;
            const beforeStreak = S().pongMissStreak;
            ws.triggerMessage({ op: 'pong' });
            assert(S().awaitingPong === true, 'awaitingPong не сбрасывается');
            assert(S().pongTimer === beforeTimer && S().lastPingReqId === beforeReqId, 'pongTimer и lastPingReqId сохраняются');
            assert(S().pongsConfirmed === 0 && S().pongsByExclusion === 0, 'Подтверждения нет (нет confirmed-by-exclusion)');
            assert(S().ambiguousPongs === 1 && S().pongNoEcho === 1, 'Классифицирован как ambiguous no-echo');
            assert(S().lastNoEchoPongAt === Date.now(), 'lastNoEchoPongAt обновлён');
            assert(S().pongMissStreak === beforeStreak, 'Серия пропусков не меняется');
          });

          await record('7. Запоздавший pong с req_id: late, серия пропусков не сбрасывается', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            const ping1 = ws.sent.find((m) => m.op === 'ping');
            clock.advance(BybitWsClient.pongTimeoutMs);
            assert(S().missedPongs === 1 && S().pongMissStreak === 1 && S().timedOutPings.length === 1, 'Первый ping должен просрочиться');
            ws.triggerMessage({ op: 'pong', req_id: ping1.req_id });
            assert(S().latePongs === 1, 'Должен засчитаться latePong');
            assert(S().pongMissStreak === 1, 'Запоздавший pong не должен сбрасывать серию пропусков');
            assert(S().pongsConfirmed === 0, 'Запоздавший pong не подтверждает heartbeat');
            assert(S().timedOutPings.length === 0, 'Совпавший просроченный ping должен сниматься');
          });

          // ===================== S6: heartbeat без эха req_id (сценарии времени: ping в t=0, 20, 40…; таймаут pong 5 с) =====================
          const hbStart = () => { BybitWsClient.start('BTCUSDT', '240'); const ws = lastWs(); ws.triggerOpen(); ackAll(ws); return { ws, t0: Date.now() }; };
          const at = (h, sec) => { const d = h.t0 + Math.round(sec * 1000) - Date.now(); assert(d >= 0, `Время ${sec} с уже прошло`); clock.advance(d); };
          const echoPong = (reqId) => ({ op: 'ping', ret_msg: 'pong', success: true, req_id: reqId });
          const eventTypes = () => S().events.map((e) => e.type);

          await record('7b. S6: ambiguous pong не подтверждает ping и сохраняет ожидание, pongTimer и lastPingReqId', () => {
            const h = hbStart();
            at(h, 6);
            assert(S().missedPongs === 1 && S().pongMissStreak === 1 && S().timedOutPings.length === 1, 'ping-1 должен быть пропущен');
            at(h, 21);
            assert(S().awaitingPong === true && S().lastPingReqId === 'ws-ping-2', 'ping-2 должен ожидать pong');
            const b = { gen: S().connGen, sockets: MockWebSocket.instances.length, conf: S().pongsConfirmed, excl: S().pongsByExclusion, rtt: S().lastRttMs, streak: S().pongMissStreak, missed: S().missedPongs, timedOut: S().timedOutPings.length };
            h.ws.triggerMessage({ op: 'pong' });
            assert(S().ambiguousPongs === 1, 'ambiguousPongs=1');
            assert(S().awaitingPong === true && S().pongTimer !== null && S().lastPingReqId === 'ws-ping-2', 'Ожидание, pongTimer и lastPingReqId должны сохраниться');
            assert(S().pongsConfirmed === b.conf && S().pongsByExclusion === b.excl && S().lastRttMs === b.rtt, 'Подтверждения и RTT не меняются');
            assert(S().pongMissStreak === b.streak && S().missedPongs === b.missed && S().timedOutPings.length === b.timedOut, 'Серия пропусков и timedOutPings не меняются');
            assert(S().lastNoEchoPongAt === Date.now(), 'lastNoEchoPongAt = время прихода');
            clock.advance(500);
            assert(S().connGen === b.gen && MockWebSocket.instances.length === b.sockets, 'Переподключения нет');
          });

          await record('7c. S6: timeout после ambiguous pong — неатрибутированный, не пропуск', () => {
            const h = hbStart();
            at(h, 6); at(h, 21);
            h.ws.triggerMessage({ op: 'pong' });
            at(h, 26);
            assert(S().unattributedTimeouts === 1, 'unattributedTimeouts=1');
            assert(S().awaitingPong === false && S().pongTimer === null, 'Ожидание снято штатно');
            assert(S().missedPongs === 1 && S().pongMissStreak === 1 && S().timedOutPings.length === 1, 'missedPongs/серия/timedOutPings не меняются');
            assert(eventTypes().includes('pong-timeout-unattributed'), 'Событие записано');
          });

          await record('7d. S6: pong без эха ДО отправки текущего ping не его доказательство', () => {
            const h = hbStart();
            at(h, 6);                                   // ping-1 пропущен
            h.ws.triggerMessage({ op: 'pong' });        // t=6: ping не ожидается → late
            assert(S().latePongs === 1 && S().awaitingPong === false, 'pong вне ожидания — late');
            at(h, 26);                                  // ping-2 (t=20) остался без ответа
            assert(S().unattributedTimeouts === 0, 'Старый pong не доказательство для ping-2');
            assert(S().missedPongs === 2 && S().pongMissStreak === 2, 'Настоящий пропуск ping-2 засчитан');
          });

          await record('7d-reg. S6: late no-echo не удаляет timedOutPings; точный req_id и окно очищают', () => {
            const h = hbStart();
            at(h, 6); // ping-1 просрочен
            assert(S().timedOutPings.length === 1, 'Есть одна запись timedOutPings');
            const savedReqId = S().timedOutPings[0].reqId;
            assert(savedReqId === 'ws-ping-1', `Ожидался reqId ws-ping-1, получено ${savedReqId}`);
            const lateBefore = S().latePongs;
            // late no-echo не должен трогать timedOutPings и matched должен быть false
            h.ws.triggerMessage({ op: 'pong' });
            assert(S().latePongs === lateBefore + 1, 'latePongs увеличен');
            assert(S().timedOutPings.length === 1 && S().timedOutPings[0].reqId === savedReqId, 'Запись timedOutPings сохранена после no-echo late');
            const lateEvents = S().events.filter((e) => e.type === 'late-pong');
            const lastLate = lateEvents[lateEvents.length - 1];
            assert(lastLate && lastLate.matched === false, 'matched для no-echo late должен быть false');
            // точное совпадение req_id удаляет именно эту запись
            h.ws.triggerMessage({ op: 'pong', req_id: savedReqId });
            assert(S().timedOutPings.length === 0, 'Точный req_id удалил запись из timedOutPings');
            // штатная очистка по окну: новый пропуск + advance beyond lateWindowMs
            at(h, 26); // ping-2 просрочен
            assert(S().timedOutPings.length === 1, 'Новая запись после второго пропуска');
            const prunedBefore = S().timedOutPruned;
            clock.advance(BybitWsClient.lateWindowMs + 100);
            BybitWsClient._pruneTimedOutPings(Date.now());
            assert(S().timedOutPings.length === 0, 'Очистка по истечении lateWindowMs удалила запись');
            assert(S().timedOutPruned > prunedBefore, 'timedOutPruned увеличился');
          });

          await record('7e. S6: запоздалый pong не отменяет уже зафиксированный пропуск и не доказательство для следующего ping', () => {
            const h = hbStart();
            at(h, 26);
            assert(S().missedPongs === 2 && S().pongMissStreak === 2, 'Два пропуска');
            at(h, 27);
            h.ws.triggerMessage({ op: 'pong' });
            assert(S().missedPongs === 2 && S().pongMissStreak === 2, 'Пропуск не отменён задним числом');
            assert(S().lastMsgAt === Date.now() && S().lastNoEchoPongAt === Date.now(), 'Активность канала учтена (lastMsgAt, lastNoEchoPongAt)');
            at(h, 46);                                   // ping-3 (t=40) без pong
            assert(S().unattributedTimeouts === 0 && S().missedPongs === 3 && S().pongMissStreak === 3, 'pong из t=27 не доказательство для ping-3');
          });

          await record('7f. S6: несколько pong без эха подряд — все ambiguous, одно неатрибутированное решение', () => {
            const h = hbStart();
            at(h, 6); at(h, 21);
            h.ws.triggerMessage({ op: 'pong' });
            at(h, 21.01); h.ws.triggerMessage({ op: 'pong' });
            at(h, 21.02); h.ws.triggerMessage({ op: 'pong' });
            assert(S().ambiguousPongs === 3 && S().awaitingPong === true && S().latePongs === 0, 'Три ambiguous, ожидание сохранено');
            at(h, 26);
            assert(S().unattributedTimeouts === 1 && S().missedPongs === 1 && S().pongMissStreak === 1, 'Одно неатрибутированное решение, серия не растёт');
          });

          await record('7g. S6: точное эхо после серии pong без эха; эхо после неатрибутированного timeout', () => {
            const h = hbStart();
            at(h, 6); at(h, 21);
            h.ws.triggerMessage({ op: 'pong' }); h.ws.triggerMessage({ op: 'pong' });
            h.ws.triggerMessage(echoPong('ws-ping-2'));
            assert(S().pongsConfirmed === 1 && S().pongMissStreak === 0 && S().awaitingPong === false && S().pongTimer === null, 'Точное эхо подтверждает активный ping, серия 0');
          });
          await record('7g′. S6: эхо активного ping после неатрибутированного timeout — late, задним числом ничего не меняется', () => {
            const h = hbStart();
            at(h, 6); at(h, 21);
            h.ws.triggerMessage({ op: 'pong' });
            at(h, 26);
            const b = { missed: S().missedPongs, streak: S().pongMissStreak, un: S().unattributedTimeouts, conf: S().pongsConfirmed };
            h.ws.triggerMessage(echoPong('ws-ping-2'));
            assert(S().latePongs >= 1 && S().pongsConfirmed === b.conf && S().missedPongs === b.missed && S().pongMissStreak === b.streak && S().unattributedTimeouts === b.un, 'Позднее эхо — late без изменения пропусков');
          });

          await record('7h. S6: смешанный режим — после pong с эхом pong без эха всё равно доказательство жизни', () => {
            const h = hbStart();
            at(h, 0.3); h.ws.triggerMessage(echoPong('ws-ping-1'));
            assert(S().pongsConfirmed === 1 && S().pongEchoSeen === 1, 'Эхо принято');
            at(h, 26);                                   // ping-2 без ответа → пропуск
            assert(S().missedPongs === 1 && S().timedOutPings.length === 1, 'ping-2 пропущен');
            at(h, 30); h.ws.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'snapshot', ts: Date.now(), data: { symbol: 'BTCUSDT', lastPrice: '1' } });  // поток жив: без этого сработал бы stall (тишина > 30 с)
            at(h, 41); h.ws.triggerMessage({ op: 'pong' });  // ping-3, pong без эха
            assert(S().ambiguousPongs === 1, 'Без эха при просроченном ping-2 — ambiguous');
            at(h, 46);
            assert(S().unattributedTimeouts === 1 && S().missedPongs === 1, 'Эхо раньше не блокирует учёт pong без эха');
          });

          await record('7i. S6: 10 ping, первый потерян, остальные получают pong без эха — пропуски не копятся', () => {
            const h = hbStart();
            let maxStreak = 0; const healths = new Set();
            const sample = () => { maxStreak = Math.max(maxStreak, S().pongMissStreak); healths.add(S().health); };
            at(h, 6); sample();
            assert(S().missedPongs === 1 && S().pongMissStreak === 1 && S().health === 'warn', 'Первый настоящий пропуск: missed=1 streak=1 health=warn');
            for (let k = 2; k <= 10; k++) {
              at(h, 20 * (k - 1) + 0.3); h.ws.triggerMessage({ op: 'pong' }); sample();
              at(h, 20 * (k - 1) + 6); sample();
            }
            assert(maxStreak <= 1, `Серия пропусков не должна превышать 1, получено ${maxStreak}`);
            assert(!healths.has('degraded'), 'degraded не должен возникать');
            assert(S().missedPongs === 1 && S().pongMissStreak === 1 && S().health === 'warn', `Итог: missed=1 streak=1 health=warn, получено ${S().missedPongs}/${S().pongMissStreak}/${S().health}`);
            assert(S().unattributedTimeouts === 9, `Ожидалось 9 unattributedTimeouts, получено ${S().unattributedTimeouts}`);
            assert(S().connGen === 1 || MockWebSocket.instances.length === 1, 'Переподключений нет');
          });

          await record('7j. S6: полное отсутствие pong — накопление пропусков и degraded', () => {
            BybitWsClient.configure({ stallMs: 120000, streamAliveMs: 120000, pingIntervalMs: 10000, pongTimeoutMs: 2000 });
            const h = hbStart();
            at(h, 2.5); assert(S().pongMissStreak === 1 && S().health === 'warn', `1 пропуск → warn, получено ${S().pongMissStreak}/${S().health}`);
            at(h, 12.5); assert(S().pongMissStreak === 2 && S().health === 'warn', '2 пропуска → warn');
            at(h, 22.5); assert(S().pongMissStreak === 3 && S().health === 'degraded', `3 пропуска → degraded, получено ${S().pongMissStreak}/${S().health}`);
            assert(S().missedPongs === 3 && S().unattributedTimeouts === 0, 'Все три — настоящие пропуски');
          });

          await record('7k. S6: тишина потока — штатный watchdog и reconnect сохранились', () => {
            const h = hbStart();
            at(h, 35);
            assert(S().stallsDetected === 1 && S().recoveries === 1, `Ожидался stall и recovery, получено ${S().stallsDetected}/${S().recoveries}`);
            assert(MockWebSocket.instances.length >= 2 && lastWs() !== h.ws, 'Создан новый сокет');
            assert(S().unattributedTimeouts === 0, 'Неатрибутированных таймаутов нет');
          });

          await record('7l. S6: lastNoEchoPongAt сбрасывается при новом соединении (счётчик сохраняется)', () => {
            const h = hbStart();
            at(h, 6); at(h, 21); h.ws.triggerMessage({ op: 'pong' }); at(h, 26);
            assert(S().lastNoEchoPongAt !== null && S().unattributedTimeouts === 1, 'Перед обрывом поле заполнено');
            h.ws.dropConnection(); clock.advance(BybitWsClient.reconnectMaxMs + 10);
            const ws2 = lastWs(); assert(ws2 !== h.ws, 'Новый сокет');
            ws2.triggerOpen();
            assert(S().lastNoEchoPongAt === null, 'lastNoEchoPongAt сброшен при открытии');
            assert(S().unattributedTimeouts === 1, 'Счётчик unattributedTimeouts не сбрасывается');
          });

          await record('7m. S6: grace-пауза без доказательства — прощение, затем настоящий пропуск, suspectedPauses сохранён', () => {
            const h = hbStart();
            at(h, 2); clock.starve(7000);                // таймеры «замёрзли» (пауза страницы): pong-таймер сработает с опозданием 4 с
            clock.advance(0);
            assert(S().suspectedPauses === 1 && S().missedPongs === 0 && S().awaitingPong === true, 'Первое срабатывание прощено (grace)');
            clock.advance(5000);
            assert(S().missedPongs === 1 && S().unattributedTimeouts === 0 && S().suspectedPauses === 1, 'После grace — настоящий пропуск');
          });

          await record('7n. S6: grace-пауза с доказательством — прощение, затем неатрибутированный timeout', () => {
            const h = hbStart();
            at(h, 6); at(h, 21); h.ws.triggerMessage({ op: 'pong' });
            at(h, 22); clock.starve(7000); clock.advance(0);
            assert(S().suspectedPauses === 1 && S().unattributedTimeouts === 0 && S().missedPongs === 1 && S().awaitingPong === true, 'Сначала grace, решения ещё нет');
            clock.advance(5000);
            assert(S().unattributedTimeouts === 1 && S().missedPongs === 1 && S().suspectedPauses === 1, 'Затем неатрибутированный timeout');
          });

          await record('7p. S6: пустой req_id, пробелы и формат с args — это pong без эха (ambiguous)', () => {
            const h = hbStart();
            assert(S().awaitingPong === true, 'Ожидается pong после open');
            h.ws.triggerMessage({ op: 'ping', ret_msg: 'pong', success: true, req_id: '' });
            assert(S().pongsByExclusion === 0 && S().pongsConfirmed === 0 && S().ambiguousPongs === 1 && S().pongNoEcho === 1, 'Пустой req_id → ambiguous, без confirmed-by-exclusion');
            assert(S().awaitingPong === true, 'Ожидание сохраняется');
            at(h, 20.5); h.ws.triggerMessage({ op: 'ping', ret_msg: 'pong', success: true, req_id: '   ' });
            assert(S().pongsByExclusion === 0 && S().ambiguousPongs === 2 && S().pongNoEcho === 2, 'Пробелы → ambiguous');
            at(h, 40.5); h.ws.triggerMessage({ op: 'pong', args: ['1675418560633'], conn_id: 'x' });
            assert(S().pongsByExclusion === 0 && S().ambiguousPongs === 3 && S().pongNoEcho === 3 && S().pongsConfirmed === 0, 'Формат с args → ambiguous');
            assert(S().lastNoEchoPongAt === Date.now(), 'lastNoEchoPongAt обновлён');
          });

          // ===================== 8–10: REST recovery через настоящий loadAndAnalyze =====================
          await record('8a. Успешный актуальный REST-ответ завершает recovery через notifyRestSynced', async () => {
            const notify = []; const un = [spyOn(BybitWsClient, 'notifyRestSynced', notify)]; 
            rest.script.push('defer');
            const ws2 = connectAndDrop(); ackAll(ws2);
            await flush();
            assert(rest.calls.length === 1, `Ожидался 1 REST-вызов, получено ${rest.calls.length}`);
            const call = rest.calls[0];
            assert(S().recovering && S().resyncRequested && S().activeSyncReqId, 'Recovery должен быть активен');
            assert(call.token && call.token.recoveryGen === S().recoveryGen && call.token.syncReqId === S().activeSyncReqId, 'pendingSyncToken должен связывать REST-запрос с текущей sync-задачей');
            assert(state.pendingSyncToken && state.pendingSyncToken.reqId === state.requestSeq, 'pendingSyncToken.reqId = текущий reqId');
            assert(notify.length === 0, 'До ответа REST notifyRestSynced не вызывается');
            call.resolve(); await flush();
            assert(notify.length === 1, 'Успешный актуальный ответ должен вызвать notifyRestSynced ровно 1 раз');
            assert(S().recovering === false && S().resyncRequested === false && S().activeSyncReqId === null, 'Recovery должен завершиться');
            assert(state.pendingSyncToken === null, 'pendingSyncToken очищается');
            un.forEach((u) => u());
          });

          await record('8b. REST-ошибка не завершает recovery; ручное обновление наследует ту же sync-задачу', async () => {
            const notify = []; const un = spyOn(BybitWsClient, 'notifyRestSynced', notify);
            try {
              rest.script.push('err');
              const ws2 = connectAndDrop(); ackAll(ws2); await flush();
              const gen = S().recoveryGen, sid = S().activeSyncReqId;
              assert(rest.calls.length === 1 && rest.calls[0].status === 'rejected', 'Первый REST-вызов должен завершиться ошибкой');
              assert(S().recovering && S().resyncRequested && S().activeSyncReqId === sid, 'Ошибка REST не должна завершать recovery или сбрасывать activeSyncReqId');
              assert(state.pendingSyncToken === null, 'pendingSyncToken после ошибки очищается');
              assert(notify.length === 0, 'notifyRestSynced не вызывался');
              await loadAndAnalyze(false);                                      // ручное обновление / polling
              const call2 = rest.calls[1];
              assert(call2 && call2.token && call2.token.recoveryGen === gen && call2.token.syncReqId === sid, 'Повтор должен унаследовать тот же recoveryGen и syncReqId');
              assert(notify.length === 1 && S().recovering === false, 'Следующий успешный ответ завершает ранее начатый recovery');
            } finally { un(); }
          });

          await record('8c. Отменённый и устаревший ответы не завершают recovery; завершает только актуальный', async () => {
            const notify = []; const un = spyOn(BybitWsClient, 'notifyRestSynced', notify);
            try {
              rest.script.push('defer', 'defer', 'defer');
              rest.ignoreAbort = true;               // старые запросы «не замечают» abort и могут вернуть успех
              const ws2 = connectAndDrop(); ackAll(ws2); await flush();
              const sid = S().activeSyncReqId;
              loadAndAnalyze(false);                  // polling во время recovery: abort запроса 1, новый токен
              loadAndAnalyze(false);                  // ручное обновление: abort запроса 2
              await flush();
              assert(rest.calls.length === 3, `Ожидалось 3 REST-вызова, получено ${rest.calls.length}`);
              assert(rest.calls[1].token && rest.calls[1].token.syncReqId === sid && rest.calls[2].token && rest.calls[2].token.syncReqId === sid, 'Polling и ручное обновление наследуют активную sync-задачу');
              assert(rest.calls[0].signal.aborted && rest.calls[1].signal.aborted, 'Предыдущие запросы должны быть отменены');
              rest.calls[0].resolve(); await flush();                    // устаревший ответ с успехом
              rest.calls[1].resolve(); await flush();
              assert(notify.length === 0 && S().recovering === true, 'Устаревшие ответы не завершают recovery');
              rest.calls[2].resolve(); await flush();
              assert(notify.length === 1 && S().recovering === false, 'Актуальный успешный ответ завершает recovery');
            } finally { un(); }
          });

          await record('8d. AbortError не завершает recovery и не очищает активную sync-задачу', async () => {
            const notify = []; const un = spyOn(BybitWsClient, 'notifyRestSynced', notify);
            try {
              rest.script.push('abort');
              const ws2 = connectAndDrop(); ackAll(ws2); await flush();
              assert(notify.length === 0 && S().recovering && S().resyncRequested && S().activeSyncReqId, 'AbortError не должен завершать recovery');
            } finally { un(); }
          });

          await record('9. Смена инструмента/таймфрейма во время REST recovery: старый ответ не завершает recovery', async () => {
            const notify = []; const un = spyOn(BybitWsClient, 'notifyRestSynced', notify);
            try {
              rest.script.push('defer');               // вызов 1 (BTCUSDT 240) — ждёт
              const ws2 = connectAndDrop(); ackAll(ws2); await flush();
              const gen = S().recoveryGen, sid1 = S().activeSyncReqId;
              // как делает кнопка таймфрейма в UI
              state.interval = '60';
              BybitWsClient.setSubscription(state.symbol, state.interval);
              rest.script.push('ok');                    // вызов 2 (смена инструмента, токен не наследуется)
              await loadAndAnalyze(true);
              assert(rest.calls[1].token === null, 'Смена инструмента не наследует sync-задачу');
              rest.calls[0].resolve(); await flush();    // старый ответ (240) приходит после смены
              assert(notify.length === 0 && S().recovering === true, 'Ответ для старого таймфрейма не завершает recovery');
              assert(S().activeSyncReqId === null, 'Смена подписки во время recovery сбрасывает sync-задачу (старый syncReqId недействителен)');
              rest.script.push('defer');
              ackAll(ws2); await flush();                // ACK новых топиков → новая sync-задача в том же recoveryGen
              assert(S().recoveryGen === gen && S().activeSyncReqId && S().activeSyncReqId !== sid1, 'Новая sync-задача: тот же recoveryGen, новый syncReqId');
              assert(rest.calls.length === 3 && rest.calls[2].interval === '60' && rest.calls[2].token && rest.calls[2].token.syncReqId === S().activeSyncReqId, 'REST по новой задаче: таймфрейм 60 и токен новой sync-задачи');
              assert(notify.length === 0 && S().recovering === true, 'До ответа по новой задаче recovery активен');
              rest.calls[2].resolve(); await flush();
              assert(notify.length === 1 && S().recovering === false, 'Актуальный ответ для нового таймфрейма завершает recovery');
            } finally { un(); }
          });

          await record('10. notifyRestSynced проверяет и recoveryGen, и syncReqId', async () => {
            rest.script.push('defer', 'defer');
            const ws2 = connectAndDrop(); ackAll(ws2); await flush();
            const gen = S().recoveryGen, id1 = S().activeSyncReqId;
            BybitWsClient.setSubscription('BTCUSDT', '60'); ackAll(ws2); await flush();  // тот же recoveryGen, новая sync-задача
            const id2 = S().activeSyncReqId;
            assert(S().recoveryGen === gen && id2 && id2 !== id1, `Нужен тот же recoveryGen и новый syncReqId; gen=${gen}/${S().recoveryGen} id1=${id1} id2=${id2} recovering=${S().recovering} ev=${S().events.slice(-8).map(e=>e.type).join('>')} resync=${S().resyncRequested} confirmed=${Array.from(S().confirmedTopics)} pending=${S().pendingSubs.size} sent=${JSON.stringify(ws2.sent.map(m=>m.op))}`);
            assert(BybitWsClient.notifyRestSynced({ recoveryGen: gen, syncReqId: id1 }) === false, 'Тот же recoveryGen, но старый syncReqId — отклоняется');
            assert(S().recovering === true && S().activeSyncReqId === id2, 'После отклонения recovery остаётся активным');
            assert(BybitWsClient.notifyRestSynced({ recoveryGen: gen - 1, syncReqId: id2 }) === false, 'Старый recoveryGen — отклоняется');
            assert(S().recovering === true, 'Recovery остаётся активным');
            assert(BybitWsClient.notifyRestSynced({ recoveryGen: gen, syncReqId: id2 }) === true, 'Актуальные recoveryGen и syncReqId — принимаются');
            assert(S().recovering === false, 'Recovery завершён');
            // новый цикл: старый токен не годится
            BybitWsClient._recover('cycle', true);
            assert(BybitWsClient.notifyRestSynced({ recoveryGen: gen, syncReqId: id2 }) === false, 'Токен прошлого цикла отклоняется');
          });

          // ===================== 11–13 =====================
          await record('11. Повторный start()/stop(): workingSockets и abandonedAwaitingCloseEvent — разные метрики', () => {
            MockWebSocket.closeMode = 'manual';
            BybitWsClient.start('BTCUSDT', '240');
            const first = lastWs();
            BybitWsClient.start('BTCUSDT', '240');
            const second = lastWs();
            second.triggerOpen();
            const snap = BybitWsClient.getStateSnapshot();
            assert(snap.workingSockets === 1, `workingSockets должен быть 1, получено ${snap.workingSockets}`);
            assert(snap.abandonedAwaitingCloseEvent === 1, `abandonedAwaitingCloseEvent должен быть 1 (первый сокет ждёт close), получено ${snap.abandonedAwaitingCloseEvent}`);
            assert(snap.activeSockets === 2, `activeSockets должен быть 2, получено ${snap.activeSockets}`);
            first.emitClose();
            const snap2 = BybitWsClient.getStateSnapshot();
            assert(snap2.abandonedAwaitingCloseEvent === 0 && snap2.workingSockets === 1 && snap2.activeSockets === 1, 'После close старого сокета: awaiting=0, working=1, active=1');
          });

          await record('12. Смена символа и таймфрейма во время CONNECTING', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs();
            assert(ws.readyState === MockWebSocket.CONNECTING, 'Сокет должен быть в CONNECTING');
            BybitWsClient.setSubscription('ETHUSDT', '60');
            ws.triggerOpen();
            const sub = ws.sent.find((m) => m.op === 'subscribe');
            assert(sub.args.includes('tickers.ETHUSDT') && sub.args.includes('kline.60.ETHUSDT') && !sub.args.includes('tickers.BTCUSDT'), 'Должны отправиться актуальные топики ETHUSDT 60');
          });

          await record('13. Сообщение старого connGen отклоняется и не меняет lastMsgAt нового соединения', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const first = lastWs(); const firstGen = S().connGen; first.triggerOpen();
            const dropped0 = S().staleMessagesDropped;
            first.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'snapshot', ts: Date.now(), data: { symbol: 'BTCUSDT', lastPrice: '95000' } });
            assert(S().lastMsgAt !== null && S().staleMessagesDropped === dropped0, 'Валидное сообщение текущего соединения принимается');
            BybitWsClient.start('BTCUSDT', '240');
            const second = lastWs(); second.triggerOpen();
            clock.advance(500);
            const lastAt = S().lastMsgAt, dropped1 = S().staleMessagesDropped;
            BybitWsClient._handleMessage({ data: JSON.stringify({ topic: 'tickers.BTCUSDT', type: 'snapshot', ts: Date.now(), data: { symbol: 'BTCUSDT', lastPrice: '96000' } }) }, firstGen);
            assert(S().staleMessagesDropped === dropped1 + 1, 'staleMessagesDropped +1');
            assert(S().lastMsgAt === lastAt, 'lastMsgAt нового соединения не меняется');
          });

          // ===================== 14: ticker =====================
          await record('14a. UNIT: _hasValidTickerPayload / _validateTickerField (изолированно, без lifecycle)', () => {
            const v = (type, data, extra) => BybitWsClient._hasValidTickerPayload('BTCUSDT', Object.assign({ type, data }, extra || {})).ok;
            assert(v('snapshot', { symbol: 'BTCUSDT', lastPrice: '64200', bid1Price: '64100', extraUnknown: 'x' }) === true, 'Валидный snapshot с неизвестным полем должен приниматься');
            assert(v('delta', { bid1Price: '64110' }) === true, 'Delta без symbol допустима');
            assert(v('snapshot', { symbol: 'ETHUSDT', lastPrice: '1' }) === false, 'Чужой symbol отклоняется');
            assert(v('snapshot', { lastPrice: '1' }) === false, 'Snapshot без symbol отклоняется');
            assert(v('snapshot', { symbol: 'BTCUSDT' }) === false, 'Snapshot без lastPrice отклоняется');
            assert(v('snapshot', { symbol: 'BTCUSDT', lastPrice: 'abc' }) === false, 'Нечисловое lastPrice отклоняется');
            assert(v('snapshot', { symbol: 'BTCUSDT', lastPrice: 64200 }) === false, 'Число вместо строки отклоняется');
            assert(v('snapshot', { symbol: 'BTCUSDT', lastPrice: '-1' }) === false, 'Отрицательная цена отклоняется');
            assert(v('delta', { bid1Price: '' }) === false, 'Пустая цена отклоняется');
            assert(v('delta', {}) === false, 'Пустой data отклоняется');
            assert(v('delta', [1]) === false, 'Массив вместо объекта отклоняется');
            assert(v('snapshot', { symbol: 'BTCUSDT', lastPrice: '1' }, { cs: 'x' }) === false, 'Нечисловой cs отклоняется');
            assert(v('weird', { symbol: 'BTCUSDT', lastPrice: '1' }) === false, 'Неизвестный type отклоняется');
            assert(BybitWsClient._validateTickerField('fundingRate', '-0.0001') === null, 'Отрицательный fundingRate допустим');
            assert(BybitWsClient._validateTickerField('bid1Size', '-1') !== null, 'Отрицательный размер недопустим');
            assert(BybitWsClient._validateTickerField('someNewField', {}) === null, 'Неизвестное поле не проверяется');
          });

          await record('14b. INTEGRATION: поток ticker через настоящий onmessage (ACK, symbol, snapshot/ready, delta, cs)', () => {
            const calls = [];
            BybitWsClient.hooks.onRecovered = (...a) => calls.push(a);
            const ws2 = connectAndDrop();             // реальный путь: обрыв → recovery → новый сокет, ACK ещё не получен
            const snapMsg = { topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 100, ts: Date.now(), data: { symbol: 'BTCUSDT', lastPrice: '64200', bid1Price: '64100' } };
            ws2.triggerMessage(snapMsg);
            assert(S().confirmedTopics.size === 0 && calls.length === 0, 'Потоковое сообщение не подтверждает подписку и не запускает resync');
            // Новый сокет: готовность сброшена; ниже — чистый старт потока на этом же соединении
            const entry = S().tickerBySymbol.get('BTCUSDT');
            assert(entry && entry.snapshotReceived === true && entry.ready === true, 'Valid snapshot должен установить snapshotReceived/ready');
            // reconnect → ready сбрасывается
            ws2.dropConnection(); clock.advance(BybitWsClient.reconnectMaxMs + 10);
            const ws3 = lastWs(); ws3.triggerOpen();
            assert(entry.ready === false && entry.snapshotReceived === false && entry.state === null, 'После нового сокета ready/snapshotReceived сбрасываются');
            // delta до snapshot
            const inv0 = S().invalidStreamMessages;
            ws3.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'delta', cs: 10, ts: Date.now(), data: { bid1Price: '64120.5', extraUnknownField: 'ok' } });
            assert(entry.snapshotReceived === false && entry.ready === false && entry.state === null, 'Delta до snapshot не делает тикер готовым и не создаёт state');
            assert(S().deltasBeforeSnapshot === 1 && S().invalidStreamMessages === inv0, 'Delta до snapshot учитывается отдельно, не как invalid');
            // чужой symbol
            ws3.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 100, ts: Date.now(), data: { symbol: 'ETHUSDT', lastPrice: '3500' } });
            assert(S().invalidStreamMessages === inv0 + 1 && entry.state === null && !S().tickerBySymbol.has('ETHUSDT'), 'Несовпадающий symbol отклоняется без изменения состояния');
            // невалидное поле
            ws3.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'snapshot', cs: 100, ts: Date.now(), data: { symbol: 'BTCUSDT', lastPrice: 'bad' } });
            assert(S().invalidStreamMessages === inv0 + 2 && entry.state === null, 'Невалидное поле отклоняется без изменения состояния');
            // валидный snapshot
            ws3.triggerMessage(snapMsg);
            assert(entry.snapshotReceived && entry.ready && entry.state.lastPrice === '64200' && entry.state.bid1Price === '64100', 'Snapshot применён');
            // дубликат cs
            ws3.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'delta', cs: 100, ts: Date.now(), data: { bid1Price: '1' } });
            assert(entry.csDup === 1 && entry.state.bid1Price === '64100', 'Дубликат cs не перезаписывает данные, csDup=1');
            // cs назад
            const inv1 = S().invalidStreamMessages;
            ws3.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'delta', cs: 50, ts: Date.now(), data: { bid1Price: '2' } });
            assert(entry.csBack === 1 && S().invalidStreamMessages === inv1 + 1, 'Старый cs: csBack и invalidStreamMessages увеличены');
            assert(entry.state.bid1Price === '64100', "Старый cs не перезаписывает bid1Price (остаётся '64100')");
            // нормальная delta вперёд
            ws3.triggerMessage({ topic: 'tickers.BTCUSDT', type: 'delta', cs: 101, ts: Date.now(), data: { bid1Price: '64110' } });
            assert(entry.csFwd === 1 && entry.state.bid1Price === '64110' && entry.state.lastPrice === '64200', 'Delta вперёд применена, прочие поля сохранены');
            // ACK по реальному пути завершает цепочку recovery → resync
            ackAll(ws3);
            assert(calls.length === 1 && S().resyncRequested === true, 'ACK по req_id запускает recovery-обработчик ровно один раз');
          });

          await record('14c. configure(): индивидуальные минимумы', () => {
            const c = BybitWsClient;
            const keep = { b: c.reconnectBaseMs, p: c.pongTimeoutMs, k: c.connectTimeoutMs, ping: c.pingIntervalMs };
            c.configure({ reconnectBaseMs: 0, pongTimeoutMs: 0, connectTimeoutMs: 0, pingIntervalMs: 0, stableResetMs: 0, subAckTimeoutMs: 0, timerGapMs: 0, degradedMisses: 0, maxTimedOutPings: 0 });
            assert(c.reconnectBaseMs === keep.b && c.pongTimeoutMs === keep.p && c.connectTimeoutMs === keep.k && c.pingIntervalMs === keep.ping, '0 отклоняется для reconnectBaseMs/pongTimeoutMs/connectTimeoutMs/pingIntervalMs');
            c.configure({ resumeGraceMs: 0, lateWindowMs: 0, subRetryMax: 0 });
            assert(c.resumeGraceMs === 0 && c.lateWindowMs === 0 && c.subRetryMax === 0, 'resumeGraceMs/lateWindowMs/subRetryMax = 0 допустимы');
            c.configure({ reconnectBaseMs: 1, pongTimeoutMs: 1, connectTimeoutMs: 1 });
            assert(c.reconnectBaseMs === 1 && c.pongTimeoutMs === 1 && c.connectTimeoutMs === 1, 'Минимум 1 мс принимается');
            c.configure({ reconnectBaseMs: -5, pongTimeoutMs: NaN, connectTimeoutMs: '100' });
            assert(c.reconnectBaseMs === 1 && c.pongTimeoutMs === 1 && c.connectTimeoutMs === 1, 'Отрицательные, NaN и нечисловые значения отклоняются');
            c.configure({ unknownKey: 5 });
            assert(!('unknownKey' in c), 'Неизвестный ключ отклоняется');
          });

          // ===================== 15: ACK retries и abandoned sockets (детерминированно, fake clock) =====================
          await record('15a. ACK retries исчерпаны → reconnect → ACK → вызов recovery-обработчика (fake clock)', () => {
            const calls = [];
            BybitWsClient.hooks.onRecovered = (...a) => calls.push(a);
            BybitWsClient.configure({ subAckTimeoutMs: 2000 });
            BybitWsClient.start('BTCUSDT', '240');
            const ws1 = lastWs(); ws1.triggerOpen();
            const retries0 = S().subRetries;
            clock.advance(2000 + 1000);   // retry 1
            clock.advance(2000 + 1000);   // retry 2
            assert(S().subRetries === retries0 + 2 && ws1.readyState === MockWebSocket.OPEN, 'Два повтора подписки без закрытия сокета');
            clock.advance(2000 + 1000);   // лимит исчерпан
            assert(ws1.readyState === MockWebSocket.CLOSED && S().subFailures === 1, 'После исчерпания повторов старый сокет закрыт');
            clock.advance(BybitWsClient.reconnectMaxMs + 10);
            const ws2 = lastWs(); assert(ws2 !== ws1, 'Создан новый сокет');
            ws2.triggerOpen(); ackAll(ws2);
            assert(calls.length === 1 && S().recovering && S().resyncRequested, 'После ACK на новом соединении вызван обработчик синхронизации, recovery ждёт REST');
          });

          await record('15b. Abandoned socket С событием onclose: метрики до/после', () => {
            MockWebSocket.closeMode = 'manual';
            BybitWsClient.start('BTCUSDT', '240');
            const ws1 = lastWs(); ws1.triggerOpen();
            const before = BybitWsClient.getStateSnapshot();
            BybitWsClient._recover('test', true);
            const mid = BybitWsClient.getStateSnapshot();
            assert(before.workingSockets === 1 && before.abandonedAwaitingCloseEvent === 0 && before.activeSockets === 1, `до: working=1 awaiting=0 active=1, получено ${before.workingSockets}/${before.abandonedAwaitingCloseEvent}/${before.activeSockets}`);
            assert(mid.workingSockets === 1 && mid.abandonedAwaitingCloseEvent === 1 && mid.activeSockets === 2, `в середине: working=1 awaiting=1 active=2, получено ${mid.workingSockets}/${mid.abandonedAwaitingCloseEvent}/${mid.activeSockets}`);
            ws1.emitClose();
            const after = BybitWsClient.getStateSnapshot();
            assert(after.workingSockets === 1 && after.abandonedAwaitingCloseEvent === 0 && after.activeSockets === 1, `после onclose: working=1 awaiting=0 active=1, получено ${after.workingSockets}/${after.abandonedAwaitingCloseEvent}/${after.activeSockets}`);
          });

          await record('15c. Abandoned socket БЕЗ события onclose: убирается по readyState=CLOSED, поздний onclose не задваивает счёт', () => {
            MockWebSocket.closeMode = 'silent';
            BybitWsClient.start('BTCUSDT', '240');
            const ws1 = lastWs(); ws1.triggerOpen();
            BybitWsClient._recover('test', true);
            const mid = BybitWsClient.getStateSnapshot();
            assert(mid.abandonedAwaitingCloseEvent === 1 && mid.activeSockets === 2, `в середине: awaiting=1 active=2, получено ${mid.abandonedAwaitingCloseEvent}/${mid.activeSockets}`);
            clock.advance(1000);      // тик watchdog → _pruneAbandoned
            const after = BybitWsClient.getStateSnapshot();
            assert(after.abandonedAwaitingCloseEvent === 0 && after.activeSockets === 1 && after.abandonedPrunedClosed === 1, `после prune: awaiting=0 active=1 pruned=1, получено ${after.abandonedAwaitingCloseEvent}/${after.activeSockets}/${after.abandonedPrunedClosed}`);
            ws1.emitClose();          // onclose всё-таки пришёл поздно
            assert(BybitWsClient.getStateSnapshot().activeSockets === 1, 'Поздний onclose не должен повторно уменьшать activeSockets');
          });

          await record('15d. Сокеты, зависшие в CLOSING без onclose: учёт ограничен maxAbandonedTracked', () => {
            MockWebSocket.closeMode = 'hang';
            BybitWsClient.start('BTCUSDT', '240');
            lastWs().triggerOpen();
            const cap = BybitWsClient.maxAbandonedTracked;
            for (let i = 0; i < cap + 4; i++) BybitWsClient._recover('hang', true);
            const snap = BybitWsClient.getStateSnapshot();
            assert(snap.abandonedAwaitingCloseEvent === cap, `awaiting должен быть ограничен ${cap}, получено ${snap.abandonedAwaitingCloseEvent}`);
            assert(snap.abandonedEvicted === 4, `evicted должен быть 4 (12 брошенных − лимит 8), получено ${snap.abandonedEvicted}`);
            assert(snap.workingSockets === 1, 'Рабочий сокет один');
          });

          // ===================== 16: lifecycle (настоящие listeners приложения) =====================
          await record('16a. Lifecycle: visibilitychange → ping и grace; descriptor visibilityState восстанавливается', () => {
            assert(BybitWsClient._lifecycleAttached === true, 'Lifecycle listeners приложения должны быть подключены');
            BybitWsClient.configure({ resumeGraceMs: 2500 });
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen();
            ackAll(ws);
            clock.advance(100);
            const pingsBefore = S().pingsSent, t0 = Date.now();
            try {
              Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
              document.dispatchEvent(new Event('visibilitychange'));
              assert(S().graceUntil >= t0 + 2000, 'graceUntil должен выставиться');
              assert(S().pingsSent >= pingsBefore, 'pingsSent не должен уменьшаться');
            } finally {
              if (origVisDesc) Object.defineProperty(document, 'visibilityState', origVisDesc);
              else delete document.visibilityState;
            }
            const nowDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
            assert(JSON.stringify(nowDesc) === JSON.stringify(origVisDesc), 'Descriptor document.visibilityState восстановлен');
          });

          await record('16b. Lifecycle: offline → статус offline; navigator.onLine и onStatus восстанавливаются', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws = lastWs(); ws.triggerOpen(); ackAll(ws);
            const statusCalls = [];
            const prevHook = BybitWsClient.hooks.onStatus;
            BybitWsClient.hooks.onStatus = (st) => statusCalls.push(st);
            try {
              Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
              window.dispatchEvent(new Event('offline'));
              const ui = BybitWsClient.getUiStatus();
              assert(ui.code === 'offline' && ui.cls === 'status-err', 'UI-статус offline/err');
              assert(statusCalls.length >= 1, 'onStatus должен вызываться');
              assert(S().status === 'open', 'offline сам по себе не меняет статус сокета и не даёт ложного recovery');
            } finally {
              if (origOnLineDesc) Object.defineProperty(navigator, 'onLine', origOnLineDesc);
              else delete navigator.onLine;
              BybitWsClient.hooks.onStatus = prevHook;
            }
            assert(JSON.stringify(Object.getOwnPropertyDescriptor(navigator, 'onLine')) === JSON.stringify(origOnLineDesc), 'Descriptor navigator.onLine восстановлен');
            assert(BybitWsClient.hooks.onStatus === prevHook, 'Hook onStatus восстановлен');
          });

          await record('16c. Lifecycle: online после обрыва инициирует переподключение без ложного open', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws1 = lastWs(); ws1.triggerOpen();
            const g = S().connGen;
            window.dispatchEvent(new Event('online'));
            // open-сокет: online трактуется как resume (проверка здоровья), не как обрыв; обрываем и повторяем
            ws1.dropConnection();
            window.dispatchEvent(new Event('online'));
            clock.advance(BybitWsClient.reconnectMaxMs + 10);
            const ws2 = lastWs();
            assert(ws2 !== ws1, 'После online/обрыва создан новый сокет');
            assert(S().connGen > g, 'connGen вырос');
            assert(S().status === 'connecting' || S().status === 'reconnecting', 'До открытия нового сокета нет ложного open');
          });

          await record('16d. Lifecycle: pagehide closes the old socket; pageshow starts a fresh recovery generation', () => {
            BybitWsClient.start('BTCUSDT', '240');
            const ws1 = lastWs();
            ws1.triggerOpen();
            ackAll(ws1);
            const oldConnGen = S().connGen;
            const oldRecoveryGen = S().recoveryGen;
            window.dispatchEvent(new Event('pagehide'));
            assert(S().stoppedByPagehide === true && S().manualClose === true, 'pagehide должен пометить остановку и закрыть клиент');
            assert(S().status === 'closed' && S().ws === null && S().confirmedTopics.size === 0,
              'После pagehide старый сокет и подтверждённые топики должны быть сброшены');
            const hiddenConnGen = S().connGen;
            assert(hiddenConnGen > oldConnGen, 'pagehide должен инвалидировать прежнее поколение соединения');
            window.dispatchEvent(new Event('pageshow'));
            const ws2 = lastWs();
            assert(ws2 && ws2 !== ws1, 'pageshow должен создать новый WebSocket');
            assert(S().manualClose === false && S().stoppedByPagehide === false,
              'pageshow должен снять флаги ручной остановки и pagehide');
            assert(S().connGen > hiddenConnGen && S().recoveryGen > oldRecoveryGen && S().recovering === true,
              'pageshow должен начать новое поколение соединения и recovery');
            ws2.triggerOpen();
            assert(S().status === 'open', 'Новый сокет должен перейти в open только после onopen');
            assert(S().confirmedTopics.size === 0, 'До ACK новые топики не считаются подтверждёнными');
            ackAll(ws2);
            assert(S().confirmedTopics.size === S().topics.length,
              'После ACK все активные топики нового соединения должны подтвердиться');
          });

          if (opts.inject === 'test') throw new Error('inject: исключение вне record()');
        } catch (err) {
          setupError = err && err.message ? err.message : String(err);
        } finally {
          // ---- Полный cleanup: каждый шаг независим; ошибка одного не блокирует остальные ----
          const step = (name, fn) => { try { fn(); } catch (e) { cleanupErrors.push(`${name}: ${e && e.message ? e.message : e}`); } };
          step('stop mock client', () => { BybitWsClient.hooks.onStatus = null; BybitWsClient.stop(true); });
          step('clock', () => { if (clockInstalled || Date.now !== origDateNow) clock.uninstall(); });
          step('window.WebSocket', () => { window.WebSocket = OrigWS; });
          step('fetchMarketSnapshot', () => { BybitAdapter.fetchMarketSnapshot = origFetch; });
          step('config', () => { for (const k of CFG_KEYS) BybitWsClient[k] = origCfg[k]; });
          step('hooks', () => { BybitWsClient.hooks.onStatus = origHooks.onStatus; BybitWsClient.hooks.onRecovered = origHooks.onRecovered; BybitWsClient.hooks.onTicker = origHooks.onTicker; BybitWsClient.hooks.onKline = origHooks.onKline; });
          step('descriptors', () => {
            if (JSON.stringify(Object.getOwnPropertyDescriptor(document, 'visibilityState')) !== JSON.stringify(origVisDesc)) {
              if (origVisDesc) Object.defineProperty(document, 'visibilityState', origVisDesc); else delete document.visibilityState;
            }
            if (JSON.stringify(Object.getOwnPropertyDescriptor(navigator, 'onLine')) !== JSON.stringify(origOnLineDesc)) {
              if (origOnLineDesc) Object.defineProperty(navigator, 'onLine', origOnLineDesc); else delete navigator.onLine;
            }
          });
          step('app state', () => {
            if (state.activeController) { try { state.activeController.abort(new Error('StageASelfTest cleanup')); } catch (_) {} state.activeController = null; }
            state.snapshotsByKey = origSnapshots;
            state.pendingSyncToken = origToken;
            state.symbol = origSymbol;
            state.interval = origInterval;
          });
          step('client state', () => {
            BybitWsClient.state = origClientState;
            // Оригинальное состояние было остановлено в начале; незавершённая sync-задача больше не актуальна
            origClientState.resyncRequested = false;
            origClientState.activeSyncReqId = null;
            origClientState.reconnectAttempt = 0;
          });
          if (envChanged) {
            step('restart WS (once)', () => {
              if (origEverOpened && !origWasRecovering) BybitWsClient._beginRecoveryCycle();   // как при pageshow: после перерыва нужен REST-sync
              BybitWsClient.start(state.symbol, state.interval);
            });
            step('restart polling (once)', () => { startPeriodicPoll(); });
            step('render status', () => { renderConnStatus(); });
            loadAfterCleanup = true;
          }
          step('post-checks', () => {
            post.timerRunning = state.timerId !== null;
            post.selfTestRunningDuringCleanup = state.selfTestRunning;
            post.symbol = state.symbol; post.interval = state.interval;
            post.symbolRestored = state.symbol === origSymbol && state.interval === origInterval;
            post.webSocketRestored = window.WebSocket === OrigWS;
            post.fetchRestored = BybitAdapter.fetchMarketSnapshot === origFetch;
            post.hooksRestored = BybitWsClient.hooks.onStatus === origHooks.onStatus &&
              BybitWsClient.hooks.onRecovered === origHooks.onRecovered &&
              BybitWsClient.hooks.onTicker === origHooks.onTicker &&
              BybitWsClient.hooks.onKline === origHooks.onKline;
            post.configRestored = CFG_KEYS.every((k) => BybitWsClient[k] === origCfg[k]);
            post.snapshotsRestored = state.snapshotsByKey === origSnapshots;
            post.clockRestored = Date.now === origDateNow && window.setTimeout === origTimers.setTimeout;
            post.visibilityRestored = JSON.stringify(Object.getOwnPropertyDescriptor(document, 'visibilityState')) === JSON.stringify(origVisDesc);
            post.onLineRestored = JSON.stringify(Object.getOwnPropertyDescriptor(navigator, 'onLine')) === JSON.stringify(origOnLineDesc);
            const snap = BybitWsClient.getStateSnapshot();
            post.wsStatus = snap.status; post.workingSockets = snap.workingSockets;
            post.abandonedAwaitingCloseEvent = snap.abandonedAwaitingCloseEvent; post.activeSockets = snap.activeSockets;
            post.recovering = snap.recovering;
          });
          if (opts.inject === 'cleanup') cleanupErrors.push('inject: ошибка cleanup (имитация)');
          // Блокировка снимается ПОСЛЕ завершения cleanup и всегда
          state.selfTestRunning = false;
        }

        // Обновление данных приложения — только после полного cleanup и без ожидания (не блокирует отчёт)
        if (loadAfterCleanup) { try { loadAndAnalyze(true); } catch (e) { cleanupErrors.push(`loadAndAnalyze: ${e && e.message ? e.message : e}`); } }

        const passed = results.filter((r) => r.passed).length;
        const report = { rejected: false, results, totals: { total: results.length, passed, failed: results.length - passed }, setupError, cleanupErrors, post };
        try { console.table(results); } catch (_) {}
        return report;
      }
    };


}
