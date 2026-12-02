'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const {createRuntimeBoundaryRenderer}=require('../tools/render-runtime-boundaries.cjs');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const before=read('src/app/legacy/fragment-022-before-state.jsfrag');
const after=read('src/app/legacy/fragment-022-after-state.jsfrag');
const cStart=before.indexOf('    function setStatusText('),mEnd=after.indexOf('    // Единственное место создания 30-секундного REST-polling.');
function dom(){
 const nodes=new Map();
 function node(){
   const listeners=new Map();
   return {textContent:'',className:'',children:[],disabled:false,listeners,
    append(...items){this.children.push(...items);},appendChild(item){this.children.push(item);},
    addEventListener(type,fn){assert.ok(!listeners.has(type));listeners.set(type,fn);},removeEventListener(type,fn){assert.equal(listeners.get(type),fn);listeners.delete(type);}
   };
 }
 return {getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);},createElement:node,nodes};
}
function snapshot(node){return {text:node.textContent,cls:node.className,disabled:node.disabled,children:node.children.map(snapshot)};}
const {createConnectionView}=require('../src/app/ui/connection-view.mjs');
const {createMtfReadOnlyController}=require('../src/app/ui/mtf-read-only-controller.mjs');
function compareConnection(okx){
 const d1=dom(),d2=dom(),deps={OKX_PREVIEW:okx,okxTicker:{status:()=> 'LIVE'},BybitWsClient:{getUiStatus:()=>({cls:'status-warn',text:'Bybit test'})}};
 const actual=createConnectionView({...deps,document:d1});
 const baseline=vm.runInNewContext(before.slice(cStart)+'\n({setStatusText,renderConnStatus,setRestStatus,renderKvRows,renderReasonList,resetMetricsUi})',{...deps,document:d2});
 for(const api of [actual,baseline]){api.setRestStatus('fixture','status-ok');api.resetMetricsUi();}
 for(const [id,n] of d1.nodes)assert.deepEqual(snapshot(n),snapshot(d2.nodes.get(id)),id);
}
compareConnection(true);compareConnection(false);
async function mtf(legacy){
 const document=dom(),state={symbol:'BTCUSDT'},events=[],timers=new Map();let seq=0,resolvePending=null;
 const coordinator={cancel(){events.push('cancel');},fetch:async()=>({result:{fixture:true}})};
 const deps={document,state,B1MtfEngine:{createCoordinator:()=>coordinator},selectedMarketAdapter:{},MtfReadOnlyContext:{analyze:()=>({status:'VALID',evidence:[{timeframe:'1h',state:'UP'}],alignment_status:'FULL_BULLISH',analysis_as_of_ms:5000,provider_time_spread_ms:50,profiles:[]})},renderKvRows:(node,rows)=>{node.textContent=JSON.stringify(rows);},fmtPrice:String,fmtUtc:String,setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq;},clearTimeout(id){timers.delete(id);}};
 const api=legacy?vm.runInNewContext(after.slice(0,mEnd)+'\n({resetMtfReadOnly,runMtfReadOnlyObservation})',deps):createMtfReadOnlyController(deps);
 if(!legacy){assert.equal(api.attach(),true);assert.equal(api.attach(),false);}
 const result=await api.runMtfReadOnlyObservation();
 assert.equal(result.status,'VALID');assert.equal(timers.size,1);
 const timer=[...timers.values()][0];assert.equal(timer.ms,30000);timer.fn();
 const expired=document.getElementById('mtfReadOnlyStatus').textContent;
 api.resetMtfReadOnly();assert.equal(timers.size,0);
 coordinator.fetch=()=>new Promise(r=>resolvePending=r);
 const pending=api.runMtfReadOnlyObservation();
 api.resetMtfReadOnly();resolvePending({result:{fixture:true}});
 assert.equal(await pending,undefined);
 assert.equal(document.getElementById('mtfReadOnlyBtn').disabled,false);
 const resultState={expired,status:document.getElementById('mtfReadOnlyStatus').textContent,profiles:document.getElementById('mtfProfileList').textContent,events:[...events]};
 if(!legacy){assert.equal(api.detach(),true);assert.equal(api.detach(),false);assert.equal(document.getElementById('mtfReadOnlyBtn').listeners.size,0);}
 return resultState;
}
(async()=>{
 assert.deepEqual(await mtf(false),await mtf(true));
 const render=createRuntimeBoundaryRenderer(root);
 assert.throws(()=>render.verify({path:'src/app/legacy/fragment-022-before-state.jsfrag'},before+' '),/drift/);
 new vm.Script(render.connection(before.slice(cStart)));
 new vm.Script(render.mtf(after.slice(0,mEnd)+ '    // Единственное место создания 30-секундного REST-polling.\n'));
 console.log('PASS connection view and read-only MTF: exact body parity, UI state, cancellation, expiry, listener attach/detach');
})().catch(e=>{console.error(e);process.exitCode=1;});
