const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const symbol=process.argv[2], root=process.argv[3], output=process.argv[4];
const M=60000,F=300000,H=3600000;
const [start,end,followEnd]=process.argv.slice(5,8).map(x=>Date.parse(x+'T00:00:00Z'));
assert([start,end,followEnd].every(Number.isFinite)&&start<end&&followEnd>=end+14*24*H,'PERIOD');
const html=fs.readFileSync('CryptoAnalyst_B7_B8_Unified.html','utf8');
assert(html.includes('b7-b8-tpsl-v2-2026-12-06'));
const crypto=require('node:crypto'), bytes=fs.readFileSync('CryptoAnalyst_B7_B8_Unified.html');
const blob=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
assert.equal(blob,'79eee498b2d1b0ba2033fbcc815fe026a1800c2b','FROZEN_BUILD');
const script=html.match(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/i)[1];
const anchor='globalThis.__CAIntegratedR1 = Object.freeze({ mount });';
assert.equal(script.split(anchor).length,2);
const sandbox={console,Date,Map,Set,URL,URLSearchParams,TextEncoder,TextDecoder,AbortController,Blob,setTimeout,clearTimeout,setInterval,clearInterval};
vm.createContext(sandbox);vm.runInContext(script.replace(anchor,'globalThis.__CAIntegratedR1 = Object.freeze({ caScenarioLevels, referenceAtOpen, createUpper, createLower, createIndependentLocal });'),sandbox);
const E=sandbox.__CAIntegratedR1;
for(const side of ['LONG','SHORT']){const d=side==='LONG'?1:-1;const l=E.caScenarioLevels('BTCUSDT',side,45000);assert.equal(l.target,45000+d*2000);assert.equal(l.stop,45000-d*1000);}
const step={D:86400000,'240':14400000,'60':H,'15':900000,'5':F,'1':M};
const rows={};
for(const [k,ms] of Object.entries(step)){
 const a=fs.readFileSync(root+'/'+symbol+'_'+k+'.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>{const [ts,open,high,low,close,volume,turnover]=l.split(',').map(Number);return {ts,open,high,low,close,volume,turnover,confirmed:true,closeTs:ts+ms,end:ts+ms};});
 assert(a.every((b,i)=>[b.ts,b.open,b.high,b.low,b.close,b.volume,b.turnover].every(Number.isFinite)&&b.low>0&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)&&(!i||b.ts-a[i-1].ts===ms)));
 assert(a.length>0&&a[0].ts<=Math.floor(start/ms)*ms-265*ms&&a.at(-1).closeTs===(k==='1'?followEnd:Math.floor(end/ms)*ms),'COVERAGE_'+k);
 rows[k]=a;
}
const minute=rows['1'];assert.equal(minute.at(-1).closeTs,followEnd);const index=new Map(minute.map((x,i)=>[x.ts,i]));
const cand=[], stats={B7:{errors:0,valid:0,invalid:0},B8:{errors:0,valid:0,invalid:0}}, examples={B7:[],B8:[]};
let upper=E.createUpper(symbol), lower=E.createLower(symbol), local=E.createIndependentLocal(symbol), ctx=null,lastHour=null;
function err(core,e,t){stats[core].errors++;if(examples[core].length<10)examples[core].push({at:t,error:String(e?.message||e)});}
for(let t=start;t<end;t+=F){
 const at=t+1000, hour=Math.floor(t/H)*H;
 if(lastHour!==hour){try{ctx=upper.observe(rows,hour+1000);}catch(e){err('B7',e,t);ctx=null;upper=E.createUpper(symbol);lower=E.createLower(symbol);}lastHour=hour;}
 if(ctx){try{const z=lower.observe(rows,ctx,at);stats.B7.valid++;for(const c of z.candidates) cand.push({core:'B7',candidate:c});}catch(e){err('B7',e,t);lower=E.createLower(symbol);}}
 try{const z=local.observe(rows,at);if(z.status==='VALID'){stats.B8.valid++;for(const c of z.candidates)cand.push({core:'B8',candidate:c});}else{stats.B8.invalid++;if(examples.B8.length<10)examples.B8.push({at:t,error:z.reason});}}catch(e){err('B8',e,t);local=E.createIndependentLocal(symbol);}
}
const cases=[];
for(const {core,candidate:c} of cand){
 const fill=Math.ceil(c.at/F)*F, i=index.get(fill);assert(i!==undefined,'ENTRY_COVERAGE');
 const r=E.referenceAtOpen(c,minute[i],symbol);
 if(r?.status!=='REFERENCE_ONLY'){stats[core].invalid++;continue;}
 let first='OPEN',firstAt=null,tpAt=null,slAt=null,mae=0,mfe=0,maeBeforeTP=0,mfeBeforeTP=0;
 const d=c.side==='LONG'?1:-1;
 for(let j=i;j<minute.length;j++){
  const b=minute[j], tp=d===1?b.high>=r.target:b.low<=r.target, sl=d===1?b.low<=r.stop:b.high>=r.stop;
  if(tpAt===null){maeBeforeTP=Math.max(maeBeforeTP,d===1?r.entry-b.low:b.high-r.entry);mfeBeforeTP=Math.max(mfeBeforeTP,d===1?b.high-r.entry:r.entry-b.low);}
  if(tp&&tpAt===null)tpAt=b.closeTs;
  if(sl&&slAt===null)slAt=b.closeTs;
  if(first==='OPEN'){mfe=Math.max(mfe,d===1?b.high-r.entry:r.entry-b.low);mae=Math.max(mae,d===1?r.entry-b.low:b.high-r.entry);if(tp||sl){first=tp&&sl?'AMBIGUOUS':tp?'TP':'SL';firstAt=b.closeTs;}}
  if(tpAt!==null&&slAt!==null)break;
 }
 const fees=first==='TP'||first==='SL'?(r.entry+(first==='TP'?r.target:r.stop))*0.00075:0;
 const netR=first==='TP'||first==='SL'?((first==='TP'?2:-1)-fees/r.risk):null;
 cases.push({symbol,core,side:c.side,route:c.route,at:c.at,fill,entry:r.entry,stop:r.stop,target:r.target,policy:r.policy,first,firstAt,tpAt,slAt,mae,mfe,maeBeforeTP,mfeBeforeTP,netR,censoredAt:followEnd});
}
const aggregate=a=>{const x={n:a.length,TP:0,SL:0,OPEN:0,AMBIGUOUS:0,targetEver:0,afterSL:0,after72h:0,netR:0};for(const r of a){x[r.first]++;x.targetEver+=r.tpAt!==null;x.afterSL+=r.first==='SL'&&r.tpAt!==null&&r.tpAt>r.slAt;x.after72h+=r.firstAt!==null&&r.firstAt-r.fill>72*H;x.netR+=r.netR??0;}return x;};
const median=a=>{const z=a.slice().sort((x,y)=>x-y);return z.length?(z[Math.floor((z.length-1)/2)]+z[Math.floor(z.length/2)])/2:null;};
const diagnostics=a=>({n:a.length,medianTPHours:median(a.filter(x=>x.tpAt!==null).map(x=>(x.tpAt-x.fill)/H)),medianExitHours:median(a.filter(x=>x.firstAt!==null).map(x=>(x.firstAt-x.fill)/H)),maxAdversePctBeforeTP:Math.max(0,...a.map(x=>100*x.maeBeforeTP/x.entry)),horizons:Object.fromEntries([6,12,24,48,72,168,336].map(h=>[h,{target:a.filter(x=>x.tpAt!==null&&x.tpAt-x.fill<=h*H).length,tpFirst:a.filter(x=>x.first==='TP'&&x.firstAt-x.fill<=h*H).length,slFirst:a.filter(x=>x.first==='SL'&&x.firstAt-x.fill<=h*H).length,eligible:a.filter(x=>x.censoredAt-x.fill>=h*H).length}]))});
const firstDaily=rows.D.find(x=>x.ts>=start),lastDaily=rows.D.at(-1);
const summary={symbol,buildBlob:blob,marketReturnPct:100*(lastDaily.close/firstDaily.open-1),diagnostics:Object.fromEntries(['B7','B8'].map(k=>[k,diagnostics(cases.filter(r=>r.core===k))])),period:{start,end,followEnd},stats,examples,byCore:Object.fromEntries(['B7','B8'].map(k=>[k,{all:aggregate(cases.filter(r=>r.core===k)),bySide:Object.fromEntries(['LONG','SHORT'].map(s=>[s,aggregate(cases.filter(r=>r.core===k&&r.side===s))]))}]))};
fs.mkdirSync(output,{recursive:true});fs.writeFileSync(output+'/'+symbol+'-cases.json',JSON.stringify(cases));fs.writeFileSync(output+'/'+symbol+'-summary.json',JSON.stringify(summary,null,2));
console.log('INDEPENDENT_V2_SUMMARY '+JSON.stringify(summary));
assert(Object.values(stats).every(x=>x.errors===0&&x.valid===(end-start)/F),'ENGINE_COVERAGE');
