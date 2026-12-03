'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createGoogleDriveBackupController } = require('../src/app/journal/google-drive-backup-controller.cjs');

async function main() {

const legacy = fs.readFileSync(require.resolve('../src/app/legacy/fragment-034.jsfrag'), 'utf8');
const moduleSource = fs.readFileSync(require.resolve('../src/app/journal/google-drive-backup-controller.cjs'), 'utf8');
const start = legacy.indexOf("    const GOOGLE_DRIVE_API_KEY =");
const compat = moduleSource.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
assert.ok(start >= 0 && compat, 'Google Drive backup parity markers');
assert.equal(compat[1].trim(), legacy.slice(start).trim(), 'Google Drive backup implementation must remain byte-equivalent to the legacy body');

function harness({ googleReady = true, readOnly = false, savedFolder = null, responseOk = true } = {}) {
  const values = new Map();
  if (savedFolder) values.set('cryptoAnalyst.googleDriveBackupFolder.v1', JSON.stringify(savedFolder));
  const localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const listeners = new Map();
      elements.set(id, {
        id, textContent: '', className: '', disabled: false, listeners,
        addEventListener(type, fn) { listeners.set(type, fn); },
        removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
        dispatch(type) { const fn = listeners.get(type); return fn ? fn() : undefined; }
      });
    }
    return elements.get(id);
  };
  const document = { getElementById: element };
  let tokenConfig = null;
  let pickerCallback = null;
  let pickerLoad = null;
  let pickerVisible = false;
  const tokenPrompts = [];
  const tokenClient = {
    requestAccessToken({ prompt }) {
      tokenPrompts.push(prompt);
      tokenConfig.callback({ access_token: 'test-drive-token' });
    }
  };
  const google = {
    accounts: { oauth2: { initTokenClient(config) { tokenConfig = config; return tokenClient; } } },
    picker: {
      ViewId: { FOLDERS: 'FOLDERS' },
      Action: { PICKED: 'PICKED' },
      DocsView: class {
        constructor(viewId) { this.viewId = viewId; this.selectFolder = false; this.includeFolders = false; }
        setSelectFolderEnabled(value) { this.selectFolder = value; }
        setIncludeFolders(value) { this.includeFolders = value; }
      },
      PickerBuilder: class {
        addView(view) { this.view = view; return this; }
        setOAuthToken(token) { this.token = token; return this; }
        setDeveloperKey(key) { this.key = key; return this; }
        setAppId(id) { this.appId = id; return this; }
        setCallback(callback) { pickerCallback = callback; return this; }
        build() {
          return {
            setVisible(value) {
              pickerVisible = value;
              if (value && pickerCallback) pickerCallback({
                action: google.picker.Action.PICKED,
                docs: [{ id: 'folder-123', name: 'Crypto Analyst Backups' }]
              });
            }
          };
        }
      }
    }
  };
  const gapi = { load(name, callback) { pickerLoad = name; callback(); } };
  class FakeBlob {
    constructor(parts, options = {}) {
      this.parts = parts;
      this.type = options.type || '';
      this.size = parts.reduce((sum, part) => sum + (typeof part === 'string' ? part.length : Number(part && part.size) || 0), 0);
    }
  }
  const fetchCalls = [];
  const fetch = async (url, options) => {
    fetchCalls.push({ url, options });
    return {
      ok: responseOk,
      status: responseOk ? 200 : 403,
      json: async () => responseOk ? { id: 'file-123', name: 'crypto-analyst-journal.json', size: 321 } : { error: { message: 'permission denied' } }
    };
  };
  const window = { localStorage, google: googleReady ? google : null, gapi: googleReady ? gapi : null, fetch };
  const journalState = {
    readOnly,
    envelope: {
      observations: [{ id: 'obs-1' }],
      followups: [{ id: 'follow-1' }],
      actualTrades: [{ id: 'trade-1' }]
    }
  };
  const controller = createGoogleDriveBackupController({
    window, document, journalState,
    JOURNAL_FORMAT: 'crypto-analyst-journal',
    JOURNAL_FORMAT_VERSION: 1,
    journalValidateEnvelope(envelope) {
      assert.equal(envelope.format, 'crypto-analyst-journal');
      assert.equal(envelope.formatVersion, 1);
      assert.equal(envelope.observations.length, 1);
      assert.equal(envelope.followups.length, 1);
      assert.equal(envelope.actualTrades.length, 1);
      return { valid: true };
    },
    fetch, Blob: FakeBlob, Date
  });
  return {
    controller, window, document, elements, values, fetchCalls, tokenPrompts,
    get tokenConfig() { return tokenConfig; },
    get pickerLoad() { return pickerLoad; },
    get pickerVisible() { return pickerVisible; }
  };
}

