'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const BASE_URL = 'https://data.binance.vision/data/futures/um/monthly/klines';
const OUT_DIR = process.env.DIRECTIONAL_2025_ETH_DATA_DIR || 'directional_2025_eth_data';
const SYMBOLS = ['ETHUSDT'];
const TIMEFRAMES = [
  { key: '1h', interval: '1h', stepMs: 3600000 },
  { key: '4h', interval: '4h', stepMs: 14400000 },
  { key: '1d', interval: '1d', stepMs: 86400000 }
];
const MONTHS = [
  '2023-10', '2023-11', '2023-12',
  '2024-01', '2024-02', '2024-03', '2024-04', '2024-05', '2024-06',
  '2024-07', '2024-08', '2024-09', '2024-10', '2024-11', '2024-12',
  '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
  '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12'
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}
async function fetchBytes(url) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Crypto-Analyst-Directional-Blind-Test/1.0' },
        signal: AbortSignal.timeout(45000)
      });
      if (!response.ok) throw new Error('HTTP_' + response.status + ' ' + url);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (String(error && error.message).includes('HTTP_404')) break;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}
function parseCsv(csv, stepMs, label) {
  const rows = [];
  for (const line of csv.trim().split(/\r?\n/)) {
    if (!line) continue;
    const p = line.split(',');
    const openTime = Number(p[0]);
    if (!Number.isSafeInteger(openTime)) continue;
    assert(p.length >= 8, label + '_ROW_TOO_SHORT');
    const closeTimeInclusive = Number(p[6]);
    const values = [p[1], p[2], p[3], p[4], p[5], p[7]].map(Number);
    assert(Number.isSafeInteger(closeTimeInclusive) && values.every(Number.isFinite),
      label + '_ROW_INVALID');
    assert(closeTimeInclusive === openTime + stepMs - 1, label + '_INTERVAL_MISMATCH');
    const [open, high, low, close, volumeBase, volumeQuote] = values;
    assert(open > 0 && high >= Math.max(open, close, low) &&
      low <= Math.min(open, close, high) && low > 0 &&
      volumeBase >= 0 && volumeQuote >= 0, label + '_OHLCV_INVALID');
    rows.push({
      open_time_ms: openTime,
      close_time_ms: closeTimeInclusive + 1,
      open, high, low, close,
      volume_base: volumeBase,
      volume_quote: volumeQuote
    });
  }
  rows.sort((a, b) => a.open_time_ms - b.open_time_ms);
  return rows;
}
async function fetchArchive(symbol, timeframe, month) {
  const filename = symbol + '-' + timeframe.interval + '-' + month + '.zip';
  const url = BASE_URL + '/' + symbol + '/' + timeframe.interval + '/' + filename;
  const [zip, checksumBytes] = await Promise.all([fetchBytes(url), fetchBytes(url + '.CHECKSUM')]);
  const checksumText = checksumBytes.toString('utf8').trim();
  const expected = (checksumText.match(/[a-f0-9]{64}/i) || [])[0];
  assert(expected, 'CHECKSUM_FORMAT_INVALID ' + filename);
  const actual = sha256(zip);
  assert(actual.toLowerCase() === expected.toLowerCase(), 'CHECKSUM_MISMATCH ' + filename);

  const tempPath = path.join(OUT_DIR, '.archive-' +
    crypto.createHash('sha1').update(filename).digest('hex') + '.zip');
  fs.writeFileSync(tempPath, zip);
  let csv;
  try {
    csv = execFileSync('unzip', ['-p', tempPath], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024
    });
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
  return {
    rows: parseCsv(csv, timeframe.stepMs, filename),
    archive: { filename, url, sha256: actual, bytes: zip.length }
  };
}
function validateSeries(rows, stepMs, symbol, timeframe) {
  assert(rows.length > 0, 'EMPTY_SERIES ' + symbol + ' ' + timeframe);
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    assert(row.open_time_ms % stepMs === 0, 'OFF_GRID ' + symbol + ' ' + timeframe);
    assert(!seen.has(row.open_time_ms), 'DUPLICATE ' + symbol + ' ' + timeframe);
    seen.add(row.open_time_ms);
    if (i > 0) {
      const delta = row.open_time_ms - rows[i - 1].open_time_ms;
      assert(delta === stepMs, 'GAP_OR_ORDER_ERROR ' + symbol + ' ' + timeframe +
        ' ' + rows[i - 1].open_time_ms + '->' + row.open_time_ms);
    }
  }
}
async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = {
    dataset: 'Binance USD-M official monthly klines archive',
    source_base: BASE_URL,
    symbols: SYMBOLS,
    timeframes: TIMEFRAMES.map(t => t.key),
    warmup_start: '2023-10-01',
    training_start: '2024-01-01',
    training_end: '2024-12-31',
    calibration_start: '2025-01-01',
    calibration_end: '2025-03-31',
    blind_start: '2025-04-01',
    blind_end: '2025-12-31',
    archives: [],
    series: {}
  };

  for (const symbol of SYMBOLS) {
    for (const timeframe of TIMEFRAMES) {
      const rows = [];
      const archives = [];
      for (let offset = 0; offset < MONTHS.length; offset += 4) {
        const batch = MONTHS.slice(offset, offset + 4);
        const results = await Promise.all(batch.map(month =>
          fetchArchive(symbol, timeframe, month)));
        for (const result of results) {
          rows.push(...result.rows);
          archives.push(result.archive);
        }
      }
      rows.sort((a, b) => a.open_time_ms - b.open_time_ms);
      validateSeries(rows, timeframe.stepMs, symbol, timeframe.key);
      const file = symbol + '_' + timeframe.key + '.json';
      const normalizedJson = JSON.stringify(rows);
      fs.writeFileSync(path.join(OUT_DIR, file), normalizedJson);
      manifest.series[symbol + '_' + timeframe.key] = {
        file,
        candle_count: rows.length,
        first_open_time_ms: rows[0].open_time_ms,
        last_close_time_ms: rows[rows.length - 1].close_time_ms,
        step_ms: timeframe.stepMs,
        normalized_sha256: sha256(Buffer.from(normalizedJson, 'utf8')),
        archives
      };
      manifest.archives.push(...archives);
      process.stdout.write(symbol + ' ' + timeframe.key + ': ' + rows.length +
        ' continuous candles; ' + archives.length + ' checksum-verified archives\n');
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  process.stdout.write('DATASET_READY ' + path.resolve(OUT_DIR) + '\n');
}
main().catch(error => {
  process.stderr.write(String(error && error.stack || error) + '\n');
  process.exitCode = 1;
});
