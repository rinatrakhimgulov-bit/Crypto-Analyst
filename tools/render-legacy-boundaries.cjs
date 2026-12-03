'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const PINS={
  "src/app/legacy/fragment-001.jsfrag": "0ca824ca31afd26ba8e4ebe377083de8d6cc36bd",
  "src/app/legacy/fragment-002.jsfrag": "b4046acde0de8221f691332c5e8f40f37d1866fd",
  "src/app/legacy/fragment-003.jsfrag": "a6137389bb465caff795597b2d6c79bd0f7a99aa",
  "src/app/legacy/fragment-004.jsfrag": "9b4d3ecf9a85a820f673e2f2f75a4c51a81e152e",
  "src/app/legacy/fragment-007.jsfrag": "96e1f28d2ddf014af63e444e7091940c2a390ef3",
  "src/app/legacy/fragment-008-residual-1.jsfrag": "8a730c4569bb6e39fc8529035038e7783a6287fe",
  "src/app/legacy/fragment-020.jsfrag": "d85df9620d926d03383b9626135c7931a9973cae"
};
const MODULES=[
  {
    "id": "data.bybit-rest-adapter",
    "path": "src/data/bybit-rest-adapter.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-001.jsfrag",
        0,
        null
      ]
    ],
    "imports": "",
    "exports": "BybitAdapter, B1_FINALITY_SAFETY_LAG_MS",
    "deps": []
  },
  {
    "id": "data.b1-data-contract",
    "path": "src/data/b1-data-contract.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-002.jsfrag",
        0,
        null
      ]
    ],
    "imports": "import { B1_FINALITY_SAFETY_LAG_MS } from './bybit-rest-adapter.mjs';\n",
    "exports": "B1DataContract",
    "deps": [
      "data.bybit-rest-adapter"
    ]
  },
  {
    "id": "data.b1-quality-validator",
    "path": "src/data/b1-quality-validator.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-003.jsfrag",
        0,
        27743
      ]
    ],
    "imports": "import { B1DataContract } from './b1-data-contract.mjs';\n",
    "exports": "B1QualityValidator, B1_QUALITY_POLICY",
    "deps": [
      "data.b1-data-contract"
    ]
  },
  {
    "id": "data.b1-mtf-engine",
    "path": "src/data/b1-mtf-engine.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-003.jsfrag",
        27743,
        42649
      ]
    ],
    "imports": "import { B1DataContract } from './b1-data-contract.mjs';\nimport { B1QualityValidator, B1_QUALITY_POLICY } from './b1-quality-validator.mjs';\n",
    "exports": "B1MtfEngine",
    "deps": [
      "data.b1-data-contract",
      "data.b1-quality-validator"
    ]
  },
  {
    "id": "research.b1-self-tests",
    "path": "src/research/b1-self-tests.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-003.jsfrag",
        42649,
        null
      ],
      [
        "src/app/legacy/fragment-004.jsfrag",
        0,
        null
      ]
    ],
    "imports": "import { BybitAdapter } from '../data/bybit-rest-adapter.mjs';\nimport { B1DataContract } from '../data/b1-data-contract.mjs';\nimport { B1QualityValidator, B1_QUALITY_POLICY } from '../data/b1-quality-validator.mjs';\nimport { B1MtfEngine } from '../data/b1-mtf-engine.mjs';\n",
    "exports": "installB1SelfTests",
    "deps": [
      "data.bybit-rest-adapter",
      "data.b1-data-contract",
      "data.b1-quality-validator",
      "data.b1-mtf-engine"
    ],
    "wrapper": true
  },
  {
    "id": "application.b2-policies",
    "path": "src/app/analysis/b2-policies.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-007.jsfrag",
        0,
        null
      ],
      [
        "src/app/legacy/fragment-008-residual-1.jsfrag",
        0,
        null
      ]
    ],
    "imports": "import { B1DataContract } from '../../data/b1-data-contract.mjs';\nimport { B1QualityValidator, B1_QUALITY_POLICY } from '../../data/b1-quality-validator.mjs';\nimport B2CausalSwingEngine from '../../analysis/b2-causal-swing-engine.mjs';\nimport B2BSwingSequenceEngine from '../../analysis/b2b-swing-sequence-engine.mjs';\nimport B2CSwingStructureEngine from '../../analysis/b2c-swing-structure-engine.mjs';\nimport B2DSupportResistanceEngine from '../../analysis/b2d-support-resistance-engine.mjs';\nimport B2EBreakoutRetestEngine from '../../analysis/b2e-breakout-retest-engine.mjs';\n",
    "exports": "B2_POLICY_A, B2_POLICY_B, B2_POLICY_C, B2_POLICY_D, B2_POLICY_E, B7_POLICY, B2_POLICY_G, medianB2, MARKET_REGIME_POLICY, B2D_ZONE_CONTEXT_POLICY, B2E_BREAKOUT_QUALITY_POLICY, MARKET_IMPULSE_POLICY",
    "deps": [
      "data.b1-data-contract",
      "data.b1-quality-validator",
      "analysis.b2-causal-swing-engine",
      "analysis.b2b-swing-sequence-engine",
      "analysis.b2c-swing-structure-engine",
      "analysis.b2d-support-resistance-engine",
      "analysis.b2e-breakout-retest-engine"
    ]
  },
  {
    "id": "core.market-format",
    "path": "src/core/market-format.mjs",
    "pieces": [
      [
        "src/app/legacy/fragment-020.jsfrag",
        0,
        null
      ]
    ],
    "imports": "",
    "exports": "fmtPrice, fmtUtc",
    "deps": []
  }
];
function createLegacyBoundaryRenderer(root){
  const read=p=>fs.readFileSync(path.resolve(root,p),'utf8');
  const originals=new Map(Object.entries(PINS).map(([p,sha])=>{
    const text=read(p);assert.equal(gitBlob(text),sha,'frozen boundary '+p);return [p,text];
  }));
  const pieces=new Map();
  for(const d of MODULES){
    const raw=d.pieces.map(([p,s,e])=>originals.get(p).slice(s,e===null?undefined:e)).join('');
    const body=d.wrapper?'function installB1SelfTests(window){\n'+raw+'\n}\n':raw;
    const footer='\nexport { '+d.exports+' };\n',source=read(d.path);
    // Verify only explicit native 15M and OKX chart-only 5M extensions; emit original frozen slices.
    let expected=body;
    if(d.path.endsWith('/bybit-rest-adapter.mjs'))expected=expected.replace("        if (interval === '60') return 60 * 60 * 1000;","        if (interval === '15') return 15 * 60 * 1000;\n        if (interval === '60') return 60 * 60 * 1000;");
    if(d.path.endsWith('/b1-data-contract.mjs'))expected=expected.replace("TIMEFRAME_MAP = { '60':","TIMEFRAME_MAP = { '5': '5m', '15': '15m', '60':").replace("if (!providerSpec(provider)) throw Error('PROVIDER_SPEC_INVALID');","if (!providerSpec(provider)) throw Error('PROVIDER_SPEC_INVALID');\n        if (timeframe === '5m' && provider.provider_id !== 'okx-v5-rest') throw Error('5M_OKX_ONLY');");
    if(d.path.endsWith('/b1-quality-validator.mjs'))expected=expected.replace("TF_MS = { '1h':","TF_MS = { '5m': 300000, '15m': 900000, '1h':").replace("max_market_series_lag_ms_by_timeframe: Object.freeze({ '1h':","max_market_series_lag_ms_by_timeframe: Object.freeze({ '5m': 0, '15m': 1800000, '1h':").replace("minimum_required_count_by_timeframe: Object.freeze({ '1h':","minimum_required_count_by_timeframe: Object.freeze({ '5m': 100, '15m': 100, '1h':");
    if(d.path.endsWith('/b1-mtf-engine.mjs'))for(const [from,to] of [["      const INTERVAL = Object.freeze({ '1d': 'D', '4h': '240', '1h': '60' });","      const FOUR = Object.freeze([...REQUIRED, '15m']);\n      const INTERVAL = Object.freeze({ '1d': 'D', '4h': '240', '1h': '60', '15m': '15' });"],["      const STEP = Object.freeze({ '1d': 86400000, '4h': 14400000, '1h': 3600000 });","      const STEP = Object.freeze({ '1d': 86400000, '4h': 14400000, '1h': 3600000, '15m': 900000 });"],["      function failure(code, message, details = {}) {","      function failureFor(REQUIRED, code, message, details = {}) {"],["      function assemble(datasetsByTimeframe, validationNowMs, options = {}) {","      function assemble(datasetsByTimeframe, validationNowMs, options = {}) {\n        const REQUIRED = options.include15m === true ? FOUR : B1MtfRequired();\n        const failure = (code, message, details) => failureFor(REQUIRED, code, message, details);"],["      async function fetchAndAssemble(adapter, symbol, externalSignal, options = {}) {","      function B1MtfRequired() { return REQUIRED; }\n\n      async function fetchAndAssemble(adapter, symbol, externalSignal, options = {}) {\n        const REQUIRED = options.include15m === true ? FOUR : B1MtfRequired();"]]){assert.equal(expected.split(from).length,2,'MTF opt-in extraction boundary');expected=expected.replace(from,()=>to);}
    assert.equal(source,d.imports+expected+footer,'ESM boundary drift: '+d.path);
    const emitted=body;
    if(d.wrapper){pieces.set(d.pieces[0][0],(pieces.get(d.pieces[0][0])||'')+emitted+'\ninstallB1SelfTests(window);\n');pieces.set(d.pieces[1][0],'');}
    else{
      let offset=0;
      for(const [p,s,e] of d.pieces){
        const length=originals.get(p).slice(s,e===null?undefined:e).length;
        pieces.set(p,(pieces.get(p)||'')+emitted.slice(offset,offset+length));offset+=length;
      }
    }
  }
  return (part,text)=>{
    if(!originals.has(part.path))return undefined;
    assert.equal(text,originals.get(part.path),'legacy input drift: '+part.path);
    assert.ok(pieces.has(part.path),'missing boundary output: '+part.path);
    return pieces.get(part.path);
  };
}
module.exports={createLegacyBoundaryRenderer,MODULES,PINS};
