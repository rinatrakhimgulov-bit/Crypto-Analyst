(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.OkxLiveTicker=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const URL='wss://ws.okx.com:8443/ws/v5/public',FRESH=10000;
function create({onTick,onStatus,now=Date.now,Socket=WebSocket}){
 let ws=null,symbol=null,interval=null,generation=0,latest=null,ack=false,retry=null,watch=null,attempt=0,openedAt=0,lastMessage=0,lastPing=0,phase='OFF';
 function status(p){phase=p;onStatus?.();}
 function stop(){generation++;clearTimeout(retry);clearInterval(watch);retry=watch=null;const old=ws;ws=null;latest=null;ack=false;try{old?.close();}catch{}status('OFF');}
 function fresh(s,tf,minTime=0){const t=now();return phase==='LIVE'&&ack&&latest&&symbol===s&&interval===tf&&latest.providerEventTimeMs>=minTime&&t-latest.receivedAtMs<=FRESH&&t-latest.providerEventTimeMs<=FRESH&&latest.providerEventTimeMs<=t+2000?latest:null;}
 function connect(){
  const g=++generation,inst=symbol.slice(0,-4)+'-USDT-SWAP';
  latest=null;ack=false;openedAt=lastMessage=now();lastPing=0;status('CONNECTING');
  let socket;
  function failed(){
   if(g!==generation)return;
   generation++;clearInterval(watch);watch=null;const old=ws;ws=null;ack=false;latest=null;try{old?.close();}catch{}
   status('RECONNECTING');const delay=Math.min(30000,1000*2**Math.min(attempt++,5));
   retry=setTimeout(()=>{retry=null;connect();},delay);
  }
  try{socket=new Socket(URL);ws=socket;}catch{failed();return;}
  const current=()=>g===generation&&ws===socket;
  socket.onopen=()=>{if(!current())return;try{socket.send(JSON.stringify({op:'subscribe',args:[{channel:'tickers',instId:inst}]}));}catch{failed();}};
  socket.onerror=()=>{if(current())failed();};socket.onclose=()=>{if(current())failed();};
  socket.onmessage=e=>{
   if(!current())return;
   const received=now();
   if(e.data==='pong'){lastMessage=received;return;}
   let m;try{m=JSON.parse(e.data);}catch{return;}
   if(m.event==='error'){failed();return;}
   if(m.arg?.channel!=='tickers'||m.arg?.instId!==inst)return;
   if(m.event==='subscribe'){ack=true;lastMessage=received;status('WAIT_TICK');return;}
   if(!ack||!Array.isArray(m.data))return;
   for(const d of m.data){
    if(d?.instId!==inst||d.instType!=='SWAP'||typeof d.last!=='string'||!/^\d+(?:\.\d+)?$/.test(d.last)||typeof d.ts!=='string'||!/^\d+$/.test(d.ts))continue;
    const price=Number(d.last),ts=Number(d.ts);
    if(!Number.isFinite(price)||price<=0||!Number.isSafeInteger(ts)||ts<=0||ts>received+2000||received-ts>FRESH)continue;
    if(latest&&ts<=latest.providerEventTimeMs)continue;
    latest=Object.freeze({symbol,interval,lastPrice:price,providerEventTimeMs:ts,receivedAtMs:received,venue:'okx'});
    lastMessage=received;attempt=0;const changed=phase!=='LIVE';phase='LIVE';if(changed)onStatus?.();onTick?.(latest);
   }
  };
  watch=setInterval(()=>{
   if(!current())return;const t=now();
   if((!ack&&t-openedAt>10000)||t-lastMessage>25000){failed();return;}
   if(phase==='LIVE'&&!fresh(symbol,interval)){status('STALE');}
   if(socket.readyState===1&&t-lastMessage>15000&&t-lastPing>10000){try{socket.send('ping');lastPing=t;}catch{failed();}}
  },1000);
 }
 function start(s,tf){stop();if(!/^[A-Z0-9]+USDT$/.test(s)||!['60','240','D'].includes(tf))return;symbol=s;interval=tf;attempt=0;connect();}
 return Object.freeze({start,stop,fresh,status:()=>phase});
}
return Object.freeze({create,URL,FRESH});
});
