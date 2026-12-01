'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createChartControls}=require('../src/app/ui/chart-controls.cjs');
const legacy=fs.readFileSync(require.resolve('../src/app/legacy/fragment-022-after-state.jsfrag'),'utf8');
const source=fs.readFileSync(require.resolve('../src/app/ui/chart-controls.cjs'),'utf8');
const start=legacy.indexOf('    // Compact TradingView-style chart controls.');
const endMarker='    syncChartDisplayControls();',end=legacy.lastIndexOf(endMarker)+endMarker.length;
const compat=source.match(/\/\/ @ca-compat-body:start\n([\s\S]*?)\n\s*\/\/ @ca-compat-body:end/);
assert.ok(start>=0&&end>start&&compat,'chart control parity markers');
assert.equal(compat[1].trim(),legacy.slice(start,end).trim(),'chart controls must be moved without logic changes');

function button(dataset) {
  const handlers={},attrs={},classes=new Set();
  return {
    dataset,attrs,handlers,classes,
    classList:{
      add(name){classes.add(name);},
      remove(name){classes.delete(name);},
      toggle(name,force){const next=force===undefined?!classes.has(name):Boolean(force);if(next)classes.add(name);else classes.delete(name);return next;},
      contains(name){return classes.has(name);}
    },
    addEventListener(type,fn){handlers[type]=fn;},
    setAttribute(name,value){attrs[name]=value;},
    click(){handlers.click?.({target:this});}
  };
}
const actions=['zoom-in','zoom-out','fit','layers','cursor'].map(caChartAction=>button({caChartAction}));
const modes=['clean','structure','full'].map(chartMode=>button({chartMode}));
const layers=['zones','trendlines'].map(chartLayer=>button({chartLayer}));
const details={open:false,scrolls:0,scrollIntoView(){this.scrolls++;}};
const canvas={getBoundingClientRect:()=>({right:1000})};
const document={
  querySelectorAll(selector){if(selector==='[data-ca-chart-action]')return actions;if(selector==='[data-chart-mode]')return modes;if(selector==='[data-chart-layer]')return layers;throw Error('unexpected selector '+selector);},
  querySelector(selector){assert.equal(selector,'.chart-layer-details');return details;},
  getElementById(id){assert.equal(id,'chartCanvas');return canvas;}
};
const calls=[];
const chart={
  displayMode:'clean',displayLayers:{zones:true,trendlines:false},
  zoomAt:(...args)=>calls.push(['zoom',...args]),resetView:()=>calls.push(['fit']),
  setDisplayMode(mode){calls.push(['mode',mode]);this.displayMode=mode;},
  setDisplayLayer(layer,enabled){calls.push(['layer',layer,enabled]);this.displayLayers[layer]=enabled;}
};
const api=createChartControls({document,chart});
assert.equal(typeof api.syncChartDisplayControls,'function');
assert.equal(modes[0].classList.contains('active'),true);
assert.equal(modes[1].classList.contains('active'),false);
assert.equal(modes[0].attrs['aria-pressed'],'true');
assert.equal(layers[0].attrs['aria-pressed'],'true');
assert.equal(layers[1].attrs['aria-pressed'],'false');
actions[0].click();assert.deepEqual(calls.at(-1),['zoom',0.82,924]);
actions[1].click();assert.deepEqual(calls.at(-1),['zoom',1.22,924]);
actions[2].click();assert.deepEqual(calls.at(-1),['fit']);
actions[3].click();assert.equal(details.open,true);assert.equal(details.scrolls,1);
actions[3].click();assert.equal(details.open,false);
actions[4].click();assert.equal(actions[4].classList.contains('active'),true);assert.equal(actions[0].classList.contains('active'),false);
modes[1].click();assert.equal(chart.displayMode,'structure');assert.equal(modes[1].classList.contains('active'),true);assert.equal(modes[1].attrs['aria-pressed'],'true');
layers[1].click();assert.equal(chart.displayLayers.trendlines,true);assert.equal(layers[1].attrs['aria-pressed'],'true');
console.log('PASS chart controls parity, zoom, fit, layers panel, cursor, display modes and layer toggles');
