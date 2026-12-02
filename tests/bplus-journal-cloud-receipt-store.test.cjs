'use strict';
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { createJournalCloudReceiptStore } = require('../src/app/journal/journal-cloud-receipt-store.cjs');

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).sort().forEach(key => { out[key] = canonical(value[key]); });
    return out;
  }
  return value;
}
function createFakeDatabase() {
  const records = new Map();
  const calls = [];
  return {
    records,
    calls,
    transaction(store, mode) {
      calls.push([store, mode]);
      const tx = {
        error: null,
        oncomplete: null,
        onabort: null,
        onerror: null,
        objectStore(name) {
          assert.equal(name, 'journal');
          return {
            get(key) {
              const request = { result: records.get(key), error: null, onsuccess: null, onerror: null };
              queueMicrotask(() => request.onsuccess && request.onsuccess());
              return request;
            },
            put(value, key) {
              records.set(key, value);
              queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            }
          };
        }
      };
      return tx;
    }
  };
}

(async () => {
  const db = createFakeDatabase();
  const store = createJournalCloudReceiptStore({
    window: { crypto: webcrypto },
    getDatabase: () => db,
    canonical,
    TextEncoder,
    Uint8Array
  });
  assert.equal(Object.isFrozen(store), true);

  const first = await store.digest({ id: 'row-1', value: 7, nested: { b: 2, a: 1 } });
  const reordered = await store.digest({ nested: { a: 1, b: 2 }, value: 7, id: 'row-1' });
  assert.equal(first, reordered, 'canonical JSON gives stable digests independent of property order');
  assert.match(first, /^[a-f0-9]{64}$/);

  assert.equal(await store.get('owner-a', 'row-1'), undefined);
  await store.put('owner-a', 'row-1', first);
  assert.equal(await store.get('owner-a', 'row-1'), first);
  assert.equal(await store.get('owner-b', 'row-1'), undefined, 'receipts are isolated by owner');
  assert.deepEqual(db.calls, [['journal', 'readonly'], ['journal', 'readwrite'], ['journal', 'readonly'], ['journal', 'readonly']]);

  const noDb = createJournalCloudReceiptStore({
    window: {},
    getDatabase: () => null,
    canonical
  });
  await assert.rejects(noDb.get('owner-a', 'row-1'), /IndexedDB unavailable/);
  await assert.rejects(noDb.digest({ id: 'x' }), /WebCrypto SHA-256 unavailable/);
  assert.throws(() => createJournalCloudReceiptStore({}), /JOURNAL_CLOUD_RECEIPT_DEPS/);

  console.log('PASS journal cloud receipt store: stable SHA-256, IndexedDB get/put, owner isolation and unavailable-storage guards');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
