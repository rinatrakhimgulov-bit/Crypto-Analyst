'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {createApplicationState}=require('../src/app/runtime/application-state.cjs');
const {createLoadAndAnalyze}=require('../src/app/runtime/load-and-analyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','CryptoAnalyst_StageA_S6_updated.html'),'utf8');
const stateStart=html.indexOf('    const state = {');
const stateEnd=html.indexOf('\n    };',stateStart)+7;
const loadStart=html.indexOf('    async function loadAndAnalyze(');
const loadEnd=html.indexOf('    // 5. ДИАГНОСТИЧЕСКИЙ',loadStart);
assert.ok(stateStart>=0&&stateEnd>stateStart&&loadStart>=0&&loadEnd>loadStart);
const stateSource=html.slice(stateStart,stateEnd);
const loadSource=html.slice(loadStart,loadEnd);
const a=createApplicationState(),b=createApplicationState();
a.snapshotsByKey.set('test',1);a.symbol='ETHUSDT';a.lastCandleUpdate.status='changed';
assert.equal(b.symbol,'BTCUSDT');assert.equal(b.snapshotsByKey.size,0);assert.equal(b.lastCandleUpdate.status,'not-tested');
const oldState=vm.runInNewContext(stateSource+'\nstate',{Map});
assert.deepStrictEqual(structuredClone(b),structuredClone(oldState));
assert.throws(()=>createLoadAndAnalyze({}),/dependencies/);
function harness(legacy) {
  const state=legacy?vm.runInNewContext(stateSource+'\nstate',{Map}):createApplicationState();
  const events=[],requests=[];
  const ws={state:{recovering:false},notifyRestSynced(token){events.push(['synced',structuredClone(token)]);}};
  const deps={
    state,AbortController,Date:{now:()=>12345},makeKey:(s,i)=>'fixture:'+s+':'+i,BybitWsClient:ws,
    clearDisplayForNewInstrument:(...args)=>events.push(['switch',...args]),setRestStatus:(...args)=>events.push(['status',...args]),
    selectedMarketAdapter:{fetchMarketSnapshot(symbol,interval,signal,limit){
      let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});
      requests.push({symbol,interval,signal,limit,resolve,reject});
      events.push(['fetch',symbol,interval,limit]);return promise;
    }},
    B1DataContract:{toSnapshot:d=>({id:d.id})},
    B1QualityValidator:{validate:(s,p,time)=>({report:{status:'VALID',id:s.id,time}})},
    B1_QUALITY_POLICY:{version:'fixture'},
    BasicAnalyticsEngine:{analyze:d=>({decision:'WAIT',id:d.id})},
    renderSuccess:(d,r)=>events.push(['success',d.id,r.id]),
    journalAutoCaptureObservation:async()=>events.push(['capture']),
    renderError:(...args)=>events.push(['error',...args])
  };
  const load=legacy?vm.runInNewContext(loadSource+'\nloadAndAnalyze',deps):createLoadAndAnalyze(deps);
  return {state,events,requests,ws,load};
}
const dataset=id=>({id,closedCandles:[{close:100}]});
async function exercise(legacy){
  const h=harness(legacy),{state,events,requests,load,ws}=h;
  const first=load(true);requests[0].resolve(dataset('first'));await first;
  assert.equal(state.activeController,null);assert.equal(state.snapshotsByKey.size,1);
  const old=load();state.symbol='ETHUSDT';const current=load(true);
  assert.equal(requests[1].signal.aborted,true);
  requests[2].resolve(dataset('current'));await current;
  requests[1].resolve(dataset('obsolete'));await old;
  assert.ok(!events.some(e=>e[0]==='success'&&e[1]==='obsolete'));
  assert.equal(state.snapshotsByKey.get('fixture:ETHUSDT:240').dataset.id,'current');
  const err=load();requests[3].reject(new Error('network fixture'));await err;
  assert.ok(events.some(e=>e[0]==='error'&&e[3]==='network fixture'));
  const abort=load();const abortError=new Error('aborted');abortError.name='AbortError';requests[4].reject(abortError);await abort;
  assert.equal(events.filter(e=>e[0]==='error').length,1);
  const sync=load(false,{recoveryGen:7,syncReqId:'sync-1'});requests[5].resolve(dataset('sync'));await sync;
  assert.ok(events.some(e=>e[0]==='synced'&&e[1].syncReqId==='sync-1'));
  ws.state={recovering:true,activeSyncReqId:'sync-2',recoveryGen:8,symbol:state.symbol,interval:state.interval};
  const recovery=load();requests[6].resolve(dataset('recovery'));await recovery;
  assert.ok(events.some(e=>e[0]==='synced'&&e[1].syncReqId==='sync-2'));
  assert.equal(state.pendingSyncToken,null);assert.equal(state.activeController,null);
  assert.equal(events.filter(e=>e[0]==='capture').length,4);
  return structuredClone({events,state});
}
(async()=>{assert.deepStrictEqual(await exercise(false),await exercise(true),'runtime behavior differs from original');console.log('PASS state isolation and load coordinator: initial load, instrument switch, stale response, network error, abort, explicit sync, recovery sync; original output/call trace parity');})().catch(err=>{console.error(err);process.exitCode=1;});
