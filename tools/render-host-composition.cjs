'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {gitBlob}=require('./build-stage-b-compat.cjs');
const C={
  "fragments": [
    "src/app/legacy/fragment-034.jsfrag",
    "src/app/legacy/fragment-035.jsfrag"
  ],
  "pins": [
    "136ed64add7424c1384e51eb768b00c1e4bc2626",
    "908d7f8cec08676250dd6f1520a386f535f8ea77"
  ],
  "factoryDefs": [
    [
      "src/app/journal/journal-ui-controller.cjs",
      "createJournalUiController",
      "ui.journal-ui-controller"
    ],
    [
      "src/app/journal/google-drive-backup-controller.cjs",
      "createGoogleDriveBackupController",
      "ui.google-drive-backup-controller"
    ],
    [
      "src/app/journal/journal-cloud-receipt-store.cjs",
      "createJournalCloudReceiptStore",
      "application.journal-cloud-receipt-store"
    ],
    [
      "src/app/journal/journal-cloud-sync-controller.cjs",
      "createJournalCloudSyncController",
      "application.journal-cloud-sync-controller"
    ],
    [
      "src/app/journal/journal-auth-controller.cjs",
      "createJournalAuthController",
      "application.journal-auth-controller"
    ],
    [
      "src/app/runtime/application-startup-controller.cjs",
      "createApplicationStartupController",
      "application.startup-controller"
    ],
    [
      "src/app/runtime/bybit-live-hooks-controller.cjs",
      "createBybitLiveHooksController",
      "application.bybit-live-hooks-controller"
    ],
    [
      "src/app/runtime/market-selection-controller.cjs",
      "createMarketSelectionController",
      "application.market-selection-controller"
    ],
    [
      "src/app/runtime/market-lifecycle-controller.cjs",
      "createMarketLifecycleController",
      "application.market-lifecycle-controller"
    ],
    [
      "src/app/runtime/okx-live-tick-controller.cjs",
      "createOkxLiveTickController",
      "application.okx-live-tick-controller"
    ],
    [
      "src/app/ui/chart-controls-controller.cjs",
      "createChartControlsController",
      "ui.chart-controls-controller"
    ],
    [
      "src/app/bootstrap/application-bootstrap.cjs",
      "createApplicationBootstrap",
      "ui.application-bootstrap"
    ]
  ],
  "file": "src/app/bootstrap/host-composition.mjs",
  "args": "window,document,journalState,journalCaptureObservation,journalExport,journalImportFile,journalAddFollowup,journalAddActualTrade,journalSetStatus,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,journalValidateEnvelope,fetch,Blob,Date,journalService,journalClone,JournalCloudPush,state,chart,makeKey,OKX_PREVIEW,okxTicker,BybitWsClient,stageBMtfController,loadAndAnalyze,freshLiveTicker,renderLivePrice,scheduleLiveRestReconciliation,BybitAdapter,renderConnStatus,handleLiveTicker,handleLiveKline,journalInitialize,startPeriodicPoll,stopPeriodicPoll",
  "imports": "import factory0 from '../journal/journal-ui-controller.cjs';\nconst {createJournalUiController}=factory0;\nimport factory1 from '../journal/google-drive-backup-controller.cjs';\nconst {createGoogleDriveBackupController}=factory1;\nimport factory2 from '../journal/journal-cloud-receipt-store.cjs';\nconst {createJournalCloudReceiptStore}=factory2;\nimport factory3 from '../journal/journal-cloud-sync-controller.cjs';\nconst {createJournalCloudSyncController}=factory3;\nimport factory4 from '../journal/journal-auth-controller.cjs';\nconst {createJournalAuthController}=factory4;\nimport factory5 from '../runtime/application-startup-controller.cjs';\nconst {createApplicationStartupController}=factory5;\nimport factory6 from '../runtime/bybit-live-hooks-controller.cjs';\nconst {createBybitLiveHooksController}=factory6;\nimport factory7 from '../runtime/market-selection-controller.cjs';\nconst {createMarketSelectionController}=factory7;\nimport factory8 from '../runtime/market-lifecycle-controller.cjs';\nconst {createMarketLifecycleController}=factory8;\nimport factory9 from '../runtime/okx-live-tick-controller.cjs';\nconst {createOkxLiveTickController}=factory9;\nimport factory10 from '../ui/chart-controls-controller.cjs';\nconst {createChartControlsController}=factory10;\nimport factory11 from './application-bootstrap.cjs';\nconst {createApplicationBootstrap}=factory11;\n"
};

function createHostCompositionRenderer(root,used){
  const read=p=>fs.readFileSync(path.resolve(root,p),'utf8');
  const originals=C.fragments.map((p,i)=>{const s=read(p);assert.equal(gitBlob(s),C.pins[i],'host compatibility fingerprint '+p);return s;});
  const config=originals[1].split('\n').filter(l=>/^    const SUPABASE_(URL|PUBLISHABLE_KEY) = /.test(l)).join('\n');
  const source=read(C.file);
  assert.ok(source.startsWith(C.imports+'export function createApplicationHost({'+C.args+'}){\n'+config+'\n'),'host module imports/configuration changed');
  const factories=C.factoryDefs.map(([p])=>{
    const code=read(p);
    const footer=/\n(?:if\(typeof module==='object'&&module\.exports\))?module\.exports\s*=\s*\{[^}]+\};\s*$/;
    assert.ok(footer.test(code),'host factory export '+p);
    assert.ok(!used.has(p),'duplicate host factory '+p);
    used.add(p);
    return code.replace(footer,'').replace(/^'use strict';\s*/,'');
  });
  const emitted=source.slice(C.imports.length).replace('export function ','function ');
  return Object.freeze({
    render(part,sourceText){
      if(part.path===C.fragments[0]){
        assert.ok(originals[0].endsWith(sourceText),'host fragment A boundary');
        const drive=read(C.factoryDefs[1][0]).match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
        assert.ok(drive,'Drive parity markers');
        assert.equal(drive[1].trim(),sourceText.slice(sourceText.indexOf('    const GOOGLE_DRIVE_API_KEY =')).trim(),'Drive frozen body');
        return '\n';
      }
      if(part.path!==C.fragments[1])return undefined;
      assert.equal(sourceText,originals[1],'host fragment B boundary');
      return '\n'+factories.join('\n')+'\n'+emitted+'\n'+
        'const hostComposition=createApplicationHost({'+C.args+'});\n'+
        'const {cloudPushController,journalAuthController,cloudReceipts,googleDriveBackupController,journalUiController}=hostComposition;\n'+
        "function cloudPushStatus(message,kind=''){return cloudPushController.setStatus(message,kind);}\n"+
        'function cloudPushButtons(){return cloudPushController.renderButtons();}\n'+
        'function cloudPushSchedule(delay=1500){return cloudPushController.schedule(delay);}\n'+
        'function cloudPushRun(manual){return cloudPushController.run(manual);}\n'+
        'applicationBootstrap=hostComposition.applicationBootstrap;\n'+
        'okxLiveTickController=applicationBootstrap.okxLiveTickController;\n'+
        'applicationBootstrap.initialize();\napplicationBootstrap.attach();\napplicationBootstrap.start();\n';
    }
  });
}
module.exports={createHostCompositionRenderer};
