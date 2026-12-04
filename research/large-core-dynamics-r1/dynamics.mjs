// Descriptive causal movement dynamics. No trade authority or strategy.
const median=a=>{if(!a.length)return null;const b=[...a].sort((x,y)=>x-y),n=b.length;return n%2?b[n>>1]:(b[n/2-1]+b[n/2])/2};
const ratio=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b:null;
const sign=x=>x>0?'UP':x<0?'DOWN':'FLAT';
const sum=a=>a.reduce((s,x)=>s+x,0);
function check(ok,msg){if(!ok)throw Error(msg)}
export function createSeries(rows,step){
 check(Array.isArray(rows)&&rows.length>40&&Number.isSafeInteger(step)&&step>0,'SERIES');
 for(let i=0;i<rows.length;i++){const b=rows[i];check(Number.isSafeInteger(b.ts)&&b.ts%step===0&&[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.volume>=0&&Number.isFinite(b.volume)&&(!i||b.ts>rows[i-1].ts),'OHLCV')}
 const index=new Map(rows.map((b,i)=>[b.ts,i]));
 const tr=rows.map((b,i)=>Math.max(b.high-b.low,i?Math.abs(b.high-rows[i-1].close):0,i?Math.abs(b.low-rows[i-1].close):0));
 function contiguous(a,b){return a>=0&&b<rows.length&&b>=a&&rows[b].ts-rows[a].ts===(b-a)*step}
 function closedIndex(closedAt,at){check(closedAt+500<=at&&at-closedAt<step+500,'CLOSED_BOUNDARY');const i=index.get(closedAt-step);check(i!==undefined,'MISSING_CLOSED_BAR');return i}
 function candle(i){
  if(!contiguous(i-40,i))return null;
  const b=rows[i],range=b.high-b.low,body=Math.abs(b.close-b.open),prior=rows.slice(i-20,i),base=median(tr.slice(i-20,i)),old=median(tr.slice(i-40,i-20));
  return {direction:sign(b.close-b.open),range,body,bodyFraction:ratio(body,range),upperWickFraction:ratio(b.high-Math.max(b.open,b.close),range),lowerWickFraction:ratio(Math.min(b.open,b.close)-b.low,range),closeLocation:ratio(b.close-b.low,range),rangeRelative:ratio(tr[i],base),bodyRelative:ratio(body,median(prior.map(x=>Math.abs(x.close-x.open)))),volumeRelative:ratio(b.volume,median(prior.map(x=>x.volume))),recentRangeRelative:ratio(median(tr.slice(i-19,i+1)),old),range20Relative:ratio(Math.max(...prior.map(x=>x.high))-Math.min(...prior.map(x=>x.low)),base)};
 }
 function path(startTs,endIndex,at,anchorAvailable){
  check(Number.isSafeInteger(anchorAvailable)&&anchorAvailable<=at,'FUTURE_ANCHOR');
  const a=index.get(startTs),b=endIndex;
  if(a===undefined||a>b||!contiguous(a-20,b))return null;
  check(rows[b].ts+step+500<=at,'FUTURE_PATH');
  const anchor=rows[a].close,delta=rows[b].close-anchor,baseline=median(tr.slice(a-20,a)),volBase=median(rows.slice(a-20,a).map(x=>x.volume));
  const tail=rows.slice(a+1,b+1),n=tail.length,travel=sum(tail.map((x,j)=>Math.abs(x.close-rows[a+j].close)));
  const highs=tail.map(x=>x.high),lows=tail.map(x=>x.low),closes=[anchor,...tail.map(x=>x.close)];
  const half=Math.floor(n/2),mid=rows[a+half].close;
  const early=half?ratio(mid-anchor,baseline*half):null,late=n-half?ratio(rows[b].close-mid,baseline*(n-half)):null;
  return {startTs,anchorClose:anchor,endClose:rows[b].close,bars:n,durationMs:n*step,direction:sign(delta),netPct:100*delta/anchor,netRelative:ratio(delta,baseline),velocityRelative:n?ratio(delta,baseline*n):null,efficiency:ratio(Math.abs(delta),travel),travelRelative:ratio(travel,baseline),maxUpRelative:ratio(Math.max(anchor,...highs)-anchor,baseline),maxDownRelative:ratio(anchor-Math.min(anchor,...lows),baseline),drawbackFromCloseHighRelative:ratio(Math.max(...closes)-rows[b].close,baseline),reboundFromCloseLowRelative:ratio(rows[b].close-Math.min(...closes),baseline),earlyVelocity:early,lateVelocity:late,velocityChange:early!=null&&late!=null?late-early:null,meanVolumeRelative:n?ratio(sum(tail.map(x=>x.volume))/n,volBase):null,baselineTR:baseline,baselineVolume:volBase};
 }
 return {rows,index,step,closedIndex,candle,path};
}
export function frameDynamics(series,pivots,at,closedAt){
 const i=series.closedIndex(closedAt,at),latest=pivots.open;
 const forming=latest?series.path(latest.start,i,at,latest.availableAt):null;
 const confirmed=pivots.legs.map(l=>{const end=series.index.get(l.end-series.step);check(l.availableAt<=at,'FUTURE_LEG');return {id:l.id,geometryDirection:l.direction,geometryAmplitude:Math.abs(l.to-l.from),availableAt:l.availableAt,path:end===undefined?null:series.path(l.start,end,at,l.availableAt)}}).filter(l=>l.path);
 const last=confirmed.at(-1)??null,previous=last?confirmed.slice(0,-1).reverse().find(l=>l.geometryDirection===last.geometryDirection)??null:null;
 return {closedAt,candle:series.candle(i),anchorId:latest?.id??null,forming,confirmedCount:confirmed.length,lastConfirmed:last,previousComparable:previous,comparison:last&&previous?{amplitudeRatio:ratio(last.geometryAmplitude,previous.geometryAmplitude),normalizedNetRatio:ratio(Math.abs(last.path.netRelative??NaN),Math.abs(previous.path.netRelative??NaN)),durationRatio:ratio(last.path.bars,previous.path.bars)}:null};
}
export function createMemory(){
 let lastAt=null;const memory=new Map();
 return {observe(at,views){
  check(lastAt===null||at>lastAt,'MEMORY_ORDER');
  if(lastAt!==null&&at-lastAt!==3600000)memory.clear();
  const events=[];
  for(const [key,v] of Object.entries(views)){
   const current={closedAt:v.closedAt,anchorId:v.anchorId,direction:v.forming?.direction??'UNKNOWN',context:v.context};
   const old=memory.get(key);
   if(old&&old.closedAt===current.closedAt){check(old.anchorId===current.anchorId&&old.direction===current.direction,'SAME_BAR_MUTATION');continue}
   if(old){for(const k of ['anchorId','direction','context'])if(old[k]!==current[k])events.push({at,key,type:k,previous:old[k],current:current[k],closedAt:current.closedAt});}
   memory.set(key,current);
  }
  lastAt=at;return events;
 }};
}
