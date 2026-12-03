import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createSequentialCore} from './b7-sequential-core.mjs';
const M=300000,Q=900000,FEE=.0005,SLIP=.0005,FUND=.0005,START=Date.UTC(2024,9,1),END=Date.UTC(2025,9,1);
const [archive,artifacts,symbol]=process.argv.slice(2);assert.ok(archive&&artifacts&&['BTCUSDT','ETHUSDT'].includes(symbol));
const data=fs.readFileSync(path.join(archive,symbol+'_5.csv'),'utf8').trim().split(/\r?\n/);assert.equal(data.shift(),'ts,open,high,low,close');
const bars=data.map(l=>{const [ts,open,high,low,close]=l.split(',').map(Number);assert.ok(Number.isSafeInteger(ts)&&ts%M===0&&[open,high,low,close].every(v=>Number.isFinite(v)&&v>0)&&low<=Math.min(open,close)&&high>=Math.max(open,close));return {ts,open,high,low,close};});
const index=new Map(bars.map((b,i)=>[b.ts,i]));assert.equal(index.size,bars.length);assert.ok(bars.every((b,i)=>i===0||b.ts>bars[i-1].ts));
const root=path.join(artifacts,'b7-r2-daily-trend-'+symbol);
const decisions=fs.readFileSync(path.join(root,'f-b7-r2-daily-decisions.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
assert.equal(decisions.length,35040);assert.ok(decisions.every((x,i)=>x.symbol===symbol&&x.at===START+i*Q+1000));
const parents=new Map(decisions.map(x=>[x.bar.open_time_ms,x.bar]));
const full15=fs.readFileSync(path.join(archive,symbol+'_15.csv'),'utf8').trim().split(/\r?\n/).slice(1);
for(const line of full15){const [t,open,high,low,close]=line.split(',').map(Number);if(!parents.has(t))parents.set(t,{open,high,low,close});}
const same=(a,b)=>Math.abs(a-b)<1e-8;
const coverage={matched:0,missing:0,mismatch:0},parentOk=new Map();
function group(t){if(parentOk.has(t))return parentOk.get(t);const p=parents.get(t),w=[0,1,2].map(i=>bars[index.get(t+i*M)]);let result='MATCHED';if(!p||w.some(x=>!x))result='MISSING';else if(![same(p.open,w[0].open),same(p.close,w[2].close),same(p.high,Math.max(...w.map(x=>x.high))),same(p.low,Math.min(...w.map(x=>x.low)))].every(Boolean))result='MISMATCH';parentOk.set(t,result);return result;}
for(let t=START;t<END;t+=Q){const s=group(t);coverage[s.toLowerCase()]++;}
const core=createSequentialCore(),entries=[];let priorMatched=false;const contexts=new Map(decisions.map(x=>[x.bar.close_time_ms,x]));
// Historical integrity preflight checks OHLC source agreement. Trading signals themselves see only closed bars.
// At each boundary the new bar's open is BEFORE the previous closed bar becomes available (+1000 ms).
// This prevents a just-closed candle from retrospectively cancelling an entry at its closing timestamp.
for(let t=START;t<END;t+=M){
 const b=bars[index.get(t)],g=group(Math.floor(t/Q)*Q),matched=g==='MATCHED'&&Boolean(b);
 if(matched&&priorMatched){const trade=core.open(symbol,{ts:t,open:b.open});if(trade)entries.push(trade);}
 const previous=bars[index.get(t-M)],at=t+1000;
 if(priorMatched&&previous){
  if(t%Q===0&&contexts.has(t))core.observe15(contexts.get(t));
  core.close5(symbol,previous,at);
 }else if(matched){const p=contexts.get(t);if(p&&group(t-Q)==='MATCHED')core.observe15(p);}
 if(!matched&&priorMatched)core.block(symbol,at,'ARCHIVE_'+g);
 priorMatched=matched;
}
// Both research arms evaluated with native 5M and identical 2R/SL-only exit policy.
function outcome(o){
 const d=o.side==='LONG'?1:-1,entry=o.entry,stop=o.stop,target=o.target,begin=index.get(o.entryAt);
 if(begin===undefined||!same(bars[begin].open,entry))return {...o,kind:'UNSCORED_ENTRY'};
 const risk=d*(entry-stop),ent=entry*(1+d*SLIP),st=stop*(1-d*SLIP),tg=target*(1-d*SLIP),fund=Math.max(ent,st,tg)*FUND,riskNet=d*(ent-st)+(ent+st)*FEE+fund;
 assert.ok(risk>0&&Math.abs(d*(target-entry)/risk-2)<1e-7);
 for(let i=begin;i<bars.length;i++){
  const b=bars[i];if(b.ts!==o.entryAt+(i-begin)*M||group(Math.floor(b.ts/Q)*Q)!=='MATCHED')return {...o,kind:'UNSCORED_ARCHIVE_GAP',observedUntil:b.ts};
  const hitS=d===1?b.low<=stop:b.high>=stop,hitT=d===1?b.high>=target:b.low<=target;let kind=null,raw=null,ambiguous=false;
  if(d*(b.open-stop)<=0){kind='STOP_GAP';raw=b.open;}else if(d*(b.open-target)>=0){kind='TARGET';raw=target;}else if(hitS){kind='STOP';raw=stop;ambiguous=hitT;}else if(hitT){kind='TARGET';raw=target;}
  if(kind){const ex=raw*(1-d*SLIP);return {...o,kind,exitAt:b.ts+M,exitBar:b,ambiguous,grossR:d*(raw-entry)/risk,netR_fixed_reserve:(d*(ex-ent)-(ent+ex)*FEE-fund)/riskNet};}
 }
 return {...o,kind:'OPEN_AT_ARCHIVE_END',observedUntil:bars.at(-1).ts+M};
}
const cases=fs.readFileSync(path.join(root,'f-b7-r2-cases.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
const first=cases.filter(x=>x.kind==='FIRST_SELECTION');assert.equal(first.length,symbol==='BTCUSDT'?41:57);
const baseline=first.filter(c=>c.hypothesis.family==='PULLBACK'&&c.outcome.status==='EVALUATED').map(c=>{const o=c.outcome,h=c.hypothesis;return outcome({id:h.id,symbol,side:h.side,family:h.family,signalAt:h.reported_at,entryAt:o.entryAt,entry:o.entry,stop:o.stop,target:o.target});});
const r4=entries.map(outcome);
function summary(arr){const closed=arr.filter(x=>['STOP','STOP_GAP','TARGET'].includes(x.kind)),n=closed.length,win=closed.filter(x=>x.kind==='TARGET').length;return {entries:arr.length,closed:n,wins:win,winRate:n?win/n:null,exits:arr.reduce((a,x)=>(a[x.kind]=(a[x.kind]??0)+1,a),{}),grossR:closed.reduce((a,x)=>a+x.grossR,0),netR_fixed_reserve:closed.reduce((a,x)=>a+x.netR_fixed_reserve,0),meanNetR:n?closed.reduce((a,x)=>a+x.netR_fixed_reserve,0)/n:null};}
const bySide=arr=>Object.fromEntries(['LONG','SHORT'].map(s=>[s,summary(arr.filter(x=>x.side===s))]));
const result={symbol,protocol:'B7_R4_SEQUENTIAL_PULLBACK_V1',coverage,first5m:bars[0].ts,last5m:bars.at(-1).ts,decisions:decisions.length,funnel:core.stats(symbol),baseline:summary(baseline),r4:summary(r4),baselineBySide:bySide(baseline),r4BySide:bySide(r4),limitations:['R2 frozen parent decision log; original 4H-aligned pullback family only','5M previous candle extreme break is a research timing rule, not B2C 5M','same gross 2R, unchanged structural invalidation, no exit timeout','fixed funding reserve not actual funding','source match checked retrospectively as data integrity only; missing/mismatched groups blocked','event study, not portfolio return; overlapping trades possible'],baselineTrades:baseline,r4Trades:r4};
fs.writeFileSync('b7-r4-'+symbol+'.json',JSON.stringify(result));console.log('B7_R4 '+JSON.stringify({...result,baselineTrades:undefined,r4Trades:undefined,funnel:{...result.funnel,active:undefined}}));
