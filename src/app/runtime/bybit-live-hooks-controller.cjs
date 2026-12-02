'use strict';

const HOOK_NAMES = Object.freeze(['onStatus', 'onRecovered', 'onTicker', 'onKline']);

function createBybitLiveHooksController({ client, hooks } = {}) {
  if (!client || !client.hooks || typeof client.hooks !== 'object' ||
      !hooks || typeof hooks !== 'object' ||
      HOOK_NAMES.some(name => typeof hooks[name] !== 'function')) {
    throw new TypeError('BYBIT_LIVE_HOOKS_DEPS');
  }

  let previous = null;
  let attached = false;

  function attach() {
    if (attached) return false;
    previous = Object.fromEntries(HOOK_NAMES.map(name => [name, client.hooks[name]]));
    try {
      for (const name of HOOK_NAMES) client.hooks[name] = hooks[name];
      attached = true;
      return true;
    } catch (error) {
      for (const name of HOOK_NAMES) {
        if (client.hooks[name] === hooks[name]) client.hooks[name] = previous[name];
      }
      previous = null;
      throw error;
    }
  }

  function detach() {
    if (!attached) return false;
    for (const name of HOOK_NAMES) {
      // Do not overwrite a callback installed by a later owner.
      if (client.hooks[name] === hooks[name]) client.hooks[name] = previous[name];
    }
    previous = null;
    attached = false;
    return true;
  }

  return Object.freeze({ attach, detach, isAttached: () => attached });
}

module.exports = { createBybitLiveHooksController };
