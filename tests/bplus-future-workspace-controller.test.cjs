'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createFutureWorkspaceController } = require('../src/app/ui/future-workspace-controller.cjs');

const observers = [];
class FakeObserver {
  constructor(callback) { this.callback = callback; observers.push(this); }
  observe() {}
  disconnect() {}
}
class FakeEvent {}
class FakeDate extends Date {}

function fixture() {
  const window = {
    addEventListener() {},
    dispatchEvent() {},
    matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; },
    requestAnimationFrame(callback) { callback(); return 1; }
  };
  const document = {
    querySelector() { return null; },
    getElementById() { return null; },
    body: { classList: { contains() { return false; } } }
  };
  return createFutureWorkspaceController({
    window, document, journalState: { ready: true, envelope: {} },
    Event: FakeEvent, MutationObserver: FakeObserver, Date: FakeDate,
    requestAnimationFrame: callback => callback()
  });
}

assert.throws(() => createFutureWorkspaceController({}), /FUTURE_WORKSPACE_DEPS/);
assert.throws(()=>createFutureWorkspaceController({window:{addEventListener(){},dispatchEvent(){}},document:{querySelector(){},getElementById(){}},journalState:{},Event:FakeEvent,MutationObserver:FakeObserver,Date:FakeDate,requestAnimationFrame(){},scannerConfig:{}}),/FUTURE_WORKSPACE_SCANNER_DEPS/);
const controller = fixture();
assert.equal(controller.isMounted(), false);
assert.equal(controller.mount(), false, 'mount fails closed when the workspace host is absent');
assert.equal(controller.isMounted(), false, 'a missing host must not be marked mounted');
assert.equal(controller.mount(), false, 'repeated absent-host mount remains safe');

const source = fs.readFileSync(require.resolve('../src/app/ui/future-workspace-controller.cjs'), 'utf8');
assert.equal(source.includes('globalThis'), false, 'workspace controller must use injected browser dependencies');
assert.ok(source.includes('FUTURE_WORKSPACE_COMPAT_BLOB'), 'controller carries the frozen-source parity fingerprint');
assert.ok(source.includes('@future-workspace-body:start')&&source.includes('@future-workspace-body:end'),'controller body parity boundaries are present');
console.log('PASS future workspace controller: explicit dependencies, fail-closed mount, idempotent host guard and no hidden globals');
