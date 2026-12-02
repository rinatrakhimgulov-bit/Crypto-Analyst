'use strict';
const assert = require('node:assert/strict');
const { createJournalAuthController } = require('../src/app/journal/journal-auth-controller.cjs');

class FakeElement {
  constructor() { this._textContent = ''; this.textHistory = []; this.className = ''; this.hidden = false; this.disabled = false; this.listeners = {}; }
  get textContent() { return this._textContent; }
  set textContent(value) { this._textContent = value; this.textHistory.push(value); }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  async click() { if (this.listeners.click) return this.listeners.click({ type: 'click', target: this }); }
}

function setup({ protocol = 'https:', withSupabase = true, initialSession = null, getSessionError = null, signInError = null, signOutError = null } = {}) {
  const ids = ['cloudAuthStatus', 'cloudSignInBtn', 'cloudSignOutBtn', 'cloudPushBtn', 'cloudPauseBtn'];
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  const document = { getElementById: id => elements.get(id) || null };
  const events = new Map();
  let interval = null;
  let session = initialSession;
  let authListener = null;
  let created = null;
  let sessionReads = 0;
  const oauthCalls = [];
  let signOutCalls = 0;
  const client = {
    auth: {
      async signInWithOAuth(args) { oauthCalls.push(args); return signInError ? { error: new Error(signInError) } : { error: null }; },
      async signOut() { signOutCalls++; if (signOutError) return { error: new Error(signOutError) }; session = null; return { error: null }; },
      async getSession() { sessionReads++; return getSessionError ? { data: { session }, error: new Error(getSessionError) } : { data: { session }, error: null }; },
      onAuthStateChange(handler) { authListener = handler; }
    }
  };
  const window = {
    location: { protocol, href: 'https://example.test/app/?venue=okx&test=1#token' },
    addEventListener(type, handler) { events.set(type, handler); },
    setInterval(handler, delay) { interval = { handler, delay }; return 17; },
    ...(withSupabase ? { supabase: { createClient(url, key, options) { created = { url, key, options }; return client; } } } : {})
  };
  const pushes = { owners: [], renders: 0, schedules: [], runs: [], pauses: 0 };
  const cloudPushController = {
    setOwner(owner) { pushes.owners.push(owner); },
    renderButtons() { pushes.renders++; },
    schedule(delay) { pushes.schedules.push(delay); },
    async run(manual) { pushes.runs.push(manual); },
    pause() { pushes.pauses++; }
  };
  const controller = createJournalAuthController({
    document, window, SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
    getCloudPushController: () => cloudPushController
  });
  return {
    controller, elements, events, pushes, client, oauthCalls,
    get created() { return created; }, get interval() { return interval; },
    get sessionReads() { return sessionReads; }, get signOutCalls() { return signOutCalls; },
    notifyAuth(event, nextSession) { session = nextSession; authListener(event, nextSession); }
  };
}

(async () => {
  {
    const h = setup({ protocol: 'http:' });
    assert.equal(await h.controller.initialize(), false);
    assert.match(h.elements.get('cloudAuthStatus').textContent, /HTTPS/);
    assert.equal(h.created, null);
  }
  {
    const h = setup({ withSupabase: false });
    assert.equal(await h.controller.initialize(), false);
    assert.match(h.elements.get('cloudAuthStatus').textContent, /не загрузилась/);
  }
  {
    const h = setup();
    assert.equal(await h.controller.initialize(), true);
    assert.deepEqual(h.created, {
      url: 'https://project.supabase.co',
      key: 'sb_publishable_test_key',
      options: { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } }
    });
    assert.equal(h.controller.getClient(), h.client);
    assert.equal(h.sessionReads, 1);
    assert.deepEqual(h.pushes.owners, [null]);
    assert.match(h.elements.get('cloudAuthStatus').textContent, /Не выполнен вход/);
    assert.equal(h.elements.get('cloudSignInBtn').hidden, false);
    assert.equal(h.elements.get('cloudSignInBtn').disabled, false);
    assert.equal(h.elements.get('cloudSignOutBtn').hidden, true);
    assert.equal(h.elements.get('cloudSignOutBtn').disabled, true);
    assert.equal(h.controller.redirectUrl(), 'https://example.test/app/');
    await h.elements.get('cloudPushBtn').click();
    await h.elements.get('cloudPauseBtn').click();
    assert.deepEqual(h.pushes.runs, [true]);
    assert.equal(h.pushes.pauses, 1);
    assert.equal(h.events.get('online') instanceof Function, true);
    h.events.get('online')();
    assert.deepEqual(h.pushes.schedules, [0]);
    assert.equal(h.interval.delay, 300000);
    h.interval.handler();
    assert.deepEqual(h.pushes.schedules, [0, 0]);
    h.notifyAuth('SIGNED_IN', { user: { id: 'user-1', email: 'user@example.test' } });
    assert.equal(h.pushes.owners.at(-1), 'user-1');
    assert.equal(h.elements.get('cloudSignInBtn').hidden, true);
    assert.equal(h.elements.get('cloudSignOutBtn').hidden, false);
    assert.match(h.elements.get('cloudAuthStatus').textContent, /user@example\.test/);
    await h.elements.get('cloudSignOutBtn').click();
    assert.equal(h.signOutCalls, 1);
    assert.equal(h.pushes.owners.at(-1), null);
    assert.match(h.elements.get('cloudAuthStatus').textContent, /Не выполнен вход/);
    assert.equal(h.elements.get('cloudSignOutBtn').hidden, true);
  }
  {
    const h = setup({ signInError: 'OAuth unavailable' });
    await h.controller.initialize();
    await h.elements.get('cloudSignInBtn').click();
    assert.equal(h.oauthCalls.length, 1);
    assert.deepEqual(h.oauthCalls[0], {
      provider: 'github',
      options: { redirectTo: 'https://example.test/app/' }
    });
    assert.ok(h.elements.get('cloudAuthStatus').textHistory.some(value => /OAuth unavailable/.test(value)), 'OAuth error is surfaced before the current session is rendered');
    assert.match(h.elements.get('cloudAuthStatus').textContent, /Не выполнен вход/, 'current local-only session state is rendered after the error');
    assert.equal(h.elements.get('cloudSignInBtn').disabled, false, 'failed sign-in restores the button');
  }
  {
    const h = setup({ getSessionError: 'session read failed' });
    assert.equal(await h.controller.initialize(), false);
    assert.match(h.elements.get('cloudAuthStatus').textContent, /session read failed/);
    assert.equal(h.elements.get('cloudSignInBtn').disabled, true);
    assert.equal(h.elements.get('cloudSignOutBtn').hidden, true);
  }
  assert.throws(() => createJournalAuthController({}), /JOURNAL_AUTH_DEPS/);
  console.log('PASS journal auth controller: HTTPS gate, Supabase client, OAuth redirect, session ownership, sign-in/out, cloud push hooks and local-only fallback');
})().catch(error => { console.error(error); process.exitCode = 1; });
