import {createReactionEngine} from './reaction.mjs';
function testReaction(create){
 const start=Date.UTC(2025,2,10)+1000,step=300000,scope='BTC';
 const fixture=(i,s15,s5,g='UP',eventTf=null)=>{const at=start+i*step,close5=at-1000,close15=Math.floor((at-500)/900000)*900000;const frame=(tf,s,close)=>({status:'VALID',structure:s,closedAt:close,c:{events:eventTf===tf?[{event_type:g==='UP'?'BULLISH_CHOCH':'BEARISH_CHOCH',transition:true,confirmation_method:'CLOSED_CANDLE_CLOSE',breaking_candle_close_time_ms:close,available_at_ms:close+500,event_id:'E'+i}]:[]}});return {context:{status:'VALID',scope,analysis_as_of_ms:at,globalTrend:g},q:{status:'VALID',scope,at,allowed:g==='UP'?'LONG':'SHORT',sequence:{gap:false},local15:frame('15m',s15,close15),local5:frame('5m',s5,close5)},bar5:{closeTs:close5,low:99,high:101},bar15:{closeTs:close15,low:98,high:102}}};
 let count=0;const check=(x,msg)=>{if(!x)throw Error(msg);count++;};
 let e=create();check(e.observe(fixture(0,'DOWN','DOWN')).candidates.length===0,'seed');
 let x=e.observe(fixture(1,'DOWN','UP','UP','5m'));check(x.candidates.length===1&&x.candidates[0].route==='EARLY_5M'&&x.candidates[0].stop===98&&x.decision==='WAIT','early');
 e.observe(fixture(2,'DOWN','DOWN'));check(e.observe(fixture(3,'DOWN','UP','UP','5m')).candidates.length===0,'one per episode');
 e.observe(fixture(4,'DOWN','UP'));e.observe(fixture(5,'DOWN','UP'));x=e.observe(fixture(6,'UP','UP','UP','15m'));check(x.candidates.length===1&&x.candidates[0].route==='CONTROL_15M','control');
 e=create();e.observe(fixture(0,'DOWN','DOWN'));check(e.observe(fixture(2,'DOWN','UP','UP','5m')).candidates.length===0,'gap');
 e=create();e.observe(fixture(0,'DOWN','DOWN'));const f=fixture(1,'DOWN','UP','UP','5m');f.q.local5.c.events[0].available_at_ms=f.q.at+1;check(e.observe(f).candidates.length===0,'future');
 e=create();e.observe(fixture(0,'DOWN','DOWN'));check(e.observe(fixture(1,'DOWN','UP')).candidates.length===0,'no event');
 e=create();e.observe(fixture(0,'UP','UP','DOWN'));x=e.observe(fixture(1,'UP','DOWN','DOWN','5m'));check(x.candidates[0]?.side==='SHORT'&&x.candidates[0].stop===102,'short symmetry');
 e=create();e.observe(fixture(0,'DOWN','DOWN'));check(e.observe(fixture(1,'UP','DOWN','DOWN','5m')).candidates.length===0,'daily change');
 return count;
}
console.log('REACTION_TESTS '+testReaction(createReactionEngine));
