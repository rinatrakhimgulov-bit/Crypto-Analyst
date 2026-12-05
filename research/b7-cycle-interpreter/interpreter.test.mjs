import test from 'node:test';import assert from 'node:assert/strict';import {createCycleInterpreter,attachCycle} from './interpreter.mjs';
const H=3600000,scope='BTC',base=Date.UTC(2026,3,6);
function ctx(i,{p='TRANSITION_AGAINST',r4='AGAINST',r1='AGAINST',g='UP',s=scope,transition=null}={}){
 const at=base+i*H+1000,fr=(r,step,trans=null)=>({structure:r==='WITH'?g:g==='UP'?'DOWN':'UP',relation:r,regime:'TRANSITION',bias:r==='WITH'?'BULLISH':'BEARISH',closedAt:Math.floor((at-500)/step)*step,transitionAt:trans,formingDynamics:{}});
 return {status:'VALID',version:'unified-r1',scope:s,at,global:g,phase:p,frames:{day:fr('WITH',24*H),h4:fr(r4,4*H),h1:fr(r1,H,transition)}}
}
const obs=(m,i,o,price=100)=>m.observe({context:ctx(i,o),price});
test('phase and h1 separate; memory is causal and left-censored',()=>{
 const m=createCycleInterpreter();const a=obs(m,0,{p:'TREND_WITH',r4:'WITH',r1:'WITH'});assert.equal(a.variants.phaseOnly,false);
 const b=obs(m,1,{},99);assert.equal(b.variants.phaseOnly,true);assert.equal(b.variants.phaseH1,false);assert.equal(b.episode.leftCensored,false);
 const c=obs(m,2,{r1:'WITH',transition:base+2*H+500},99.5);assert.equal(c.variants.phaseH1,true);assert.equal(c.variants.phaseMemory,true);assert.equal(c.episode.recoveryCount,1);assert.equal(c.decision_authority,'NONE');
 const gap=obs(m,4,{r1:'WITH'},101);assert.equal(gap.episode.leftCensored,true);assert.equal(gap.variants.phaseMemory,false);
});
test('no future transition, stale signal, cross-symbol, nonmonotonic; input immutable',()=>{
 const m=createCycleInterpreter(),c=ctx(0),before=JSON.stringify(c),a=m.observe({context:c,price:100});assert.equal(JSON.stringify(c),before);
 assert.equal(attachCycle(a,{scope,at:c.at+300000,parentSourceAt:c.at,side:'LONG'}).status,'VALID');
 assert.equal(attachCycle(a,{scope:'ETH',at:c.at+300000,parentSourceAt:c.at,side:'LONG'}).status,'BLOCKED');
 assert.equal(attachCycle(a,{scope,at:c.at-1,parentSourceAt:c.at,side:'LONG'}).status,'BLOCKED');
 assert.equal(attachCycle(a,{scope,at:c.at+H,parentSourceAt:c.at,side:'LONG'}).status,'BLOCKED');
 assert.equal(obs(m,0,{}).reason,'ORDER');
 assert.equal(obs(m,1,{transition:base+2*H}).status,'BLOCKED');
 assert.equal(obs(m,1,{s:'ETH'}).episode.leftCensored,true);
});
test('72h history excludes current future and resets on discontinuity',()=>{
 const m=createCycleInterpreter();let x;for(let i=0;i<=72;i++){x=obs(m,i,{},100-i/100);if(i<72)assert.equal(x.return72Directional,null)}
 assert.ok(x.return72Directional<0);assert.equal(x.historyHours,72);assert.equal(x.variants.prior72Against,true);
 assert.equal(obs(m,74,{}).return72Directional,null);
});
test('prefix replay unchanged by later observations',()=>{
 const a=createCycleInterpreter(),b=createCycleInterpreter(),out=[];for(let i=0;i<80;i++)out.push(obs(a,i,{},100+i/10));for(let i=0;i<40;i++)assert.deepEqual(obs(b,i,{},100+i/10),out[i]);
});
