// Research-only archive gate. No trading decision authority.
// Usage: node tools/mtf_5m_archive_gate.mjs --selftest
// Input: native OKX history-candles rows with explicit instrument and bar metadata.
// Window [from,to) in UTC ms, aligned to 15m. OHLC only; not volume validation.
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
export function audit5m15m(input) {
  const {five,fifteen,instId,from,to,cutoff,finalityLagMs=500}=input;
  const fail=(reason,details={})=>({status:'BLOCKED',reason,instId,...details,decision_authority:'NONE'});
  if(typeof instId!=='string'||!instId.endsWith('-USDT-SWAP')||![from,to,cutoff,finalityLagMs].every(Number.isSafeInteger)||from<0||to<=from||from%900000||to%900000||finalityLagMs<0||to+finalityLagMs>cutoff)return fail('INVALID_WINDOW');
  const expected=(to-from)/900000;
  function index(source,step,bar){
    if(source?.venue!=='okx'||source.instId!==instId||source.bar!==bar||!Array.isArray(source.rows))return {error:'SOURCE_IDENTITY'};
    const map=new Map();
    for(const row of source.rows){
      if(!Array.isArray(row)||row.length<9||!(/^\d+$/.test(String(row[0]))))return {error:'MALFORMED_ROW'};
      const ts=Number(row[0]);
      if(!Number.isSafeInteger(ts)||ts<0||ts%step)return {error:'TIME_GRID',ts};
      if(ts<from||ts>=to)continue;
      if(map.has(ts))return {error:'DUPLICATE',ts};
      if(String(row[8])!=='1'||ts+step+finalityLagMs>cutoff)return {error:'UNCONFIRMED',ts};
      if(row.slice(1,5).some(x=>x===null||x===undefined||String(x).trim()===''))return {error:'BAD_OHLC',ts};
      const [o,h,l,c]=row.slice(1,5).map(Number);
      if(![o,h,l,c].every(x=>Number.isFinite(x)&&x>0)||h<Math.max(o,c,l)||l>Math.min(o,c,h))return {error:'BAD_OHLC',ts};
      map.set(ts,[o,h,l,c]);
    }
    for(let ts=from;ts<to;ts+=step)if(!map.has(ts))return {error:'GAP',ts};
    return {map};
  }
  const a=index(five,300000,'5m'),b=index(fifteen,900000,'15m');
  if(a.error)return fail(a.error,{bar:'5m',ts:a.ts});
  if(b.error)return fail(b.error,{bar:'15m',ts:b.ts});
  let mismatches=0;const examples=[];
  for(let ts=from;ts<to;ts+=900000){
    const x=a.map.get(ts),y=a.map.get(ts+300000),z=a.map.get(ts+600000),native=b.map.get(ts);
    const derived=[x[0],Math.max(x[1],y[1],z[1]),Math.min(x[2],y[2],z[2]),z[3]];
    // Native price strings become numbers; tiny numerical roundoff only.
    if(derived.some((v,i)=>Math.abs(v-native[i])>1e-12*Math.max(Math.abs(v),Math.abs(native[i])))){
      mismatches++;if(examples.length<10)examples.push({ts,derived,native});
    }
  }
  if(mismatches)return fail('OHLC_MISMATCH',{expected,checked:expected,mismatches,examples});
  return {status:'VALID',instId,from,to,cutoff,checked5m:a.map.size,checked15m:b.map.size,mismatches:0,decision_authority:'NONE'};
}
export function selftest(){
  const from=Date.UTC(2025,0,1),to=from+1800000;
  let passed=0;
  for(const instId of ['BTC-USDT-SWAP','ETH-USDT-SWAP']){
    const row=(t,o,h,l,c)=>[String(t),String(o),String(h),String(l),String(c),'1','1','1','1'];
    const rows=[row(from,100,103,99,102),row(from+300000,102,105,101,104),row(from+600000,104,106,100,101),row(from+900000,101,102,97,98),row(from+1200000,98,101,95,96),row(from+1500000,96,100,94,99)];
    const base={instId,from,to,cutoff:to+500,five:{venue:'okx',instId,bar:'5m',rows:rows.slice().reverse()},fifteen:{venue:'okx',instId,bar:'15m',rows:[row(from,100,106,99,101),row(from+900000,101,102,94,99)]}};
    const check=(name,expected,mutate)=>{const copy=JSON.parse(JSON.stringify(base));mutate(copy);const r=audit5m15m(copy);if((r.reason??r.status)!==expected)throw Error(name+': '+JSON.stringify(r));passed++;};
    check('valid descending rows','VALID',()=>{});
    check('missing child','GAP',x=>x.five.rows.pop());
    check('missing parent','GAP',x=>x.fifteen.rows.pop());
    check('duplicate','DUPLICATE',x=>x.five.rows.push(x.five.rows[0]));
    check('forming child','UNCONFIRMED',x=>x.five.rows[0][8]='0');
    check('future cutoff','INVALID_WINDOW',x=>x.cutoff=to+499);
    check('wrong symbol','SOURCE_IDENTITY',x=>x.five.instId='SOL-USDT-SWAP');
    check('wrong interval','SOURCE_IDENTITY',x=>x.five.bar='15m');
    check('misaligned timestamp','TIME_GRID',x=>x.five.rows[0][0]=String(Number(x.five.rows[0][0])+1));
    check('invalid OHLC','BAD_OHLC',x=>x.five.rows[0][2]='1');
    check('OHLC mismatch','OHLC_MISMATCH',x=>x.fifteen.rows[0][2]='107');
    check('forming parent','UNCONFIRMED',x=>x.fifteen.rows[0][8]='0');
  }
  return {passed,total:24};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=process.argv[2]==='--selftest'?selftest():audit5m15m(JSON.parse(readFileSync(process.argv[2],'utf8')));
 console.log(JSON.stringify(result,null,2));
 if(result.status==='BLOCKED')process.exitCode=1;
}
