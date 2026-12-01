'use strict';

// Owns OKX stream lifecycle across tab visibility and browser page-cache transitions.
function createMarketLifecycleController({document,window,state,loadAndAnalyze,okxTicker}={}){
 if(!document||typeof document.addEventListener!=='function'||typeof document.removeEventListener!=='function'||
    !window||typeof window.addEventListener!=='function'||typeof window.removeEventListener!=='function'||
    !state||typeof state.symbol!=='string'||typeof state.interval!=='string'||
    typeof loadAndAnalyze!=='function'||!okxTicker||typeof okxTicker.start!=='function'||typeof okxTicker.stop!=='function'){
  throw new TypeError('MARKET_LIFECYCLE_DEPS');
 }
 let attached=false;
 function onVisibilityChange(){
  if(document.visibilityState==='visible'){
   loadAndAnalyze(false);
   okxTicker.start(state.symbol,state.interval);
  }else okxTicker.stop();
 }
 function onPageHide(){okxTicker.stop();}
 function onPageShow(event){
  if(event&&event.persisted){
   loadAndAnalyze(false);
   okxTicker.start(state.symbol,state.interval);
  }
 }
 function attach(){
  if(attached)return false;
  document.addEventListener('visibilitychange',onVisibilityChange);
  window.addEventListener('pagehide',onPageHide);
  window.addEventListener('pageshow',onPageShow);
  attached=true;
  return true;
 }
 function detach(){
  if(!attached)return false;
  document.removeEventListener('visibilitychange',onVisibilityChange);
  window.removeEventListener('pagehide',onPageHide);
  window.removeEventListener('pageshow',onPageShow);
  attached=false;
  return true;
 }
 return Object.freeze({attach,detach,isAttached:()=>attached});
}
if(typeof module==='object'&&module.exports)module.exports={createMarketLifecycleController};
