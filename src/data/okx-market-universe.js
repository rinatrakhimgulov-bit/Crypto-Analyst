(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.OkxMarketUniverse=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const POLICY=Object.freeze({version:'okx-universe-v3-history-aware',maxMarkets:25,minApproxTurnover:5000000,maxSpreadBps:20,minAgeDays:70,maxTickerAgeMs:60000,maxFutureMs:2000,requiredHistory:400});
const number=x=>typeof x==='string'&&/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(x)&&Number.isFinite(Number(x))?Number(x):NaN;
const timestamp=x=>typeof x==='string'&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))?Number(x):NaN;
function index(rows){const map=new Map(),duplicate=new Set();for(const r of rows){if(!r||typeof r.instId!=='string')continue;if(map.has(r.instId))duplicate.add(r.instId);else map.set(r.instId,r)}for(const id of duplicate)map.delete(id);return {map,duplicate}}
function select(instruments,tickers,now,policy=POLICY){
 if(!Array.isArray(instruments)||!Array.isArray(tickers)||!Number.isSafeInteger(now)||now<=0)throw Error('UNIVERSE_INPUT');
 if(!Number.isInteger(policy.maxMarkets)||policy.maxMarkets<1||policy.maxMarkets>30||!['minApproxTurnover','maxSpreadBps','minAgeDays','maxTickerAgeMs','maxFutureMs'].every(k=>Number.isFinite(policy[k])&&policy[k]>=0))throw Error('UNIVERSE_POLICY');
 const ins=index(instruments),tick=index(tickers),accepted=[],excluded=[];
 for(const id of ins.duplicate)excluded.push({instId:id,reason:'DUPLICATE_INSTRUMENT'});
 for(const [id,r] of ins.map){
  const reject=reason=>excluded.push({instId:id,reason});
  const match=/^([A-Z0-9]+)-USDT-SWAP$/.exec(id);
  if(!match||r.instType!=='SWAP'||r.ctType!=='linear'||r.settleCcy!=='USDT'||r.state!=='live'){reject('NOT_LIVE_LINEAR_USDT_SWAP');continue}
  if(r.instCategory!=='1'){reject(typeof r.instCategory==='string'&&r.instCategory!==''?'NON_CRYPTO_CATEGORY':'UNKNOWN_ASSET_CATEGORY');continue}
  const age=timestamp(r.listTime);
  if(!Number.isFinite(age)||age<=0||now-age<policy.minAgeDays*86400000){reject('INSUFFICIENT_LISTING_AGE');continue}
  const t=tick.map.get(id);
  if(!t||t.instType!=='SWAP'){reject(tick.duplicate.has(id)?'DUPLICATE_TICKER':'MISSING_TICKER');continue}
  const at=timestamp(t.ts),last=number(t.last),bid=number(t.bidPx),ask=number(t.askPx),vol=number(t.volCcy24h),open=number(t.open24h),high=number(t.high24h),low=number(t.low24h);
  if(!Number.isFinite(at)||at<=0||at>now+policy.maxFutureMs||now-at>policy.maxTickerAgeMs){reject('TICKER_STALE_OR_FUTURE');continue}
  if(![last,bid,ask,vol,open,high,low].every(x=>Number.isFinite(x)&&x>0)||ask<bid||high<Math.max(open,last)||low>Math.min(open,last)){reject('TICKER_INVALID');continue}
  const turnover=last*vol,spread=10000*(ask-bid)/((ask+bid)/2);
  if(!Number.isFinite(turnover)||turnover<policy.minApproxTurnover){reject('LOW_APPROX_TURNOVER');continue}
  if(!Number.isFinite(spread)||spread>policy.maxSpreadBps){reject('WIDE_SPREAD');continue}
  accepted.push({symbol:match[1]+'USDT',instId:id,base:match[1],instCategory:r.instCategory,listedAtMs:age,last,tickerAtMs:at,approxTurnoverUSDT:turnover,spreadBps:spread,change24hPct:100*(last/open-1),range24hPct:100*(high-low)/open,historyStatus:'UNVERIFIED'});
 }
 accepted.sort((a,b)=>b.approxTurnoverUSDT-a.approxTurnoverUSDT||a.symbol.localeCompare(b.symbol,'en'));
 return {status:accepted.length?'VALID':'EMPTY',policyVersion:policy.version,venue:'okx',asOfMs:now,markets:accepted.slice(0,policy.maxMarkets),eligibleCount:accepted.length,excluded};
}
async function fetchUniverse({request,now=Date.now,signal,policy=POLICY}={}){
 const transport=request||(async(path,signal)=>{const timeout=AbortSignal.timeout(12000),res=await fetch('https://www.okx.com'+path,{cache:'no-store',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});if(!res.ok)throw Error('OKX_HTTP_'+res.status);return res.json()});
 async function get(path){if(signal?.aborted)throw signal.reason||Error('ABORTED');const j=await transport(path,signal);if(j?.code!=='0'||!Array.isArray(j.data))throw Error('OKX_UNIVERSE_API_'+(j?.code||'INVALID'));return j.data}
 const instruments=await get('/api/v5/public/instruments?instType=SWAP');
 const tickers=await get('/api/v5/market/tickers?instType=SWAP');
 if(signal?.aborted)throw signal.reason||Error('ABORTED');
 return select(instruments,tickers,now(),policy);
}
return Object.freeze({POLICY,select,fetchUniverse});
});
