'use strict';

// Owns the existing chart toolbar and display-layer event bindings.
function createChartControlsController({ document, chart, onRefresh } = {}) {
  if (!document || typeof document.querySelectorAll !== 'function' ||
      typeof document.getElementById !== 'function' || typeof document.querySelector !== 'function' ||
      !chart || typeof chart.zoomAt !== 'function' || typeof chart.resetView !== 'function' ||
      typeof chart.setDisplayMode !== 'function' || typeof chart.setDisplayLayer !== 'function' ||
      !chart.displayLayers || typeof chart.displayLayers !== 'object' || typeof onRefresh !== 'function') {
    throw new TypeError('CHART_CONTROLS_DEPS');
  }

  const refreshButton = document.getElementById('refreshBtn');
  const resetViewButton = document.getElementById('resetViewBtn');
  if (!refreshButton || typeof refreshButton.addEventListener !== 'function' ||
      !resetViewButton || typeof resetViewButton.addEventListener !== 'function') {
    throw new TypeError('CHART_CONTROLS_ACTION_BUTTONS');
  }

  let attached = false;
  const listeners = [];
  let actionButtons = [];

  function bind(target, handler) {
    target.addEventListener('click', handler);
    listeners.push({ target, handler });
  }

  function sync() {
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

  function attach() {
    if (attached) return false;
    bind(refreshButton, () => onRefresh());
    bind(resetViewButton, () => chart.resetView());
    actionButtons = [...document.querySelectorAll('[data-ca-chart-action]')];
    actionButtons.forEach(button => bind(button, () => {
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
        actionButtons.forEach(item => item.classList.remove('active'));
        button.classList.add('active');
      }
    }));
    document.querySelectorAll('[data-chart-mode]').forEach(button => bind(button, () => {
      chart.setDisplayMode(button.dataset.chartMode);
      sync();
    }));
    document.querySelectorAll('[data-chart-layer]').forEach(button => bind(button, () => {
      const layer = button.dataset.chartLayer;
      chart.setDisplayLayer(layer, chart.displayLayers[layer] !== true);
      sync();
    }));
    attached = true;
    sync();
    return true;
  }

  function detach() {
    if (!attached) return false;
    listeners.forEach(({ target, handler }) => target.removeEventListener('click', handler));
    listeners.length = 0;
    actionButtons = [];
    attached = false;
    return true;
  }

  return Object.freeze({ attach, detach, sync, isAttached: () => attached });
}

module.exports = { createChartControlsController };
