'use strict';

const assert = require('node:assert/strict');
const OkxLiveTicker = require('../src/data/okx-live-ticker.js');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  assert.equal(typeof WebSocket, 'function', 'Node 22 WebSocket support is required');
  let latest = null;
  let ticks = 0;
  let status = 'OFF';

  const ticker = OkxLiveTicker.create({
    Socket: WebSocket,
    onTick(tick) {
      latest = tick;
      ticks++;
    },
    onStatus() {
      status = ticker.status();
    }
  });

  try {
    ticker.start('BTCUSDT', '240');
    const deadline = Date.now() + 25000;
    while (!latest && Date.now() < deadline) await delay(200);

    assert.ok(latest, 'no public OKX ticker event received within 25 seconds');
    assert.equal(latest.venue, 'okx');
    assert.equal(latest.symbol, 'BTCUSDT');
    assert.equal(latest.interval, '240');
    assert.ok(Number.isFinite(latest.lastPrice) && latest.lastPrice > 0);
    assert.ok(Number.isSafeInteger(latest.providerEventTimeMs));
    assert.ok(Number.isSafeInteger(latest.receivedAtMs));

    const fresh = ticker.fresh('BTCUSDT', '240');
    assert.ok(fresh, 'received ticker event did not pass the production freshness gate');
    const providerAgeMs = Date.now() - latest.providerEventTimeMs;
    const receiveAgeMs = Date.now() - latest.receivedAtMs;
    assert.ok(providerAgeMs >= -2000 && providerAgeMs <= OkxLiveTicker.FRESH,
      'provider timestamp is outside the freshness window: ' + providerAgeMs);
    assert.ok(receiveAgeMs >= 0 && receiveAgeMs <= OkxLiveTicker.FRESH,
      'local receive timestamp is outside the freshness window: ' + receiveAgeMs);

    console.log(JSON.stringify({
      status: 'PASS',
      venue: latest.venue,
      symbol: latest.symbol,
      lastPrice: latest.lastPrice,
      providerAgeMs,
      receiveAgeMs,
      ticks,
      streamStatus: status
    }));
  } finally {
    ticker.stop();
  }
}

main().catch(error => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
