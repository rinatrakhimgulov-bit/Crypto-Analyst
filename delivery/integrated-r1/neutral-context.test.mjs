import assert from 'node:assert/strict';
import {neutralContext,neutralHandoff} from './neutral-context.mjs';
import {createReactionEngine} from './reaction.mjs';
const at=Date.UTC(2026,9,5)+1000,scope='OKX:BTCUSDT',steps={day:86400000,h4:14400000,h1:3600000};
function fixture(anchor){
 const modules={},parent={};
 for(const [k,s] of Object.entries(steps)){const state=k==='day'?'UNESTABLISHED':anchor,closedAt=Math.floor((at-500)/s)*s;
 parent[k]={structure:state,closedAt,regime:'RANGE'};modules[k]={state,closedAt,at,regime:'RANGE',bias:'NEUTRAL',atr:1,modules:{regime:'VALID',b2c:'VALID'},transition:null};}
 return {scope,at,global:'UNESTABLISHED',parent,modules};
}
for(const [anchor,side] of [['UP','LONG'],['DOWN','SHORT']]){
 const input=fixture(anchor),ctx=neutralContext(input);assert.equal(ctx.status,'VALID');assert.equal(ctx.global,'UNESTABLISHED');assert.equal(ctx.frames.h1.structure,anchor);
 const h=neutralHandoff(ctx,scope,at+300000);assert.equal(h.status,'VALID');assert.equal(h.globalTrend,'UNESTABLISHED');assert.equal(h.decision_authority,'NONE');
 assert.equal(neutralHandoff(ctx,'other',at).status,'BLOCKED');assert.equal(neutralHandoff(ctx,scope,at+3600000).status,'BLOCKED');
 const corrupt=structuredClone(input);corrupt.modules.h1.transition={available_at_ms:at+1};assert.equal(neutralContext(corrupt).status,'BLOCKED');
 const poor=structuredClone(input);poor.modules.h1.modules.b2c='INVALID';assert.equal(neutralContext(poor).status,'BLOCKED');
 const incorrect=structuredClone(input);incorrect.parent.h1.closedAt-=3600000;assert.equal(neutralContext(incorrect).status,'BLOCKED');
 // Exercise the same pinned local reaction engine under neutral context, with explicit anchor projection.
 const reaction=createReactionEngine(),opposite=anchor==='UP'?'DOWN':'UP';
 const obs=(time,local5,event=false)=>{
  const hand={...neutralHandoff(ctx,scope,time),globalTrend:anchor};
  const bar5={closeTs:Math.floor((time-500)/300000)*300000,low:95,high:105},bar15={closeTs:Math.floor((time-500)/900000)*900000,low:94,high:106};
  const frame=(bar,structure,events=[])=>({status:'VALID',structure,closedAt:bar.closeTs,c:{events}});
  const e={event_type:anchor==='UP'?'BULLISH_CHOCH':'BEARISH_CHOCH',transition:true,confirmation_method:'CLOSED_CANDLE_CLOSE',breaking_candle_close_time_ms:bar5.closeTs,available_at_ms:time,event_id:'test'};
  const q={at:time,scope,status:'VALID',allowed:side,local15:frame(bar15,opposite),local5:frame(bar5,local5,event?[e]:[]),sequence:{gap:false}};
  return reaction.observe({q,context:hand,bar5,bar15});
 };
 assert.equal(obs(at,opposite).candidates.length,0);
 const second=obs(at+300000,anchor,true);assert.equal(second.decision,'WAIT');assert.equal(second.candidates.length,1);assert.equal(second.candidates[0].side,side);
}
console.log('PASS neutral context, both local directions, stale and invalid data rejected');
