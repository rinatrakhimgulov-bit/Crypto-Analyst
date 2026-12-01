'use strict';
const assert=require('node:assert/strict');
const {parseArchiveCsv,validateRows,archivePlan,SERIES,WARMUP_BARS,BUFFER_BARS}=require('../tools/fetch_binance_um_recent_history.cjs');
const step=3600000,base=Math.floor(1700000000000/step)*step,now=base+6*step+1000;
const line=i=>[base+i*step,'100','102','99','101','10',base+(i+1)*step-1,'1000','20','5','500','0'].join(',');
const csv=['open_time,open,high,low,close,volume,close_time,quote_volume,trades,taker_base,taker_quote,ignore',line(4),line(3),line(2),line(1),line(0)].join('\n');
const rows=parseArchiveCsv(csv,step,now);
assert.deepEqual(rows.map(x=>x.open_time_ms),[base,base+step,base+2*step,base+3*step,base+4*step]);
assert.equal(rows[0].volume_base,10);
assert.equal(rows[0].volume_quote,1000);
assert.equal(validateRows(rows,5,step,'TEST').length,5);
assert.throws(()=>parseArchiveCsv(line(0).replace(String(base+step-1),String(base+step)),step,now),/INTERVAL_MISMATCH/);
assert.throws(()=>validateRows([rows[0],rows[2]],2,step,'GAP'),/GAP/);
const plan=archivePlan(SERIES[0],new Date('2026-11-29T12:00:00Z'));
assert.ok(plan.months.length>=1);
assert.equal(plan.days.length,27,'do not request the latest unpublished daily archive day');
// Month rollover: previous monthly ZIP can still be unpublished on December 1.
for(const series of SERIES){
  const rollover=archivePlan(series,new Date('2026-12-01T03:18:00Z'));
  assert.equal(rollover.months.at(-1).toISOString().slice(0,7),'2026-10');
  assert.equal(rollover.days[0].toISOString().slice(0,10),'2026-11-01');
  assert.equal(rollover.days.at(-1).toISOString().slice(0,10),'2026-11-29');
  assert.equal(rollover.days.length,29);
  const later=archivePlan(series,new Date('2026-12-08T03:18:00Z'));
  assert.equal(later.months.at(-1).toISOString().slice(0,7),'2026-11');
  assert.equal(later.days.length,6);
  assert.equal(later.days[0].toISOString().slice(0,10),'2026-12-01');
}
assert.equal(WARMUP_BARS,400);
assert.equal(BUFFER_BARS['1h'],20);
assert.equal(BUFFER_BARS['4h'],20);
assert.equal(BUFFER_BARS['1d'],20);
assert.equal(SERIES.length,6);
assert.equal(SERIES.find(x=>x.timeframe==='1h').target_bars,27712);
assert.equal(SERIES.find(x=>x.timeframe==='4h').target_bars,6913);
assert.equal(SERIES.find(x=>x.timeframe==='1d').target_bars,1135);
for (const timeframe of ['1h','4h','1d']) {
  assert.equal(
    SERIES.find(x=>x.symbol==='BTCUSDT'&&x.timeframe===timeframe).target_bars,
    SERIES.find(x=>x.symbol==='ETHUSDT'&&x.timeframe===timeframe).target_bars,
    'BTC and ETH target windows must align by timeframe'
  );
}
process.stdout.write('PASS Binance archive parsing, finality, gap and plan helpers and month rollover\n');
