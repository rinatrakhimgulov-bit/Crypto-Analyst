'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createAnalysisPanels}=require('../src/app/ui/analysis-panels.mjs');
const {createMarketView}=require('../src/app/ui/market-view.mjs');
const a=fs.readFileSync('src/app/legacy/fragment-023-after-journal.jsfrag','utf8'),b=fs.readFileSync('src/app/legacy/fragment-024-before-load.jsfrag','utf8');
function dom(){const nodes=new Map();const make=()=>({textContent:'',className:'',style:{},rows:[],children:[],append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},classList:{add(){},remove(){}}});return {nodes,getElementById(id){if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);},createElement:make};}
function snapshot(nodes){return [...nodes].map(([id,node])=>[id,node.textContent,node.className,JSON.stringify(node.rows)]);}
function panels(legacy){
 const document=dom(),deps={document,fmtPrice:String,fmtUtc:String,Date,renderKvRows:(node,rows)=>{node.rows=rows;}};
 const methods='resetB2Panel,resetB7Panel,renderB2Panel,renderB7Panel,renderAvwapPanel,renderTechnicalVisionPanel,renderAdvancedAnalyticsPanel';
 const baseline=a.slice(a.indexOf('    function resetB7Panel('),a.indexOf('    let stageBMtfController=null'))+a.slice(a.indexOf('    function renderStageBAvwap('))+b.slice(0,b.indexOf('    function renderSuccess('));
 const api=legacy?vm.runInNewContext(baseline+'\n({'+methods+'})',deps):createAnalysisPanels(deps);
 api.resetB2Panel('fixture');api.resetB7Panel('fixture');api.renderB2Panel({status:'BLOCKED',stage:'B1',reasons:['FIXTURE']});api.renderB7Panel(null);api.renderAvwapPanel(null);api.renderTechnicalVisionPanel(null);api.renderAdvancedAnalyticsPanel(null);
 return snapshot(document.nodes);
}
assert.deepEqual(panels(false),panels(true),'blocked and reset UI parity');
const document=dom(),calls=[],state={snapshotsByKey:new Map()},chart={candles:[{close:10}],closedCount:0,setData(){calls.push('data');},setMarketStructure(){},setTrendlineStructure(){},setAvwapStructure(){},updateFormingCandleFromTicker(){throw Error('wrong venue path');}};
const noop=()=>{},tick={lastPrice:11};
const api=createMarketView({document,Date,fmtPrice:String,fmtUtc:String,clearLiveDataState:noop,avwapChartSession:{reset:noop},resetMtfReadOnly:noop,resetMetricsUi:noop,resetB2Panel:noop,resetB7Panel:noop,setRestStatus:noop,renderReasonList:noop,chart,journalUpdateCaptureAvailability:noop,renderKvRows:noop,freshLiveTicker:()=>tick,renderB2Panel:noop,renderAvwapPanel:noop,renderB7Panel:noop,renderTechnicalVisionPanel:noop,renderAdvancedAnalyticsPanel:noop,reapplyLiveKlineAfterRest:()=>calls.push('replay'),OKX_PREVIEW:true,okxApplyFormingTicker:t=>{assert.equal(t,tick);calls.push('okx');return true;},state,renderLivePrice:noop,renderLiveDiagnostics:noop,makeKey:()=>'',selectedMarketAdapter:{source:'OKX',marketType:'Linear Perpetual'}});
api.renderMarketView({dataset:{symbol:'BTCUSDT',interval:'240',prices:{currentMarketPrice:10},quality:{},allCandles:[],closedCandles:[]},analysis:{decision:'WAIT',metrics:{},levels:{}},b2Result:{status:'BLOCKED'}});
assert.deepEqual(calls,['data','replay','okx']);assert.equal(state.lastCandleUpdate.status,'UPDATED_AFTER_REST');
assert.equal(api.tfLabel('240'),'4H');api.renderError('BTCUSDT','240','fixture');
console.log('PASS isolated analysis panels reset/blocked source parity and market view OKX REST replay branch');
