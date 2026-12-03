'use strict';


// Incremental archive; append-only records, verified read-back, persistent retry IDs.
// A session is explicitly authorized by the user; background timers never request OAuth.
function createDriveIncrementalArchive({window,fetch,Blob,Date,readEnvelope,folder,token,status,oneShot=false,forceReadback=false}){
 const api='https://www.googleapis.com/drive/v3/files',upload='https://www.googleapis.com/upload/drive/v3/files';
 const interval=15*60*1000, namespace='cryptoAnalyst.drive.incremental.v1:', types=['observations','followups','actualTrades'];
 let session=null,busy=false,timer=null;
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const sha=async s=>Array.from(new Uint8Array(await window.crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
 const guard=s=>{if(session!==s||folder()?.id!==s.folder||token()!==s.token)throw Error('Сессия Drive изменилась');};
 const request=async(s,url,opt={})=>{guard(s);const r=await fetch(url,{...opt,headers:{...opt.headers,Authorization:'Bearer '+s.token}});guard(s);if(r.status===401){pause();throw Error('Авторизация Google истекла; включите автоархив повторно');}return r;};
 const ok=async(s,url,opt)=>{const r=await request(s,url,opt);if(!r.ok)throw Error('Drive HTTP '+r.status);return r;};
 const get=(key)=>{const raw=window.localStorage.getItem(key);return raw?JSON.parse(raw):null;};
 const put=(key,value)=>{window.localStorage.setItem(key,JSON.stringify(value));if(window.localStorage.getItem(key)!==JSON.stringify(value))throw Error('Не сохранена квитанция Drive');};
 function pause(){session=null;if(timer!==null)window.clearTimeout(timer);timer=null;}
 function schedule(){if(oneShot||!session||timer!==null)return;timer=window.setTimeout(()=>{timer=null;void run();},interval);}
 async function run(){
  if(!session||busy)return false;const s=session;busy=true;
  try{
   return await window.navigator.locks.request('cryptoAnalyst-drive-'+s.folder,{ifAvailable:true},async lock=>{
    if(!lock){status('Drive занят другой вкладкой. Повторите после завершения операции.','error');return false;}guard(s);
    status(oneShot?'Перенос Supabase: чтение исходного журнала…':'Автоархив Drive: проверка локальных записей…');
    const env=await readEnvelope(),meta=await (await ok(s,api+'/'+encodeURIComponent(s.folder)+'?fields=id,mimeType,trashed,capabilities(canAddChildren)')).json();
    if(meta.id!==s.folder||meta.trashed||meta.mimeType!=='application/vnd.google-apps.folder'||meta.capabilities?.canAddChildren!==true)throw Error('Нет доступа к выбранной папке');
    let done=0,added=0;const total=types.reduce((n,k)=>n+env[k].length,0);
    status((oneShot?'Перенос Supabase: ':'Автоархив Drive: ')+'0/'+total+' подтверждено');
    for(const kind of types)for(const record of env[kind]){
     guard(s);
     const keyHash=await sha(String(record.id)),json=JSON.stringify(canonical({format:'crypto-analyst-journal-record',formatVersion:1,collection:kind,record})),hash=await sha(json);
     const key=namespace+s.folder+':'+keyHash;
     let receipt=get(key);
     if(receipt&&(receipt.hash!==hash||typeof receipt.id!=='string'||!receipt.id))throw Error('Конфликт квитанции записи '+record.id);
     if(receipt?.verified&&!forceReadback){done++;continue;}
     if(!receipt){
      // Recover existing archive records after local receipt loss. Never overwrite.
      const q="'"+s.folder+"' in parents and trashed = false and appProperties has { key='caRecord' and value='"+keyHash+"' }";
      const found=await (await ok(s,api+'?'+new URLSearchParams({q,fields:'nextPageToken,files(id,appProperties)',pageSize:'100'}))).json();
      if(found.nextPageToken||!Array.isArray(found.files)||found.files.length>1)throw Error('Неоднозначная запись Drive '+record.id);
      if(found.files.length){const existing=found.files[0];if(existing.appProperties?.caHash!==hash)throw Error('Конфликт содержимого Drive '+record.id);receipt={id:existing.id,hash,verified:false};}
      else{const generated=await (await ok(s,api+'/generateIds?count=1&space=drive&type=files')).json();if(typeof generated.ids?.[0]!=='string')throw Error('Drive не выдал ID');receipt={id:generated.ids[0],hash,verified:false};}
      put(key,receipt);
     }
     const id=encodeURIComponent(receipt.id),readUrl=api+'/'+id+'?alt=media';
     let check=await request(s,readUrl);
     if(check.status===404){
      const name='crypto-analyst-'+kind+'-'+keyHash+'.json',boundary='ca_'+hash.slice(0,32);
      const metadata={id:receipt.id,name,mimeType:'application/json',parents:[s.folder],appProperties:{caRecord:keyHash,caHash:hash}};
      const body=['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',json,'\r\n--'+boundary+'--'].join('');
      const result=await request(s,upload+'?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
      if(!result.ok&&result.status!==409)throw Error('Drive upload HTTP '+result.status);
      if(result.ok){const data=await result.json();if(data.id!==receipt.id)throw Error('Drive вернул чужой ID');}
      check=await request(s,readUrl);added++;
     }
     if(!check.ok||await check.text()!==json)throw Error('Проверка содержимого Drive не пройдена: '+record.id);
     const info=await (await ok(s,api+'/'+id+'?fields=id,parents,trashed,appProperties')).json();
     if(info.id!==receipt.id||info.trashed||!info.parents?.includes(s.folder)||info.appProperties?.caRecord!==keyHash||info.appProperties?.caHash!==hash)throw Error('Проверка принадлежности файла не пройдена');
     guard(s);put(key,{...receipt,verified:true});done++;
     status((oneShot?'Перенос Supabase: ':'Автоархив Drive: ')+done+'/'+total+' подтверждено');
    }
    status((oneShot?'Перенос Supabase: ':'Автоархив Drive: ')+done+'/'+total+' подтверждено, новых '+added+(oneShot?'. Источник не изменён.':'. Следующая проверка через 15 мин.'),'success');return true;
   });
  }catch(e){status((oneShot?'Перенос Supabase: ':'Автоархив: ')+(e?.message||String(e))+'. Исходный журнал сохранён.','error');return false;}
  finally{busy=false;if(oneShot)pause();else schedule();}
 }
 function start(){
  if(!window.crypto?.subtle||!window.navigator?.locks?.request||typeof window.localStorage?.setItem!=='function')throw Error('Для безопасного автоархива нужны WebCrypto, Web Locks и локальное хранилище');
  if(busy||session)throw Error('Автоархив уже активен');
  const f=folder(),t=token();if(typeof f?.id!=='string'||! /^[A-Za-z0-9_-]+$/.test(f.id)||!t)throw Error('Выберите папку и авторизуйтесь');
  session={folder:f.id,token:t};return run();
 }
 return Object.freeze({start,pause,run,active:()=>!!session,busy:()=>busy});
}

// Read only the signed-in owner's rows; reject incomplete/moving snapshots.
async function readSupabaseJournalForDrive(client,validate,format,version){
 if(!client)throw Error('Войдите в Supabase');
 const ownerOf=async()=>{const {data,error}=await client.auth.getUser();if(error||!data?.user?.id)throw Error('Нет подтверждённой сессии Supabase');return data.user.id;};
 const owner=await ownerOf(),guard=async()=>{if(await ownerOf()!==owner)throw Error('Аккаунт Supabase изменился');};
 const envelope={format,formatVersion:version,exportedAt:null,observations:[],followups:[],actualTrades:[]};
 const map={observation:['observations','capturedAtMs'],followup:['followups','recordedAtMs'],actual_trade:['actualTrades','recordedAtMs']};
 const count=async()=>{await guard();const r=await client.from('journal_records').select('id',{count:'exact',head:true}).eq('user_id',owner);if(r.error||!Number.isSafeInteger(r.count))throw Error('Не удалось сверить количество записей Supabase');return r.count;};
 const expected=await count(),seen=new Set(),manifest=[];let last=null;
 while(seen.size<expected){
  await guard();let q=client.from('journal_records').select('id,user_id,record_key,record_type,recorded_at_ms,schema_version,payload').eq('user_id',owner).order('id',{ascending:true}).limit(5);
  if(last!==null)q=q.gt('id',last);
  const r=await q;if(r.error||!Array.isArray(r.data)||!r.data.length)throw Error('Неполная выгрузка Supabase');
  for(const row of r.data){const kind=map[row.record_type],p=row.payload;
   if(row.user_id!==owner||typeof row.id!=='string'||(last!==null&&row.id<=last)||!kind||!p||p.id!==row.record_key||p.recordType!==row.record_type||p.schemaVersion!==row.schema_version||!Number.isSafeInteger(p[kind[1]])||Number(row.recorded_at_ms)!==p[kind[1]]||seen.has(p.id))throw Error('Несовпадение идентичности записи Supabase');
   seen.add(p.id);last=row.id;manifest.push(row.id);envelope[kind[0]].push(p);
  }
 }
 if(seen.size!==expected||await count()!==expected)throw Error('Журнал Supabase изменился во время чтения');
 const check=await client.from('journal_records').select('id').eq('user_id',owner).order('id',{ascending:true}).limit(expected+1);
 if(check.error||!Array.isArray(check.data)||check.data.length!==expected||check.data.some((x,i)=>x.id!==manifest[i]))throw Error('Список записей Supabase изменился');
 await guard();validate(envelope);return envelope;
}
// Restore only files created by the verified per-record archive protocol.
async function readVerifiedDriveArchive({window,fetch,folderId,token,format,version,validate,status}){
 const api='https://www.googleapis.com/drive/v3/files',types=['observations','followups','actualTrades'];
 const hash=async raw=>Array.from(new Uint8Array(await window.crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');
 const read=async url=>{const r=await fetch(url,{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('Чтение Drive HTTP '+r.status);return r;};
 if(!/^[A-Za-z0-9_-]+$/.test(folderId)||!token)throw Error('Выберите папку и авторизуйтесь');
 const result={format,formatVersion:version,exportedAt:null,observations:[],followups:[],actualTrades:[]},files=[],seen=new Set(),pages=new Set();
 let pageToken;
 do{
  const args={q:"'"+folderId+"' in parents and trashed = false",fields:'nextPageToken,files(id,name,parents,trashed,appProperties)',pageSize:'100'};
  if(pageToken)args.pageToken=pageToken;
  const page=await (await read(api+'?'+new URLSearchParams(args))).json();
  if(!Array.isArray(page.files))throw Error('Не получен список Drive');
  for(const f of page.files){const m=/^crypto-analyst-(observations|followups|actualTrades)-([a-f0-9]{64})\.json$/.exec(f.name??'');if(m)files.push({f,kind:m[1],key:m[2]});}
  pageToken=page.nextPageToken;if(pageToken){if(pages.has(pageToken))throw Error('Повтор страницы Drive');pages.add(pageToken);}
 }while(pageToken);
 if(!files.length)throw Error('В папке нет отдельных архивных записей');
 let done=0;status('Проверка Drive: 0/'+files.length);
 for(const {f,kind,key} of files){
  if(typeof f.id!=='string'||f.trashed||!f.parents?.includes(folderId)||f.appProperties?.caRecord!==key||!(/^[a-f0-9]{64}$/).test(f.appProperties?.caHash??''))throw Error('Некорректные метаданные архива');
  const raw=await (await read(api+'/'+encodeURIComponent(f.id)+'?alt=media')).text();
  if(await hash(raw)!==f.appProperties.caHash)throw Error('Контрольная сумма файла не совпадает');
  const x=JSON.parse(raw);
  if(x.format!=='crypto-analyst-journal-record'||x.formatVersion!==1||x.collection!==kind||typeof x.record?.id!=='string'||await hash(x.record.id)!==key||seen.has(x.record.id))throw Error('Идентичность или дубликат архивной записи');
  seen.add(x.record.id);result[kind].push(x.record);status('Проверка Drive: '+(++done)+'/'+files.length);
 }
 for(const kind of types)result[kind].sort((a,b)=>(a.capturedAtMs??a.recordedAtMs??0)-(b.capturedAtMs??b.recordedAtMs??0)||a.id.localeCompare(b.id));
 validate(result);return result;
}
function createGoogleDriveBackupController(deps = {}) {
  const { window, document, journalState, JOURNAL_FORMAT, JOURNAL_FORMAT_VERSION, journalValidateEnvelope } = deps;
  const Blob = deps.Blob || globalThis.Blob;
  const Date = deps.Date || globalThis.Date;
  const Promise = deps.Promise || globalThis.Promise;
  const fetch = deps.fetch || (window && typeof window.fetch === 'function' ? window.fetch.bind(window) : globalThis.fetch);
  const google = deps.google || (window && window.google);
  const gapi = deps.gapi || (window && window.gapi);
  if (!window || !document || typeof document.getElementById !== 'function' ||
      !journalState || typeof journalValidateEnvelope !== 'function' ||
      typeof JOURNAL_FORMAT !== 'string' || !Number.isFinite(JOURNAL_FORMAT_VERSION) ||
      typeof Blob !== 'function' || !Date || typeof Date.now !== 'function' ||
      typeof Promise !== 'function' || typeof fetch !== 'function') {
    throw new TypeError('Google Drive backup dependencies incomplete');
  }
  // @ca-compat-body:start
const GOOGLE_DRIVE_API_KEY = 'AIzaSyDULTclB5ACFehuM6QoLalTel7DR474MzY';
    const GOOGLE_DRIVE_CLIENT_ID = '452578511597-3kp9rg1irmjrp3192t181j5l5pkql1a5.apps.googleusercontent.com';
    const GOOGLE_DRIVE_APP_ID = '452578511597';
    const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
    const DRIVE_FOLDER_STORAGE_KEY = 'cryptoAnalyst.googleDriveBackupFolder.v1';
    let driveTokenClient = null;
    let driveTokenResolver = null;
    let drivePickerReady = false;
    let driveHasGranted = false;
    let driveAccessToken = null;
    let driveSelectedFolder = null;

    function driveSetStatus(message, kind = '') {
      const el = document.getElementById('driveBackupStatus');
      if (!el) return;
      el.textContent = message;
      el.className = 'journal-status' + (kind ? ' ' + kind : '');
    }

    function driveRenderFolder() {
      const el = document.getElementById('driveSelectedFolder');
      const upload = document.getElementById('driveUploadBackupBtn');
      if (el) el.textContent = driveSelectedFolder
        ? 'Выбрана папка: ' + driveSelectedFolder.name
        : 'Папка не выбрана';
      if (upload) upload.disabled = !driveSelectedFolder;
    }

    function driveInitialize() {
      try {
        const saved = JSON.parse(window.localStorage.getItem(DRIVE_FOLDER_STORAGE_KEY) || 'null');
        if (saved && typeof saved.id === 'string' && typeof saved.name === 'string') driveSelectedFolder = saved;
      } catch (_) { driveSelectedFolder = null; }
      driveRenderFolder();
      if (!window.google || !google.accounts || !google.accounts.oauth2 || !window.gapi) {
        driveSetStatus('Библиотеки Google не загрузились. Проверьте соединение и обновите страницу.', 'error');
        return;
      }
      driveTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_DRIVE_CLIENT_ID,
        scope: GOOGLE_DRIVE_SCOPE,
        callback: (response) => {
          if (response && response.error) {
            if (driveTokenResolver) driveTokenResolver.reject(new Error(response.error_description || response.error));
          } else if (response && response.access_token) {
            driveAccessToken = response.access_token;
            driveHasGranted = true;
            if (driveTokenResolver) driveTokenResolver.resolve(driveAccessToken);
          } else if (driveTokenResolver) {
            driveTokenResolver.reject(new Error('Google не вернул токен доступа.'));
          }
          driveTokenResolver = null;
        }
      });
      gapi.load('picker', () => {
        drivePickerReady = true;
        driveSetStatus('Google Drive готов. Выберите папку для резервных копий.', 'success');
      });
    }

    function driveGetAccessToken() {
      if (!driveTokenClient) return Promise.reject(new Error('Google OAuth ещё не инициализирован.'));
      return new Promise((resolve, reject) => {
        driveTokenResolver = { resolve, reject };
        try {
          driveTokenClient.requestAccessToken({ prompt: driveHasGranted ? '' : 'consent' });
        } catch (error) {
          driveTokenResolver = null;
          reject(error);
        }
      });
    }

    async function driveChooseFolder() {
      if (!drivePickerReady) throw new Error('Google Picker ещё загружается. Подождите несколько секунд.');
      const token = await driveGetAccessToken();
      const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS);
      view.setSelectFolderEnabled(true);
      view.setIncludeFolders(true);
      const picker = new google.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(token)
        .setDeveloperKey(GOOGLE_DRIVE_API_KEY)
        .setAppId(GOOGLE_DRIVE_APP_ID)
        .setCallback((data) => {
          if (data.action !== google.picker.Action.PICKED) return;
          const doc = data.docs && data.docs[0];
          if (!doc || !doc.id) {
            driveSetStatus('Google Picker не вернул выбранную папку.', 'error');
            return;
          }
          driveSelectedFolder = { id: doc.id, name: doc.name || 'Папка Google Drive' };
          try { window.localStorage.setItem(DRIVE_FOLDER_STORAGE_KEY, JSON.stringify(driveSelectedFolder)); }
          catch (_) { driveSetStatus('Папка выбрана, но браузер не сохранил её выбор. Выберите папку повторно при следующем запуске.', 'error'); }
          driveRenderFolder();
          driveSetStatus('Папка выбрана. Можно загрузить резервную копию.', 'success');
        })
        .build();
      picker.setVisible(true);
    }

    function driveBuildJournalSnapshot() {
      if (journalState.readOnly) throw new Error('Журнал недоступен для безопасного экспорта: обнаружена ошибка чтения.');
      const envelope = {
        format: JOURNAL_FORMAT,
        formatVersion: JOURNAL_FORMAT_VERSION,
        exportedAt: new Date().toISOString(),
        observations: journalState.envelope.observations,
        followups: journalState.envelope.followups,
        actualTrades: journalState.envelope.actualTrades
      };
      journalValidateEnvelope(envelope);
      return envelope;
    }

    async function driveUploadBackup() {
      if (!driveSelectedFolder) throw new Error('Сначала выберите папку Google Drive.');
      const token = await driveGetAccessToken();
      const envelope = driveBuildJournalSnapshot();
      const json = JSON.stringify(envelope, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = 'crypto-analyst-journal-' + stamp + '.json';
      const metadata = { name: filename, mimeType: 'application/json', parents: [driveSelectedFolder.id] };
      const boundary = 'crypto_analyst_drive_' + Date.now();
      const body = new Blob([
        '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
        JSON.stringify(metadata) + '\r\n',
        '--' + boundary + '\r\nContent-Type: application/json\r\n\r\n',
        blob,
        '\r\n--' + boundary + '--'
      ], { type: 'multipart/related; boundary=' + boundary });
      driveSetStatus('Загрузка резервной копии в Google Drive…');
      const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,webViewLink', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error && result.error.message ? result.error.message : 'Google Drive вернул HTTP ' + response.status);
      const count = envelope.observations.length + envelope.followups.length + envelope.actualTrades.length;
      driveSetStatus('Резервная копия загружена: ' + result.name + ' · записей: ' + count + ' · размер: ' + (result.size || blob.size) + ' байт. Локальный журнал не изменён.', 'success');
    }
  // @ca-compat-body:end
  let autoButton=null,migrateButton=null,restoreButton=null,migrating=false;
  const autoArchive=createDriveIncrementalArchive({window,fetch,Blob,Date,readEnvelope:()=>{if(!journalState.ready)throw Error('Журнал ещё не прочитан');return driveBuildJournalSnapshot();},folder:()=>driveSelectedFolder,token:()=>driveAccessToken,status:driveSetStatus});
  const onRestore=async()=>{
    if(migrating||autoArchive.active()||autoArchive.busy()||chooseButton?.disabled||uploadButton?.disabled){driveSetStatus('Остановите другие операции Drive перед восстановлением.','error');return;}
    if(!driveSelectedFolder){driveSetStatus('Сначала выберите папку Drive.','error');return;}
    if(!window.confirm('Проверить архив Drive и объединить его с локальным журналом? Существующие записи не удаляются и не заменяются.'))return;
    migrating=true;restoreButton.disabled=true;
    const folderId=driveSelectedFolder.id;
    driveSetStatus('Проверка архива Drive: авторизация…');
    try{const t=await driveGetAccessToken();const env=await readVerifiedDriveArchive({window,fetch,folderId,token:t,format:JOURNAL_FORMAT,version:JOURNAL_FORMAT_VERSION,validate:journalValidateEnvelope,status:driveSetStatus});if(driveSelectedFolder?.id!==folderId||driveAccessToken!==t)throw Error('Сессия Drive изменилась');await deps.restoreEnvelope(env);driveSetStatus('Drive: проверено и восстановлено '+(env.observations.length+env.followups.length+env.actualTrades.length)+' записей. Архив не изменён.','success');}
    catch(e){driveSetStatus('Восстановление не выполнено: '+(e?.message||String(e)),'error');}
    finally{migrating=false;if(restoreButton)restoreButton.disabled=false;}
  };
  const onMigrate=async()=>{
    if(migrating||autoArchive.active()||autoArchive.busy()||chooseButton?.disabled||uploadButton?.disabled||autoButton?.disabled){driveSetStatus('Завершите другую операцию Drive перед переносом.','error');return;}
    if(!driveSelectedFolder){driveSetStatus('Сначала выберите папку Drive.','error');return;}
    if(!window.confirm('Скопировать записи вашего текущего аккаунта Supabase в папку '+driveSelectedFolder.name+'? Источник не будет удалён.'))return;
    migrating=true;migrateButton.disabled=true;driveSetStatus('Перенос Supabase: авторизация Google…');
    try{await driveGetAccessToken();const once=createDriveIncrementalArchive({window,fetch,Blob,Date,readEnvelope:()=>readSupabaseJournalForDrive(deps.getSupabaseClient(),journalValidateEnvelope,JOURNAL_FORMAT,JOURNAL_FORMAT_VERSION),folder:()=>driveSelectedFolder,token:()=>driveAccessToken,status:driveSetStatus,oneShot:true,forceReadback:true});await once.start();}
    catch(e){driveSetStatus('Перенос не завершён: '+(e?.message||String(e)),'error');}
    finally{migrating=false;if(migrateButton)migrateButton.disabled=false;}
  };
  const onAuto=async()=>{
    if(migrating)return;
    if(autoArchive.active()){autoArchive.pause();autoButton.textContent='Включить автоархив Drive';driveSetStatus('Автоархив остановлен. Локальные записи сохранены.');return;}
    if(autoArchive.busy()||chooseButton?.disabled||uploadButton?.disabled)return;
    if(!driveSelectedFolder){driveSetStatus('Сначала выберите папку Google Drive.','error');return;}
    if(!window.confirm('Отправлять существующие и новые записи в выбранную папку Google Drive каждые 15 минут в этой сессии?'))return;
    autoButton.disabled=true;
    try{await driveGetAccessToken();autoButton.textContent='Остановить автоархив Drive';await autoArchive.start();}
    catch(e){autoArchive.pause();driveSetStatus('Автоархив не запущен: '+(e?.message||String(e)),'error');}
    finally{if(autoButton){autoButton.disabled=false;if(!autoArchive.active())autoButton.textContent='Включить автоархив Drive';}}
  };
  let attached = false;
  let chooseButton = null;
  let uploadButton = null;
  const onChoose = async () => {
    if(migrating||autoArchive.active()||autoArchive.busy()||autoButton?.disabled){driveSetStatus('Остановите автоархив перед сменой папки.','error');return;}
    const button = document.getElementById('driveChooseFolderBtn');
    button.disabled = true;
    try { await driveChooseFolder(); }
    catch (error) { driveSetStatus('Не удалось открыть Google Picker: ' + (error && error.message ? error.message : String(error)), 'error'); }
    finally { button.disabled = false; }
  };
  const onUpload = async () => {
    if(migrating||autoArchive.active()||autoArchive.busy()){driveSetStatus('Остановите автоархив или дождитесь завершения операции перед ручным экспортом.','error');return;}
    const button = document.getElementById('driveUploadBackupBtn');
    button.disabled = true;
    try { await driveUploadBackup(); }
    catch (error) { driveSetStatus('Загрузка не выполнена: ' + (error && error.message ? error.message : String(error)), 'error'); }
    finally { button.disabled = !driveSelectedFolder; }
  };
  function attach() {
    if (attached) return false;
    chooseButton = document.getElementById('driveChooseFolderBtn');
    uploadButton = document.getElementById('driveUploadBackupBtn');
    if (!chooseButton || !uploadButton || typeof chooseButton.addEventListener !== 'function' || typeof uploadButton.addEventListener !== 'function') {
      throw new TypeError('Google Drive backup controls are required');
    }
    chooseButton.addEventListener('click', onChoose);
    uploadButton.addEventListener('click', onUpload);
    attached = true;
    driveInitialize();
    if(window.google&&window.gapi&&typeof document.createElement==='function'&&typeof uploadButton.insertAdjacentElement==='function'){
      autoButton=document.createElement('button');autoButton.type='button';autoButton.id='driveAutoArchiveBtn';autoButton.className=uploadButton.className;autoButton.textContent='Включить автоархив Drive';autoButton.addEventListener('click',onAuto);uploadButton.insertAdjacentElement('afterend',autoButton);
      if(typeof deps.restoreEnvelope==='function'){restoreButton=document.createElement('button');restoreButton.type='button';restoreButton.id='driveRestoreBtn';restoreButton.className=uploadButton.className;restoreButton.textContent='Проверить и восстановить архив Drive';restoreButton.addEventListener('click',onRestore);autoButton.insertAdjacentElement('afterend',restoreButton);}
      if(typeof deps.getSupabaseClient==='function'){migrateButton=document.createElement('button');migrateButton.type='button';migrateButton.id='driveMigrateSupabaseBtn';migrateButton.className=uploadButton.className;migrateButton.textContent='Копировать Supabase в Drive';migrateButton.addEventListener('click',onMigrate);autoButton.insertAdjacentElement('afterend',migrateButton);}
    }
    return true;
  }
  function detach() {
    if (!attached) return false;
    if(migrating)return false;
    if(restoreButton){restoreButton.removeEventListener('click',onRestore);restoreButton.remove();restoreButton=null;}
    if(migrateButton){migrateButton.removeEventListener('click',onMigrate);migrateButton.remove();migrateButton=null;}
    autoArchive.pause();if(autoButton){autoButton.removeEventListener('click',onAuto);autoButton.remove();autoButton=null;}
    chooseButton.removeEventListener('click', onChoose);
    uploadButton.removeEventListener('click', onUpload);
    attached = false;
    chooseButton = null;
    uploadButton = null;
    return true;
  }
  return Object.freeze({
    attach, detach, initialize: driveInitialize, chooseFolder: driveChooseFolder,
    uploadBackup: driveUploadBackup, buildJournalSnapshot: driveBuildJournalSnapshot,
    setStatus: driveSetStatus, isFolderSelected: () => Boolean(driveSelectedFolder),
    getSelectedFolder: () => driveSelectedFolder ? { id: driveSelectedFolder.id, name: driveSelectedFolder.name } : null
  });
}

module.exports = { createGoogleDriveBackupController, createDriveIncrementalArchive, readSupabaseJournalForDrive, readVerifiedDriveArchive };
