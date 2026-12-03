'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,webkit}=require('playwright');
const {createHash}=require('node:crypto');
const html=fs.readFileSync('dist/bplus-esm-phone-drive.html','utf8');
const browserType=process.env.CA_BROWSER==='webkit'?webkit:chromium;
(async()=>{
 const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),files=new Map(),writes=[],errors=[],traffic=[];
 const t=Date.now()-10000;
 const record={id:'migration-fixture-001',recordType:'observation',schemaVersion:1,capturedAtMs:t,capturedAt:new Date(t).toISOString(),market:{symbol:'BTCUSDT',interval:'15'},decision:'WAIT',priceContext:{lastPrice:60000,source:'fixture'},dataQuality:{status:'VALID',reasonCodes:[]},analysisSnapshot:{reasons:[]},candleWindow:[{ts:t-6000,closeTs:t-5000,finality:'closed',open:60000,high:60001,low:59999,close:60000,volume:1,turnover:60000}]};
 const row={id:'00000000-0000-4000-8000-000000000001',user_id:'mock-owner',record_key:record.id,record_type:'observation',recorded_at_ms:t,schema_version:1,payload:record};
 const hash=x=>createHash('sha256').update(x).digest('hex');
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const payload=JSON.stringify(canonical({format:'crypto-analyst-journal-record',formatVersion:1,collection:'observations',record})),key=hash(record.id);
 files.set('existing-archive',{meta:{id:'existing-archive',name:'crypto-analyst-observations-'+key+'.json',parents:['folder-123'],appProperties:{caRecord:key,caHash:hash(payload)}},payload});
 const sdk='window.supabase={createClient:()=>{const row='+JSON.stringify(row)+';const session={user:{id:"mock-owner"}};return {auth:{getUser:async()=>({data:{user:session.user}}),getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),signInWithOAuth:async()=>({}),signOut:async()=>({})},from:(table)=>{let fields="",head=false,after=null;const q={select:(s,o)=>{fields=s;head=!!o?.head;return q},eq:(k,v)=>{if(k!=="user_id"||v!=="mock-owner")throw Error("owner");return q},order:()=>q,limit:()=>q,gt:(k,v)=>{after=v;return q},then:resolve=>resolve(head?{count:1}: {data:after?[]:fields==="id"?[{id:row.id}]:[row]})};return q}}}};';
 const google='window.google={accounts:{oauth2:{initTokenClient:config=>({requestAccessToken:()=>config.callback({access_token:"mock-drive-token",expires_in:3600})})}}};';
 await ctx.route('**/*',async route=>{
 const url=route.request().url(),u=new URL(url);traffic.push(url);
 const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(u.hostname==='preview.test')return route.fulfill({status:200,contentType:'text/html',body:html});
 if(url==='https://accounts.google.com/gsi/client')return route.fulfill({status:200,contentType:'application/javascript',body:google});
 if(url==='https://apis.google.com/js/api.js')return route.fulfill({status:200,contentType:'application/javascript',body:'window.gapi={load:(_name,cb)=>cb()};'});
 if(url.includes('/@supabase/supabase-js@'))return route.fulfill({status:200,contentType:'application/javascript',body:sdk});
 if(u.hostname!=='www.googleapis.com')return route.abort();
 if(route.request().headers().authorization!=='Bearer mock-drive-token')return json({},401);
 if(u.pathname==='/drive/v3/files/folder-123')return json({id:'folder-123',mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true},trashed:false});
 if(u.pathname==='/drive/v3/files/generateIds')return json({ids:['file-'+(files.size+1)]});
 if(u.pathname==='/drive/v3/files'){const q=u.searchParams.get('q')??'';return json({files:[...files.values()].filter(f=>!q.includes('caRecord')||q.includes(f.meta.appProperties.caRecord)).map(f=>({...f.meta,trashed:false}))});}
 if(u.pathname==='/upload/drive/v3/files'){
  assert.equal(route.request().method(),'POST');assert.match(route.request().headers()['content-type']??'',/^multipart\/related; boundary=ca_/);const body=route.request().postData();assert.equal(typeof body,'string','WebKit must expose actual multipart request bytes');const parts=body.split('\r\n\r\n'),meta=JSON.parse(parts[1].split('\r\n--')[0]),payload=parts[2].split('\r\n--')[0];writes.push(meta.id);files.set(meta.id,{meta,payload});return json({id:meta.id});
 }
 const id=u.pathname.split('/').at(-1),f=files.get(id);
 if(!f)return json({},404);
 if(u.searchParams.get('alt')==='media')return route.fulfill({status:200,contentType:'application/json',body:f.payload});
 return json({...f.meta,trashed:false});
 });
 await ctx.routeWebSocket(/.*/,s=>s.close());
 await ctx.addInitScript(()=>{localStorage.setItem('bplus-preview:cryptoAnalyst.googleDriveBackupFolder.v1',JSON.stringify({id:'folder-123',name:'Crypto Analyst mock'}));localStorage.setItem('bplus-preview:cloudEnabled.v1','1');window.confirm=()=>true;});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto('https://preview.test/?test=1&venue=okx');
 await page.waitForFunction(()=>window.__CryptoAnalystTestHooks?.journal.state.ready&&document.getElementById('driveRestoreBtn'));
 assert.equal(writes.length,0);assert.ok(!traffic.some(u=>u.includes('/drive/v3/files')||u.includes('/@supabase/')));
 assert.equal(await page.locator('#previewCloudEnableBtn').count(),0);
 assert.equal(await page.locator('#cloudAuthPanel').count(),0);
 assert.equal(await page.locator('#driveMigrateSupabaseBtn').count(),0);
 await page.evaluate(()=>document.getElementById('driveRestoreBtn').click());
 await page.waitForFunction(()=>document.getElementById('driveBackupStatus').textContent.includes('проверено и восстановлено 1 записей'));
 assert.equal(writes.length,0);
 assert.equal(await page.evaluate(()=>window.__CryptoAnalystTestHooks.journal.state.envelope.observations.length),1);
 await page.evaluate(data=>window.__CryptoAnalystTestHooks.journal.importEnvelope(data),{format:'crypto-analyst-journal',formatVersion:1,exportedAt:null,observations:[{...record,id:'local-fixture-002'}],followups:[],actualTrades:[]});
 await page.evaluate(()=>document.getElementById('driveAutoArchiveBtn').click());
 await page.waitForFunction(()=>document.getElementById('driveBackupStatus').textContent.includes('Автоархив Drive: 2/2'));
 assert.equal(writes.length,1);assert.equal(await page.evaluate(()=>window.__CryptoAnalystTestHooks.journal.state.envelope.observations.length),2);
 await page.evaluate(()=>document.getElementById('driveAutoArchiveBtn').click());assert.match(await page.locator('#driveBackupStatus').textContent(),/остановлен/);
 assert.ok(!traffic.some(u=>u.includes('/@supabase/')||u.includes('.supabase.co')),'old cloud opt-in must not cause network traffic');assert.deepEqual(errors,[]);console.log('PASS phone-drive-only: old opt-in ignored, no Supabase, verified restore, incremental Drive, no duplicate, local retention');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
