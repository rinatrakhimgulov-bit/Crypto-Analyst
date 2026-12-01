'use strict';

function createBybitWebSocketClient(deps = {}) {
  const window = deps.window || globalThis.window;
  const document = deps.document || globalThis.document;
  const navigator = deps.navigator || (typeof globalThis.navigator !== 'undefined' ? globalThis.navigator : undefined);
  const WebSocket = deps.WebSocket || globalThis.WebSocket;
  const Date = deps.Date || globalThis.Date;
  const console = deps.console || globalThis.console;
  const setTimeout = deps.setTimeout || globalThis.setTimeout;
  const clearTimeout = deps.clearTimeout || globalThis.clearTimeout;
  const setInterval = deps.setInterval || globalThis.setInterval;
  const clearInterval = deps.clearInterval || globalThis.clearInterval;
  if (!window || typeof window.addEventListener !== 'function' ||
      !document || typeof document.addEventListener !== 'function' ||
      typeof WebSocket !== 'function' || !Date || typeof Date.now !== 'function' ||
      !console || typeof setTimeout !== 'function' || typeof clearTimeout !== 'function' ||
      typeof setInterval !== 'function' || typeof clearInterval !== 'function') {
    throw new TypeError('Bybit WebSocket client dependencies incomplete');
  }
  // @ca-compat-body:start
const BybitWsClient = {
      url: 'wss://stream.bybit.com/v5/public/linear',

      // ---- Настраиваемые пороги (менять через BybitWsClient.configure({...})) ----
      pingIntervalMs: 20000,
      pongTimeoutMs: 10000,
      streamAliveMs: 10000,
      stallMs: 30000,
      degradedMisses: 3,
      timerGapMs: 3000,
      resumeGraceMs: 5000,
      connectTimeoutMs: 15000,
      stableResetMs: 30000,
      lateWindowMs: 30000,
      maxTimedOutPings: 50,
      subAckTimeoutMs: 8000,
      subRetryMax: 2,
      reconnectBaseMs: 1000,
      reconnectMaxMs: 30000,
      supportedIntervals: new Set(['60', '240', 'D']),

      // Минимально допустимые значения для configure(). Выбраны по тому, как параметр используется в коде:
      //  - таймеры/интервалы (setTimeout/setInterval): 0 = мгновенное срабатывание или «шторм», поэтому минимум 1 мс;
      //  - reconnectBaseMs: основание экспоненты (base * 2^n), 0 даёт нулевую задержку всегда;
      //  - stableResetMs: 0 мгновенно сбрасывал бы backoff; timerGapMs: 0 делало бы каждый тик «паузой»;
      //  - degradedMisses / maxTimedOutPings: счётчики, смысл имеют только при значении >= 1 (код сам требует >= 1);
      //  - resumeGraceMs, lateWindowMs, subRetryMax: 0 — осмысленное значение (нет льготного периода / окна / повторов).
      // Числа — не «магические пороги», а нижняя граница физического смысла параметра.
      configMin: {
        pingIntervalMs: 1, pongTimeoutMs: 1, streamAliveMs: 1, stallMs: 1, degradedMisses: 1,
        timerGapMs: 1, resumeGraceMs: 0, connectTimeoutMs: 1, stableResetMs: 1, lateWindowMs: 0,
        maxTimedOutPings: 1, subAckTimeoutMs: 1, subRetryMax: 0, reconnectBaseMs: 1, reconnectMaxMs: 1
      },
      // Верхняя граница числа отслеживаемых «брошенных» сокетов (защита от неограниченного роста, если onclose не приходит).
      maxAbandonedTracked: 8,

      hooks: { onStatus: null, onRecovered: null, onTicker: null, onKline: null },

      state: {
        ws: null,
        connGen: 0,
        subGen: 0,
        recoveryGen: 0,
        activeSyncReqId: null,
        symbol: 'BTCUSDT',
        interval: '240',
        topics: [],
        activeTopicSet: new Set(),
        confirmedTopics: new Set(),
        pendingSubs: new Map(),       // req_id -> {reqId, op, topics, subGen, sentAt, retries}
        reqSeq: 0,
        status: 'idle',
        health: 'ok',
        manualClose: false,
        stoppedByPagehide: false,
        everOpened: false,
        recovering: false,
        resyncRequested: false,
        reconnectTimer: null,
        reconnectAttempt: 0,
        connectTimer: null,
        stableTimer: null,
        watchdogTimer: null,
        lastWatchdogAt: 0,
        graceUntil: 0,
        pingTimer: null,
        pongTimer: null,
        awaitingPong: false,
        pingGraceUsed: false,
        lastPingAt: null,
        lastPingReqId: null,
        lastPongAt: null,
        lastRttMs: null,
        openedAt: null,
        lastMsgAt: null,
        lastNonPongAt: null,
        pongMissStreak: 0,
        pingsSent: 0,
        pongsReceived: 0,
        missedPongs: 0,
        latePongs: 0,
        ambiguousPongs: 0,
        pongsConfirmed: 0,
        pongsByExclusion: 0,
        pongEchoSeen: 0,
        pongNoEcho: 0,
        lastNoEchoPongAt: null,       // Date.now() прихода последнего pong без эха req_id (доказательство активности канала)
        unattributedTimeouts: 0,      // таймауты активного ping, не засчитанные как пропуск из-за pong без эха после его отправки
        timedOutPings: [],            // { reqId, timedOutAt }
        timedOutPruned: 0,
        timerGaps: 0,
        suspectedPauses: 0,
        stallsDetected: 0,
        recoveries: 0,
        abandonedSockets: 0,
        subAcks: 0,
        subFailures: 0,
        subRetries: 0,
        staleMessagesDropped: 0,
        socketsCreated: 0,
        activeSockets: 0,
        maxConcurrentSockets: 0,
        duplicateBlocked: 0,
        abandoned: new Set(),
        closeAccounted: new WeakSet(),
        abandonedEvicted: 0,
        abandonedPrunedClosed: 0,
        invalidStreamMessages: 0,
        deltasBeforeSnapshot: 0,
        events: [],
        tickerBySymbol: new Map()
      },

      configure(overrides) {
        const allowed = [
          'pingIntervalMs', 'pongTimeoutMs', 'streamAliveMs', 'stallMs', 'degradedMisses',
          'timerGapMs', 'resumeGraceMs', 'connectTimeoutMs', 'stableResetMs', 'lateWindowMs',
          'maxTimedOutPings', 'subAckTimeoutMs', 'subRetryMax', 'reconnectBaseMs', 'reconnectMaxMs'
        ];
        for (const [k, v] of Object.entries(overrides || {})) {
          const minV = this.configMin[k];
          if (!allowed.includes(k) || typeof v !== 'number' || !Number.isFinite(v) || v < minV) {
            this._log('warn', `configure: параметр отклонён: ${k}=${v} (минимум ${minV})`);
            continue;
          }
          this[k] = v;
        }
      },

      _normalizeReqId(rawReqId) {
        if (rawReqId === undefined || rawReqId === null) return null;
        const str = String(rawReqId).trim();
        return str.length > 0 ? str : null;
      },

      _pruneTimedOutPings(now) {
        const s = this.state;
        const beforeLen = s.timedOutPings.length;
        const windowMs = Number.isFinite(this.lateWindowMs) && this.lateWindowMs >= 0 ? this.lateWindowMs : 30000;
        const kept = s.timedOutPings.filter((item) => {
          if (!item || !Number.isFinite(item.timedOutAt)) return false;
          return (now - item.timedOutAt) <= windowMs;
        });
        const maxLen = Number.isFinite(this.maxTimedOutPings) && this.maxTimedOutPings >= 1
          ? Math.floor(this.maxTimedOutPings)
          : 50;
        if (kept.length > maxLen) {
          kept.splice(0, kept.length - maxLen);
        }
        const removed = beforeLen - kept.length;
        if (removed > 0) {
          s.timedOutPruned += removed;
        }
        s.timedOutPings = kept;
      },

      buildTopics(symbol, interval) {
        const sym = String(symbol || 'BTCUSDT').toUpperCase();
        const iv = this.supportedIntervals.has(interval) ? interval : '240';
        return [`tickers.${sym}`, `kline.${iv}.${sym}`];
      },

      getStateSnapshot() {
        const s = this.state;
        return {
          url: this.url,
          status: s.status,
          health: s.health,
          recovering: s.recovering,
          recoveryGen: s.recoveryGen,
          activeSyncReqId: s.activeSyncReqId,
          connGen: s.connGen,
          subGen: s.subGen,
          symbol: s.symbol,
          interval: s.interval,
          topics: s.topics.slice(),
          confirmedTopics: Array.from(s.confirmedTopics),
          reconnectAttempt: s.reconnectAttempt,
          pingsSent: s.pingsSent,
          pongsReceived: s.pongsReceived,
          missedPongs: s.missedPongs,
          pongMissStreak: s.pongMissStreak,
          latePongs: s.latePongs,
          ambiguousPongs: s.ambiguousPongs,
          pongsConfirmed: s.pongsConfirmed,
          pongsByExclusion: s.pongsByExclusion,
          pongEchoSeen: s.pongEchoSeen,
          pongNoEcho: s.pongNoEcho,
          lastNoEchoPongAt: s.lastNoEchoPongAt,
          unattributedTimeouts: s.unattributedTimeouts,
          unansweredTimedOut: s.timedOutPings.length,
          timedOutPruned: s.timedOutPruned,
          lastRttMs: s.lastRttMs,
          lastMsgAt: s.lastMsgAt,
          timerGaps: s.timerGaps,
          suspectedPauses: s.suspectedPauses,
          stallsDetected: s.stallsDetected,
          recoveries: s.recoveries,
          abandonedSockets: s.abandonedSockets,
          // сокеты, которые клиент бросил (_abandonSocket/stop), но событие close по ним ещё не пришло
          abandonedAwaitingCloseEvent: s.abandoned.size,
          abandonedEvicted: s.abandonedEvicted,
          abandonedPrunedClosed: s.abandonedPrunedClosed,
          // рабочий (текущий) сокет — отдельная метрика
          workingSockets: s.ws ? 1 : 0,
          invalidStreamMessages: s.invalidStreamMessages,
          deltasBeforeSnapshot: s.deltasBeforeSnapshot,
          subAcks: s.subAcks,
          subFailures: s.subFailures,
          subRetries: s.subRetries,
          staleMessagesDropped: s.staleMessagesDropped,
          socketsCreated: s.socketsCreated,
          activeSockets: s.activeSockets,
          maxConcurrentSockets: s.maxConcurrentSockets,
          duplicateBlocked: s.duplicateBlocked
        };
      },

      getUiStatus() {
        const s = this.state;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return { code: 'offline', text: 'WS: нет сети', cls: 'status-err' };
        if (s.status === 'idle' || s.status === 'closed') return { code: 'offline', text: 'WS: отключён', cls: 'status-err' };
        if (s.status === 'connecting') return { code: 'connecting', text: 'WS: подключение…', cls: 'status-warn' };
        if (s.status === 'reconnecting') return { code: 'reconnecting', text: `WS: переподключение (попытка ${Math.max(1, s.reconnectAttempt)})`, cls: 'status-warn' };
        const allConfirmed = s.topics.length > 0 && s.topics.every((t) => s.confirmedTopics.has(t));
        if (!allConfirmed) return { code: 'connecting', text: 'WS: подписка…', cls: 'status-warn' };
        if (s.recovering) return { code: 'recovering', text: 'WS: подключён · ждём синхронизацию REST', cls: 'status-warn' };
        if (s.health === 'warn') return { code: 'connected', text: 'WS: подключён · pong пропущен', cls: 'status-warn' };
        if (s.health === 'degraded') return { code: 'connected', text: `WS: подключён · pong пропущен ×${s.pongMissStreak}`, cls: 'status-warn' };
        if (s.health === 'suspect') return { code: 'connected', text: 'WS: подключён · нет сообщений, проверяем', cls: 'status-warn' };
        return { code: 'connected', text: 'WS: подключён', cls: 'status-ok' };
      },

      _notify() {
        const fn = this.hooks && this.hooks.onStatus;
        if (typeof fn === 'function') {
          try { fn(this.getUiStatus()); } catch (err) { console.error('[BybitWsClient] onStatus hook', err); }
        }
      },

      _event(type, extra) {
        const ev = Object.assign({ t: Date.now(), type }, extra || {});
        this.state.events.push(ev);
        while (this.state.events.length > 60) this.state.events.shift();
      },

      _log(level, message, extra) {
        const prefix = `[BybitWsClient][conn=${this.state.connGen}/sub=${this.state.subGen}][${this.state.status}]`;
        const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
        if (extra !== undefined) {
          fn(prefix, message, extra);
        } else {
          fn(prefix, message);
        }
      },

      _bumpConnGen() {
        this.state.connGen += 1;
        return this.state.connGen;
      },

      _bumpSubGen() {
        this.state.subGen += 1;
        return this.state.subGen;
      },

      _isCurrent(ws, cGen) {
        return !!ws && cGen === this.state.connGen && this.state.ws === ws;
      },

      _setActiveTopics(topics) {
        this.state.topics = topics.slice();
        this.state.activeTopicSet = new Set(this.state.topics);
        for (const t of Array.from(this.state.confirmedTopics)) {
          if (!this.state.activeTopicSet.has(t)) this.state.confirmedTopics.delete(t);
        }
      },

      _isTopicActive(topic) {
        return typeof topic === 'string' && this.state.activeTopicSet.has(topic);
      },

      _clearReconnectTimer() {
        if (this.state.reconnectTimer !== null) {
          clearTimeout(this.state.reconnectTimer);
          this.state.reconnectTimer = null;
        }
      },

      _clearConnectTimer() {
        if (this.state.connectTimer !== null) {
          clearTimeout(this.state.connectTimer);
          this.state.connectTimer = null;
        }
      },

      _clearStableTimer() {
        if (this.state.stableTimer !== null) {
          clearTimeout(this.state.stableTimer);
          this.state.stableTimer = null;
        }
      },

      _stopHeartbeat() {
        if (this.state.pingTimer !== null) {
          clearInterval(this.state.pingTimer);
          this.state.pingTimer = null;
        }
        if (this.state.pongTimer !== null) {
          clearTimeout(this.state.pongTimer);
          this.state.pongTimer = null;
        }
        this.state.awaitingPong = false;
      },

      _startWatchdog() {
        if (this.state.watchdogTimer !== null) return;
        this.state.lastWatchdogAt = Date.now();
        this.state.watchdogTimer = setInterval(() => this._watchdogTick(), 1000);
      },

      _stopWatchdog() {
        if (this.state.watchdogTimer !== null) {
          clearInterval(this.state.watchdogTimer);
          this.state.watchdogTimer = null;
        }
      },

      _sendJson(ws, payload) {
        if (!ws || ws.readyState !== WebSocket.OPEN) return false;
        try {
          ws.send(JSON.stringify(payload));
          return true;
        } catch (err) {
          this._log('error', 'Ошибка отправки сообщения WS', err && err.message ? err.message : err);
          return false;
        }
      },

      // ---- Подписки с подтверждением ----
      _sendSub(ws, op, topics, retries = 0) {
        if (!topics || topics.length === 0) return;
        const reqId = `ws-${op}-${++this.state.reqSeq}`;
        if (!this._sendJson(ws, { req_id: reqId, op, args: topics })) return;
        this.state.pendingSubs.set(reqId, { reqId, op, topics: topics.slice(), subGen: this.state.subGen, sentAt: Date.now(), retries });
      },

      _handleAck(msg) {
        const s = this.state;
        const reqId = this._normalizeReqId(msg && msg.req_id);
        const op = msg && msg.op;

        if (op !== 'subscribe' && op !== 'unsubscribe') {
          return;
        }

        if (reqId === null) {
          this._log('warn', `ACK ${op} без req_id отклонён: требуется точная корреляция по req_id`);
          this._event('ack-missing-req-id', { op });
          return;
        }

        if (!s.pendingSubs.has(reqId)) {
          this._log('warn', `ACK ${op} с неизвестным req_id проигнорирован`, { reqId });
          this._event('ack-unknown-req-id', { op, reqId });
          return;
        }

        const entry = s.pendingSubs.get(reqId);
        if (!entry || entry.op !== op) {
          this._log('warn', `ACK ${op} не прошёл проверку операции (op)`, {
            reqId,
            expectedOp: entry ? entry.op : undefined,
            gotOp: op
          });
          this._event('ack-op-mismatch', { op, reqId, expectedOp: entry ? entry.op : null });
          return;
        }

        if (op === 'subscribe' && entry.subGen !== s.subGen) {
          this._log('warn', `ACK subscribe от устаревшего поколения subGen проигнорирован`, {
            reqId,
            entrySubGen: entry.subGen,
            currentSubGen: s.subGen
          });
          this._event('ack-stale-subgen', { op, reqId, entrySubGen: entry.subGen, currentSubGen: s.subGen });
          return;
        }

        s.pendingSubs.delete(reqId);

        if (msg.success === false) {
          s.subFailures += 1;
          this._log('error', `Подписка отклонена сервером: ${op}`, { ret_msg: msg.ret_msg, topics: entry.topics, reqId });
          this._event('sub-failed', { op, ret_msg: msg.ret_msg, reqId });
          if (op === 'subscribe' && entry.subGen === s.subGen && this._entryStillRelevant(entry)) {
            this._recover('subscription rejected', false);
          }
          return;
        }

        if (op === 'subscribe') {
          s.subAcks += 1;
          for (const t of entry.topics) {
            if (s.activeTopicSet.has(t)) {
              s.confirmedTopics.add(t);
            }
          }
          this._afterConfirm();
        } else if (op === 'unsubscribe') {
          s.subAcks += 1;
          for (const t of entry.topics) {
            if (!s.activeTopicSet.has(t)) {
              s.confirmedTopics.delete(t);
            }
          }
          this._notify();
        }
        this._log('log', `ACK ${op}`, { success: msg.success, ret_msg: msg.ret_msg, reqId });
      },

      _entryStillRelevant(entry) {
        return entry && entry.subGen === this.state.subGen && entry.topics.some((t) => this.state.activeTopicSet.has(t));
      },

      _afterConfirm() {
        const s = this.state;
        const all = s.topics.length > 0 && s.topics.every((t) => s.confirmedTopics.has(t));
        if (all && s.recovering && !s.resyncRequested) {
          s.resyncRequested = true;
          const syncReqId = `sync-${s.recoveryGen}-${++s.reqSeq}`;
          s.activeSyncReqId = syncReqId;
          this._event('resync-requested', { recoveryGen: s.recoveryGen, syncReqId });
          const fn = this.hooks && this.hooks.onRecovered;
          if (typeof fn === 'function') {
            try { fn('reconnect', { recoveryGen: s.recoveryGen, syncReqId }); } catch (err) { console.error('[BybitWsClient] onRecovered hook', err); }
          }
        }
        this._notify();
      },

      // Приложение сообщает, что REST-синхронизация после восстановления завершилась успешно
      notifyRestSynced(syncToken) {
        const s = this.state;
        if (!s.recovering || !s.resyncRequested) return false;
        if (syncToken && typeof syncToken === 'object') {
          if (Number.isFinite(syncToken.recoveryGen) && syncToken.recoveryGen !== s.recoveryGen) {
            this._log('warn', 'Отклонён notifyRestSynced от устаревшего recoveryGen', { got: syncToken.recoveryGen, current: s.recoveryGen });
            return false;
          }
          if (syncToken.syncReqId && s.activeSyncReqId && syncToken.syncReqId !== s.activeSyncReqId) {
            this._log('warn', 'Отклонён notifyRestSynced от устаревшего syncReqId', { got: syncToken.syncReqId, current: s.activeSyncReqId });
            return false;
          }
        } else if (typeof syncToken === 'string' && s.activeSyncReqId && syncToken !== s.activeSyncReqId) {
          this._log('warn', 'Отклонён notifyRestSynced по несовпадающему токену синхронизации');
          return false;
        }
        s.recovering = false;
        s.resyncRequested = false;
        s.activeSyncReqId = null;
        this._event('resynced', { recoveryGen: s.recoveryGen });
        this._notify();
        return true;
      },

      // ---- Heartbeat: пропуск pong сам по себе соединение не закрывает ----
      _sendPing(ws, cGen) {
        if (!this._isCurrent(ws, cGen) || ws.readyState !== WebSocket.OPEN) return;
        if (this.state.awaitingPong) return;
        const reqId = `ws-ping-${this.state.pingsSent + 1}`;
        if (!this._sendJson(ws, { op: 'ping', req_id: reqId })) return;
        const now = Date.now();
        this.state.lastPingAt = now;
        this.state.lastPingReqId = reqId;
        this.state.awaitingPong = true;
        this.state.pingGraceUsed = false;
        this.state.pingsSent += 1;
        this._armPongTimer(ws, cGen, now, reqId);
      },

      _armPongTimer(ws, cGen, armedAt, reqId) {
        if (this.state.pongTimer !== null) clearTimeout(this.state.pongTimer);
        this.state.pongTimer = setTimeout(() => this._onPongTimeout(ws, cGen, armedAt, reqId), this.pongTimeoutMs);
      },

      _onPongTimeout(ws, cGen, armedAt, pingReqId) {
        if (!this._isCurrent(ws, cGen) || !this.state.awaitingPong) return;
        const s = this.state;
        const now = Date.now();
        const lateMs = now - (armedAt + this.pongTimeoutMs);
        if ((lateMs > this.timerGapMs || now < s.graceUntil) && !s.pingGraceUsed) {
          s.pingGraceUsed = true;
          s.suspectedPauses += 1;
          s.graceUntil = Math.max(s.graceUntil, now + this.resumeGraceMs);
          this._event('pong-timeout-forgiven', { lateMs });
          this._log('warn', `Таймаут pong не засчитан (таймер опоздал на ${lateMs} мс или пауза страницы); ждём ещё ${this.pongTimeoutMs} мс`);
          this._armPongTimer(ws, cGen, now, pingReqId || s.lastPingReqId);
          return;
        }
        // S6: после отправки активного ping приходил pong без эха — канал жив, но к этому ping он не привязан.
        // Такой timeout не считается пропуском (missedPongs/pongMissStreak/timedOutPings не меняются).
        if (Number.isFinite(s.lastPingAt) && s.lastNoEchoPongAt !== null && s.lastNoEchoPongAt >= s.lastPingAt) {
          s.unattributedTimeouts += 1;
          s.awaitingPong = false;
          s.pongTimer = null;
          this._event('pong-timeout-unattributed', { lastPingAt: s.lastPingAt, lastNoEchoPongAt: s.lastNoEchoPongAt });
          this._log('warn', 'Таймаут pong не засчитан как пропуск: после отправки ping приходил pong без req_id (канал активен, соответствие неопределённо)');
          this._evaluateHealth(now);
          return;
        }
        s.missedPongs += 1;
        s.pongMissStreak += 1;
        s.timedOutPings.push({ reqId: pingReqId || s.lastPingReqId || null, timedOutAt: now });
        this._pruneTimedOutPings(now);
        s.awaitingPong = false;
        s.pongTimer = null;
        this._event('pong-missed', { streak: s.pongMissStreak, lateMs, streamAliveMs: s.lastMsgAt ? now - s.lastMsgAt : null });
        this._log('warn', `Не получен pong за ${this.pongTimeoutMs} мс (missed=${s.missedPongs}, подряд=${s.pongMissStreak}); сокет сохраняется, решение по общему молчанию потока`);
        this._evaluateHealth(now);
      },

      _handlePong(msg, recvAt, cGen) {
        if (cGen !== this.state.connGen) {
          this.state.staleMessagesDropped += 1;
          return;
        }
        const s = this.state;
        s.pongsReceived += 1;
        s.lastPongAt = recvAt;
        const echoed = this._normalizeReqId(msg && msg.req_id);
        this._pruneTimedOutPings(recvAt);

        let kind; // confirmed | late | ambiguous
        let matchedTimedOutIdx = -1;

        if (echoed !== null) {
          s.pongEchoSeen += 1;
          if (s.awaitingPong && echoed === s.lastPingReqId) {
            kind = 'confirmed';
          } else {
            matchedTimedOutIdx = s.timedOutPings.findIndex((item) => item.reqId === echoed);
            kind = 'late';
          }
        } else {
          s.pongNoEcho += 1;
          s.lastNoEchoPongAt = recvAt;      // S6: любой pong без эха — доказательство активности канала (на ping не привязывается)
          // S6: pong без req_id никогда не подтверждает конкретный ping (нет confirmed-by-exclusion)
          if (s.awaitingPong) {
            kind = 'ambiguous';
          } else {
            kind = 'late';
          }
        }

        if (kind === 'confirmed') {
          s.pongsConfirmed += 1;
          if (Number.isFinite(s.lastPingAt)) s.lastRttMs = Math.max(0, recvAt - s.lastPingAt);
          if (s.pongTimer !== null) { clearTimeout(s.pongTimer); s.pongTimer = null; }
          s.awaitingPong = false;
          s.lastPingReqId = null;
          s.pongMissStreak = 0;
          this._evaluateHealth(recvAt);
        } else if (kind === 'late') {
          s.latePongs += 1;
          // S6: удаление из timedOutPings только при точном совпадении req_id. No-echo late pong записи не трогает.
          if (echoed !== null && matchedTimedOutIdx >= 0) {
            s.timedOutPings.splice(matchedTimedOutIdx, 1);
          }
          this._event('late-pong', { echoed, matched: echoed !== null && matchedTimedOutIdx >= 0 });
        } else {
          // S6: неоднозначный pong ничего не подтверждает и не отменяет ожидание текущего ping:
          // pongTimer, awaitingPong и lastPingReqId сохраняются; RTT, счётчики подтверждений и серия пропусков не меняются.
          // Он учитывается только как доказательство активности канала (lastNoEchoPongAt) при решении о timeout.
          s.ambiguousPongs += 1;
          this._event('ambiguous-pong', { candidatesTimedOut: s.timedOutPings.length });
          this._log('warn', 'pong без req_id при активном ожидании: соответствие неопределённо; ожидание текущего ping сохранено, серия пропусков не сбрасывается');
        }
      },

      _startHeartbeat(ws, cGen) {
        this._stopHeartbeat();
        this._sendPing(ws, cGen);
        this.state.pingTimer = setInterval(() => {
          this._sendPing(ws, cGen);
        }, this.pingIntervalMs);
      },

      _evaluateHealth(now) {
        const s = this.state;
        if (s.status !== 'open' || !s.ws) return;
        const base = s.lastMsgAt !== null ? s.lastMsgAt : s.openedAt;
        const silenceMs = base ? now - base : 0;
        const streamAlive = silenceMs <= this.streamAliveMs;
        let health = 'ok';
        if (s.pongMissStreak >= this.degradedMisses) health = 'degraded';
        else if (s.pongMissStreak >= 1) health = 'warn';
        if (!streamAlive && (s.awaitingPong || s.pongMissStreak > 0)) health = 'suspect';
        if (health !== s.health) {
          this._event('health', { from: s.health, to: health, silenceMs, streak: s.pongMissStreak });
          this._log(health === 'ok' ? 'log' : 'warn', `Состояние heartbeat: ${s.health} → ${health}`, { silenceMs, streak: s.pongMissStreak });
          s.health = health;
          this._notify();
        }
        if (silenceMs > this.stallMs && now >= s.graceUntil) {
          s.stallsDetected += 1;
          this._event('stall', { silenceMs });
          this._log('warn', `Ни pong, ни рыночных сообщений ${silenceMs} мс — соединение признано зависшим, восстановление`);
          this._recover('stall', true);
        }
      },

      _watchdogTick() {
        const s = this.state;
        const now = Date.now();
        this._pruneTimedOutPings(now);
        this._pruneAbandoned();
        const gap = now - s.lastWatchdogAt;
        s.lastWatchdogAt = now;
        if (gap > this.timerGapMs) {
          s.timerGaps += 1;
          s.graceUntil = now + this.resumeGraceMs;
          this._event('timer-gap', { gapMs: gap });
          this._log('warn', `Пауза таймеров страницы ${gap} мс — решения о зависании отложены на ${this.resumeGraceMs} мс`);
        }
        if (!s.ws) return;
        if (s.ws.readyState === WebSocket.OPEN && s.status === 'open') {
          this._evaluateHealth(now);
          for (const [reqId, entry] of Array.from(s.pendingSubs.entries())) {
            if (now - entry.sentAt <= this.subAckTimeoutMs || now < s.graceUntil) continue;
            s.pendingSubs.delete(reqId);
            if (entry.op !== 'subscribe' || !this._entryStillRelevant(entry)) continue;
            const stillMissing = entry.topics.filter((t) => s.activeTopicSet.has(t) && !s.confirmedTopics.has(t));
            if (stillMissing.length === 0) continue;
            if (entry.retries < this.subRetryMax) {
              s.subRetries += 1;
              this._log('warn', `Нет подтверждения подписки, повторная отправка (${entry.retries + 1}/${this.subRetryMax})`, stillMissing);
              this._sendSub(s.ws, 'subscribe', stillMissing, entry.retries + 1);
            } else {
              s.subFailures += 1;
              this._event('sub-unconfirmed', { topics: stillMissing });
              this._log('error', 'Подписка не подтверждена после повторов — переподключение', stillMissing);
              this._recover('subscription unconfirmed', false);
              return;
            }
          }
        }
      },

      // Единственное место, где закрытие сокета учитывается в activeSockets (идемпотентно: onclose и prune не задваиваются).
      _accountClose(ws) {
        const s = this.state;
        if (!ws || s.closeAccounted.has(ws)) return;
        s.closeAccounted.add(ws);
        s.activeSockets = Math.max(0, s.activeSockets - 1);
      },

      // Ограничивает множество abandoned: убирает сокеты в CLOSED без onclose и режет по maxAbandonedTracked.
      _pruneAbandoned() {
        const s = this.state;
        for (const ws of Array.from(s.abandoned)) {
          if (ws.readyState === WebSocket.CLOSED) {
            s.abandoned.delete(ws);
            s.abandonedPrunedClosed += 1;
            this._accountClose(ws);
          }
        }
        while (s.abandoned.size > this.maxAbandonedTracked) {
          const oldest = s.abandoned.values().next().value;
          s.abandoned.delete(oldest);
          s.abandonedEvicted += 1;
          try { oldest.onopen = null; oldest.onmessage = null; oldest.onerror = null; } catch (_) {}
          try { oldest.close(4000, 'evicted'); } catch (_) {}
          this._log('warn', 'Список abandoned-сокетов переполнен: самый старый исключён из учёта');
        }
      },

      _abandonSocket(ws, reason) {
        if (!ws) return;
        const s = this.state;
        s.abandonedSockets += 1;
        s.abandoned.add(ws);
        this._pruneAbandoned();
        this._event('socket-abandoned', { reason, readyState: ws.readyState });
        try { ws.onopen = null; ws.onmessage = null; ws.onerror = null; } catch (_) {}
        try { ws.close(4000, String(reason).slice(0, 100)); } catch (_) {}
      },

      _detachCurrent(reason) {
        const s = this.state;
        this._clearReconnectTimer();
        this._clearConnectTimer();
        this._clearStableTimer();
        this._stopHeartbeat();
        s.pendingSubs.clear();
        s.confirmedTopics.clear();
        const ws = s.ws;
        s.ws = null;
        s.health = 'ok';
        this._abandonSocket(ws, reason);
      },

      _beginRecoveryCycle() {
        const s = this.state;
        if (!s.everOpened) return;
        s.recoveryGen += 1;
        s.recovering = true;
        s.resyncRequested = false;
        s.activeSyncReqId = null;
      },

      _recover(reason, immediate) {
        const s = this.state;
        if (s.manualClose) return;
        s.recoveries += 1;
        this._beginRecoveryCycle();
        this._detachCurrent(reason);
        const cGen = this._bumpConnGen();
        s.status = 'reconnecting';
        this._event('recover', { reason, immediate, attempt: s.reconnectAttempt, recoveryGen: s.recoveryGen });
        this._log('warn', `Восстановление соединения: ${reason}`);
        this._notify();
        if (immediate && s.reconnectAttempt === 0) {
          this._openSocket(cGen);
        } else {
          this._scheduleReconnect(cGen);
        }
      },

      _scheduleReconnect(cGen) {
        if (cGen !== this.state.connGen || this.state.manualClose) return;
        this._clearReconnectTimer();
        const exp = Math.min(this.reconnectMaxMs, this.reconnectBaseMs * (2 ** this.state.reconnectAttempt));
        const jitter = Math.round(exp * 0.2 * Math.random());
        const delayMs = Math.min(this.reconnectMaxMs, exp + jitter);
        this.state.reconnectAttempt += 1;
        this.state.status = 'reconnecting';
        this._log('warn', `Переподключение через ${delayMs} мс (попытка #${this.state.reconnectAttempt})`);
        this._notify();
        this.state.reconnectTimer = setTimeout(() => {
          this.state.reconnectTimer = null;
          if (cGen !== this.state.connGen || this.state.manualClose) return;
          this._openSocket(cGen);
        }, delayMs);
      },

      _getTickerEntry(symbol) {
        if (!this.state.tickerBySymbol.has(symbol)) {
          this.state.tickerBySymbol.set(symbol, {
            symbol,
            state: null,
            snapshotReceived: false,
            ready: false,
            csLast: null,
            providerEventTimeMs: null,
            snapshots: 0,
            deltas: 0,
            csFwd: 0,
            csDup: 0,
            csBack: 0,
            csInvalid: 0,
            preservedMissingCount: 0
          });
        }
        return this.state.tickerBySymbol.get(symbol);
      },

      // После нового сокета / stop / смены подписки накопленное состояние тикера больше не считается актуальным:
      // Bybit пришлёт новый snapshot, а до него ready=false. Счётчики не трогаем.
      _resetTickerReadiness(onlyInactive) {
        const s = this.state;
        for (const [sym, entry] of s.tickerBySymbol.entries()) {
          if (onlyInactive && s.activeTopicSet.has(`tickers.${sym}`)) continue;
          entry.state = null;
          entry.snapshotReceived = false;
          entry.ready = false;
          entry.csLast = null;
          entry.providerEventTimeMs = null;
        }
      },

      // Известные поля ticker (linear): имя -> правило. Неизвестные поля допускаются (Bybit может добавлять поля).
      //  price  : непустая числовая строка >= 0
      //  num    : числовая строка >= 0 (пустая строка допустима: Bybit присылает '' для не применимых полей)
      //  signed : как num, но может быть отрицательной
      //  text   : строка
      _tickerFieldRules: {
        lastPrice: 'price', markPrice: 'price', indexPrice: 'price', bid1Price: 'price', ask1Price: 'price',
        prevPrice24h: 'price', prevPrice1h: 'price', highPrice24h: 'price', lowPrice24h: 'price',
        bid1Size: 'num', ask1Size: 'num', volume24h: 'num', turnover24h: 'num',
        openInterest: 'num', openInterestValue: 'num', nextFundingTime: 'num',
        price24hPcnt: 'signed', fundingRate: 'signed',
        tickDirection: 'text'
      },

      // Возвращает null, если поле корректно, иначе строку с причиной. Неизвестные поля — корректны.
      _validateTickerField(name, value) {
        const rule = this._tickerFieldRules[name];
        if (!rule) return null;
        if (rule === 'text') return typeof value === 'string' ? null : 'не строка';
        if (typeof value !== 'string') return 'не строка';
        if (value === '') return rule === 'price' ? 'пустая строка' : null;
        if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value)) return 'не число';
        const n = Number(value);
        if (!Number.isFinite(n)) return 'не конечное число';
        if (n < 0 && rule !== 'signed') return 'отрицательное значение';
        return null;
      },

      // Полная проверка payload до любых изменений состояния. Возвращает { ok, reason }.
      //  - data — обычный непустой объект;
      //  - data.symbol: для snapshot обязателен, для delta необязателен; если есть — строго равен символу из топика;
      //  - все известные поля проходят _validateTickerField;
      //  - snapshot обязан содержать корректный lastPrice;
      //  - cs, если присутствует, — конечное число.
      _hasValidTickerPayload(topicSymbol, msg) {
        const data = msg && msg.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'data не объект' };
        if (msg.type !== 'snapshot' && msg.type !== 'delta') return { ok: false, reason: `неизвестный type: ${msg.type}` };
        if (Object.keys(data).length === 0) return { ok: false, reason: 'пустой data' };
        if ('symbol' in data) {
          if (typeof data.symbol !== 'string' || data.symbol !== topicSymbol) {
            return { ok: false, reason: `symbol ${String(data.symbol)} не совпадает с топиком ${topicSymbol}` };
          }
        } else if (msg.type === 'snapshot') {
          return { ok: false, reason: 'snapshot без symbol' };
        }
        for (const [k, v] of Object.entries(data)) {
          const why = this._validateTickerField(k, v);
          if (why) return { ok: false, reason: `поле ${k}: ${why}` };
        }
        if (msg.type === 'snapshot' && !('lastPrice' in data)) return { ok: false, reason: 'snapshot без lastPrice' };
        if (msg.cs !== undefined && !(typeof msg.cs === 'number' && Number.isFinite(msg.cs))) {
          return { ok: false, reason: 'cs не конечное число', csInvalid: true };
        }
        return { ok: true, reason: null };
      },

      _handleTickerMessage(msg, recvAt, cGen) {
        if (cGen !== this.state.connGen || !this._isTopicActive(msg.topic)) {
          this.state.staleMessagesDropped += 1;
          return;
        }
        const sym = msg.topic.slice('tickers.'.length);

        // 1) Валидация ДО любого изменения состояния
        const check = this._hasValidTickerPayload(sym, msg);
        if (!check.ok) {
          this.state.invalidStreamMessages += 1;
          if (check.csInvalid && this.state.tickerBySymbol.has(sym)) this.state.tickerBySymbol.get(sym).csInvalid += 1;
          this._log('warn', `Ticker ${sym}: сообщение отклонено — ${check.reason}`);
          return;
        }
        const providerEventTimeMs = BybitAdapter.parseProviderTime(msg.ts);
        if (!Number.isSafeInteger(providerEventTimeMs)) {
          this.state.invalidStreamMessages += 1;
          this._log('warn', `Ticker ${sym}: сообщение отклонено — отсутствует или некорректна provider event timestamp (msg.ts)`);
          return;
        }
        const data = msg.data;
        const entry = this._getTickerEntry(sym);
        const hasCs = typeof msg.cs === 'number';

        // Provider event time is an independent ordering guard; cs may be absent.
        // Equal timestamps are allowed because multiple valid updates can share one server millisecond.
        if (Number.isSafeInteger(entry.providerEventTimeMs) &&
            providerEventTimeMs < entry.providerEventTimeMs) {
          this.state.invalidStreamMessages += 1;
          this._log('warn', `Ticker ${sym}: старое provider event time (${providerEventTimeMs} < ${entry.providerEventTimeMs}) — сообщение отброшено`);
          return;
        }

        // 2) Delta до первого snapshot не применяется: без базового snapshot состояние было бы неполным
        if (msg.type === 'delta' && !entry.snapshotReceived) {
          entry.deltas += 1;
          this.state.deltasBeforeSnapshot += 1;
          this._log('warn', `Ticker ${sym}: delta до snapshot — не применяется`);
          return;
        }

        // 3) Порядок cs проверяется ДО изменения состояния: дубликат и старое сообщение состояние не перезаписывают
        if (hasCs && entry.csLast !== null) {
          if (msg.cs < entry.csLast) {
            entry.csBack += 1;
            this.state.invalidStreamMessages += 1;
            this._log('warn', `Ticker ${sym}: cs назад (${msg.cs} < ${entry.csLast}) — сообщение отброшено`);
            return;
          }
          if (msg.cs === entry.csLast) {
            entry.csDup += 1;
            this._log('warn', `Ticker ${sym}: дубликат cs (${msg.cs}) — сообщение отброшено`);
            return;
          }
          entry.csFwd += 1;
        }

        // 4) Применение
        if (msg.type === 'snapshot') {
          entry.snapshots += 1;
          entry.state = Object.assign({}, data);
          entry.snapshotReceived = true;
          entry.ready = true;
        } else {
          entry.deltas += 1;
          const missingKeys = Object.keys(entry.state).filter((k) => !(k in data));
          Object.assign(entry.state, data);
          if (missingKeys.length > 0) entry.preservedMissingCount += 1;
        }
        if (hasCs) entry.csLast = msg.cs;
        entry.providerEventTimeMs = providerEventTimeMs;

        this._log('log', `Ticker ${sym} (${msg.type})`, {
          lastPrice: entry.state ? entry.state.lastPrice : undefined,
          cs: msg.cs,
          recvAt
        });
        // A delta that changes only non-price fields must not refresh the displayed
        // last-traded price or its freshness clock using an inherited value.
        const hasLastPriceUpdate = msg.type === 'snapshot' ||
          Object.prototype.hasOwnProperty.call(data, 'lastPrice');
        const lastPrice = Number(entry.state && entry.state.lastPrice);
        if (hasLastPriceUpdate && Number.isFinite(lastPrice) && lastPrice > 0) {
          const event = Object.freeze({
            symbol: sym,
            lastPrice,
            providerEventTimeMs,
            receivedAtMs: recvAt,
            cs: hasCs ? msg.cs : null,
            type: msg.type,
            connGen: cGen,
            recoveryGen: this.state.recoveryGen
          });
          const onTicker = this.hooks && this.hooks.onTicker;
          if (typeof onTicker === 'function') {
            try { onTicker(event); } catch (err) { this._log('error', 'onTicker hook failed', err && err.message ? err.message : err); }
          }
        }
      },

      _handleKlineMessage(msg, recvAt, cGen) {
        if (cGen !== this.state.connGen || !this._isTopicActive(msg.topic)) {
          this.state.staleMessagesDropped += 1;
          return;
        }
        const parts = typeof msg.topic === 'string' ? msg.topic.split('.') : [];
        const interval = parts.length === 3 ? parts[1] : null;
        const symbol = parts.length === 3 ? parts[2] : null;
        const stepMs = BybitAdapter.intervalToMs(interval);
        const items = Array.isArray(msg.data) ? msg.data : [];
        const onKline = this.hooks && this.hooks.onKline;
        const reject = (reason) => {
          this.state.invalidStreamMessages += 1;
          this._log('warn', `Kline ${msg.topic}: сообщение отклонено — ${reason}`);
          if (typeof onKline === 'function') {
            try { onKline(Object.freeze({ valid: false, symbol, interval, reason, receivedAtMs: recvAt, connGen: cGen, recoveryGen: this.state.recoveryGen })); }
            catch (err) { this._log('error', 'onKline hook failed', err && err.message ? err.message : err); }
          }
        };
        if (parts.length !== 3 || !stepMs || symbol !== this.state.symbol || interval !== this.state.interval) {
          reject('topic symbol/interval не совпадает с активной подпиской');
          return;
        }
        if (!['snapshot', 'delta'].includes(msg.type) || items.length === 0) {
          reject('неподдерживаемый тип сообщения или пустой data');
          return;
        }
        for (const item of items) {
          if (!item || typeof item !== 'object' || String(item.interval) !== interval) {
            reject('некорректный объект свечи или interval');
            continue;
          }
          const parseIntMs = (value) => {
            const n = typeof value === 'number' ? value :
              (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN);
            return Number.isSafeInteger(n) && n > 0 ? n : null;
          };
          const parseDecimal = (value) => {
            if (typeof value !== 'string' && typeof value !== 'number') return null;
            if (typeof value === 'string' && !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return null;
            const n = Number(value);
            return Number.isFinite(n) ? n : null;
          };
          const start = parseIntMs(item.start);
          const end = parseIntMs(item.end);
          const open = parseDecimal(item.open);
          const high = parseDecimal(item.high);
          const low = parseDecimal(item.low);
          const close = parseDecimal(item.close);
          const volume = parseDecimal(item.volume);
          const turnover = parseDecimal(item.turnover);
          if (!start || !end || open === null || high === null || low === null || close === null ||
              volume === null || turnover === null || typeof item.confirm !== 'boolean') {
            reject('отсутствуют или некорректны обязательные поля OHLCV/time/confirm');
            continue;
          }
          if (!BybitAdapter.isAlignedToUtcGrid(start, interval) || end !== start + stepMs - 1) {
            reject('timestamp свечи не выровнен по сетке таймфрейма');
            continue;
          }
          if (open <= 0 || high <= 0 || low <= 0 || close <= 0 || volume < 0 || turnover < 0 ||
              high < Math.max(open, close, low) || low > Math.min(open, close, high)) {
            reject('нарушены ограничения OHLCV');
            continue;
          }
          const providerEventTimeMs = BybitAdapter.parseProviderTime(msg.ts);
          if (!Number.isSafeInteger(providerEventTimeMs)) {
            reject('отсутствует или некорректна provider event timestamp (msg.ts)');
            continue;
          }
          const candle = Object.freeze({
            ts: start,
            closeTs: start + stepMs,
            open,
            high,
            low,
            close,
            volume,
            turnover,
            confirmed: item.confirm
          });
          const event = Object.freeze({
            valid: true,
            symbol,
            interval,
            candle,
            providerEventTimeMs,
            receivedAtMs: recvAt,
            connGen: cGen,
            recoveryGen: this.state.recoveryGen,
            messageType: msg.type
          });
          this._log('log', `Kline ${msg.topic} (${msg.type})`, {
            start,
            close,
            confirm: item.confirm,
            recvAt
          });
          if (typeof onKline === 'function') {
            try { onKline(event); } catch (err) { this._log('error', 'onKline hook failed', err && err.message ? err.message : err); }
          }
        }
      },

      _handleMessage(event, cGen) {
        if (cGen !== this.state.connGen) {
          this.state.staleMessagesDropped += 1;
          return;
        }
        const s = this.state;
        const recvAt = Date.now();
        s.lastMsgAt = recvAt;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch (err) {
          this._log('warn', 'Некорректный JSON во входящем кадре WS');
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (msg.op === 'pong' || (msg.op === 'ping' && msg.ret_msg === 'pong')) {
          this._handlePong(msg, recvAt, cGen);
          return;
        }
        s.lastNonPongAt = recvAt;
        if (s.health === 'suspect') this._evaluateHealth(recvAt);
        if (msg.op === 'subscribe' || msg.op === 'unsubscribe') {
          this._handleAck(msg);
          return;
        }
        if (typeof msg.topic === 'string') {
          if (msg.topic.startsWith('tickers.')) {
            this._handleTickerMessage(msg, recvAt, cGen);
            return;
          }
          if (msg.topic.startsWith('kline.')) {
            this._handleKlineMessage(msg, recvAt, cGen);
            return;
          }
        }
      },

      _openSocket(cGen) {
        const s = this.state;
        if (cGen !== s.connGen || s.manualClose) return;
        if (s.ws && (s.ws.readyState === WebSocket.CONNECTING || s.ws.readyState === WebSocket.OPEN)) {
          s.duplicateBlocked += 1;
          this._log('warn', 'Попытка создать дублирующее WebSocket-соединение отклонена');
          return;
        }
        if (s.ws) {
          const leftover = s.ws;
          s.ws = null;
          this._abandonSocket(leftover, 'leftover');
        }

        s.status = (s.reconnectAttempt > 0 || s.recovering) ? 'reconnecting' : 'connecting';
        this._setActiveTopics(this.buildTopics(s.symbol, s.interval));
        this._startWatchdog();

        let ws;
        try {
          ws = new WebSocket(this.url);
        } catch (err) {
          this._log('error', 'Не удалось создать экземпляр WebSocket', err && err.message ? err.message : err);
          this._scheduleReconnect(cGen);
          return;
        }

        this._resetTickerReadiness();
        s.ws = ws;
        s.socketsCreated += 1;
        s.activeSockets += 1;
        s.maxConcurrentSockets = Math.max(s.maxConcurrentSockets, s.activeSockets);
        this._log('log', 'Открытие соединения', { topics: s.topics });
        this._notify();

        this._clearConnectTimer();
        s.connectTimer = setTimeout(() => {
          s.connectTimer = null;
          if (!this._isCurrent(ws, cGen) || ws.readyState !== WebSocket.CONNECTING) return;
          this._event('connect-timeout');
          this._log('warn', `Соединение не открылось за ${this.connectTimeoutMs} мс`);
          this._recover('connect timeout', false);
        }, this.connectTimeoutMs);

        ws.onopen = () => {
          if (!this._isCurrent(ws, cGen)) return;
          const now = Date.now();
          this._clearConnectTimer();
          s.status = 'open';
          s.openedAt = now;
          s.lastMsgAt = null;
          s.lastNonPongAt = null;
          s.pongMissStreak = 0;
          s.lastPingReqId = null;
          s.lastNoEchoPongAt = null;
          s.timedOutPings = [];
          s.health = 'ok';
          s.everOpened = true;
          s.confirmedTopics.clear();
          s.pendingSubs.clear();
          this._clearReconnectTimer();
          this._clearStableTimer();
          s.stableTimer = setTimeout(() => {
            s.stableTimer = null;
            if (this._isCurrent(ws, cGen)) s.reconnectAttempt = 0;
          }, this.stableResetMs);
          this._sendSub(ws, 'subscribe', s.topics.slice());
          this._log('log', 'Отправлена подписка (ждём подтверждение)', { topics: s.topics });
          this._startHeartbeat(ws, cGen);
          this._notify();
        };

        ws.onmessage = (ev) => {
          if (cGen !== s.connGen || s.ws !== ws) return;
          this._handleMessage(ev, cGen);
        };

        ws.onerror = () => {
          if (cGen !== s.connGen || s.ws !== ws) return;
          this._log('warn', 'Событие ошибки WebSocket');
        };

        ws.onclose = (ev) => {
          this._accountClose(ws);
          s.abandoned.delete(ws);
          if (s.ws !== ws) {
            this._log('log', 'Закрыт старый WebSocket-экземпляр (игнорируется для текущего соединения)');
            return;
          }
          s.ws = null;
          this._clearConnectTimer();
          this._clearStableTimer();
          this._stopHeartbeat();
          s.pendingSubs.clear();
          s.confirmedTopics.clear();
          s.health = 'ok';
          const code = ev && typeof ev.code === 'number' ? ev.code : 1006;
          const reason = ev && ev.reason ? ev.reason : '';
          this._log('log', 'Соединение закрыто', { code, reason, wasClean: Boolean(ev && ev.wasClean) });
          this._event('close', { code, reason });

          if (cGen !== s.connGen || s.manualClose) {
            if (s.manualClose) s.status = 'closed';
            this._notify();
            return;
          }
          this._beginRecoveryCycle();
          this._scheduleReconnect(cGen);
        };
      },

      start(symbol, interval) {
        const s = this.state;
        s.manualClose = false;
        s.stoppedByPagehide = false;
        s.symbol = String(symbol || s.symbol || 'BTCUSDT').toUpperCase();
        s.interval = this.supportedIntervals.has(interval) ? interval : (s.interval || '240');
        s.reconnectAttempt = 0;
        this._bumpSubGen();
        this._detachCurrent('start');
        const cGen = this._bumpConnGen();
        this._openSocket(cGen);
      },

      setSubscription(symbol, interval) {
        const s = this.state;
        const previousSymbol = s.symbol;
        const nextSymbol = String(symbol || s.symbol).toUpperCase();
        const nextInterval = this.supportedIntervals.has(interval) ? interval : s.interval;
        const prevTopics = s.topics.slice();
        const nextTopics = this.buildTopics(nextSymbol, nextInterval);

        if (nextSymbol !== previousSymbol) {
          const nextTicker = this._getTickerEntry(nextSymbol);
          nextTicker.state = null;
          nextTicker.snapshotReceived = false;
          nextTicker.ready = false;
          nextTicker.csLast = null;
          nextTicker.providerEventTimeMs = null;
        }
        s.symbol = nextSymbol;
        s.interval = nextInterval;
        this._setActiveTopics(nextTopics);
        this._resetTickerReadiness(true);
        s.manualClose = false;
        const nextSubGen = this._bumpSubGen();

        for (const [pendingReqId, item] of Array.from(s.pendingSubs.entries())) {
          if (!item) {
            s.pendingSubs.delete(pendingReqId);
            continue;
          }
          if (item.op === 'subscribe') {
            const hasRelevantTopic = Array.isArray(item.topics) && item.topics.some((t) => s.activeTopicSet.has(t));
            if (item.subGen !== nextSubGen || !hasRelevantTopic) {
              s.pendingSubs.delete(pendingReqId);
            }
          }
        }

        if (s.recovering) {
          s.activeSyncReqId = null;
          s.resyncRequested = false;
        }

        const ws = s.ws;
        if (ws && ws.readyState === WebSocket.OPEN) {
          const prevSet = new Set(prevTopics);
          const nextSet = new Set(nextTopics);
          const toUnsub = prevTopics.filter((t) => !nextSet.has(t));
          const pendingSubTopics = new Set();
          for (const item of s.pendingSubs.values()) {
            if (item && item.op === 'subscribe' && item.subGen === nextSubGen && Array.isArray(item.topics)) {
              for (const t of item.topics) pendingSubTopics.add(t);
            }
          }
          const toSub = nextTopics.filter((t) => !prevSet.has(t) || (!s.confirmedTopics.has(t) && !pendingSubTopics.has(t)));
          if (toUnsub.length > 0) this._sendSub(ws, 'unsubscribe', toUnsub);
          if (toSub.length > 0) this._sendSub(ws, 'subscribe', toSub);
          this._log('log', 'Обновлены подписки', { unsubscribed: toUnsub, subscribed: toSub, active: nextTopics });
          this._notify();
          return;
        }

        if (ws && ws.readyState === WebSocket.CONNECTING) {
          this._log('log', 'Соединение в состоянии CONNECTING — подписки будут отправлены после открытия', { active: nextTopics });
          return;
        }

        if (ws) {
          this._recover('subscription change on dead socket', true);
          return;
        }

        if (s.reconnectTimer !== null) {
          this._log('log', 'Переподключение запланировано — новые подписки применятся при открытии', { active: nextTopics });
          return;
        }

        const cGen = this._bumpConnGen();
        this._openSocket(cGen);
      },

      reconnectNow() {
        this.state.manualClose = false;
        this.state.reconnectAttempt = 0;
        this._recover('manual reconnect', true);
      },

      stop(manualClose = true, code = 1000, reason = 'client stop') {
        const s = this.state;
        s.manualClose = Boolean(manualClose);
        this._bumpConnGen();
        this._bumpSubGen();
        this._clearReconnectTimer();
        this._clearConnectTimer();
        this._clearStableTimer();
        this._stopHeartbeat();
        this._stopWatchdog();
        s.pendingSubs.clear();
        s.confirmedTopics.clear();
        const ws = s.ws;
        s.ws = null;
        s.status = 'closed';
        s.health = 'ok';
        this._resetTickerReadiness();
        if (ws) {
          s.abandoned.add(ws);
          this._pruneAbandoned();
          try { ws.onopen = null; ws.onmessage = null; ws.onerror = null; } catch (_) {}
          try { ws.close(code, reason); } catch (_) {}
        }
        this._notify();
      },

      _onResume(reason) {
        const s = this.state;
        if (s.manualClose || s.status === 'idle' || s.status === 'closed') return;
        const now = Date.now();
        s.graceUntil = now + this.resumeGraceMs;
        s.lastWatchdogAt = now;
        this._event('resume', { reason, readyState: s.ws ? s.ws.readyState : null });
        const ws = s.ws;
        if (!ws || ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) {
          s.reconnectAttempt = 0;
          this._recover(`resume (${reason})`, true);
        } else if (ws.readyState === WebSocket.OPEN) {
          this._sendPing(ws, s.connGen);
        }
        this._notify();
      },

      attachLifecycle() {
        if (this._lifecycleAttached) return;
        this._lifecycleAttached = true;
        window.addEventListener('pagehide', (ev) => {
          this.state.stoppedByPagehide = true;
          this._event('pagehide', { persisted: !!(ev && ev.persisted) });
          this.stop(true, 1000, 'pagehide');
        });
        window.addEventListener('pageshow', (ev) => {
          const s = this.state;
          if (!s.stoppedByPagehide) return;
          this._event('pageshow-restart', { persisted: !!(ev && ev.persisted) });
          this._beginRecoveryCycle();
          this.start(s.symbol, s.interval);
        });
        document.addEventListener('visibilitychange', () => {
          this._event('visibility', { state: document.visibilityState });
          if (document.visibilityState === 'visible') this._onResume('visible');
        });
        window.addEventListener('online', () => {
          this._event('online');
          const s = this.state;
          if (s.ws && s.ws.readyState === WebSocket.OPEN) this._onResume('online');
          else if (!s.manualClose && s.status !== 'idle' && s.status !== 'closed') { s.reconnectAttempt = 0; this._recover('online', true); }
          this._notify();
        });
        window.addEventListener('offline', () => {
          this._event('offline');
          this._notify();
        });
      }
    };
  // @ca-compat-body:end
  return BybitWsClient;
}

module.exports = { createBybitWebSocketClient };
