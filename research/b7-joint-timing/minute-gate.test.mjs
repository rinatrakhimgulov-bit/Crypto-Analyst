import {createMinuteGate} from './minute-gate.mjs';
function testGate(create){
 let n=0;const check=(x,msg)=>{if(!x)throw Error(msg);n++;};
 for(const side of ['LONG','SHORT']){
 const e=create(side),s=side==='LONG'?1:-1;
 const bar=(i,v)=>{const c=100+s*v;return {ts:i*60000,end:(i+1)*60000,open:c,close:c,high:c+1,low:c-1};};
 const obs=(i,v)=>e.observe(bar(i,v),(i+1)*60000+1000);
 check(obs(0,0).state==='NEUTRAL_OR_RECOVERED','initial');
 check(obs(1,-1).state==='NEUTRAL_OR_RECOVERED','single counterclose');
 check(obs(2,-2).state==='ADVERSE','two countercloses');
 check(obs(3,-1.5).state==='ADVERSE','weak rebound');
 check(obs(4,0).state==='NEUTRAL_OR_RECOVERED','reclaim');
 try{e.observe(bar(5,1),bar(5,1).end);throw Error('future accepted')}catch(x){check(x.message==='MINUTE_QUALITY','finality');}
 try{obs(6,1);throw Error('gap accepted')}catch(x){check(x.message==='MINUTE_QUALITY','gap');}
 }
 return n;
}
console.log('MINUTE_GATE_TESTS '+testGate(createMinuteGate));
