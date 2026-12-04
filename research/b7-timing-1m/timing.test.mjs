import {createTiming} from './timing.mjs';
function testTiming(create){
 const start=1741564800000,step=60000;
 const closes=[100,99,100,103,101,100,104], highs=[101,100,101,104,102,101,105],lows=[99,98,99,102,100,99,103];
 const build=(i,mirror=false)=>{const a={ts:start+i*step,end:start+(i+1)*step,open:closes[i],close:closes[i],high:highs[i],low:lows[i]};return mirror?{...a,open:200-a.open,close:200-a.close,high:200-a.low,low:200-a.high}:a;};
 // breakout close must strictly exceed 104
 let n=0;
 for(const side of ['LONG','SHORT']){
 const eng=create(side);
 for(let i=0;i<7;i++){const b=build(i,side==='SHORT');if(i===6){b.close=side==='LONG'?104.5:95.5;b.open=b.close;}
 const r=eng.observe(b,b.end+1000);
 if(i<6&&r.state==='READY')throw Error('premature');
 if(i===6&&(r.state!=='READY'||r.confirmedAt>=r.at||r.stop!==(side==='LONG'?98:102)))throw Error('missing ready '+JSON.stringify(r));
 n++;}
 }
 const e=create('LONG'),a=build(0);
 try{e.observe(a,a.end);throw Error('accepted future')}catch(x){if(x.message==='accepted future')throw x;n++;}
 e.observe(a,a.end+1000);
 try{e.observe(build(2),build(2).end+1000);throw Error('accepted gap')}catch(x){if(x.message==='accepted gap')throw x;n++;}
 return n;
}
console.log('TIMING_TESTS '+testTiming(createTiming));
