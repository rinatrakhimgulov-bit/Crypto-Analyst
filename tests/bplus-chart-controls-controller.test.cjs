'use strict';
const assert = require('node:assert/strict');
const { createChartControlsController } = require('../src/app/ui/chart-controls-controller.cjs');

class FakeElement {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.attributes = {};
    this.handlers = new Map();
    this.classes = new Set();
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name),
      toggle: (name, force) => {
        const enabled = force === undefined ? !this.classes.has(name) : Boolean(force);
        if (enabled) this.classes.add(name); else this.classes.delete(name);
        return enabled;
      }
    };
    this.open = false;
    this.scrollCalls = [];
  }
  addEventListener(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.handlers.get(type)?.delete(handler); }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  getBoundingClientRect() { return { right: 300 }; }
  scrollIntoView(options) { this.scrollCalls.push(options); }
  click() { for (const handler of this.handlers.get('click') || []) handler({ target: this }); }
  listenerCount() { return [...this.handlers.values()].reduce((n, set) => n + set.size, 0); }
}

function setup() {
  const actions = ['zoom-in', 'zoom-out', 'fit', 'layers', 'cursor'].map(action => new FakeElement({ caChartAction: action }));
  const modes = ['clean', 'structure'].map(mode => new FakeElement({ chartMode: mode }));
  const layers = ['zones', 'pivots'].map(layer => new FakeElement({ chartLayer: layer }));
  const canvas = new FakeElement();
  const refreshButton = new FakeElement();
  const resetViewButton = new FakeElement();
  const details = new FakeElement();
  const document = {
    querySelectorAll(selector) {
      if (selector === '[data-ca-chart-action]') return actions;
      if (selector === '[data-chart-mode]') return modes;
      if (selector === '[data-chart-layer]') return layers;
      return [];
    },
    getElementById(id) { return id === 'chartCanvas' ? canvas : id === 'refreshBtn' ? refreshButton : id === 'resetViewBtn' ? resetViewButton : null; },
    querySelector(selector) { return selector === '.chart-layer-details' ? details : null; }
  };
  const events = [];
  const chart = {
    displayMode: 'clean',
    displayLayers: { zones: false, pivots: true },
    zoomAt: (...args) => events.push(['zoom', ...args]),
    resetView: () => events.push(['fit']),
    setDisplayMode(mode) { this.displayMode = mode; events.push(['mode', mode]); },
    setDisplayLayer(layer, enabled) { this.displayLayers[layer] = enabled; events.push(['layer', layer, enabled]); }
  };
  const controller = createChartControlsController({ document, chart, onRefresh:()=>events.push(['refresh']) });
  return { actions, modes, layers, details, events, chart, controller, refreshButton, resetViewButton };
}

{
  const { actions, modes, layers, details, events, chart, controller, refreshButton, resetViewButton } = setup();
  assert.equal(controller.attach(), true);
  assert.equal(controller.attach(), false, 'attach is idempotent');
  assert.equal(modes[0].getAttribute('aria-pressed'), 'true');
  assert.equal(modes[1].getAttribute('aria-pressed'), 'false');
  assert.equal(layers[0].getAttribute('aria-pressed'), 'false');
  assert.equal(layers[1].getAttribute('aria-pressed'), 'true');

  actions[0].click();
  actions[1].click();
  actions[2].click();
  assert.deepEqual(events.slice(0, 3), [['zoom', 0.82, 224], ['zoom', 1.22, 224], ['fit']]);
  refreshButton.click();
  resetViewButton.click();
  assert.deepEqual(events.slice(3, 5), [['refresh'], ['fit']], 'refresh and reset view actions are owned by chart controls');

  actions[3].click();
  assert.equal(details.open, true);
  assert.deepEqual(details.scrollCalls, [{ behavior: 'smooth', block: 'nearest' }]);
  actions[4].click();
  assert.equal(actions[4].classList.contains('active'), true);
  assert.equal(actions[0].classList.contains('active'), false);

  modes[1].click();
  assert.equal(chart.displayMode, 'structure');
  assert.equal(modes[1].getAttribute('aria-pressed'), 'true');
  layers[0].click();
  assert.equal(chart.displayLayers.zones, true);
  assert.equal(layers[0].getAttribute('aria-pressed'), 'true');

  assert.equal(controller.detach(), true);
  assert.equal(controller.detach(), false, 'detach is idempotent');
  const count = events.length;
  modes[0].click();
  actions[0].click();
  assert.equal(events.length, count, 'detached listeners do not mutate the chart');
  assert.equal(controller.attach(), true, 'controller can be reattached');
  controller.detach();
}

assert.throws(() => createChartControlsController({}), /CHART_CONTROLS_DEPS/);
assert.throws(() => createChartControlsController({ document: {}, chart: {}, onRefresh: () => {} }), /CHART_CONTROLS_DEPS|CHART_CONTROLS_ACTION_BUTTONS/);
console.log('PASS chart controls controller: toolbar, refresh/reset actions, mode/layer state, idempotent lifecycle and dependency guards');
