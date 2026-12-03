import factory0 from '../journal/journal-ui-controller.cjs';
const {createJournalUiController}=factory0;
import factory1 from '../journal/google-drive-backup-controller.cjs';
const {createGoogleDriveBackupController}=factory1;
import factory2 from '../journal/journal-cloud-receipt-store.cjs';
const {createJournalCloudReceiptStore}=factory2;
import factory3 from '../journal/journal-cloud-sync-controller.cjs';
const {createJournalCloudSyncController}=factory3;
import factory4 from '../journal/journal-auth-controller.cjs';
const {createJournalAuthController}=factory4;
import factory5 from '../runtime/application-startup-controller.cjs';
const {createApplicationStartupController}=factory5;
import factory6 from '../runtime/bybit-live-hooks-controller.cjs';
const {createBybitLiveHooksController}=factory6;
import factory7 from '../runtime/market-selection-controller.cjs';
const {createMarketSelectionController}=factory7;
import factory8 from '../runtime/market-lifecycle-controller.cjs';
const {createMarketLifecycleController}=factory8;
import factory9 from '../runtime/okx-live-tick-controller.cjs';
const {createOkxLiveTickController}=factory9;
import factory10 from '../ui/chart-controls-controller.cjs';
const {createChartControlsController}=factory10;
import factory11 from './application-bootstrap.cjs';
const {createApplicationBootstrap}=factory11;
export function createApplicationHost({window,document,journalState,journalCaptureObservation,journalExport,journalImportFile,journalAddFollowup,journalAddActualTrade,journalSetStatus,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,journalValidateEnvelope,fetch,Blob,Date,journalService,journalClone,JournalCloudPush,state,chart,makeKey,OKX_PREVIEW,okxTicker,BybitWsClient,stageBMtfController,loadAndAnalyze,freshLiveTicker,renderLivePrice,scheduleLiveRestReconciliation,BybitAdapter,renderConnStatus,handleLiveTicker,handleLiveKline,journalInitialize,startPeriodicPoll,stopPeriodicPoll}){
    const SUPABASE_URL = 'https://ktqsaunwinmrsgrgojzf.supabase.co';
    const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_XcUd_rYSkz4-nGomh7LDQA__Izb0pIi';
    const journalUiController=createJournalUiController({document,captureObservation:journalCaptureObservation,exportJournal:journalExport,importFile:journalImportFile,addFollowup:journalAddFollowup,addActualTrade:journalAddActualTrade,setStatus:journalSetStatus});
    journalUiController.attach();
    const googleDriveBackupController=createGoogleDriveBackupController({window,document,journalState,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION,journalValidateEnvelope,fetch,Blob,Date,google:window.google,gapi:window.gapi,getSupabaseClient:()=>journalAuthController.getClient()});
    const cloudReceipts=createJournalCloudReceiptStore({window,getDatabase:()=>journalService.getDatabase(),canonical:journalService.canonical});
    const cloudPushController=createJournalCloudSyncController({document,window,journalState,journalClone,journalValidateEnvelope,JournalCloudPush,cloudReceipts,getClient:()=>journalAuthController.getClient(),getDatabase:()=>journalService.getDatabase(),Date});
    const journalAuthController=createJournalAuthController({document,window,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,getCloudPushController:()=>cloudPushController});
    googleDriveBackupController.attach();
    const applicationBootstrap=createApplicationBootstrap({
      document,window,state,chart,makeKey,okxPreview:OKX_PREVIEW,okxTicker,bybitWsClient:BybitWsClient,
      stageBMtfController,loadAndAnalyze,freshLiveTicker,renderLivePrice,scheduleLiveRestReconciliation,
      intervalToMs:(interval)=>OKX_PREVIEW&&interval==='5'?300000:BybitAdapter.intervalToMs(interval),
      createMarketSelectionController,createMarketLifecycleController,createBybitLiveHooksController,bybitHooks:{onStatus:()=>{renderConnStatus();renderLivePrice();},onRecovered:(_reason,syncMeta)=>loadAndAnalyze(false,syncMeta),onTicker:handleLiveTicker,onKline:handleLiveKline},
      createApplicationStartupController,initializeAuth:()=>journalAuthController.initialize(),initializeJournal:journalInitialize,onJournalError:error=>journalSetStatus(error?.message||String(error),'error'),startPeriodicPoll,stopPeriodicPoll,
      createOkxLiveTickController,createChartControlsController
    });
    return Object.freeze({applicationBootstrap,journalUiController,googleDriveBackupController,cloudPushController,journalAuthController,cloudReceipts});
}
