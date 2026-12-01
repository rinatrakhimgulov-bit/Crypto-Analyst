'use strict';

const assert = require('node:assert/strict');
const { createStageBMtfController } = require('../src/app/runtime/stage-b-mtf-controller.cjs');

class FakeElement {
  constructor() {
    this.disabled = false;
    this.textContent = '';
    this.rows = [];
    this.clearCount = 0;
  }
  replaceChildren() { this.rows = []; this.clearCount++; }
}

function makeFixture({ probeRun, symbol = 'BTCUSDT' } = {}) {
  const button = new FakeElement();
  const status = new FakeElement();
  const list = new FakeElement();
  const elements = { stageBMtfBtn: button, stageBMtfStatus: status, stageBMtfResult: list };
  const document = { getElementById: id => elements[id] || null };
  const state = { symbol };
  const calls = [];
  const adapter = { id: 'test-adapter' };
  const policies = {
    a: { version: 'a' },
    b: { version: 'b' },
    c: {
      version: 'c',
      b2b_engine_version: 'b2b-engine',
      b2b_policy_version: 'b2b-policy',
      b2b_same_candle_dual_pivot_policy: 'exclude'
    }
  };
  const mtf = {
    status: 'VALID',
    symbol,
    analysis_as_of_ms: 1000,
    timeframes: {
      '1d': { snapshot: { id: '1d' }, quality_report: { status: 'VALID' } },
      '4h': { snapshot: { id: '4h' }, quality_report: { status: 'VALID' } },
      '1h': { snapshot: { id: '1h' }, quality_report: { status: 'VALID' } }
    }
  };
  const deps = {
    document, state, AbortController,
    StageBMtfProbe: { run: probeRun || (async args => {
      args.progress(1, 3);
      const entry = await args.fetchMtf(symbol, args.signal, { request: true });
      const structure = args.analyzeStructure(entry.timeframes['1d'], '1d', entry.analysis_as_of_ms);
      const confluence = args.analyzeConfluence(entry, { '1d': structure }, 2000);
      calls.push(['pipeline', structure, confluence]);
      return {
        valid: 1,
        samples: [{
          spread: 125,
          states: { '1d': 'HH_HL', '4h': 'HH_HL', '1h': 'LH_LL' },
          alignment: 'MIXED'
        }],
        maxObservedSpreadMs: 125,
        measured: 1
      };
    }) },
    B1MtfEngine: {
      async fetchAndAssemble(selectedAdapter, nextSymbol, signal, options) {
        calls.push(['fetch', selectedAdapter, nextSymbol, signal.aborted, options]);
        return mtf;
      }
    },
    selectedMarketAdapter: adapter,
    B2CausalSwingEngine: { analyze: input => { calls.push(['b2a', input]); return { a: true }; } },
    B2BSwingSequenceEngine: { analyze: input => { calls.push(['b2b', input]); return { b: true }; } },
    B2CSwingStructureEngine: { analyze: input => { calls.push(['b2c', input]); return { c: true }; } },
    B2FMtfStructureConfluenceEngine: {
      analyze: input => { calls.push(['b2f', input]); return { status: 'VALID', alignment_status: 'MIXED' }; }
    },
    B2_POLICY_A: policies.a,
    B2_POLICY_B: policies.b,
    B2_POLICY_C: policies.c,
    B1DataContract: { VERSION: 'b1-contract' },
    B1QualityValidator: { VERSION: 'b1-validator' },
    B1_QUALITY_POLICY: { version: 'b1-quality', finality_safety_lag_ms: 500 },
    B1_FINALITY_SAFETY_LAG_MS: 500,
    renderKvRows: (target, rows) => { target.rows = rows; },
    Date: class { toLocaleString() { return 'STAMP'; } }
  };
  return { controller: createStageBMtfController(deps), button, status, list, state, calls, adapter, mtf, policies };
}

