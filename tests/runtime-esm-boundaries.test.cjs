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
function testRiskScenario(){
 const {mountManualRiskPlanner}=require('../src/app/ui/manual-risk-planner.mjs');
 const nodes=new Map();let receiver,market='BTCUSDT',clock=1000000;
 function make(tag){
  const n={tag,children:[],listeners:new Map(),value:'',checked:false,hidden:false,style:{},textContent:'',
   append(...xs){this.children.push(...xs);},setAttribute(){},
   addEventListener(k,fn){this.listeners.set(k,fn);},click(){this.listeners.get('click')?.({preventDefault(){}});},
   dispatch(k){this.listeners.get(k)?.({preventDefault(){}});}
  };Object.defineProperty(n,'id',{set(id){nodes.set(id,n);},get(){return [...nodes].find(x=>x[1]===n)?.[0]??'';}});return n;
 }
 const parent=make('section');parent.id='decisionTabContent';const tab=make('button');tab.id='decisionTabBtn';
 const document={getElementById:id=>nodes.get(id)??null,createElement:make,createTextNode:text=>({textContent:text})};
 assert.equal(mountManualRiskPlanner(document,{registerScenarioReceiver:fn=>{receiver=fn;},getCurrentSymbol:()=>market,now:()=>clock}),true);
 const field=k=>nodes.get('manualRisk_'+k),verified=nodes.get('manualRiskScenarioVerified'),output=nodes.get('manualRiskOutput'),panel=nodes.get('manualRiskPlanner'),form=panel.children.find(x=>x.tag==='form'),submit=()=>form.dispatch('submit');
 const draft={symbol:'BTCUSDT',side:'LONG',setupType:'BREAKOUT_RETEST',referencePrice:100,invalidation:90,referenceAt:900000,observedAt:clock,orderAuthority:false};
 assert.equal(receiver({...draft,symbol:'ETHUSDT'}),false);assert.equal(receiver({...draft,observedAt:clock-30000}),false);
 assert.equal(receiver(draft),true);assert.equal(field('entry').value,'100');assert.equal(field('stop').value,'90');assert.equal(field('target').value,'');assert.equal(verified.checked,false);
 for(const [k,v] of Object.entries({balance:1000,target:120,feeBps:5,slippageBps:5,fundingBps:0,qtyStep:.001}))field(k).value=String(v);
 submit();assert.match(output.textContent,/Подтвердите/);verified.checked=true;submit();assert.match(output.textContent,/Расчётный убыток/);
 field('entry').value='89';form.dispatch('input');assert.equal(verified.checked,false);verified.checked=true;submit();assert.match(output.textContent,/уровня отмены/);
 field('entry').value='100';market='ETHUSDT';submit();assert.match(output.textContent,/Инструмент изменился/);
 market='BTCUSDT';clock=1800500;verified.checked=true;submit();assert.match(output.textContent,/срез устарел/);
 clock=1000000;assert.equal(receiver({...draft,side:'SHORT',invalidation:110}),true);assert.equal(field('target').value,'');field('target').value='80';verified.checked=true;submit();assert.match(output.textContent,/Расчётный убыток/);
 field('side').value='LONG';verified.checked=true;submit();assert.match(output.textContent,/Направление отличается/);
 assert.equal(receiver({...draft,invalidation:101}),false);
 console.log('PASS manual risk scenario UI: both directions, explicit confirmation, invalidation, symbol and closed-15m expiry, manual target');
}
function testFiveMinuteWatch(){
 const {createFiveMinuteWatch,fiveMinuteChartGeometry}=require('../src/app/ui/mtf-read-only-controller.mjs');
 const step=300000,t=step*1000+1000,scope=JSON.stringify(['okx-v5-rest','okx','linear_perpetual','BTC/USDT']);
 const candidate={setup_id:'x',setup_type:'FIXTURE',direction:'LONG',available_at_ms:t-500,invalidation_level:90,context:{evidenceState:'CURRENT_CONFIRMATION'}};
 const parent=(at,candidates=[candidate])=>({status:'VALID',scope,analysis_as_of_ms:at,price:100,localCandidates:candidates});
 const raw=(at,hit=false)=>({provider_id:'okx-v5-rest',venue:'okx',market_type:'linear_perpetual',canonical_symbol:'BTC/USDT',provider_symbol:'BTC-USDT-SWAP',timeframe:'5m',provider_server_time_ms:at,closed_cutoff_ms:at,closed:Array.from({length:260},(_,i)=>{const end=Math.floor((at-500)/step)*step,ts=end-(260-i)*step;return {ts,closeTs:ts+step,confirmed:true,open:100,high:103,low:hit&&i===259?89:99,close:102};})});
 const w=createFiveMinuteWatch();
 const initial=w.read(parent(t),raw(t),'BTCUSDT',t);
 assert.equal(initial.status,'VALID');assert.equal(initial.observations[0].state,'WAITING_FULL_5M_BAR');
 assert.equal(initial.chartBars.length,36);assert.equal(initial.chartBars.at(-1).closeTs,initial.lastClosedAt);
 const geo=fiveMinuteChartGeometry(initial);assert.equal(geo.candles.length,36);assert.ok(geo.candles.every(b=>b.high<=b.low&&b.body>=1&&b.width>0));assert.equal(geo.levels.length,0);
 assert.equal(fiveMinuteChartGeometry({...initial,chartBars:initial.chartBars.slice(0,-1)}),null);
 assert.equal(fiveMinuteChartGeometry({status:'UNAVAILABLE'}),null);
 const later=t+2*step,against=w.read(parent(later,[]),raw(later,true),'BTCUSDT',later);
 assert.equal(against.observations[0].state,'INVALIDATION_TOUCHED');assert.equal(against.observations[0].closedBars,1);
 assert.equal(fiveMinuteChartGeometry(against).levels[0].price,90);
 assert.equal(w.read(parent(later+step,[]),raw(later+step),'BTCUSDT',later+step).observations[0].state,'INVALIDATION_TOUCHED');
 assert.equal(w.read(parent(later),{...raw(later),canonical_symbol:'ETH/USDT'},'BTCUSDT',later).status,'UNAVAILABLE');
 const gap=raw(later);gap.closed.splice(10,1);assert.equal(w.read(parent(later),gap,'BTCUSDT',later).status,'UNAVAILABLE');
 assert.equal(w.read(parent(later),raw(later+31000),'BTCUSDT',later+31000).status,'UNAVAILABLE');
 w.reset();assert.equal(w.read(parent(later,[]),raw(later),'BTCUSDT',later).observations.length,0);
 const short={...candidate,setup_id:'s',direction:'SHORT',invalidation_level:110};
 assert.equal(w.read(parent(t,[short]),raw(t),'BTCUSDT',t).observations[0].state,'WAITING_FULL_5M_BAR');
 assert.equal(w.read(parent(later,[]),raw(later),'BTCUSDT',later).observations[0].state,'PRICE_AGAINST_SCENARIO');
 assert.equal(w.read(parent(t+3600000,[]),raw(t+3600000),'BTCUSDT',t+3600000).observations.length,0);
 console.log('PASS isolated 5m observation: closed-bar causality, scope, coverage, expiry, long/short, latched invalidation');
}
(async()=>{
 testFiveMinuteWatch();
 testRiskScenario();
 assert.deepEqual(await mtf(false),await mtf(true));
 const render=createRuntimeBoundaryRenderer(root);
 assert.throws(()=>render.verify({path:'src/app/legacy/fragment-022-before-state.jsfrag'},before+' '),/drift/);
 new vm.Script(render.connection(before.slice(cStart)));
 new vm.Script(render.mtf(after.slice(0,mEnd)+ '    // Единственное место создания 30-секундного REST-polling.\n'));
 console.log('PASS connection view and read-only MTF: exact body parity, UI state, cancellation, expiry, listener attach/detach');
})().catch(e=>{console.error(e);process.exitCode=1;});
