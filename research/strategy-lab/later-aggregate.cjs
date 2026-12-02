'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {stats}=require('../../tools/stage_f_events.cjs'),{summarize}=require('../../tools/research/stage-f-uncertainty.cjs');
const series=[];for(let i=0;i<5;i++){const r=JSON.parse(fs.readFileSync(path.join('later_shards','strategy-lab-later-'+i,'later-report.json'),'utf8'));assert.equal(r.shard,i);assert.equal(r.protocol,'strategy-lab-later-v1');assert.deepEqual(r.period,[Date.UTC(2026,0,1),Date.UTC(2026,10,1)]);series.push(...r.series)}
assert.equal(series.length,25);assert.equal(new Set(series.map(s=>s.symbol)).size,25);
function group(a,fn){const m=new Map();for(const t of a){const k=fn(t);if(!m.has(k))m.set(k,[]);m.get(k).push(t)}return Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,measure(v)]))}
function measure(a){const v=a.filter(t=>['TP','SL','TIMEOUT'].includes(t.status));return {...stats(a),stressR:Object.fromEntries(['fee48','fee32Funding1','fee48Funding3'].map(k=>[k,v.length?v.reduce((s,t)=>s+t.stressR[k],0)/v.length:null]))}}
const result={scope:'2026 Jan-Oct later-period replication; prior exposure not fully audited; no actual funding; no portfolio PnL',coverage:series.map(s=>({symbol:s.symbol,snapshots:s.snapshots,zoneBlocked:s.zoneBlocked})),strategies:{}};
for(const id of ['S03','S08_SUBSET','S08_STANDALONE']){
 const all=series.flatMap(s=>s.strategies.find(x=>x.id===id).trades.map(t=>({...t,symbol:s.symbol})));
 const coins=group(all,t=>t.symbol),rank=Object.keys(coins).filter(k=>coins[k].n).sort((a,b)=>coins[b].netR[1]-coins[a].netR[1]||a.localeCompare(b));
 result.strategies[id]={overall:measure(all),coins,quarters:group(all,t=>'Q'+(Math.floor(new Date(t.t).getUTCMonth()/3)+1)),majorsAlt:group(all,t=>['BTCUSDT','ETHUSDT'].includes(t.symbol)?'BTC_ETH':'ALT'),withoutTop3:measure(all.filter(t=>!rank.slice(0,3).includes(t.symbol))),uncertainty:all.length?summarize(all):null};
 console.log(JSON.stringify({id,overall:result.strategies[id].overall,quarters:result.strategies[id].quarters,majorsAlt:result.strategies[id].majorsAlt,withoutTop3:result.strategies[id].withoutTop3,uncertainty:result.strategies[id].uncertainty?.joint_calendar_block_bootstrap}));
}
fs.writeFileSync('strategy-lab-later-summary.json',JSON.stringify(result,null,2)+'\n');
