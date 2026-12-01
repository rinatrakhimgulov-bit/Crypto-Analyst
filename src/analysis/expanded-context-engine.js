(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.ExpandedContextEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function createExpandedContext(){
 'use strict';
 const VERSION='0.1.0-expanded-context-research';
 const fail=reason=>({status:'INVALID',reason,engine_version:VERSION,research_only:true});
 const ok=(data)=>({status:'VALID',engine_version:VERSION,research_only:true,...data});
 const num=x=>Number.isFinite(x);
 const median=x=>{const a=x.slice().sort((a,b)=>a-b),i=a.length>>1;return a.length%2?a[i]:(a[i-1]+a[i])/2;};
 function admit(input){
  if(!input||!Array.isArray(input.candles)||input.qualityStatus!=='VALID'||!Number.isSafeInteger(input.cutoff)||!Number.isSafeInteger(input.intervalMs)||input.intervalMs<=0||typeof input.symbol!=='string'||!input.symbol||typeof input.timeframe!=='string'||!input.timeframe)return fail('INPUT_OR_QUALITY');
  const a=[];
  for(const c of input.candles){
   if(!c||!Number.isSafeInteger(c.closeTime))return fail('TIME');
   if(c.closeTime>input.cutoff)continue;
   if(c.closed!==true||![c.open,c.high,c.low,c.close].every(v=>num(v)&&v>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||![c.volume_base,c.volume_quote].every(v=>num(v)&&v>=0)||(c.volume_base===0)!==(c.volume_quote===0))return fail('CANDLE');
   if(a.length&&c.closeTime-a.at(-1).closeTime!==input.intervalMs)return fail('SEQUENCE');
   a.push(c);
  }
  if(!a.length||input.cutoff-a.at(-1).closeTime>=input.intervalMs)return fail('EMPTY_OR_STALE');
  return {status:'VALID',a};
 }
 function anchoredVWAP(input){
  const r=admit(input);if(r.status!=='VALID')return r;
  const t=input.anchorAvailableAt;if(!Number.isSafeInteger(t)||t>input.cutoff)return fail('ANCHOR_TIME');
  // Event anchor starts on its source candle; the anchor cannot be emitted before confirmation.
  const source=input.anchorSourceAt??t;
  if(!Number.isSafeInteger(source)||source>t||!r.a.some(c=>c.closeTime===t))return fail('ANCHOR_PROVENANCE');
  const i=r.a.findIndex(c=>c.closeTime===source);if(i<0)return fail('ANCHOR_MISSING');
  let base=0,quote=0;
  for(const c of r.a.slice(i)){base+=c.volume_base;quote+=c.volume_quote;}
  if(!(base>0)||!num(base)||!num(quote)||!num(quote/base))return fail('ZERO_OR_OVERFLOW_VOLUME');
  return ok({anchor_source_at:source,anchor_available_at:t,available_at:r.a.at(-1).closeTime,vwap:quote/base,volume_base:base,volume_quote:quote,anchor_provenance:'CALLER_MUST_VERIFY'});
 }
 function volumeProfile(input){
  const r=admit(input);if(r.status!=='VALID')return r;
  const bins=input.bins??48,lookback=input.lookback??120;
  if(!Number.isSafeInteger(bins)||bins<8||bins>200||!Number.isSafeInteger(lookback)||lookback<2||r.a.length<lookback)return fail('PROFILE_WINDOW');
  const a=r.a.slice(-lookback),lo=Math.min(...a.map(c=>c.low)),hi=Math.max(...a.map(c=>c.high));
  const total=a.reduce((s,c)=>s+c.volume_base,0);if(!(total>0)||!num(total)||hi<=lo)return fail('PROFILE_RANGE_OR_VOLUME');
  const w=(hi-lo)/bins;if(!(w>0)||!num(w))return fail('BIN_WIDTH');
  const v=Array(bins).fill(0);
  for(const c of a){
   if(c.high===c.low){v[Math.min(bins-1,Math.floor((c.low-lo)/w))]+=c.volume_base;continue;}
   for(let j=0;j<bins;j++){const left=lo+j*w,right=j===bins-1?hi:lo+(j+1)*w;const overlap=Math.max(0,Math.min(right,c.high)-Math.max(left,c.low));v[j]+=c.volume_base*(overlap/(c.high-c.low));}
  }
  const sum=v.reduce((s,x)=>s+x,0);if(!num(sum)||Math.abs(sum-total)>1e-8*total)return fail('VOLUME_CONSERVATION');
  const poc=v.indexOf(Math.max(...v));let left=poc,right=poc,covered=v[poc];while(covered<.7*sum&&(left>0||right<bins-1)){if(right===bins-1||(left>0&&v[left-1]>=v[right+1]))covered+=v[--left];else covered+=v[++right];}
  const med=median(v),nodes=[];
  for(let i=1;i<bins-1;i++){if(v[i]>v[i-1]&&v[i]>v[i+1]&&v[i]>=1.5*med&&v[i]>0)nodes.push({type:'HVN',index:i,price:lo+(i+.5)*w});else if(v[i]<v[i-1]&&v[i]<v[i+1]&&v[i]<=.5*med)nodes.push({type:'LVN',index:i,price:lo+(i+.5)*w});}
  return ok({method:'UNIFORM_OHLC_RANGE_ESTIMATE_NOT_TRADE_PROFILE',available_at:a.at(-1).closeTime,lookback,bins,low:lo,high:hi,bin_width:w,volumes:v,total_volume:sum,poc:lo+(poc+.5)*w,val:lo+left*w,vah:lo+(right+1)*w,value_area_fraction:covered/sum,nodes});
 }
 function relativeStrength(input,benchmark,lookback=20){
  const r=admit(input),b=admit(benchmark);if(r.status!=='VALID'||b.status!=='VALID')return fail('RS_INPUT');
  if(input.symbol===benchmark.symbol||input.timeframe!==benchmark.timeframe||input.intervalMs!==benchmark.intervalMs||input.cutoff!==benchmark.cutoff||!Number.isSafeInteger(lookback)||lookback<1||r.a.length<=lookback||b.a.length<=lookback)return fail('RS_SCOPE');
  const a=r.a.slice(-lookback-1),q=b.a.slice(-lookback-1);
  if(a.some((c,i)=>c.closeTime!==q[i].closeTime))return fail('RS_ALIGNMENT');
  const asset=a.at(-1).close/a[0].close,bench=q.at(-1).close/q[0].close,relative=asset/bench-1;
  if(![asset,bench,relative].every(num))return fail('RS_OVERFLOW');
  return ok({symbol:input.symbol,benchmark:benchmark.symbol,timeframe:input.timeframe,available_at:a.at(-1).closeTime,lookback,asset_return:asset-1,benchmark_return:bench-1,relative_return:relative});
 }
 function fibonacci(input){
  const r=admit(input);if(r.status!=='VALID')return r;
  const a=input.startPivot,b=input.endPivot;
  if(!a||!b||!['HIGH','LOW'].includes(a.type)||!['HIGH','LOW'].includes(b.type)||a.type===b.type||![a.price,b.price].every(v=>num(v)&&v>0)||![a.sourceAt,b.sourceAt,a.availableAt,b.availableAt].every(Number.isSafeInteger)||a.sourceAt>=b.sourceAt||a.availableAt>b.availableAt||a.sourceAt>a.availableAt||b.sourceAt>b.availableAt||b.availableAt>input.cutoff)return fail('FIB_ANCHORS');
  const x=r.a.find(c=>c.closeTime===a.sourceAt),y=r.a.find(c=>c.closeTime===b.sourceAt);
  if(!x||!y||a.price!==(a.type==='HIGH'?x.high:x.low)||b.price!==(b.type==='HIGH'?y.high:y.low)||!r.a.some(c=>c.closeTime===a.availableAt)||!r.a.some(c=>c.closeTime===b.availableAt)||((a.type==='LOW')!==(b.price>a.price))||a.price===b.price)return fail('FIB_PRICE_PROVENANCE');
  return ok({available_at:b.availableAt,start:a,end:b,levels:[0,.236,.382,.5,.618,.786,1].map(ratio=>({ratio,price:b.price+(a.price-b.price)*ratio})),anchor_provenance:'CALLER_MUST_VERIFY_CONFIRMED_PIVOTS'});
 }
 function raindrop(input){
  const r=admit(input);if(r.status!=='VALID')return r;
  const n=input.subbarsPerParent;if(!Number.isSafeInteger(n)||n<2||n%2||r.a.length<n)return fail('SUBBAR_REQUIRED');
  const a=r.a.slice(-n),parentMs=input.intervalMs*n;if(!Number.isSafeInteger(parentMs)||!Number.isSafeInteger(input.parentClose)||a.at(-1).closeTime!==input.parentClose||input.parentClose%parentMs!==0)return fail('PARENT_ALIGNMENT');
  const half=n/2, calc=a=>{const base=a.reduce((s,c)=>s+c.volume_base,0),quote=a.reduce((s,c)=>s+c.volume_quote,0);return {volume_base:base,vwap:base>0?quote/base:null};};
  const first=calc(a.slice(0,half)),second=calc(a.slice(half));
  if(!num(first.vwap)||!num(second.vwap)||!num(first.volume_base)||!num(second.volume_base))return fail('HALF_VOLUME');
  return ok({method:'SUBBAR_HALF_VWAP_PROXY_NOT_TRADE_DISTRIBUTION',available_at:input.parentClose,high:Math.max(...a.map(c=>c.high)),low:Math.min(...a.map(c=>c.low)),first,second});
 }
 function scan(input,benchmark){
  if(!Array.isArray(input)||!input.length)return fail('SCAN_UNIVERSE');
  if(new Set(input.map(x=>x?.symbol)).size!==input.length)return fail('DUPLICATE_SYMBOL');
  const rows=input.map(x=>{const r=relativeStrength(x,benchmark);if(r.status!=='VALID')return {symbol:x?.symbol??null,status:'BLOCKED',reason:r.reason};const a=admit(x).a,c=a.at(-1),p=a.slice(-21,-1),avg=median(p.map(y=>y.volume_base));return {symbol:x.symbol,status:'VALID',available_at:r.available_at,relative_return:r.relative_return,volume_ratio:avg>0&&num(c.volume_base/avg)?c.volume_base/avg:null,prior_range_break:c.close>Math.max(...p.map(y=>y.high))?'UP':c.close<Math.min(...p.map(y=>y.low))?'DOWN':'NONE'};});
  rows.sort((a,b)=>(b.relative_return??-Infinity)-(a.relative_return??-Infinity)||String(a.symbol).localeCompare(String(b.symbol)));
  return ok({ranking:'RELATIVE_RETURN_ONLY_NOT_TRADE_SCORE',rows});
 }
 // B2-C structural event tracking independent of B2-E zone formation. Input is a verified upstream snapshot.
 function structuralRetest(input){
  const r=admit(input);if(r.status!=='VALID')return r;
  const e=input.event,validTypes=['INITIAL_BULLISH_BREAK','INITIAL_BEARISH_BREAK','BULLISH_BOS','BEARISH_BOS','BULLISH_CHOCH','BEARISH_CHOCH'];
  if(!e||!validTypes.includes(e.event_type)||typeof e.event_id!=='string'||!e.event_id||!Number.isSafeInteger(e.available_at_ms)||e.available_at_ms>input.cutoff||!Number.isSafeInteger(e.pivot_available_at_ms)||e.pivot_available_at_ms>=e.available_at_ms||!num(e.level_price)||e.level_price<=0||e.confirmation_method!=='CLOSED_CANDLE_CLOSE')return fail('EVENT_CONTRACT');
  const dir=e.event_type.includes('BULLISH')?1:-1,i=r.a.findIndex(c=>c.closeTime===e.available_at_ms);
  if(i<20||e.direction!==(dir===1?'BULLISH':'BEARISH')||r.a[i].close!==e.breaking_candle_close||dir*(r.a[i].close-e.level_price)<=0)return fail('EVENT_CANDLE');
  const p=r.a.slice(i-20,i),tr=p.slice(1).map((c,j)=>Math.max(c.high-c.low,Math.abs(c.high-p[j].close),Math.abs(c.low-p[j].close))),buffer=tr.reduce((s,x)=>s+x,0)/tr.length*.1;
  if(!num(buffer)||buffer<=0)return fail('BUFFER');
  const level=e.level_price,after=r.a.slice(i+1,i+21);
  const touch=after.findIndex(c=>c.low<=level+buffer&&c.high>=level-buffer);
  const preFailure=after.findIndex(c=>dir*(c.close-level)<-buffer);
  let state='WAITING_RETEST',touchAt=null,resolutionAt=null;
  if(preFailure>=0&&(touch<0||preFailure<touch)){state='FAILED_BEFORE_TOUCH';resolutionAt=after[preFailure].closeTime;}
  else if(touch<0){if(after.length===20)state='EXPIRED';}
  else {const j=i+1+touch;touchAt=r.a[j].closeTime;const confirm=r.a.slice(j,j+4);const k=confirm.findIndex(c=>Math.abs(c.close-level)>buffer);if(k>=0){state=dir*(confirm[k].close-level)>0?'RETEST_SUCCESSFUL':'RETEST_FAILED';resolutionAt=confirm[k].closeTime;}else state=confirm.length===4?'UNRESOLVED':'PENDING_CONFIRMATION';}
  return ok({event_id:e.event_id,event_available_at:e.available_at_ms,level,buffer,source:'B2C_SINGLE_LEVEL_NOT_B2E_ZONE',state,touch_at:touchAt,resolution_at:resolutionAt,available_at:r.a.at(-1).closeTime,upstream_provenance:'CALLER_MUST_VERIFY'});
 }
 return Object.freeze({VERSION,anchoredVWAP,volumeProfile,relativeStrength,fibonacci,raindrop,scan,structuralRetest});
});