async function main() {
  {
    const f = makeFixture();
    const report = await f.controller.run();
    assert.equal(report.valid, 1);
    assert.equal(f.button.disabled, false);
    assert.equal(f.controller.isRunning(), false);
    assert.equal(f.status.textContent, 'BTCUSDT · допустимых B2-F: 1/1 · STAMP');
    assert.equal(f.list.rows.length, 3);
    assert.equal(f.list.rows[0].v, '125 мс (максимум из 1)');
    assert.match(f.list.rows[1].v, /1D: HH_HL · 4H: HH_HL · 1H: LH_LL · MIXED/);
    assert.equal(f.list.rows[2].v, 'DIAGNOSTIC_ONLY · порог не калиброван');
    const fetch = f.calls.find(x => x[0] === 'fetch');
    assert.equal(fetch[1], f.adapter);
    assert.equal(fetch[2], 'BTCUSDT');
    assert.deepEqual(fetch[4], { request: true });
    const b2a = f.calls.find(x => x[0] === 'b2a')[1];
    assert.equal(b2a.policy, f.policies.a);
    assert.equal(b2a.analysis_as_of_ms, 1000);
    const b2b = f.calls.find(x => x[0] === 'b2b')[1];
    assert.equal(b2b.policy, f.policies.b);
    const b2c = f.calls.find(x => x[0] === 'b2c')[1];
    assert.equal(b2c.timeframe, '1d');
    assert.equal(b2c.policy, f.policies.c);
    const b2f = f.calls.find(x => x[0] === 'b2f')[1];
    assert.equal(b2f.policy.max_provider_time_spread_ms, 2000);
    assert.equal(b2f.policy.b1_contract_version, 'b1-contract');
  }

  {
    let resolveProbe;
    let activeSignal;
    const f = makeFixture({
      probeRun: args => {
        activeSignal = args.signal;
        return new Promise(resolve => { resolveProbe = resolve; });
      }
    });
    const pending = f.controller.run();
    assert.equal(f.status.textContent, 'Измерение синхронизации источника · BTCUSDT');
    assert.equal(f.controller.isRunning(), true);
    f.state.symbol = 'ETHUSDT';
    f.controller.reset();
    assert.equal(activeSignal.aborted, true);
    assert.equal(f.controller.isRunning(), false);
    assert.equal(f.button.disabled, false);
    assert.equal(f.status.textContent, 'Диагностика по запросу · ETHUSDT');
    resolveProbe({
      valid: 1,
      samples: [{ spread: 1, status: 'VALID' }],
      maxObservedSpreadMs: 1,
      measured: 1
    });
    assert.equal(await pending, null, 'a stale result is discarded after symbol change/reset');
    assert.equal(f.list.rows.length, 0, 'a stale result cannot repopulate the cleared panel');
  }

  {
    const f = makeFixture({ probeRun: async () => { throw new Error('probe-offline'); } });
    assert.equal(await f.controller.run(), null);
    assert.match(f.status.textContent, /Диагностика не завершена: probe-offline/);
    assert.equal(f.button.disabled, false);
  }

  assert.throws(() => createStageBMtfController({}), /STAGE_B_MTF_CONTROLLER_DEPS/);
  assert.throws(() => createStageBMtfController({
    document: { getElementById: () => null },
    Date,
    state: { symbol: 'BTCUSDT' },
    AbortController,
    StageBMtfProbe: { run() {} },
    B1MtfEngine: { fetchAndAssemble() {} },
    selectedMarketAdapter: {},
    B2CausalSwingEngine: { analyze() {} },
    B2BSwingSequenceEngine: { analyze() {} },
    B2CSwingStructureEngine: { analyze() {} },
    B2FMtfStructureConfluenceEngine: { analyze() {} },
    B2_POLICY_A: {}, B2_POLICY_B: {}, B2_POLICY_C: {},
    B1DataContract: { VERSION: '1' }, B1QualityValidator: { VERSION: '1' },
    B1_QUALITY_POLICY: { version: '1', finality_safety_lag_ms: 1 }, B1_FINALITY_SAFETY_LAG_MS: 1,
    renderKvRows() {}
  }), /STAGE_B_MTF_CONTROLLER_ELEMENTS/);
  console.log('PASS Stage B MTF controller: probe pipeline wiring, diagnostic-only output and stale-run cancellation');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