{
  const h = harness();
  assert.equal(h.controller.attach(), true);
  assert.equal(h.controller.attach(), false, 'attach must be idempotent');
  assert.equal(h.pickerLoad, 'picker');
  assert.match(h.elements.get('driveBackupStatus').textContent, /Google Drive готов/);
  assert.equal(h.elements.get('driveUploadBackupBtn').disabled, true);
  await h.elements.get('driveChooseFolderBtn').dispatch('click');
  assert.deepEqual(h.controller.getSelectedFolder(), { id: 'folder-123', name: 'Crypto Analyst Backups' });
  assert.equal(h.pickerVisible, true);
  assert.equal(h.elements.get('driveUploadBackupBtn').disabled, false);
  assert.equal(JSON.parse(h.values.get('cryptoAnalyst.googleDriveBackupFolder.v1')).id, 'folder-123');
  assert.deepEqual(h.tokenPrompts, ['consent']);
  await h.elements.get('driveUploadBackupBtn').dispatch('click');
  assert.equal(h.fetchCalls.length, 1);
  assert.equal(h.fetchCalls[0].url, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,webViewLink');
  assert.equal(h.fetchCalls[0].options.method, 'POST');
  assert.equal(h.fetchCalls[0].options.headers.Authorization, 'Bearer test-drive-token');
  assert.match(h.fetchCalls[0].options.body.type, /^multipart\/related; boundary=/);
  assert.deepEqual(h.tokenPrompts, ['consent', '']);
  assert.match(h.elements.get('driveBackupStatus').textContent, /Резервная копия загружена/);
  assert.equal(h.controller.isFolderSelected(), true);
  assert.equal(h.elements.get('driveUploadBackupBtn').disabled, false);
  assert.equal(h.controller.detach(), true);
  assert.equal(h.controller.detach(), false);
  assert.equal(h.elements.get('driveChooseFolderBtn').listeners.size, 0);
  assert.equal(h.elements.get('driveUploadBackupBtn').listeners.size, 0);
}
{
  const h = harness({ savedFolder: { id: 'saved-folder', name: 'Saved Backups' } });
  h.controller.attach();
  assert.deepEqual(h.controller.getSelectedFolder(), { id: 'saved-folder', name: 'Saved Backups' });
  assert.equal(h.elements.get('driveUploadBackupBtn').disabled, false);
}
{
  const h = harness({ googleReady: false });
  h.controller.attach();
  assert.match(h.elements.get('driveBackupStatus').textContent, /Библиотеки Google не загрузились/);
  await h.elements.get('driveChooseFolderBtn').dispatch('click');
  assert.match(h.elements.get('driveBackupStatus').textContent, /Google Picker ещё загружается/);
  assert.equal(h.fetchCalls.length, 0);
}
{
  const h = harness({ readOnly: true, savedFolder: { id: 'folder-123', name: 'Backups' } });
  h.controller.attach();
  await h.elements.get('driveUploadBackupBtn').dispatch('click');
  assert.equal(h.fetchCalls.length, 0, 'read-only journal must not be uploaded');
  assert.match(h.elements.get('driveBackupStatus').textContent, /Журнал недоступен для безопасного экспорта/);
  assert.equal(h.elements.get('driveUploadBackupBtn').disabled, false);
}
{
  const h = harness({ savedFolder: { id: 'folder-123', name: 'Backups' }, responseOk: false });
  h.controller.attach();
  await h.elements.get('driveUploadBackupBtn').dispatch('click');
  assert.equal(h.fetchCalls.length, 1);
  assert.match(h.elements.get('driveBackupStatus').textContent, /permission denied/);
  assert.equal(h.elements.get('driveUploadBackupBtn').disabled, false);
}

{
 const {createDriveIncrementalArchive}=require('../src/app/journal/google-drive-backup-controller.cjs');
 const {webcrypto}=require('node:crypto');
 const stored=new Map(),remote=new Map(),timers=new Map();let seq=0,serial=0,creates=0,loseResponse=true,unauthorized=false,folder={id:'folder-123'},token='token',env={observations:[{id:'obs-12345678',recordType:'observation',value:1}],followups:[],actualTrades:[]};
 const window={crypto:webcrypto,navigator:{locks:{request:async(_n,_o,fn)=>fn({})}},localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)},setTimeout:(fn,ms)=>{assert.equal(ms,900000);timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)};
 const reply=(status,data,raw)=>({status,ok:status>=200&&status<300,json:async()=>data,text:async()=>raw??JSON.stringify(data)});
 const fetch=async(url,options)=>{
  assert.equal(options.headers.Authorization,'Bearer token');
  const u=new URL(url);
  if(unauthorized)return reply(401,{});
  if(u.pathname.endsWith('/generateIds'))return reply(200,{ids:['file-'+(++serial)]});
  if(u.pathname==='/drive/v3/files')return reply(200,{files:[]});
  if(u.pathname.endsWith('/folder-123'))return reply(200,{id:'folder-123',mimeType:'application/vnd.google-apps.folder',trashed:false,capabilities:{canAddChildren:true}});
  if(u.pathname==='/upload/drive/v3/files'){
   assert.equal(typeof options.body,'string');assert.match(options.headers['Content-Type'],/^multipart\/related; boundary=ca_/);
   const raw=options.body,parts=raw.split('\r\n\r\n'),meta=JSON.parse(parts[1].split('\r\n--')[0]),json=parts[2].split('\r\n--')[0];
   if(remote.has(meta.id))return reply(409,{});
   creates++;remote.set(meta.id,{meta,json});
   if(loseResponse){loseResponse=false;throw Error('simulated network loss after commit');}
   return reply(200,{id:meta.id});
  }
  const id=u.pathname.split('/').at(-1),file=remote.get(id);
  if(!file)return reply(404,{});
  return u.searchParams.get('alt')==='media'?reply(200,null,file.json):reply(200,{...file.meta,trashed:false});
 };
 const make=()=>createDriveIncrementalArchive({window,fetch,Blob,Date,readEnvelope:()=>env,folder:()=>folder,token:()=>token,status:()=>{}});
 let a=make();assert.equal(await a.start(),false);assert.equal(creates,1);assert.equal(remote.size,1);a.pause();
 a=make();assert.equal(await a.start(),true);assert.equal(creates,1,'retry reuses persistent ID after ambiguous commit');assert.equal(await a.run(),true);assert.equal(creates,1,'unchanged journal does not create duplicates');
 env={...env,observations:[...env.observations,{id:'obs-23456789',recordType:'observation',value:2}]};assert.equal(await a.run(),true);assert.equal(creates,2);assert.equal(remote.size,2);
 unauthorized=true;assert.equal(await a.run(),false);assert.equal(a.active(),false,'expired OAuth pauses automatic upload');assert.equal(timers.size,0);
 unauthorized=false;env={...env,observations:[{...env.observations[0],value:999},env.observations[1]]};a=make();assert.equal(await a.start(),false,'immutable ID conflict must fail closed');assert.equal(creates,2);a.pause();
 assert.equal(env.observations.length,2,'archive does not delete local records');
 console.log('PASS incremental Drive: persistent retry ID, no repeated upload, new records, expiry, immutable conflict, local retention');
}


