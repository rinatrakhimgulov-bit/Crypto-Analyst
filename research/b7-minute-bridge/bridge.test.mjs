import {selectTiming} from './bridge.mjs';
function testSelect(f){
 let n=0;const ck=(v,m)=>{if(!v)throw Error(m);n++;};
 const b={at:601000,side:'LONG',minuteClose:101,level:100,levelAt:301000,ready:false,gateState:'NEUTRAL_OR_RECOVERED'};
 ck(f({...b,mode:'BRIDGE'}).fill===660000,'early next open');
 ck(f({...b,mode:'CADENCE_1M'})===null,'no early in control');
 ck(f({...b,mode:'STRICT_5M'})===null,'no early strict');
 ck(f({...b,mode:'BRIDGE',levelAt:b.at})===null,'newly confirmed level');
 ck(f({...b,mode:'BRIDGE',levelAt:b.at+1})===null,'future level');
 ck(f({...b,mode:'BRIDGE',minuteClose:100})===null,'strict crossing');
 ck(f({...b,mode:'BRIDGE_GATE',gateState:'ADVERSE'})===null,'gate defer');
 ck(f({...b,mode:'BRIDGE',gateState:'ADVERSE'})!==null,'gate isolated');
 ck(f({...b,mode:'CADENCE_1M',ready:true}).fill===660000,'confirmed minute');
 ck(f({...b,mode:'STRICT_5M',ready:true}).fill===900000,'confirmed five');
 ck(f({...b,mode:'BRIDGE',side:'SHORT',minuteClose:99}).reason==='MINUTE_BREAK_OF_KNOWN_5M_LEVEL','short mirror');
 ck(f({...b,mode:'BRIDGE',side:'SHORT',minuteClose:101})===null,'wrong direction');
 ck(f({...b,mode:'BRIDGE',level:null})===null,'no level');
 ck(f({...b,mode:'BRIDGE',side:'WAIT'})===null,'no hypothesis');
 return n;
}
console.log('BRIDGE_TESTS '+testSelect(selectTiming));
