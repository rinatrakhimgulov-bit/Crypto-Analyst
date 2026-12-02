'use strict';

// Read-only journal presentation boundary. The service owns records and persistence;
// this controller only renders the current envelope into the existing journal DOM.
function createJournalViewController({ document, journalState, fmtPrice, Date = globalThis.Date } = {}) {
  if (!document || typeof document.getElementById !== 'function' ||
      typeof document.createElement !== 'function' ||
      !journalState || !journalState.envelope ||
      !Array.isArray(journalState.envelope.observations) ||
      !Array.isArray(journalState.envelope.followups) ||
      !Array.isArray(journalState.envelope.actualTrades) ||
      typeof fmtPrice !== 'function' || typeof Date !== 'function') {
    throw new TypeError('JOURNAL_VIEW_DEPS');
  }

  function setStatus(message, kind = '') {
    const el = document.getElementById('journalStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'journal-status' + (kind ? ' ' + kind : '');
  }

  function renderSelectors() {
    const observations = journalState.envelope.observations.slice().sort((a, b) => b.capturedAtMs - a.capturedAtMs);
    ['journalFollowupObservation', 'journalTradeObservation'].forEach((id) => {
      const select = document.getElementById(id);
      if (!select) return;
      const previous = select.value;
      select.replaceChildren();
      observations.forEach((record) => {
        const option = document.createElement('option');
        option.value = record.id;
        option.textContent = record.market.symbol + ' · ' +
          (record.market.interval === '15' ? '15M' : record.market.interval === '60' ? '1H' : record.market.interval === '240' ? '4H' : record.market.interval === 'D' ? '1D' : record.market.interval) +
          ' · ' + record.decision + ' · ' + new Date(record.capturedAtMs).toLocaleString('ru-RU');
        select.appendChild(option);
      });
      if (observations.some((record) => record.id === previous)) select.value = previous;
      select.disabled = observations.length === 0;
    });
    const hasObservations = observations.length > 0;
    const followupButton = document.getElementById('journalAddFollowup');
    const tradeButton = document.getElementById('journalAddTrade');
    if (followupButton) followupButton.disabled = !hasObservations || journalState.readOnly;
    if (tradeButton) tradeButton.disabled = !hasObservations || journalState.readOnly;
  }

  function render() {
    const count = journalState.envelope.observations.length;
    const countEl = document.getElementById('journalCount');
    const list = document.getElementById('journalList');
    const exportBtn = document.getElementById('journalExportBtn');
    if (countEl) countEl.textContent = count + ' наблюдений';
    if (exportBtn) exportBtn.disabled = journalState.readOnly || count === 0;
    if (journalState.error) setStatus('Ошибка журнала: ' + journalState.error, 'error');
    else if (!journalState.readOnly) setStatus((journalState.storageMode === 'indexeddb' ? 'IndexedDB · ' : 'Локальное хранение · ') + journalState.envelope.followups.length +
      ' отметок · ' + journalState.envelope.actualTrades.length + ' фактических сделок');
    if (!list) return;
    renderSelectors();
    list.replaceChildren();
    if (!count) {
      const empty = document.createElement('div');
      empty.className = 'journal-empty';
      empty.textContent = journalState.readOnly ? 'Данные не изменены. Исправьте источник или восстановите журнал из резервной копии.' : 'Пока нет сохранённых наблюдений.';
      list.appendChild(empty);
      return;
    }
    journalState.envelope.observations.slice().sort((a, b) => b.capturedAtMs - a.capturedAtMs).slice(0, 10).forEach((record) => {
      const item = document.createElement('article');
      item.className = 'journal-item';
      const head = document.createElement('div');
      head.className = 'journal-item-head';
      const title = document.createElement('span');
      title.className = 'journal-item-title';
      title.textContent = (record.market.source ? record.market.source + ' · ' : '') + record.market.symbol + ' · ' + (record.market.interval === '15' ? '15M' : record.market.interval === '60' ? '1H' : record.market.interval === '240' ? '4H' : record.market.interval === 'D' ? '1D' : record.market.interval);
      const decision = document.createElement('span');
      decision.className = 'journal-decision ' + record.decision;
      decision.textContent = record.decision;
      head.append(title, decision);
      const meta = document.createElement('div');
      meta.className = 'journal-item-meta';
      const followupCount = journalState.envelope.followups.filter((entry) => entry.observationId === record.id).length;
      const tradeCount = journalState.envelope.actualTrades.filter((entry) => entry.observationId === record.id).length;
      meta.textContent = new Date(record.capturedAtMs).toLocaleString('ru-RU') + ' · ' +
        (Number.isFinite(record.priceContext.lastPrice) ? fmtPrice(record.priceContext.lastPrice) : 'цена —') +
        ' · качество: ' + record.dataQuality.status + ' · свечей: ' + record.candleWindow.length +
        ' · отметок: ' + followupCount + ' · сделок: ' + tradeCount;
      const reason = document.createElement('div');
      reason.className = 'journal-item-reason';
      const reasons = Array.isArray(record.analysisSnapshot.reasons) ? record.analysisSnapshot.reasons : [];
      reason.textContent = reasons.slice(0, 2).join(' · ') || (record.dataQuality.reasonCodes || []).slice(0, 2).join(', ') || 'Причины не указаны';
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'Снимок наблюдения';
      const pre = document.createElement('pre');
      pre.textContent = JSON.stringify({
        observation: record,
        followups: journalState.envelope.followups.filter((entry) => entry.observationId === record.id),
        actualTrades: journalState.envelope.actualTrades.filter((entry) => entry.observationId === record.id)
      }, null, 2);
      details.append(summary, pre);
      item.append(head, meta, reason, details);
      list.appendChild(item);
    });
    if (count > 10) {
      const more = document.createElement('div');
      more.className = 'journal-empty';
      more.textContent = 'Показаны последние 10 из ' + count + '. Полная история доступна в JSON-экспорте.';
      list.appendChild(more);
    }
  }

  return Object.freeze({ setStatus, render, renderSelectors });
}

module.exports = { createJournalViewController };
