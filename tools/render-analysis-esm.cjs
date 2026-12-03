'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const ENGINES=[
  {
    "old": "src/analysis/market-regime-engine.js",
    "next": "src/analysis/market-regime-engine.mjs",
    "name": "MarketRegimeEngine",
    "factory": "createMarketRegimeEngine",
    "blob": "8bc5303ffa700a4b3fe01272137816262b056307"
  },
  {
    "old": "src/analysis/market-impulse-event-engine.js",
    "next": "src/analysis/market-impulse-event-engine.mjs",
    "name": "MarketImpulseEventEngine",
    "factory": "createMarketImpulseEventEngine",
    "blob": "5dbc1054a599028378fbf11726d8351ee3830a27"
  },
  {
    "old": "src/analysis/squeeze-engine.js",
    "next": "src/analysis/squeeze-engine.mjs",
    "name": "SqueezeEngine",
    "factory": "createSqueezeEngine",
    "blob": "dcb577d2836e6e4feca17753be6392a79f9a0201"
  },
  {
    "old": "src/analysis/b2-causal-swing-engine.js",
    "next": "src/analysis/b2-causal-swing-engine.mjs",
    "name": "B2CausalSwingEngine",
    "factory": "createB2CausalSwingEngine",
    "blob": "2a6134f481ed7037831b6877c9acd21a757f124f"
  },
  {
    "old": "src/analysis/b2b-swing-sequence-engine.js",
    "next": "src/analysis/b2b-swing-sequence-engine.mjs",
    "name": "B2BSwingSequenceEngine",
    "factory": "createB2BSwingSequenceEngine",
    "blob": "185693b4e86f7d6a7b6eab2e2e4699383fbf6486"
  },
  {
    "old": "src/analysis/b2c-swing-structure-engine.js",
    "next": "src/analysis/b2c-swing-structure-engine.mjs",
    "name": "B2CSwingStructureEngine",
    "factory": "createB2CSwingStructureEngine",
    "blob": "6731ac177157863e443e7847368e09ad89229995"
  },
  {
    "old": "src/analysis/b2d-support-resistance-engine.js",
    "next": "src/analysis/b2d-support-resistance-engine.mjs",
    "name": "B2DSupportResistanceEngine",
    "factory": "createB2DSupportResistanceEngine",
    "blob": "50f13a4f8c70abf84cc735d075c3b621415e3b9e"
  },
  {
    "old": "src/analysis/b2e-breakout-retest-engine.js",
    "next": "src/analysis/b2e-breakout-retest-engine.mjs",
    "name": "B2EBreakoutRetestEngine",
    "factory": "createB2EBreakoutRetestEngine",
    "blob": "ebddd9a1ecc217280fef3428be0e74cf3c42b296"
  },
  {
    "old": "src/analysis/b2d-zone-context-engine.js",
    "next": "src/analysis/b2d-zone-context-engine.mjs",
    "name": "B2DZoneContextEngine",
    "factory": "createB2DZoneContextEngine",
    "blob": "b9e8911bb53f225980b4bfca0a185af0d6e20407"
  },
  {
    "old": "src/analysis/b2e-breakout-quality-engine.js",
    "next": "src/analysis/b2e-breakout-quality-engine.mjs",
    "name": "B2EBreakoutQualityEngine",
    "factory": "createB2EBreakoutQualityEngine",
    "blob": "ae558972b39907ca416b0baf67d80ee717447401"
  },
  {
    "old": "src/analysis/b2f-mtf-structure-confluence-engine.js",
    "next": "src/analysis/b2f-mtf-structure-confluence-engine.mjs",
    "name": "B2FMtfStructureConfluenceEngine",
    "factory": "createB2FMtfStructureConfluenceEngine",
    "blob": "5cab36d2e4410efb18417e62b51581c34e86bb57"
  },
  {
    "old": "src/analysis/b2g-chart-projection-engine.js",
    "next": "src/analysis/b2g-chart-projection-engine.mjs",
    "name": "B2GChartProjectionEngine",
    "factory": "createB2GChartProjectionEngine",
    "blob": "a4df826e4eef7f8532e279e689a5c5431328041b"
  },
  {
    "old": "src/analysis/b2h-trendline-engine.js",
    "next": "src/analysis/b2h-trendline-engine.mjs",
    "name": "B2HTrendlineEngine",
    "factory": "createB2HTrendlineEngine",
    "blob": "6c1da21676680d636965d7ee900275dce4ea7fc4"
  },
  {
    "old": "src/analysis/b7-explainable-setup-engine.js",
    "next": "src/analysis/b7-explainable-setup-engine.mjs",
    "name": "B7ExplainableSetupEngine",
    "factory": "createB7ExplainableSetupEngine",
    "blob": "91939b71602745d228dc4ea041d6ef0f6b528435"
  },
  {
    "old": "src/analysis/shadow-decision-engine.js",
    "next": "src/analysis/shadow-decision-engine.mjs",
    "name": "ShadowDecisionEngine",
    "factory": "createShadowDecisionEngine",
    "blob": "e899ac7c9ccad4438d52dde36f7efe9e02100a25"
  },
  {
    "old": "src/analysis/entry-readiness-engine.js",
    "next": "src/analysis/entry-readiness-engine.mjs",
    "name": "EntryReadinessEngine",
    "factory": "createEntryReadinessEngine",
    "blob": "55065bcec31d5fb56d23a001a335ed2964264f2b"
  },
  {
    "old": "src/analysis/technical-vision-engine.js",
    "next": "src/analysis/technical-vision-engine.mjs",
    "name": "TechnicalVisionEngine",
    "factory": "createTechnicalVisionEngine",
    "blob": "c9811c52ffe7542511bf70d6ab5c8111812eac4c"
  },
  {
    "old": "src/analysis/causal-evidence-pipeline.js",
    "next": "src/analysis/causal-evidence-pipeline.mjs",
    "name": "CausalEvidencePipeline",
    "factory": "createCausalEvidencePipeline",
    "blob": "0de40dee1afe153dcc03e832baee34d96607b0c0"
  },
  {
    "old": "src/analysis/b2i-chart-pattern-engine.js",
    "next": "src/analysis/b2i-chart-pattern-engine.mjs",
    "name": "B2IChartPatternEngine",
    "factory": "createB2IChartPatternEngine",
    "blob": "97e90ab7b50e481e4c7b4f5862f9b53c3166a92c"
  },
  {
    "old": "src/analysis/stage-b-anchored-vwap.js",
    "next": "src/analysis/stage-b-anchored-vwap.mjs",
    "name": "StageBAnchoredVwap",
    "factory": "",
    "blob": "f72dfaa02c5ca889faf8938a4fa72ea7910ff385"
  },
  {
    "old": "src/analysis/stage-b-level-heatmap.js",
    "next": "src/analysis/stage-b-level-heatmap.mjs",
    "name": "StageBLevelHeatmap",
    "factory": "",
    "blob": "409f8d45f67a6091609bf9c976220c7bcea0b20e"
  },
  {
    "old": "src/analysis/stage-b-zone-relevance.js",
    "next": "src/analysis/stage-b-zone-relevance.mjs",
    "name": "StageBZoneRelevance",
    "factory": "",
    "blob": "7a851ce17348e9fa5f8f4f75ecfbdd2ad4e456de"
  },
  {
    "old": "src/analysis/volume-context-engine.js",
    "next": "src/analysis/volume-context-engine.mjs",
    "name": "VolumeContextEngine",
    "factory": "createVolumeContext",
    "blob": "c8192c9d646ea77a9ade0781f409d500858dbc23"
  },
  {
    "old": "src/analysis/stage-b-multiscale-swings.js",
    "next": "src/analysis/stage-b-multiscale-swings.mjs",
    "name": "StageBMultiScaleSwings",
    "factory": "",
    "blob": "1c66e53d2c495df079374e047568dd1f605bd217",
    "methods": [
      "analyze"
    ]
  },
  {
    "old": "src/analysis/stage-b-mtf-probe.js",
    "next": "src/analysis/stage-b-mtf-probe.mjs",
    "name": "StageBMtfProbe",
    "factory": "",
    "blob": "8c9aab180be22c93cc862cc13c77d3174b033471",
    "methods": [
      "run"
    ]
  },
  {
    "old": "src/analysis/expanded-context-engine.js",
    "next": "src/analysis/expanded-context-engine.mjs",
    "name": "ExpandedContextEngine",
    "factory": "createExpandedContext",
    "blob": "9139f1d08e322201139d150fc48055aa475e5c65",
    "methods": [
      "anchoredVWAP",
      "volumeProfile",
      "relativeStrength",
      "fibonacci",
      "raindrop",
      "scan",
      "structuralRetest"
    ]
  },
  {
    "old": "src/analysis/anchored-vwap-engine.js",
    "next": "src/analysis/anchored-vwap-engine.mjs",
    "name": "AnchoredVwapEngine",
    "factory": "createEngine",
    "blob": "7e4ce80785130912c4583a7bf317a836df0257a8",
    "methods": [
      "analyze"
    ]
  },
  {
    "old": "src/analysis/frozen-zone-retest-engine.js",
    "next": "src/analysis/frozen-zone-retest-engine.mjs",
    "name": "FrozenZoneRetest",
    "factory": "createFrozenRetest",
    "blob": "d96152523b70e889d7e1b89eb119cdcd0e7a913e",
    "methods": [
      "evaluate"
    ]
  },
  {
    "old": "src/analysis/stage-b-context-adapter.js",
    "next": "src/analysis/stage-b-context-adapter.mjs",
    "name": "StageBContextAdapter",
    "factory": "createAdapter",
    "blob": "d859358168f3f4c8dba5c2acf23a167d2c75473d",
    "methods": [
      "analyze"
    ],
    "deps": [
      "ExpandedContextEngine",
      "SqueezeEngine",
      "VolumeContextEngine",
      "TechnicalVisionEngine"
    ]
  },
  {
    "old": "src/analysis/event-anchored-profile-engine.js",
    "next": "src/analysis/event-anchored-profile-engine.mjs",
    "name": "EventAnchoredProfileEngine",
    "factory": "createProfile",
    "blob": "f03a7ecf5858848805a1aa1954250b107298ae8d",
    "methods": [
      "analyze"
    ],
    "deps": [
      "ExpandedContextEngine"
    ]
  },
  {
    "old": "src/analysis/anchored-vwap-orchestrator.js",
    "next": "src/analysis/anchored-vwap-orchestrator.mjs",
    "name": "AnchoredVwapOrchestrator",
    "factory": "createOrchestrator",
    "blob": "6b53f516e9612d1033fcfd71afaf9d514180ef38",
    "methods": [
      "collect",
      "replay",
      "validateCheckpointLedger",
      "compareRetests"
    ],
    "deps": [
      "AnchoredVwapEngine",
      "StageBContextAdapter",
      "FrozenZoneRetest"
    ]
  },
  {
    "old": "src/analysis/anchored-vwap-session.js",
    "next": "src/analysis/anchored-vwap-session.mjs",
    "name": "AnchoredVwapSession",
    "factory": "createSession",
    "blob": "d9fb0272886d5e9305f115cfaf4ca0221fb054bc",
    "methods": [
      "create"
    ],
    "deps": [
      "AnchoredVwapOrchestrator",
      "AnchoredVwapEngine"
    ]
  },
  {
    "old": "src/analysis/anchored-vwap-checkpoint-store.js",
    "next": "src/analysis/anchored-vwap-checkpoint-store.mjs",
    "name": "AnchoredVwapCheckpointStore",
    "factory": "createCheckpointStore",
    "blob": "928426cedd3628a5c05a7db4a9940ec5f8926b9b",
    "methods": [
      "create"
    ],
    "deps": [
      "AnchoredVwapSession"
    ]
  },
  {
    "old": "src/analysis/mtf-read-only-context.js",
    "next": "src/analysis/mtf-read-only-context.mjs",
    "name": "MtfReadOnlyContext",
    "factory": "createContext",
    "blob": "51cce6ab9abdbe7a39dfed62b873fb578be5c3e7",
    "methods": [
      "analyze"
    ],
    "deps": [
      "B2CausalSwingEngine",
      "B2BSwingSequenceEngine",
      "B2CSwingStructureEngine",
      "B2FMtfStructureConfluenceEngine",
      "EventAnchoredProfileEngine"
    ]
  },
  {
    "old": "src/data/okx-rest-adapter.js",
    "next": "src/data/okx-rest-adapter.mjs",
    "name": "OkxRestAdapter",
    "factory": "",
    "blob": "16b3dd20f72d51afe58b30cdae01cf679d457e22",
    "methods": [
      "fetchSnapshot",
      "decode"
    ]
  },
  {
    "old": "src/data/okx-live-ticker.js",
    "next": "src/data/okx-live-ticker.mjs",
    "name": "OkxLiveTicker",
    "factory": "",
    "blob": "9dbe1cc6c2b78130021ab1b3c57ade1192262940",
    "methods": [
      "create"
    ]
  },
  {
    "old": "src/data/okx-market-universe.js",
    "next": "src/data/okx-market-universe.mjs",
    "name": "OkxMarketUniverse",
    "factory": "",
    "blob": "a87efafb66abf4d6100e1b74cf75d8ca8464d733",
    "methods": [
      "select",
      "fetchUniverse"
    ],
    "standalone": true
  },
  {
    "old": "src/journal/journal-capture-policy.js",
    "next": "src/journal/journal-capture-policy.mjs",
    "name": "JournalCapturePolicy",
    "factory": "",
    "blob": "b18ab2364196282731d18adf036f0cca1fdbe45c",
    "methods": [
      "decide",
      "compact",
      "signature",
      "lastClosed"
    ]
  },
  {
    "old": "src/journal/journal-cloud-push.js",
    "next": "src/journal/journal-cloud-push.mjs",
    "name": "JournalCloudPush",
    "factory": "",
    "blob": "9889825e86b0045432f1571a2e3ab0c2dd35e1e2",
    "methods": [
      "records",
      "push",
      "same"
    ]
  },
  {
    "old": "src/journal/journal-local-archive.js",
    "next": "src/journal/journal-local-archive.mjs",
    "name": "JournalLocalArchive",
    "factory": "",
    "blob": "3366618bc39f2ee3868bac4f272a6185aee340b2",
    "methods": [
      "open",
      "merge",
      "persist"
    ]
  }
];
const byPath=new Map(ENGINES.map(e=>[e.old,e]));
function renderAnalysisModule(root,part,source){
  const entry=byPath.get(part.path);
  if(!entry)return undefined;
  assert.equal(gitBlob(source),entry.blob,'frozen UMD fingerprint: '+entry.old);
  assert.equal(part.baseline_blob,entry.blob,'manifest fingerprint: '+entry.old);
  const old=source.trimEnd();
  const start=old.indexOf(entry.factory?'function '+entry.factory+'(':'function(){');
  assert.ok(start>=0&&old.endsWith('});'),'unexpected UMD shape: '+entry.old);
  let body=old.slice(start,-2);
  // Frozen UMD inputs stay pinned. Only the explicit 15M extension is allowed in extracted engines.
  const extended=["src/analysis/anchored-vwap-engine.mjs","src/analysis/anchored-vwap-orchestrator.mjs","src/analysis/anchored-vwap-session.mjs","src/analysis/event-anchored-profile-engine.mjs","src/analysis/stage-b-anchored-vwap.mjs","src/analysis/stage-b-context-adapter.mjs","src/analysis/stage-b-level-heatmap.mjs","src/analysis/stage-b-zone-relevance.mjs","src/analysis/shadow-decision-engine.mjs","src/analysis/technical-vision-engine.mjs","src/analysis/b2-causal-swing-engine.mjs","src/analysis/b2c-swing-structure-engine.mjs","src/analysis/b2d-support-resistance-engine.mjs","src/analysis/b2d-zone-context-engine.mjs","src/analysis/b2e-breakout-quality-engine.mjs","src/analysis/b2e-breakout-retest-engine.mjs","src/analysis/b2g-chart-projection-engine.mjs","src/analysis/b2h-trendline-engine.mjs","src/analysis/b7-explainable-setup-engine.mjs","src/analysis/b2i-chart-pattern-engine.mjs","src/analysis/causal-evidence-pipeline.mjs","src/analysis/entry-readiness-engine.mjs","src/analysis/market-impulse-event-engine.mjs","src/analysis/market-regime-engine.mjs"];
  if(extended.includes(entry.next))body=(function extend(s){return s.replace("{ '1h': 3600000","{ '15m': 900000, '1h': 3600000").replace("{'1h':3600000","{'15m':900000,'1h':3600000").replace("['1h', '4h', '1d']","['15m', '1h', '4h', '1d']").replace("const defaults=Object.freeze({'1h':Object.freeze({displayLimit:5,minSupersedeBars:6,softAgeBars:100})","const defaults=Object.freeze({'15m':Object.freeze({displayLimit:5,minSupersedeBars:6,softAgeBars:100}),'1h':Object.freeze({displayLimit:5,minSupersedeBars:6,softAgeBars:100})")})(body);
  if(entry.next==='src/data/okx-rest-adapter.mjs')body=body.replace("STEP={'60':","STEP={'5':300000,'15':900000,'60':").replace("BAR={'60':","BAR={'5':'5m','15':'15m','60':").replace("TF={'60':","TF={'5':'5m','15':'15m','60':");
  if(entry.next==='src/data/okx-live-ticker.mjs')body=body.replace("!['60','240','D'].includes(tf)","!['15','60','240','D'].includes(tf)");
  const moduleSource=fs.readFileSync(path.resolve(root,entry.next),'utf8');
  if(entry.deps){
    const imports=entry.deps.map(name=>{
      const dep=ENGINES.find(e=>e.name===name);
      assert.ok(dep,'missing dependency '+name);
      return "import "+name+" from './"+path.basename(dep.next)+"';\n";
    }).join('');
    assert.ok(old.slice(0,start).includes('factory('+entry.deps.map(n=>'root.'+n).join(',')+')'),'legacy dependencies drift: '+entry.old);
    const binding='const '+entry.name+' = '+entry.factory+'('+entry.deps.join(',')+');\n';
    assert.equal(moduleSource,imports+body+'\n'+binding+'export { '+entry.factory+' };\nexport default '+entry.name+';\n','analysis implementation drift: '+entry.next);
    return 'const '+entry.name+' = ('+body+')('+entry.deps.join(',')+');\n';
  }
  const expected='const '+entry.name+' = ('+body+')();\n';
  // Stage F research extension: retain the frozen compatibility implementation.
  // Native B2D additionally supports a deliberately opt-in research policy.
  // Pin the reviewed native source; unchanged-policy behavioral parity remains mandatory.
  if(entry.next==='src/analysis/b2d-support-resistance-engine.mjs'){
    assert.equal(gitBlob(moduleSource),'3dabf7b15ea33261763289091cdb26684f05b29f','reviewed native B2D fingerprint');
    return expected;
  }
  const nativeExpected=entry.next==='src/data/okx-live-ticker.mjs'?expected.replace("!['15','60','240','D'].includes(tf)","!['5','15','60','240','D'].includes(tf)"):expected;
  assert.equal(moduleSource,nativeExpected+'export default '+entry.name+';\n','analysis implementation drift: '+entry.next);
  return expected;
}
// Transitional hook retained until the common builder is simplified.
function renderContextAdapter(){return undefined;}
module.exports={ENGINES,renderAnalysisModule,renderContextAdapter};
