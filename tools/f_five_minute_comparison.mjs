// Research only. No production decision authority; no synthetic 5m bars.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const STEP=300000, FEE=.0005, SLIP=.0005, FUND=.0005;
export function loadFiveMinute(file){
 const lines=fs.readFileSync(file,'utf8').trim().split(/\r?\n/);assert.equal(lines.shift(),'ts,open,high,low,close');
 const rows=new Map();
 for(const l of lines){const [ts,open,high,low,close]=l.split(',').map(Number);assert.ok(Number.isSafeInteger(ts)&&ts%STEP===0&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,low,close)&&low<=Math.min(open,high,close)&&!rows.has(ts));rows.set(ts,{ts,closeTs:ts+STEP,open,high,low,close});}
 assert.ok(rows.size);return rows;
}
function equalPrice(a,b){return Math.abs(a-b)<=1e-8;}
function closeTrade(w,side,stop,target){
 const d=side==='LONG'?1:-1,entry=w[0].open;
 if(d*(entry-stop)<=0||d*(target-entry)<=0)return {status:'WAIT_BARRIER'};
 const open=entry*(1+d*SLIP),st=stop*(1-d*SLIP),tg=target*(1-d*SLIP),fund=Math.max(open,st,tg)*FUND,risk=d*(open-st)+(open+st)*FEE+fund;
 let exit=w.at(-1).close,kind='TIMEOUT',ambiguous=false;
 for(const b of w){const hit=d===1?b.low<=stop:b.high>=stop,win=d===1?b.high>=target:b.low<=target;
 if(d*(b.open-stop)<=0){exit=b.open;kind='STOP_GAP';break;}
 if(d*(b.open-target)>=0){exit=target;kind='TARGET';break;}
 if(hit){exit=stop;kind='STOP';ambiguous=win;break;}
 if(win){exit=target;kind='TARGET';break;}}
 const exec=exit*(1-d*SLIP);return {status:'EVALUATED',kind,ambiguous,netR:(d*(exec-open)-(open+exec)*FEE-fund)/risk,entry,entryAt:w[0].ts};
}
export function compareFiveMinute(rows,parent,side,o){
 const first=o.entryAt,end=first+144*STEP,w=Array.from({length:144},(_,i)=>rows.get(first+i*STEP));
 if(w.some(b=>!b))return {status:'MISSING_5M'};
 // Compare all 48 corresponding parent OHLC values, not just close.
 let a=0,b=parent.length;while(a<b){const m=(a+b)>>1;if(parent[m].ts<first)a=m+1;else b=m;}
 for(let i=0;i<48;i++){const p=parent[a+i],q=w.slice(i*3,i*3+3);if(!p||p.ts!==first+i*3*STEP||!equalPrice(p.open,q[0].open)||!equalPrice(p.high,Math.max(...q.map(x=>x.high)))||!equalPrice(p.low,Math.min(...q.map(x=>x.low)))||!equalPrice(p.close,q[2].close))return {status:'PARENT_OHLC_MISMATCH'};}
 assert.equal(w.at(-1).closeTs,end);assert.ok(equalPrice(w[0].open,o.entry));
 const baseline=closeTrade(w,side,o.stop,o.target),d=side==='LONG'?1:-1;
 // Fixed experiment: observe up to 12 complete 5m candles from baseline entry.
 // Require a close beyond preceding candle's extreme, in original direction.
 // If original barrier already touched, no entry. Do not select best delay.
 // Wait one full candle after confirmation to avoid assuming zero-latency fill.
 let delayed={status:'WAIT_NO_CONFIRMATION'};
 for(let i=0;i<12;i++){
  const bar=w[i],touch=b=>d===1?b.low<=o.stop||b.high>=o.target:b.high>=o.stop||b.low<=o.target;
  if(touch(bar)){delayed={status:'WAIT_BARRIER_TOUCHED'};break;}
  if(i<1||!(d===1?bar.close>w[i-1].high:bar.close<w[i-1].low))continue;
  if(touch(w[i+1])){delayed={status:'WAIT_BARRIER_DURING_DELAY'};break;}
  delayed=closeTrade(w.slice(i+2),side,o.stop,o.target);break;
 }
 return {status:'MATCHED',baseline,delayed};
}
export function recordFiveMinute(a,r,o){
 a.events=(a.events??0)+1;a.statuses??={};a.statuses[r.status]=(a.statuses[r.status]??0)+1;if(r.status!=='MATCHED')return;
 a.matched=(a.matched??0)+1;
 for(const [k,v] of Object.entries({original:o,sameEntry5m:r.baseline,wait5m:r.delayed})){
  const t=(a.variants??={})[k]??={n:0,entered:0,positive:0,sumR:0,statuses:{},exits:{}};
  t.n++;t.statuses[v.status]=(t.statuses[v.status]??0)+1;
  if(v.status==='EVALUATED'){t.entered++;t.positive+=Number(v.netR>0);t.sumR+=v.netR;t.exits[v.kind]=(t.exits[v.kind]??0)+1;}
  t.meanPerCandidate=t.sumR/t.n;t.meanPerEntry=t.entered?t.sumR/t.entered:null;
 }
}
export function fiveMinuteFixtures(){
 const first=3000000,w=Array.from({length:144},(_,i)=>({ts:first+i*STEP,closeTs:first+(i+1)*STEP,open:100,high:101,low:99,close:100}));
 w[1]={...w[1],high:103,close:102};w[10]={...w[10],high:121,close:120};
 const p=Array.from({length:48},(_,i)=>{const a=w.slice(i*3,i*3+3);return {ts:a[0].ts,open:a[0].open,high:Math.max(...a.map(b=>b.high)),low:Math.min(...a.map(b=>b.low)),close:a[2].close};});
 const m=new Map(w.map(b=>[b.ts,b])),o={entryAt:first,entry:100,stop:90,target:120};
 const r=compareFiveMinute(m,p,'LONG',o);assert.equal(r.status,'MATCHED');assert.equal(r.baseline.kind,'TARGET');assert.equal(r.delayed.kind,'TARGET');assert.equal(r.delayed.entryAt,first+3*STEP);
 assert.equal(compareFiveMinute(m,[{...p[0],high:999},...p.slice(1)],'LONG',o).status,'PARENT_OHLC_MISMATCH');
 const broken=new Map(m);broken.delete(first);assert.equal(compareFiveMinute(broken,p,'LONG',o).status,'MISSING_5M');
 console.log('PASS 5m paired causal timing, fixed barriers, missing and mismatched archive rejection');
}
