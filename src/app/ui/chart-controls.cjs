'use strict';

function createChartControls({ document, chart } = {}) {
  if (!document || typeof document.querySelectorAll !== 'function' ||
      typeof document.querySelector !== 'function' || typeof document.getElementById !== 'function' ||
      !chart || typeof chart.zoomAt !== 'function' || typeof chart.resetView !== 'function' ||
      typeof chart.setDisplayMode !== 'function' || typeof chart.setDisplayLayer !== 'function' ||
      !chart.displayLayers) {
    throw new TypeError('Chart controls dependencies incomplete');
  }
  // @ca-compat-body:start
    // Compact TradingView-style chart controls. These operate on the existing
    // CandleChart instance and do not create a second data/rendering pipeline.
    document.querySelectorAll('[data-ca-chart-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.caChartAction;
        if (action === 'zoom-in' || action === 'zoom-out') {
          const canvas = document.getElementById('chartCanvas');
          const rect = canvas.getBoundingClientRect();
          chart.zoomAt(action === 'zoom-in' ? 0.82 : 1.22, rect.right - 76);
        } else if (action === 'fit') {
          chart.resetView();
        } else if (action === 'layers') {
          const details = document.querySelector('.chart-layer-details');
          if (details) {
            details.open = !details.open;
            if (details.open) details.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        } else if (action === 'cursor') {
          document.querySelectorAll('[data-ca-chart-action]').forEach((item) => item.classList.remove('active'));
          button.classList.add('active');
        }
      });
    });

    function syncChartDisplayControls() {
      document.querySelectorAll('[data-chart-mode]').forEach(button => {
        const active = button.dataset.chartMode === chart.displayMode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      document.querySelectorAll('[data-chart-layer]').forEach(button => {
        const enabled = chart.displayLayers[button.dataset.chartLayer] === true;
        button.setAttribute('aria-pressed', String(enabled));
      });
    }

    document.querySelectorAll('[data-chart-mode]').forEach(button => {
      button.addEventListener('click', () => {
        chart.setDisplayMode(button.dataset.chartMode);
        syncChartDisplayControls();
      });
    });
    document.querySelectorAll('[data-chart-layer]').forEach(button => {
      button.addEventListener('click', () => {
        const layer = button.dataset.chartLayer;
        chart.setDisplayLayer(layer, chart.displayLayers[layer] !== true);
        syncChartDisplayControls();
      });
    });
    syncChartDisplayControls();
  // @ca-compat-body:end
  return Object.freeze({ syncChartDisplayControls });
}

module.exports = { createChartControls };
