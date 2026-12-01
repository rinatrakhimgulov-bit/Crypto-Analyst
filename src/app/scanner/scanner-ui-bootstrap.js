(function initScannerUi(){
 'use strict';
 const runtime=window.__BplusScannerRuntime;
 if(!runtime||runtime.uiEnabled!==true)return;
 mountScannerUI({scanner:runtime.scanner,gate:runtime.gate,fetchUniverse:runtime.fetchUniverse,isImpulseWatch:runtime.isImpulseWatch});
})();
