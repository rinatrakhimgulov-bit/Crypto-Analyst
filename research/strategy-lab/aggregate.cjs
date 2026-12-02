'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{stats}=require('../../tools/stage_f_events.cjs');
const {summarize}=require('../../tools/research/stage-f-uncertainty.cjs');
const catalog=require('./catalog.json').filter(x=>x.status==='IMPLEMENTED_UNVALIDATED');
function group(a,fn){const m=new Map();for(const t of a){const k=fn(t);if(!m.has(k))m.set(k,[]);m.get(k).push(t)}return Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stats(v)]))}
for(const s of catalog){const series=[];for(let i=0;i<5;i++){const r=JSON.parse(fs.readFileSync(path.join('lab_shards','strategy-lab-shard-'+i,s.folder,'report.json'),'utf8'));assert.equal(r.id,s.id);assert.equal(r.shard,i);series.push(...r.series)}
 assert.equal(series.length,25);assert.equal(new Set(series.map(x=>x.symbol)).size,25);const all=series.flatMap(x=>x.trades.map(t=>({...t,symbol:x.symbol}))),coins=Object.fromEntries(series.map(x=>[x.symbol,x.summary])),rank=Object.keys(coins).filter(k=>coins[k].n).sort((a,b)=>coins[b].netR[1]-coins[a].netR[1]||a.localeCompare(b));
 const result={id:s.id,protocol:'strategy-lab-baseline-v1',scope:'2025 exploratory, common barriers, no funding, no portfolio PnL',overall:stats(all),coins,quarters:group(all,t=>'Q'+(Math.floor(new Date(t.t).getUTCMonth()/3)+1)),withoutTop3:stats(all.filter(t=>!rank.slice(0,3).includes(t.symbol))),uncertainty:all.length?summarize(all):null};
 const dir=path.join('lab_results',s.folder);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({id:s.id,overall:result.overall,withoutTop3:result.withoutTop3,quarters:result.quarters}));
}
