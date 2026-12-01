'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {renderVisual}=require('./build-bplus-visual.cjs');
const root=path.resolve(__dirname,'..');
function isolatePhonePreview(html,sourceBuild='bplus-approved-visual-candidate',targetBuild='bplus-phone-preview-isolated-v1'){
  const once=(from,to)=>{assert.equal(html.split(from).length,2,'preview isolation boundary: '+from);html=html.replace(from,()=>to)};
  once('content="'+sourceBuild+'"','content="'+targetBuild+'"');
  for(const key of ['cryptoAnalyst.marketJournal.v1','cryptoAnalyst.journalArchive.v1','cryptoAnalyst.googleDriveBackupFolder.v1','crypto-analyst:avwap:checkpoint:v1']){
    once("'"+key+"'","'bplus-preview:"+key+"'");
  }
  for(const tag of ['<script src="https://apis.google.com/js/api.js"></script>','<script src="https://accounts.google.com/gsi/client"></script>','<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"></script>'])once(tag,'');
  once('    driveInitialize();','    document.getElementById("driveChooseFolderBtn").disabled=true;\n    driveSetStatus("Тестовая версия: Google Drive отключён.");');
  once('initializeAuth:()=>journalAuthController.initialize()','initializeAuth:()=>journalAuthController.setStatus("Тестовая версия: Supabase и облачная отправка отключены.")');
  once('</body>', '<script>(function(){const b=document.querySelector(".ca-brandbar .badge");if(b)b.textContent="ТЕСТОВАЯ ВЕРСИЯ · ОТДЕЛЬНЫЙ ЖУРНАЛ";const s=document.createElement("p");s.className="note-box";s.textContent="Тестовый журнал хранится отдельно. Облачная синхронизация отключена. Не используйте эту версию для основного журнала.";document.getElementById("journalCard").prepend(s);})();</script></body>');
  return html;
}
function renderPhonePreview(rootDir=root){return isolatePhonePreview(renderVisual(rootDir));}
if(require.main===module){const out=path.join(root,'dist','bplus-phone-preview.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,renderPhonePreview());console.log('Built isolated phone preview');}
module.exports={renderPhonePreview,isolatePhonePreview};
