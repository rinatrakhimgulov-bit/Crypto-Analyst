export function createConnectionView({document,OKX_PREVIEW,okxTicker,BybitWsClient}){
    function setStatusText(el, text, cls) {
      el.textContent = text;
      el.className = cls ? `meta ${cls}` : 'meta';
    }

    const connView = { restText: 'Подключение...', restCls: 'status-warn' };
    function renderConnStatus() {
      const el = document.getElementById('connStatus');
      const ws = OKX_PREVIEW ? {cls:okxTicker.status()==='LIVE'?'status-ok':'status-warn',text:'OKX WS · '+(okxTicker.status()==='LIVE'?'LIVE':okxTicker.status())+' · REST 30 с'} : BybitWsClient.getUiStatus();
      el.className = 'meta';
      el.textContent = '';
      const restSpan = document.createElement('span');
      restSpan.className = connView.restCls || '';
      restSpan.textContent = `REST: ${connView.restText}`;
      const sep = document.createElement('span');
      sep.textContent = ' · ';
      const wsSpan = document.createElement('span');
      wsSpan.className = ws.cls;
      wsSpan.textContent = ws.text;
      el.append(restSpan, sep, wsSpan);
    }
    function setRestStatus(text, cls) {
      connView.restText = text;
      connView.restCls = cls || '';
      renderConnStatus();
    }

    function renderKvRows(container, rows) {
      container.textContent = '';
      for (const r of rows) {
        const rowEl = document.createElement('div');
        rowEl.className = 'kv-row';

        const kEl = document.createElement('span');
        kEl.className = 'kv-k';
        kEl.textContent = r.k;

        const vEl = document.createElement('span');
        vEl.className = r.cls ? `kv-v ${r.cls}` : 'kv-v';
        vEl.textContent = r.v;

        rowEl.appendChild(kEl);
        rowEl.appendChild(vEl);
        container.appendChild(rowEl);
      }
    }

    function renderReasonList(container, items) {
      container.textContent = '';
      for (const item of items) {
        const li = document.createElement('li');
        li.textContent = item;
        container.appendChild(li);
      }
    }

    function resetMetricsUi() {
      document.getElementById('livePrice').textContent = '—';
      document.getElementById('priceSourceLabel').textContent = 'Источник цены: —';
      document.getElementById('priceSourceLabel').className = 'meta';
      document.getElementById('tileTrend').textContent = '—';
      document.getElementById('tileTrendSub').textContent = '—';
      document.getElementById('tileAtr').textContent = '—';
      document.getElementById('tileAtrSub').textContent = '—';
      document.getElementById('tileVol').textContent = '—';
      document.getElementById('tileVolSub').textContent = '—';
      document.getElementById('tileLevels').textContent = '—';
      document.getElementById('tileLevelsSub').textContent = '—';
      document.getElementById('decisionBadge').className = 'decision-pill decision-WAIT';
      document.getElementById('decisionBadge').textContent = 'WAIT';
      document.getElementById('scenarioMeta').textContent = '';
      document.getElementById('dataQualityList').textContent = '';
    }


    return Object.freeze({setStatusText,renderConnStatus,setRestStatus,renderKvRows,renderReasonList,resetMetricsUi});
}
