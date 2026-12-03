'use strict';

// Owns instrument/timeframe state transitions; DOM buttons remain a host concern.
function createMarketSelectionController({state,chart,resetStageBMtf,loadAndAnalyze,okxPreview=false,okxTicker=null,bybitWsClient=null}={}){
 if(!state||typeof state.symbol!=='string'||typeof state.interval!=='string'||
    !chart||typeof chart.resetView!=='function'||typeof resetStageBMtf!=='function'||
    typeof loadAndAnalyze!=='function'||typeof okxPreview!=='boolean'||
    (okxPreview?(!okxTicker||typeof okxTicker.start!=='function'):(!bybitWsClient||typeof bybitWsClient.setSubscription!=='function'))){
  throw new TypeError('MARKET_SELECTION_DEPS');
 }
 function select(symbol,interval){
  if(typeof symbol!=='string'||!/^[A-Z0-9]+USDT$/.test(symbol)||!['5','15','60','240','D'].includes(interval)||(!okxPreview&&['5','15'].includes(interval)))return false;
  if(state.symbol===symbol&&state.interval===interval)return false;
  const symbolChanged=state.symbol!==symbol;
  state.symbol=symbol;state.interval=interval;
  if(symbolChanged)resetStageBMtf();
  if(!okxPreview)bybitWsClient.setSubscription(state.symbol,state.interval);
  chart.resetView();
  loadAndAnalyze(true);
  if(okxPreview)okxTicker.start(state.symbol,state.interval);
  return true;
 }
 return Object.freeze({select});
}
if(typeof module==='object'&&module.exports)module.exports={createMarketSelectionController};
