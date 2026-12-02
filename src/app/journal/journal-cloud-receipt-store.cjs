'use strict';

// Stores owner-scoped cloud-push receipts in the existing journal IndexedDB database.
function createJournalCloudReceiptStore({
  window,
  getDatabase,
  canonical,
  TextEncoder: TextEncoderCtor = globalThis.TextEncoder,
  Uint8Array: Uint8ArrayCtor = globalThis.Uint8Array
} = {}) {
  if (!window || typeof getDatabase !== 'function' || typeof canonical !== 'function') {
    throw new TypeError('JOURNAL_CLOUD_RECEIPT_DEPS');
  }

  async function digest(row) {
    const subtle = window.crypto && window.crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') throw new Error('WebCrypto SHA-256 unavailable');
    if (typeof TextEncoderCtor !== 'function' || typeof Uint8ArrayCtor !== 'function') {
      throw new Error('Text encoding primitives unavailable');
    }
    const bytes = new TextEncoderCtor().encode(JSON.stringify(canonical(row)));
    const hash = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8ArrayCtor(hash), value => value.toString(16).padStart(2, '0')).join('');
  }

  async function get(owner, id) {
    return new Promise((resolve, reject) => {
      const db = getDatabase();
      if (!db || typeof db.transaction !== 'function') {
        reject(new Error('Journal IndexedDB unavailable'));
        return;
      }
      const tx = db.transaction('journal', 'readonly');
      const request = tx.objectStore('journal').get('receipt:' + owner + ':' + id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function put(owner, id, value) {
    return new Promise((resolve, reject) => {
      const db = getDatabase();
      if (!db || typeof db.transaction !== 'function') {
        reject(new Error('Journal IndexedDB unavailable'));
        return;
      }
      const tx = db.transaction('journal', 'readwrite');
      tx.objectStore('journal').put(value, 'receipt:' + owner + ':' + id);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('Receipt transaction aborted'));
      tx.onerror = () => {};
    });
  }

  return Object.freeze({ digest, get, put });
}

module.exports = { createJournalCloudReceiptStore };
