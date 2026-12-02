'use strict';
// Research only. A frozen parent zone is not a prediction or permission to trade.
const assert=require('node:assert/strict');
const STEP=900000,LAG=500;
function create(zone,{symbol}={}){
 assert.ok(zone&&['1d','4h','1h'].includes(zone.source_timeframe)&&zone.target_timeframe==='15m');
 assert.ok(typeof symbol==='string'&&symbol&&typeof zone.id==='string'&&zone.id);
 assert.ok(Number.isFinite(zone.lower)&&Number.isFinite(zone.upper)&&zone.lower>0&&zone.upper>=zone.lower);
 assert.ok(Number.isSafeInteger(zone.visible_from_ms)&&zone.visible_from_ms>0&&zone.decision_authority==='NONE');
 assert.ok(Number.isFinite(zone.last15mClose)&&zone.last15mClose>0);
 const side=zone.last15mClose>zone.upper?'ABOVE':zone.last15mClose<zone.lower?'BELOW':'INSIDE';
 assert.equal(zone.relation,side);
 return {symbol,zone:Object.freeze({...zone}),nextOpen:Math.ceil(zone.visible_from_ms/STEP)*STEP,side,last:null,stopped:false,breakSide:null,touchAfterBreak:false,lost:false,events:[],decision_authority:'NONE'};
}
function observe(s,c,asOf){
 assert.ok(!s.stopped,'TRACKER_BLOCKED');
 assert.ok(c&&c.canonical_symbol===s.symbol&&c.timeframe==='15m','SCOPE');
 assert.ok(c.closed_state==='CONFIRMED'||c.closed_state==='TIME_DERIVED','FINALITY');
 assert.ok(Number.isSafeInteger(c.open_time_ms)&&c.open_time_ms%STEP===0&&c.close_time_ms===c.open_time_ms+STEP,'GRID');
 assert.ok(Number.isSafeInteger(asOf)&&asOf>=c.close_time_ms+LAG,'FUTURE_CANDLE');
 assert.ok(c.open_time_ms>=s.zone.visible_from_ms,'ZONE_NOT_KNOWN_AT_OPEN');
 if(c.open_time_ms!==s.nextOpen){s.stopped=true;throw Error('GAP_OR_ORDER');}
 assert.ok([c.open,c.high,c.low,c.close].every(v=>Number.isFinite(v)&&v>0)&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high),'OHLC');
 const z=s.zone,touch=c.low<=z.upper&&c.high>=z.lower;
 const side=c.close>z.upper?'ABOVE':c.close<z.lower?'BELOW':'INSIDE';
 const emitted=[];
 const add=kind=>{const e=Object.freeze({kind,zoneId:z.id,source_timeframe:z.source_timeframe,at:asOf,candle_close_ms:c.close_time_ms,side,decision_authority:'NONE'});emitted.push(e);s.events.push(e);};
 // A bar may touch and close across a boundary, but wick ordering is not inferred.
 if(!s.breakSide){
  if(touch)add('TOUCH');
  if(side!=='INSIDE'&&side!==s.side){
   if(s.side!=='INSIDE'||touch){s.breakSide=side;add('CLOSE_CROSS');}
  }
 }else{
  const opposite=s.breakSide==='ABOVE'?'BELOW':'ABOVE';
  if(side===opposite&&!s.lost){s.lost=true;s.touchAfterBreak=false;add('LOSS_OF_LEVEL');}
  else if(s.lost&&side===s.breakSide){s.lost=false;s.touchAfterBreak=false;add('RECLAIM');}
  else if(!s.lost&&touch){if(!s.touchAfterBreak)add('RETEST_TOUCH');s.touchAfterBreak=true;if(side===s.breakSide)add('RETEST_CLOSE_HELD');}
 }
 s.side=side;s.last=asOf;s.nextOpen=c.close_time_ms;
 return emitted;
}
function selftest(){
 const start=Date.UTC(2025,0,1,0,0),cut=start+500,base={id:'4h:z',source_timeframe:'4h',target_timeframe:'15m',lower:99,upper:101,visible_from_ms:cut,last15mClose:98,relation:'BELOW',decision_authority:'NONE'};
 const c=(i,o,h,l,close,extra={})=>({canonical_symbol:'BTC/USDT',timeframe:'15m',closed_state:'CONFIRMED',open_time_ms:start+i*STEP,close_time_ms:start+(i+1)*STEP,open:o,high:h,low:l,close,...extra});
 const feed=(s,x)=>observe(s,x,x.close_time_ms+LAG).map(e=>e.kind);
 const s=create(base,{symbol:'BTC/USDT'});
 assert.throws(()=>feed(s,c(0,98,102,97,102)),/ZONE_NOT_KNOWN/);
 assert.deepEqual(feed(s,c(1,98,103,97,102)),['TOUCH','CLOSE_CROSS']);
 assert.deepEqual(feed(s,c(2,102,104,100,103)),['RETEST_TOUCH','RETEST_CLOSE_HELD']);
 assert.deepEqual(feed(s,c(3,103,104,97,98)),['LOSS_OF_LEVEL']);
 assert.deepEqual(feed(s,c(4,98,103,97,102)),['RECLAIM']);
 assert.deepEqual(feed(s,c(5,102,104,100,103)),['RETEST_TOUCH','RETEST_CLOSE_HELD']);
 assert.equal(s.events.length,8);
 const down=create({...base,last15mClose:102,relation:'ABOVE'},{symbol:'BTC/USDT'});
 assert.deepEqual(feed(down,c(1,102,103,97,98)),['TOUCH','CLOSE_CROSS']);
 assert.deepEqual(feed(down,c(2,98,100,96,97)),['RETEST_TOUCH','RETEST_CLOSE_HELD']);
 assert.deepEqual(feed(down,c(3,97,103,96,102)),['LOSS_OF_LEVEL']);
 assert.deepEqual(feed(down,c(4,102,103,96,98)),['RECLAIM']);
 const missing=create(base,{symbol:'BTC/USDT'});
 assert.throws(()=>feed(missing,c(2,98,103,97,102)),/GAP_OR_ORDER/);
 assert.throws(()=>feed(missing,c(1,98,103,97,102)),/TRACKER_BLOCKED/);
 const unsafe=create(base,{symbol:'BTC/USDT'});
 assert.throws(()=>feed(unsafe,c(1,98,103,97,102,{closed_state:'OPEN'})),/FINALITY/);
 assert.throws(()=>feed(unsafe,c(1,98,103,97,102,{canonical_symbol:'ETH/USDT'})),/SCOPE/);
 const future=c(1,98,103,97,102);assert.throws(()=>observe(unsafe,future,future.close_time_ms+499),/FUTURE_CANDLE/);
 assert.equal(unsafe.events.length,0);assert.equal(s.decision_authority,'NONE');
 console.log('PASS frozen parent zone: symmetric crossing, retest, loss, reclaim, future/scope/gap rejection; no entry authority');
 return {up:s.events.map(e=>e.kind),down:down.events.map(e=>e.kind)};
}
if(require.main===module)selftest();
module.exports={create,observe,selftest};
