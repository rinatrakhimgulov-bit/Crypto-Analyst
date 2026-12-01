'use strict';
const fs=require('node:fs'),path=require('node:path');
const {renderScannerCandidate}=require('./build-bplus-scanner-core.cjs');
const {isolatePhonePreview}=require('./build-bplus-phone-preview.cjs');
const root=path.resolve(__dirname,'..');
function renderScannerPhone(rootDir=root){
 return isolatePhonePreview(renderScannerCandidate(rootDir),'bplus-scanner-core-candidate','bplus-scanner-phone-isolated-v1');
}
if(require.main===module){const out=path.join(root,'dist','bplus-scanner-phone.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderScannerPhone());console.log('Built isolated scanner phone preview');}
module.exports={renderScannerPhone};
