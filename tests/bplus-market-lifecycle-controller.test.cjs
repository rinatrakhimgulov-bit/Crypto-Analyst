'use strict';
const assert=require('node:assert/strict');
const {createMarketLifecycleController}=require('../src/app/runtime/market-lifecycle-controller.cjs');
class EventTargetMock{
 constructor(){this.listeners=new Map();}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
 removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
 dispatch(type,event={}){for(const fn of [...(this.listeners.get(type)||[])])fn(event);}
 count(type){return this.listeners.get(type)?.size||0;}
}
const document=new EventTargetMock(),window=new EventTargetMock(),state={symbol:'BTCUSDT',interval:'240'},events=[];
document.visibilityState='hidden';
const ticker={start:(symbol,interval)=>events.push(['start',symbol,interval]),stop:()=>events.push(['stop'])};
const controller=createMarketLifecycleController({document,window,state,loadAndAnalyze:manual=>events.push(['load',manual]),okxTicker:ticker});
assert.equal(controller.isAttached(),false);
assert.equal(controller.attach(),true);assert.equal(controller.attach(),false,'attach must be idempotent');
assert.equal(document.count('visibilitychange'),1);assert.equal(window.count('pagehide'),1);assert.equal(window.count('pageshow'),1);
document.dispatch('visibilitychange');assert.deepEqual(events,[['stop']],'hidden page must stop the live ticker');
document.visibilityState='visible';document.dispatch('visibilitychange');assert.deepEqual(events.slice(-2),[['load',false],['start','BTCUSDT','240']]);
window.dispatch('pagehide');assert.deepEqual(events.at(-1),['stop']);
window.dispatch('pageshow',{persisted:false});assert.equal(events.length,5,'ordinary pageshow must not duplicate a live restart');
state.symbol='SOLUSDT';state.interval='60';window.dispatch('pageshow',{persisted:true});assert.deepEqual(events.slice(-2),[['load',false],['start','SOLUSDT','60']],'bfcache restore must reload and restart the current selection');
assert.equal(controller.detach(),true);assert.equal(controller.detach(),false);assert.equal(controller.isAttached(),false);
const before=events.length;document.dispatch('visibilitychange');window.dispatch('pagehide');window.dispatch('pageshow',{persisted:true});assert.equal(events.length,before,'detached lifecycle must not react');
assert.equal(controller.attach(),true,'controller may be reattached');
assert.throws(()=>createMarketLifecycleController({}),/MARKET_LIFECYCLE_DEPS/);
console.log('PASS OKX market lifecycle: hidden/visible, pagehide/pageshow persisted, latest market selection, idempotent attach/detach and dependency validation');
