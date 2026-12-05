  function mountSpotPreview(document, host) {
    const el = (tag, txt) => {
      const e = document.createElement(tag);
      if (txt !== void 0) e.textContent = txt;
      return e;
    };
    const box = el("section");
    box.id = "spotResearchPreview";
    box.style.cssText = "display:grid;gap:12px;margin:12px 0;min-width:0";
    const heading = el("h3", "B7 · Гипотезы рынка");
    heading.style.margin = "0";
    box.append(heading);
    const status = el("p");
    status.id = "b7MarketHypothesisStatus";
    status.style.cssText = "margin:0;color:#aab8ca";
    box.append(status);
    const headline = el("div");
    headline.style.cssText = "padding:14px;border:1px solid #354354;border-radius:12px;background:#18232e;overflow-wrap:anywhere";
    box.append(headline);
    const label = el("div", "\u0420\u0430\u0441\u0447\u0451\u0442\u043D\u043E\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u0435 B7");
    label.style.cssText = "font-size:13px;color:#aab8ca";
    const entryText = el("strong", "\u2014");
    entryText.id = "b7HypothesisEntry";
    entryText.style.cssText = "display:block;font-size:26px;margin-top:5px";
    headline.append(label, entryText);
    const grid = el("div");
    grid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px";
    const stat = (l) => {
      const b = el("div");
      b.style.cssText = "padding:10px;border:1px solid #354354;border-radius:10px;overflow-wrap:anywhere";
      const c = el("div", l);
      c.style.cssText = "font-size:12px;color:#aab8ca";
      const v = el("strong", "\u2014");
      v.style.cssText = "display:block;margin-top:5px;font-size:18px";
      b.append(c, v);
      grid.append(b);
      return v;
    };
    const tp = stat("Take Profit"), potential = stat("\u041F\u043E\u0442\u0435\u043D\u0446\u0438\u0430\u043B B7"), duration = stat("Горизонт наблюдения"), direction2 = stat("\u041D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435");
    duration.textContent = "72 \u0447\u0430\u0441\u0430";
    direction2.textContent = "WAIT";
    direction2.id = "b7HypothesisDirection";
    tp.id = "b7HypothesisTP";
    potential.id = "b7HypothesisPotential";
    box.append(grid);
    const budgetCard = el("section");
    budgetCard.style.cssText = "display:grid;gap:8px;padding:12px;border:1px solid #354354;border-radius:12px;background:#18232e";
    budgetCard.append(el("strong", "Умный калькулятор · 5% от банка"));
    const budgetLabel = el("label", "Банк на бирже, USDT");
    budgetLabel.htmlFor = "spotCalc_balance";
    budgetCard.append(budgetLabel);
    const budget = el("strong", "—");
    budget.id = "b7EntryBudget";
    budget.style.cssText = "font-size:24px;overflow-wrap:anywhere";
    const budgetCaption = el("div", "Сумма на вход (5% от банка)");
    budgetCaption.style.cssText = "font-size:13px;color:#aab8ca";
    budgetCard.append(budgetCaption, budget);
    const budgetNote = el("p", "Введи банк один раз. Сумма не является размером допустимого убытка или расчётом с плечом.");
    budgetNote.style.cssText = "font-size:12px;color:#aab8ca;margin:0";
    budgetCard.append(budgetNote);
    box.append(budgetCard);
    const source = el("p", "\u0418\u0441\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0430\u044F \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u0430 \u043F\u043E \u0444\u044C\u044E\u0447\u0435\u0440\u0441\u043D\u044B\u043C \u0434\u0430\u043D\u043D\u044B\u043C OKX. \u041D\u0435 \u0441\u043F\u043E\u0442\u043E\u0432\u044B\u0439 \u0441\u0438\u0433\u043D\u0430\u043B.");
    source.style.cssText = "font-size:12px;color:#aab8ca;margin:0";
    box.append(source);
    const choose = el("button", "Дополнительный расчёт SPOT");
    choose.id = "openSpotCalculator";
    choose.type = "button";
    choose.className = "btn";
    choose.style.cssText = "width:100%;min-height:44px";
    box.append(choose);
    const details = el("details");
    details.id = "spotCalculatorPreview";
    const summary = el("summary", "\u0423\u043C\u043D\u044B\u0439 \u043A\u0430\u043B\u044C\u043A\u0443\u043B\u044F\u0442\u043E\u0440 \xB7 SPOT");
    summary.style.cursor = "pointer";
    details.append(summary);
    box.append(details);
    const form = el("form");
    form.style.cssText = "display:grid;gap:10px;margin-top:10px";
    details.append(form);
    const inputs = {};
    function field(k, name, v = "") {
      const l = el("label", name);
      l.style.cssText = "display:grid;gap:4px;min-width:0;font-size:13px";
      const i = el("input");
      i.id = "spotCalc_" + k;
      i.type = "number";
      i.inputMode = "decimal";
      i.step = "any";
      i.value = v;
      i.style.cssText = "width:100%;min-height:40px;box-sizing:border-box";
      l.append(i);
      form.append(l);
      inputs[k] = i;
    }
    field("balance", "Банк на бирже, USDT");
    const balanceInput = inputs.balance;
    balanceInput.min = "0";
    balanceInput.placeholder = "Например, 1000";
    balanceInput.parentElement.remove();
    budgetCaption.before(balanceInput);
    field("pct", "Доля банка, %", "5");
    inputs.pct.readOnly = true;
    inputs.pct.parentElement.hidden = true;
    inputs.pct.parentElement.style.display = "none";
    const bankKey = "ca.b7.entryBankUSDT.v1";
    try { const saved = document.defaultView.localStorage.getItem(bankKey); if (saved !== null && Number.isFinite(Number(saved)) && Number(saved) > 0) balanceInput.value = saved; } catch (_) {}
    function updateBudget() {
      const n = Number(balanceInput.value);
      budget.textContent = balanceInput.value.trim() && Number.isFinite(n) && n > 0 ? (n * 0.05).toLocaleString("ru-RU", { maximumFractionDigits: 8 }) + " USDT" : "—";
    }
    balanceInput.addEventListener("input", () => {
      try { const store = document.defaultView.localStorage; const n = Number(balanceInput.value); if (Number.isFinite(n) && n > 0) store.setItem(bankKey, balanceInput.value); else store.removeItem(bankKey); } catch (_) {}
      updateBudget(); workspace?.invalidate(); render();
    });
    updateBudget();
    field("freeCash", "\u0421\u0432\u043E\u0431\u043E\u0434\u043D\u044B\u0435 USDT (\u0431\u0435\u0437 \u0437\u0430\u043D\u044F\u0442\u044B\u0445 \u0441\u0440\u0435\u0434\u0441\u0442\u0432)");
    field("entry", "\u0410\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0430\u044F \u0446\u0435\u043D\u0430 SPOT (\u0432\u0432\u0435\u0441\u0442\u0438 \u0432\u0440\u0443\u0447\u043D\u0443\u044E)");
    field("target", "TP \u0438\u0441\u0445\u043E\u0434\u043D\u043E\u0439 \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u044B / \u0440\u0443\u0447\u043D\u0430\u044F \u0446\u0435\u043B\u044C");
    field("buyFeePct", "\u041A\u043E\u043C\u0438\u0441\u0441\u0438\u044F \u043F\u043E\u043A\u0443\u043F\u043A\u0438, %");
    field("sellFeePct", "\u041A\u043E\u043C\u0438\u0441\u0441\u0438\u044F \u043F\u0440\u043E\u0434\u0430\u0436\u0438, %");
    const info = el("p", "\u0412\u0432\u0435\u0434\u0438 \u0431\u0430\u043B\u0430\u043D\u0441 \u0438 \u0434\u043E\u043B\u044E. \u0414\u043B\u044F \u0440\u0430\u0441\u0447\u0451\u0442\u0430 \u043F\u0440\u0438\u0431\u044B\u043B\u0438 \u043D\u0443\u0436\u043D\u044B \u0430\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0430\u044F \u0441\u043F\u043E\u0442\u043E\u0432\u0430\u044F \u0446\u0435\u043D\u0430 \u0438 \u043E\u0431\u0435 \u043A\u043E\u043C\u0438\u0441\u0441\u0438\u0438.");
    info.style.cssText = "font-size:12px;color:#aab8ca";
    form.append(info);
    const output = el("div", "\u041E\u0436\u0438\u0434\u0430\u043D\u0438\u0435 \u0432\u0432\u043E\u0434\u0430");
    output.id = "spotCalcOutput";
    output.setAttribute("role", "status");
    output.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;border:1px solid #354354;border-radius:10px";
    form.append(output);
    let current = null, currentKey = null, bound = null, workspace = null, selectedSymbol = "";

    const value = (k) => inputs[k].value.trim() === "" ? NaN : Number(inputs[k].value);
    function render() {
      const b = value("balance"), p = value("pct"), f = value("freeCash"), a = allocation(b, p, f);
      const basic = Number.isFinite(b) && b > 0 && Number.isFinite(p) && p > 0 && p <= 100 ? money(b * p / 100) + " USDT" : "\u2014";
      let msg = "\u0414\u043E\u043B\u044F \u043A\u0430\u043F\u0438\u0442\u0430\u043B\u0430: " + (Number.isFinite(p) ? money(p) + "%" : "\u2014") + "\n\u0421\u0443\u043C\u043C\u0430 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 (\u0441 \u043A\u043E\u043C\u0438\u0441\u0441\u0438\u0435\u0439): " + basic;
      if (bound && (!current || current.key !== bound)) {
        output.textContent = msg + "\n\u0413\u0438\u043F\u043E\u0442\u0435\u0437\u0430 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0430\u0441\u044C. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0430\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0443\u044E \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u0443 \u0437\u0430\u043D\u043E\u0432\u043E.";
        return;
      }
      if (a.status === "CASH_LIMIT") {
        output.textContent = msg + "\n\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0441\u0432\u043E\u0431\u043E\u0434\u043D\u043E\u0433\u043E \u043A\u0430\u043F\u0438\u0442\u0430\u043B\u0430.";
        return;
      }
      if (a.status !== "VALID") {
        output.textContent = msg + "\n\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0438 \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0441\u0432\u043E\u0431\u043E\u0434\u043D\u044B\u0435 USDT.";
        return;
      }
      const r = spotPreview({ balance: b, pct: p, freeCash: f, entry: value("entry"), target: value("target"), buyFeePct: value("buyFeePct"), sellFeePct: value("sellFeePct") });
      if (r.status === "VALID" || r.status === "TARGET_AFTER_COSTS") {
        msg += "\n\u0427\u0438\u0441\u0442\u044B\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043F\u043E TP: " + money(r.net) + " USDT (" + money(r.netPct) + "%)\n\u0414\u043E\u043B\u044F \u043F\u0440\u0438\u0431\u044B\u043B\u0438 \u043E\u0442 \u0431\u0430\u043D\u043A\u0430: " + money(r.bankPct) + "%\n\u041E\u0440\u0438\u0435\u043D\u0442\u0438\u0440\u043E\u0432\u043E\u0447\u043D\u043E\u0435 \u043A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E: " + money(r.quantity);
        if (r.status !== "VALID") msg += "\n\u0426\u0435\u043B\u044C \u043D\u0435 \u043F\u043E\u043A\u0440\u044B\u0432\u0430\u0435\u0442 \u0438\u0437\u0434\u0435\u0440\u0436\u043A\u0438.";
      } else msg += "\n\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0446\u0435\u043D\u044B \u0438 \u043A\u043E\u043C\u0438\u0441\u0441\u0438\u0438 \u0434\u043B\u044F \u0440\u0430\u0441\u0447\u0451\u0442\u0430 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u0430.";
      output.textContent = msg + "\n\u041D\u0435 \u043E\u0440\u0434\u0435\u0440. \u0428\u0430\u0433 \u043A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u0430, \u043B\u0438\u043A\u0432\u0438\u0434\u043D\u043E\u0441\u0442\u044C \u0438 \u0438\u0441\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u0435 \u043D\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u044B.";
    }
    form.addEventListener("input", () => {
      workspace?.invalidate();
      render();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      render();
    });
    inputs.target.addEventListener("input", () => {
      bound = null;
      info.textContent = "\u0420\u0443\u0447\u043D\u0430\u044F \u0446\u0435\u043B\u044C; \u0441\u0432\u044F\u0437\u044C \u0441 \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u043E\u0439 \u0441\u043D\u044F\u0442\u0430.";
      render();
    });
    choose.addEventListener("click", () => {
      workspace?.invalidate();
      details.open = true;
      if (current) {
        inputs.target.value = String(current.target);
        bound = current.key;
        info.textContent = "TP \u0438\u0437 B7 (\u0444\u044C\u044E\u0447\u0435\u0440\u0441\u043D\u0430\u044F \u0438\u0441\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0430\u044F \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u0430). \u0410\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0443\u044E \u0441\u043F\u043E\u0442\u043E\u0432\u0443\u044E \u0446\u0435\u043D\u0443 \u0432\u0432\u0435\u0434\u0438 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E.";
      } else {
        inputs.target.value = "";
        bound = null;
        info.textContent = "Ручной SPOT-расчёт. TP гипотезы SHORT сюда не переносится.";
      }
      inputs.entry.value = "";
      render();
      summary.scrollIntoView?.({ block: "nearest" });
    });
    host.append(box);
    workspace = mountTradingWorkspace(document, box, { getCandidate: () => current ? { ...current, symbol: selectedSymbol } : null, getPlan: () => ({ symbol: selectedSymbol, balance: value("balance"), pct: value("pct"), freeCash: value("freeCash"), entry: value("entry"), target: value("target"), buyFeePct: value("buyFeePct"), sellFeePct: value("sellFeePct"), stale: !selectedSymbol || Boolean(bound && current?.key !== bound) }) });
    function update(s) {
      const symbol = s?.symbol ?? "";
      const nextSymbol = /^[A-Z0-9]+USDT$/.test(symbol) ? symbol.slice(0, -4) + "-USDT" : "";
      if (nextSymbol !== selectedSymbol) {
        selectedSymbol = nextSymbol;
        workspace?.invalidate();
      }
      // Presentation only. Never change the candidates or the analytical engine.
      const valid = (c) => c.ref?.status === "REFERENCE_ONLY" && Number.isFinite(c.ref.entry) && c.ref.entry > 0 && Number.isFinite(c.ref.target) && c.ref.target > 0 && (c.side === "LONG" ? c.ref.target > c.ref.entry : c.ref.target < c.ref.entry);
      const now = s?.observedAt;
      const active = nextSymbol ? (s.candidates ?? []).filter(c => ["LONG", "SHORT"].includes(c.side) && !c.outcome && (!c.ref || valid(c)) && (!Number.isFinite(now) || !Number.isFinite(c.at) || now < (c.ref?.fill ?? c.at) + 72 * 3600000)) : [];
      const bySide = new Map();
      for (const side of ["LONG", "SHORT"]) {
        const list = active.filter(c => c.side === side);
        const candidate = list.filter(valid).at(-1) ?? list.at(-1);
        if (candidate) bySide.set(side, candidate);
      }
      const sides = [...bySide.keys()];
      // No user direction selection. Conflicting directions or incomplete prices are WAIT.
      const selected = sides.length === 1 ? bySide.get(sides[0]) : null;
      const ready = Boolean(selected && valid(selected));
      // Existing SPOT calculator/ledger may bind only to a selected LONG reference.
      current = ready && selected.side === "LONG" ? { key: JSON.stringify([symbol, selected.at, selected.route, selected.ref.target]), entry: selected.ref.entry, target: selected.ref.target } : null;
      status.textContent = ready ? "Предложение B7 · " + selected.side + " · " + symbol : !s ? "WAIT · ожидание согласованных данных" : sides.length > 1 ? "WAIT · направление не определено" : selected ? "WAIT · ожидается расчётная цена открытия" : "WAIT · нет активной гипотезы";
      direction2.textContent = ready ? selected.side : "WAIT";
      direction2.style.color = ready && selected.side === "LONG" ? "#70c7a2" : ready && selected.side === "SHORT" ? "#f18e8e" : "#aab8ca";
      entryText.textContent = ready ? money(selected.ref.entry) + " USDT" : "—";
      tp.textContent = ready ? money(selected.ref.target) : "—";
      potential.textContent = ready ? (selected.side === "LONG" ? "+" : "−") + money(Math.abs(selected.ref.target / selected.ref.entry - 1) * 100) + "%" : "—";
      source.textContent = "OKX SWAP · Исследовательская гипотеза B7, решение о сделке ручное." + (ready && selected.side === "SHORT" ? " Дополнительный SPOT-расчёт не связан с SHORT." : "");
      choose.textContent = "Дополнительный расчёт SPOT";
      budgetNote.textContent = ready ? "Сумма капитала на вход. Не лимит убытка и не размер позиции с плечом." : "Бюджет на будущую сделку. Сейчас предложения на вход нет.";
      if (currentKey !== current?.key) {
        currentKey = current?.key;
        workspace?.invalidate();
        if (bound) render();
      }
      return { direction: ready ? selected.side : "WAIT" };
    }
    update(null);
    return { update };
  }