{
 const {readSupabaseJournalForDrive}=require('../src/app/journal/google-drive-backup-controller.cjs');
 const rows=Array.from({length:12},(_,i)=>({id:'db-'+String(i).padStart(3,'0'),user_id:'owner',record_key:'obs-'+i,record_type:'observation',recorded_at_ms:i,schema_version:1,payload:{id:'obs-'+i,recordType:'observation',schemaVersion:1,capturedAtMs:i}}));
 let user='owner',countOverride=null,corrupt=false,pages=0;
 const client={auth:{getUser:async()=>({data:{user:{id:user}}})},from:table=>{
  assert.equal(table,'journal_records');let head=false,fields='',after=null,limit=Infinity;
  const q={select:(s,o)=>{fields=s;head=!!o?.head;return q;},eq:(key,value)=>{assert.equal(key,'user_id');assert.equal(value,user);return q;},order:(k,o)=>{assert.equal(k,'id');assert.equal(o.ascending,true);return q;},limit:n=>{limit=n;return q;},gt:(k,v)=>{assert.equal(k,'id');after=v;return q;},then:(resolve)=>{if(head)return resolve({count:countOverride??rows.length,error:null});let data=rows.filter(r=>after===null||r.id>after).slice(0,limit);if(fields==='id')data=data.map(r=>({id:r.id}));else{pages++;if(corrupt)data=data.map(r=>({...r,record_key:'wrong'}));}return resolve({data,error:null});}};return q;}};
 const read=()=>readSupabaseJournalForDrive(client,e=>assert.equal(e.observations.length,12),'crypto-analyst-journal',1);
 const out=await read();assert.equal(pages,3);assert.deepEqual(out.observations,rows.map(x=>x.payload));assert.equal(out.followups.length,0);
 corrupt=true;await assert.rejects(read,/идентичности/);corrupt=false;countOverride=13;await assert.rejects(read,/Неполная/);
 countOverride=null;user=null;await assert.rejects(read,/сессии/);
 console.log('PASS Supabase read-only migration: owner scope, pagination, exact count, payload identity, incomplete and unauthenticated rejection');
}

assert.throws(() => createGoogleDriveBackupController({}), /dependencies incomplete/);
console.log('PASS Google Drive backup controller: exact legacy parity, OAuth/Picker, folder persistence, explicit upload, read-only guard, error handling and idempotent lifecycle');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
