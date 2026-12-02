'use strict';

// Supabase authentication UI and session lifecycle. Journal cloud-sync policy,
// consent and upload behavior remain owned by the injected cloud-sync controller.
function createJournalAuthController(deps = {}) {
  const {
    document, window, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, getCloudPushController
  } = deps;
  if (!document || typeof document.getElementById !== 'function' ||
      !window || !window.location || typeof window.location.href !== 'string' ||
      typeof window.location.protocol !== 'string' ||
      typeof window.addEventListener !== 'function' || typeof window.setInterval !== 'function' ||
      typeof SUPABASE_URL !== 'string' || !SUPABASE_URL ||
      typeof SUPABASE_PUBLISHABLE_KEY !== 'string' || !SUPABASE_PUBLISHABLE_KEY ||
      typeof getCloudPushController !== 'function') {
    throw new TypeError('JOURNAL_AUTH_DEPS');
  }

  let cloudSupabaseClient = null;
  let cloudAuthBusy = false;

  function cloudPush() {
    const controller = getCloudPushController();
    if (!controller || ['setOwner', 'renderButtons', 'schedule', 'run', 'pause']
      .some(name => typeof controller[name] !== 'function')) {
      throw new TypeError('JOURNAL_AUTH_CLOUD_SYNC_DEPS');
    }
    return controller;
  }

  function setStatus(message, kind = '') {
    const el = document.getElementById('cloudAuthStatus');
    if (!el) return;
    el.textContent = message;
    el.className = 'journal-status' + (kind ? ' ' + kind : '');
  }

  function render(session) {
    const signIn = document.getElementById('cloudSignInBtn');
    const signOut = document.getElementById('cloudSignOutBtn');
    const user = session && session.user ? session.user : null;
    const nextOwner = user?.id || null;
    const cloudPushController = cloudPush();
    cloudPushController.setOwner(nextOwner);
    cloudPushController.renderButtons();
    if (signIn) {
      signIn.hidden = Boolean(user);
      signIn.disabled = Boolean(user) || cloudAuthBusy || !cloudSupabaseClient || window.location.protocol !== 'https:';
    }
    if (signOut) {
      signOut.hidden = !user;
      signOut.disabled = !user || cloudAuthBusy;
    }
    if (user) {
      const label = user.email || (user.user_metadata && (user.user_metadata.user_name || user.user_metadata.full_name)) || user.id.slice(0, 8);
      setStatus('Вход выполнен · ' + label + '. Доступна облачная отправка журнала.', 'success');
    } else {
      setStatus('Не выполнен вход. Журнал продолжает работать локально на этом устройстве.');
    }
  }

  function redirectUrl() {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    return url.toString();
  }

  async function initialize() {
    const signIn = document.getElementById('cloudSignInBtn');
    const signOut = document.getElementById('cloudSignOutBtn');
    if (!signIn || !signOut) return false;
    if (window.location.protocol !== 'https:') {
      setStatus('Для безопасного входа откройте приложение по HTTPS-адресу GitHub Pages.');
      return false;
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      setStatus('Библиотека Supabase не загрузилась. Локальный журнал не затронут.', 'error');
      return false;
    }
    try {
      cloudSupabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
      });
      signIn.addEventListener('click', async () => {
        if (cloudAuthBusy || !cloudSupabaseClient) return;
        cloudAuthBusy = true;
        signIn.disabled = true;
        setStatus('Переход к авторизации GitHub…');
        try {
          const { error } = await cloudSupabaseClient.auth.signInWithOAuth({
            provider: 'github',
            options: { redirectTo: redirectUrl() }
          });
          if (error) throw error;
        } catch (error) {
          setStatus('Ошибка входа: ' + (error && error.message ? error.message : String(error)), 'error');
          cloudAuthBusy = false;
          const { data } = await cloudSupabaseClient.auth.getSession();
          render(data.session);
        }
      });
      signOut.addEventListener('click', async () => {
        if (cloudAuthBusy || !cloudSupabaseClient) return;
        cloudAuthBusy = true;
        signOut.disabled = true;
        try {
          const { error } = await cloudSupabaseClient.auth.signOut();
          if (error) throw error;
          setStatus('Вы вышли из облачного аккаунта. Локальный журнал сохранён.');
        } catch (error) {
          setStatus('Ошибка выхода: ' + (error && error.message ? error.message : String(error)), 'error');
        } finally {
          cloudAuthBusy = false;
          const { data } = await cloudSupabaseClient.auth.getSession();
          render(data.session);
        }
      });
      const cloudPushController = cloudPush();
      document.getElementById('cloudPushBtn').addEventListener('click', () => cloudPushController.run(true));
      document.getElementById('cloudPauseBtn').addEventListener('click', () => cloudPushController.pause());
      window.addEventListener('online', () => cloudPushController.schedule(0));
      window.setInterval(() => cloudPushController.schedule(0), 300000);
      cloudSupabaseClient.auth.onAuthStateChange((_event, session) => render(session));
      const { data, error } = await cloudSupabaseClient.auth.getSession();
      if (error) throw error;
      render(data.session);
      return true;
    } catch (error) {
      setStatus('Не удалось инициализировать Supabase Auth: ' +
        (error && error.message ? error.message : String(error)), 'error');
      signIn.disabled = true;
      signOut.hidden = true;
      return false;
    }
  }

  return Object.freeze({ initialize, setStatus, render, redirectUrl, getClient: () => cloudSupabaseClient });
}

module.exports = { createJournalAuthController };
