'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const later=process.env.STAGE_F_PERIOD==='2026-jan-oct';
const START=later?Date.UTC(2026,0,1):Date.UTC(2025,0,1),END=later?Date.UTC(2026,10,1):Date.UTC(2026,0,1),DAY=86400000;
function mean(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:null}
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function quantile(a,p){const i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.min(j+1,a.length-1)]-a[j])*(i-j)}
function calendarBlocks(trades,days){
 const n=Math.ceil((END-START)/(days*DAY)),blocks=Array.from({length:n},()=>({n:0,sum:0}));
 for(const t of trades){assert.ok(Number.isSafeInteger(t.t)&&t.t>=START&&t.t<END);const b=blocks[Math.floor((t.t-START)/(days*DAY))];b.n++;b.sum+=t.netR[1]}
 return blocks;
}
function bootstrap(trades,days,iterations=10000){
 const blocks=calendarBlocks(trades,days),random=rng(20261202+days),draws=[];
 for(let i=0;i<iterations;i++){let sum=0,n=0;for(let j=0;j<blocks.length;j++){const b=blocks[Math.floor(random()*blocks.length)];sum+=b.sum;n+=b.n}if(n)draws.push(sum/n)}
 draws.sort((a,b)=>a-b);
 return {days,blocks:blocks.length,nonempty:blocks.filter(b=>b.n).length,draws:draws.length,p025:draws.length?quantile(draws,.025):null,p975:draws.length?quantile(draws,.975):null,fraction_positive:draws.length?draws.filter(x=>x>0).length/draws.length:null};
}
function summarize(trades){
 const valid=trades.filter(t=>['TP','SL','TIMEOUT'].includes(t.status));
 assert.ok(valid.every(t=>Number.isFinite(t.grossR)&&Array.isArray(t.netR)&&t.netR.length===3&&t.netR.every(Number.isFinite)));
 const gross=mean(valid.map(t=>t.grossR)),net=mean(valid.map(t=>t.netR[1])),cost=gross-net;
 const byCoin=new Map();
 for(const t of valid){if(!byCoin.has(t.symbol))byCoin.set(t.symbol,[]);byCoin.get(t.symbol).push(t.netR[1])}
 const coinMeans=[...byCoin.values()].map(mean);
 return {n:valid.length,grossR:gross,netR16:net,meanCostR16:cost,break_even_cost_bps:cost>0&&gross>=0?16*gross/cost:null,equal_coin_meanR:mean(coinMeans),joint_calendar_block_bootstrap:[14,28,56].map(d=>bootstrap(valid,d)),leave_one_coin_out:[...byCoin.keys()].sort().map(symbol=>({removed:symbol,netR16:mean(valid.filter(t=>t.symbol!==symbol).map(t=>t.netR[1]))}))};
}
function main(){
 const dir=process.argv[2]||'stage_f_original_reports',series=[];
 for(let i=0;i<5;i++){const r=JSON.parse(fs.readFileSync(path.join(dir,'stage-f-event-report-'+i,'event-report.json'),'utf8'));assert.equal(r.shard,i);assert.equal(r.protocol,'F-event-pilot-v1');assert.deepEqual(r.cost_bps,[0,16,32]);series.push(...r.series);}
 assert.equal(series.length,25);assert.equal(new Set(series.map(x=>x.symbol)).size,25);
 const trades=series.flatMap(s=>s.trades.map(t=>({...t,symbol:s.symbol})));
 assert.equal(trades.length,647);
 const zones=trades.filter(t=>t.kind==='ZONE_REACTION'),bos=trades.filter(t=>t.kind==='BOS_RETEST');
 assert.equal(zones.length,467);assert.equal(bos.length,180);
 const out={scope:'exploratory uncertainty audit on original frozen 2025 outcomes; no confidence guarantee, no independent holdout, no funding',source_run:46889320490,zone:summarize(zones),bos:summarize(bos)};
 fs.writeFileSync('stage-f-uncertainty.json',JSON.stringify(out,null,2)+'\n');
 console.log(JSON.stringify(out));
}
function selftest(){
 const a=[{t:START,netR:[1,.8,.6],grossR:1,status:'TP',symbol:'A'},{t:START+1,netR:[-1,-1.2,-1.4],grossR:-1,status:'SL',symbol:'B'}];
 const b=calendarBlocks(a,14);assert.equal(b[0].n,2);assert.ok(Math.abs(b[0].sum+.4)<1e-12);assert.equal(b[1].n,0);
 const s=summarize(a);assert.ok(Math.abs(s.netR16+.2)<1e-12);assert.equal(s.break_even_cost_bps,0);assert.equal(s.joint_calendar_block_bootstrap[0].p025,s.joint_calendar_block_bootstrap[0].p975);
 assert.deepEqual(bootstrap(a,28,100),bootstrap(a,28,100));console.log('PASS joint calendar block, synchronized instruments, arithmetic and reproducibility');
}
if(require.main===module){if(process.argv[2]==='selftest')selftest();else main()}
module.exports={summarize,bootstrap};
