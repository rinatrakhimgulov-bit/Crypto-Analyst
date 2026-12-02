    // 4. УПРАВЛЕНИЕ СОСТОЯНИЕМ И РЕНДЕРИНГ UI
    // =========================================================================
    function fmtPrice(p) {
      if (!Number.isFinite(p)) return '—';
      return p >= 1000 ? p.toFixed(1) : p >= 10 ? p.toFixed(2) : p.toFixed(4);
    }

    function fmtUtc(ts) {
      if (!Number.isFinite(ts)) return '—';
      const d = new Date(ts);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
    }

    // BEGIN EMBEDDED OKX REST ADAPTER

export { fmtPrice, fmtUtc };
