'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const A=require('../src/data/okx-rest-adapter.js'),P=require('../src/analysis/causal-evidence-pipeline.js');
const html=fs.readFileSync('CryptoAnalyst_StageA_S6_updated.html','utf8');
const a=html.indexOf('const B1DataContract ='),b=html.indexOf('// B1-E: MULTI-TIMEFRAME',a);
assert.ok(a>=0&&b>a);
const {contract,validator,policy}=vm.runInNewContext('const B1_FINALITY_SAFETY_LAG_MS=500;\n'+html.slice(a,b)+'\n;({contract:B1DataContract,validator:B1QualityValidator,policy:B1_QUALITY_POLICY})');
const step=3600000,base=500*step,now=base+1000,inst='BTC-USDT-SWAP';
const row=(ts,confirm='1')=>[String(ts),'10','11','9','10','100','2','20',confirm];
const rows=[row(base,'0'),...Array.from({length:400},(_,i)=>row(base-(i+1)*step))];
async function request(path){
 if(path.includes('/public/time'))return {code:'0',data:[{ts:String(now)}]};
 if(path.includes('/market/ticker'))return {code:'0',data:[{instId:inst,instType:'SWAP',last:'10.2',ts:String(now)}]};
 const u=new URL('https://www.okx.com'+path),after=u.searchParams.get('after'),n=Number(u.searchParams.get('limit'));
 return {code:'0',data:rows.filter(r=>!after||Number(r[0])<Number(after)).slice(0,n)};
}
(async()=>{
 const r=await A.fetchSnapshot('BTCUSDT','60',{request,now:()=>now});
 const dataset=contract.fromOkxSnapshot(r),s=contract.toSnapshot(dataset),q=validator.validate(s,policy,now).report;
 assert.equal(q.status,'VALID',JSON.stringify(q.reasons));
 assert.equal(s.candles_by_timeframe['1h'].length,400);
 assert.equal(s.candles_by_timeframe['1h'][0].closed_state,'CONFIRMED');
 assert.equal(s.provider_metadata.venue,'okx');assert.equal(s.provider_metadata.provider_symbol,inst);
 assert.equal(s.forming_candle_by_timeframe['1h'].closed_state,'OPEN');
 assert.equal(s.quote.provider_id,'okx-v5-rest');
 const input={snapshot:s,quality_report:q,timeframe:'1h',analysis_as_of_ms:s.analysis_as_of_ms,engine_results:{}};
 assert.equal(P.analyze(input).status,'VALID',JSON.stringify(P.analyze(input).admission));
 const c=s.candles_by_timeframe['1h'][0];
 c.source_reference.provider_confirmed=false;
 assert.equal(validator.validate(s,policy,now).report.status,'INVALID');
 assert.equal(P.analyze(input).status,'BLOCKED');
 c.source_reference.provider_confirmed=true;c.venue='bybit';
 assert.equal(validator.validate(s,policy,now).report.status,'INVALID');
 assert.equal(P.analyze(input).status,'BLOCKED');
 console.log('PASS actual B1 and causal pipeline admission for OKX; reject mixed venue and unconfirmed closed candle');
})().catch(e=>{console.error(e);process.exitCode=1;});
