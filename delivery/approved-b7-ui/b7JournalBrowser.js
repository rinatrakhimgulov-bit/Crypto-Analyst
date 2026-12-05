  // B7 observation journal: local, append-only hypotheses; no trading authority.
  function createB7Journal(storage) {
    const prefix = "ca.b7.observation.v1:", horizon = 72 * 3600000, minute = 60000;
    const mem = new Map(); let fault = "";
    const symbolOK = s => /^[A-Z0-9]+USDT$/.test(s);
    const key = (symbol, c) => prefix + JSON.stringify([symbol, c.at, c.side, c.route, c.stop]);
    const read = () => {
      try {
        if (!storage) throw Error("storage unavailable");
        for (let i=0;i<storage.length;i++) {
          const k=storage.key(i); if (!k || !k.startsWith(prefix)) continue;
          const x=JSON.parse(storage.getItem(k));
          if (x?.id===k && x.version===1 && symbolOK(x.symbol) && ["LONG","SHORT"].includes(x.candidate?.side) && Number.isSafeInteger(x.fill) && Number.isSafeInteger(x.cursor) && x.cursor>=x.fill && key(x.symbol,x.candidate)===k) {
            const m=mem.get(k); if (!m || (x.updatedAt??0)>(m.updatedAt??0)) mem.set(k,x);
          } else throw Error("invalid observation record");
        }
      } catch(e) { fault="Локальный журнал недоступен или повреждён. Экспортируйте имеющиеся записи."; }
      return [...mem.values()];
    };
    function save(x) {
      x.updatedAt=Date.now(); mem.set(x.id,x);
      try { if (!storage) throw Error("storage unavailable"); storage.setItem(x.id,JSON.stringify(x)); }
      catch(e) { fault="Не удалось сохранить гипотезу. Возможна потеря при закрытии. Экспортируйте JSON."; }
    }
    function record(symbol,c) {
      if(!symbolOK(symbol)||!["LONG","SHORT"].includes(c.side)||!Number.isSafeInteger(c.at)||!Number.isFinite(c.stop)||c.stop<=0||typeof c.route!=="string"||!Number.isSafeInteger(c.observedAt))return;
      const fill=Math.ceil(c.at/F)*F;if(c.observedAt>=fill)return;
      read(); const id=key(symbol,c); if(mem.has(id))return;
      // Fixed research parameters are not replaced by later hypotheses.
      save({version:1,id,symbol,candidate:{...c},fill,cursor:fill,deadline:fill+horizon,ref:null,first:null,tpAt:null,slAt:null,mfeR:0,maeR:0,missingMinutes:0,complete:false,createdAt:c.observedAt});
    }
    function advance(symbol,bars,cutoff) {
      if(!symbolOK(symbol)||!Number.isSafeInteger(cutoff)||!Array.isArray(bars)||!bars.length)return;
      const rows=bars.filter(b=>b.confirmed===true && b.closeTs===b.ts+minute && b.closeTs<=cutoff && [b.open,b.high,b.low,b.close].every(n=>Number.isFinite(n)&&n>0) && b.high>=Math.max(b.open,b.close,b.low) && b.low<=Math.min(b.open,b.close)).sort((a,b)=>a.ts-b.ts);
      if(!rows.length)return;
      for(const x of read().filter(x=>x.symbol===symbol&&!x.complete)){
        const end=Math.min(cutoff,x.deadline);if(end<=x.cursor)continue;
        let dirty=false;
        // Missing history is explicitly censored, never treated as a loss or win.
        if(rows[0].ts>x.cursor){const until=Math.min(rows[0].ts,end);x.missingMinutes+=(until-x.cursor)/minute;x.cursor=until;dirty=true;}
        for(const b of rows){
          if(b.ts<x.cursor||b.ts>=end)continue;
          if(b.ts>x.cursor){x.missingMinutes+=(b.ts-x.cursor)/minute;x.cursor=b.ts;dirty=true;}
          if(!x.ref&&b.ts===x.fill)x.ref=referenceAtOpen(x.candidate,b);
          if(x.ref?.status==="INVALID_AT_OPEN"){x.complete=true;dirty=true;break;}
          if(x.ref?.status==="REFERENCE_ONLY"){
            const r=x.ref,d=x.candidate.side==="LONG"?1:-1,risk=d*(r.entry-r.stop);
            const tp=d===1?b.high>=r.target:b.low<=r.target,sl=d===1?b.low<=r.stop:b.high>=r.stop;
            if(tp&&x.tpAt===null)x.tpAt=b.closeTs;
            if(sl&&x.slAt===null)x.slAt=b.closeTs;
            if(!x.first&&(tp||sl))x.first=x.missingMinutes?"UNKNOWN_ORDER":tp&&sl?"AMBIGUOUS":tp?"TP":"SL";
            x.mfeR=Math.max(x.mfeR,d===1?(b.high-r.entry)/risk:(r.entry-b.low)/risk);
            x.maeR=Math.max(x.maeR,d===1?(r.entry-b.low)/risk:(b.high-r.entry)/risk);
          }
          x.cursor=b.closeTs;dirty=true;
        }
        if(x.cursor>=x.deadline){x.complete=true;dirty=true;}
        if(dirty)save(x);
      }
    }
    function active(symbol,now) {return read().filter(x=>x.symbol===symbol&&!x.complete&&!x.first&&!x.missingMinutes&&x.ref?.status!=="INVALID_AT_OPEN"&&now<x.deadline).map(x=>({...x.candidate,ref:x.ref??undefined}));}
    function pendingSymbols(){return [...new Set(read().filter(x=>!x.complete).map(x=>x.symbol))];}
    function status(x){if(x.ref?.status==="INVALID_AT_OPEN")return "Недействительна при открытии";if(!x.ref)return x.missingMinutes?"Нет цены открытия · неполные данные":x.complete?"Нет цены открытия":"Ожидается цена открытия";const result=x.first==="TP"?"TP достигнут раньше SL":x.first==="SL"?(x.tpAt?"SL, затем TP":x.complete?"SL достигнут; TP не наблюдался":"SL достигнут; наблюдение TP продолжается"):x.first==="AMBIGUOUS"?"TP и SL в одной свече · порядок неизвестен":x.first==="UNKNOWN_ORDER"?"Порядок TP/SL неизвестен":x.complete?"Горизонт завершён":"Наблюдение";return result+(x.missingMinutes?" · есть пропуски данных":"")+(x.complete?" · завершено":"");}
    return {record,advance,active,pendingSymbols,read,status,error:()=>fault};
  }
  function mountB7Journal(document,host,journal){
    const panel=document.createElement("details");panel.id="b7AutoJournal";panel.style.cssText="margin:12px 0;min-width:0";
    const title=document.createElement("summary");title.textContent="Автоматический журнал B7";panel.append(title);
    const info=document.createElement("p");info.className="meta";info.textContent="Гипотезы, не реальные сделки. Хранение в этом браузере. Наблюдение только при работающем приложении; длительные пропуски отмечаются.";panel.append(info);
    const status=document.createElement("p");status.id="b7AutoJournalStatus";status.setAttribute("role","status");panel.append(status);
    const list=document.createElement("div");list.id="b7AutoJournalList";panel.append(list);
    const button=document.createElement("button");button.type="button";button.className="btn";button.textContent="Экспорт всех гипотез B7 · JSON";panel.append(button);
    button.addEventListener("click",()=>{const blob=new Blob([JSON.stringify({version:1,exportedAt:Date.now(),hypotheses:journal.read()},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="CryptoAnalyst_B7_observations.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
    function refresh(){const all=journal.read().sort((a,b)=>b.createdAt-a.createdAt);status.textContent=journal.error()||("Сохранено: "+all.length+" · в наблюдении: "+all.filter(x=>!x.complete).length+" · показаны последние 30");list.replaceChildren();if(!all.length)list.textContent="Пока нет зафиксированных гипотез.";for(const x of all.slice(0,30)){const item=document.createElement("div");item.style.cssText="padding:10px 0;border-bottom:1px solid #354354;overflow-wrap:anywhere;white-space:pre-wrap";const r=x.ref;item.textContent=x.symbol+" · "+x.candidate.side+" · "+new Date(x.candidate.at).toLocaleString("ru-RU")+"\n"+(r?.status==="REFERENCE_ONLY"?"Открытие: "+fmt2(r.entry)+" · TP: "+fmt2(r.target)+" · SL: "+fmt2(r.stop)+"\n":"")+journal.status(x)+(x.tpAt?"\nTP наблюдался: "+new Date(x.tpAt).toLocaleString("ru-RU"):"");list.append(item);}}
    panel.addEventListener("toggle",()=>{if(panel.open)refresh();});host.append(panel);refresh();return {refresh};
  }
  // tools/split-runtime/browser.mjs
  var names = { UP: "\u0412\u0432\u0435\u0440\u0445", DOWN: "\u0412\u043D\u0438\u0437", UNESTABLISHED: "\u041D\u0435 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0435\u043D\u043E" };
  var fmt2 = (x) => Number.isFinite(x) ? x.toLocaleString("ru-RU", { maximumFractionDigits: 8 }) : "\u2014";
  var utc = (x) => Number.isFinite(x) ? new Date(x).toLocaleString("ru-RU", { timeZone: "UTC" }) + " UTC" : "\u2014";
  var mount = ({ document, state, fetchSnapshot, enabled }) => {
    const old = document.getElementById("b7SetupCard");
    if (!old) return null;
    const card = document.createElement("section");
    card.className = "card";
    card.id = "integratedR1Card";
    old.parentNode.insertBefore(card, old);
    const title = document.createElement("h3");
    title.textContent = "B7 \xB7 \u041E\u0431\u044A\u0435\u0434\u0438\u043D\u0451\u043D\u043D\u043E\u0435 \u044F\u0434\u0440\u043E R1";
    card.append(title);
    const status = document.createElement("p");
    status.id = "integratedR1Status";
    card.append(status);
    const spot = mountSpotPreview(document, card);
    let storage=null;try{storage=document.defaultView.localStorage;}catch(e){}
    const observations=createB7Journal(storage);
    const archive=mountB7Journal(document,document.getElementById("journalCard")||card,observations);
    const journalNotice=document.createElement("p");journalNotice.className="meta";journalNotice.id="b7JournalNotice";card.append(journalNotice);
    let backgroundIndex=0;
    const diagnostic = document.createElement("details");
    const diagnosticTitle = document.createElement("summary");
    diagnosticTitle.textContent = "\u041F\u043E\u0434\u0440\u043E\u0431\u043D\u043E\u0441\u0442\u0438 \u0430\u043D\u0430\u043B\u0438\u0437\u0430 B7";
    diagnostic.append(diagnosticTitle);
    const body = document.createElement("div");
    body.className = "kv-list";
    diagnostic.append(body);
    card.append(diagnostic);
    const note = document.createElement("p");
    note.className = "meta";
    note.textContent = "\u041D\u0430\u0431\u043B\u044E\u0434\u0435\u043D\u0438\u044F \u0437\u0430\u043A\u0440\u044B\u0442\u044B\u0445 \u0441\u0432\u0435\u0447\u0435\u0439. \u0418\u0441\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0438\u0435 \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u044B, \u043D\u0435 \u0442\u043E\u0440\u0433\u043E\u0432\u044B\u0435 \u0441\u0438\u0433\u043D\u0430\u043B\u044B. RR 1:2. \u0418\u0441\u0442\u043E\u0440\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u0442\u043E\u0447\u043D\u043E\u0441\u0442\u044C \u0446\u0435\u043B\u0438 \u043D\u0435 \u0440\u0430\u0432\u043D\u0430 win rate.";
    card.append(note);
    old.hidden = true;
    old.style.display = "none";
    const row = (k, v) => {
      const a = document.createElement("div");
      a.className = "kv-row";
      const l = document.createElement("span"), r = document.createElement("span");
      l.className = "kv-k";
      r.className = "kv-v";
      l.textContent = k;
      r.textContent = v;
      a.append(l, r);
      body.append(a);
    };
    let active = null, busy = false, disposed = false, timer = null, abort = null;
    function reset(symbol) {
      return { symbol, upper: createUpper(symbol), lower: createLower(symbol), rows: {}, ctx: null, trace: null, lastMinute: null, lastFive: null, lastHour: null, candidates: [], observedAt: null };
    }
    function paint(s, err) {
      const view = spot.update(err || !s || !s.ctx || !s.trace ? null : s);
      body.replaceChildren();
      archive.refresh();journalNotice.textContent=observations.error()||"Гипотезы B7 сохраняются автоматически в разделе «Журнал».";
      if (err || !s || !s.ctx || !s.trace) {
        status.textContent = "WAIT \xB7 " + (err || "\u041E\u0436\u0438\u0434\u0430\u043D\u0438\u0435 \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445");
        return;
      }
      status.textContent = view.direction !== "WAIT" ? view.direction + " · исследовательская гипотеза" : "WAIT · наблюдение";
      row("\u0418\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442", s.symbol);
      row("\u0413\u043B\u043E\u0431\u0430\u043B\u044C\u043D\u0430\u044F \u0441\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430", names[s.ctx.global] ?? s.ctx.global);
      row("\u0424\u0430\u0437\u0430 4H", s.ctx.phase);
      row("\u0421\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 1H", names[s.ctx.frames.h1.structure] ?? s.ctx.frames.h1.structure);
      row("\u0421\u0442\u0440\u0443\u043A\u0442\u0443\u0440\u0430 15M / 5M", (names[s.trace.s15] ?? s.trace.s15) + " / " + (names[s.trace.s5] ?? s.trace.s5));
      row("\u041A\u043E\u043D\u0442\u0435\u043A\u0441\u0442 B7", s.trace.reason);
      row("\u0410\u043D\u0430\u043B\u0438\u0437 5M", utc(s.trace.at));
      row("\u041F\u043E\u043B\u0443\u0447\u0435\u043D\u043E \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435\u043C", utc(s.observedAt));
      if (s.anatomy) {
        row("1M \u0442\u0435\u043B\u043E / \u0432\u0435\u0440\u0445\u043D\u044F\u044F / \u043D\u0438\u0436\u043D\u044F\u044F \u0442\u0435\u043D\u044C", [s.anatomy.bodyFraction, s.anatomy.upperWickFraction, s.anatomy.lowerWickFraction].map((v) => v == null ? "\u2014" : (100 * v).toFixed(1) + "%").join(" / "));
      }
      for (const c of s.candidates.slice(-3)) {
        row("\u0413\u0438\u043F\u043E\u0442\u0435\u0437\u0430 " + c.side, c.route + " \xB7 " + utc(c.at));
        row("SL (\u0438\u0441\u0445\u043E\u0434\u043D\u044B\u0439)", fmt2(c.stop));
        row("\u0420\u0430\u0441\u0447\u0451\u0442\u043D\u043E\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u0435", c.ref?.status === "REFERENCE_ONLY" ? fmt2(c.ref.entry) : utc(Math.ceil(c.at / F) * F));
        row("TP (2R)", c.ref?.status === "REFERENCE_ONLY" ? fmt2(c.ref.target) : "\u041F\u043E\u0441\u043B\u0435 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E\u0441\u0442\u0438 \u0446\u0435\u043D\u044B \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u044F");
        row("\u0421\u0442\u0430\u0442\u0443\u0441", c.ref?.status === "INVALID_AT_OPEN" ? "\u041D\u0435\u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0442\u0435\u043B\u044C\u043D\u0430" : c.outcome ?? "\u0422\u043E\u043B\u044C\u043A\u043E \u043D\u0430\u0431\u043B\u044E\u0434\u0435\u043D\u0438\u0435");
      }
    }
    async function fetchFrame(s, k, signal) {
      const raw = await fetchSnapshot(s.symbol, k, { limit: 400, signal });
      if (raw.provider_id !== "okx-v5-rest" || raw.venue !== "okx" || raw.market_type !== "linear_perpetual" || raw.canonical_symbol !== s.symbol.replace("USDT", "/USDT") || !Array.isArray(raw.closed) || raw.closed.length !== 400) throw Error("OKX_SCOPE_OR_COVERAGE_" + k);
      if (!raw.closed.every((b, i) => b.confirmed === true && b.closeTs === b.ts + STEP6[k] && (!i || b.ts - raw.closed[i - 1].ts === STEP6[k]))) throw Error("OKX_CLOSED_GRID_" + k);
      s.rows[k] = raw.closed.map((b) => ({ ...b, end: b.closeTs }));
      return raw.provider_server_time_ms;
    }
    async function cycle() {
      if (disposed || busy) return;
      busy = true;
      const symbol = state.symbol;
      try {
        if (!enabled) {
          paint(null, "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u043E \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F OKX");
          return;
        }
        if (document.hidden) return;
        if (!active || active.symbol !== symbol) {
          active = reset(symbol);
          paint(active);
        }
        let s = active;
        const ctl = new AbortController();
        abort = ctl;
        const now = await fetchFrame(s, "1", ctl.signal), t = Math.floor((now - 500) / M) * M;
        observations.advance(symbol,s.rows["1"],t);
        const hour = Math.floor(t / H4) * H4, five = Math.floor(t / F) * F;
        if (s.lastHour !== hour) {
          await Promise.all(["D", "240", "60"].map((k) => fetchFrame(s, k, ctl.signal)));
          if (s.lastHour !== null && hour - s.lastHour !== H4) {
            s.upper = createUpper(symbol);
            s.lower = createLower(symbol);
            s.lastFive = null;
            s.candidates = [];
          }
          s.ctx = s.upper.observe(s.rows, hour + 1e3);
          s.lastHour = hour;
        }
        if (s.lastFive !== five) {
          await Promise.all(["15", "5"].map((k) => fetchFrame(s, k, ctl.signal)));
          if (s.lastFive !== null && five - s.lastFive !== F) {
            s.lower = createLower(symbol);
            s.candidates = [];
          }
          s.trace = s.lower.observe(s.rows, s.ctx, five + 1e3);
          s.lastFive = five;
          const observed = Date.now();
          if(state.symbol===symbol&&active===s&&!ctl.signal.aborted)for (const c of s.trace.candidates) if (observed < Math.ceil(c.at / F) * F) {const candidate={...c,observedAt:observed};s.candidates.push(candidate);observations.record(symbol,candidate);}
        }
        if (state.symbol !== symbol || active !== s || ctl.signal.aborted) return;
        if (s.lastMinute !== t) {
          s.anatomy = minuteAnatomy(s.rows["1"], t);
          s.lastMinute = t;
        }
        // Restore only unresolved, fully observed candidates after reload/symbol change.
        observations.advance(symbol,s.rows["1"],t);
        s.candidates=observations.active(symbol,t);
        s.observedAt = Date.now();
        paint(s);
      } catch (e) {
        if (state.symbol === symbol) {
          active = reset(symbol);
          paint(null, String(e.message || e));
        }
      } finally {
        // Observe one other previously saved symbol per cycle; do not generate new hypotheses for it.
        if(enabled&&!disposed&&!document.hidden&&!abort?.signal.aborted){
          const others=observations.pendingSymbols().filter(x=>x!==symbol);
          if(others.length){try{const other={symbol:others[backgroundIndex++%others.length],rows:{}};const ctl=new AbortController();abort=ctl;const time=await fetchFrame(other,"1",ctl.signal);if(!ctl.signal.aborted)observations.advance(other.symbol,other.rows["1"],Math.floor((time-500)/M)*M);}catch(e){/* next poll; gaps are never fabricated */}}
        }
        archive.refresh();journalNotice.textContent=observations.error()||"Гипотезы B7 сохраняются автоматически в разделе «Журнал».";
        busy = false;
        abort = null;
        if (!disposed) timer = setTimeout(cycle, 15e3);
      }
    }
    const tick = () => {
      if (active && active.symbol !== state.symbol) {
        abort?.abort();
        active = null;
        paint(null, "\u0421\u043C\u0435\u043D\u0430 \u0438\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u0430");
      }
    };
    const monitor = setInterval(tick, 250);
    cycle();
    return { dispose() {
      disposed = true;
      clearTimeout(timer);
      clearInterval(monitor);
      abort?.abort();
    }, read: () => active ? { symbol: active.symbol, context: active.ctx, trace: active.trace, anatomy: active.anatomy, candidates: active.candidates } : null };
  };
