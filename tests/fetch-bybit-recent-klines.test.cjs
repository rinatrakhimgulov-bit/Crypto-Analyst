'use strict';
const assert=require('node:assert/strict');
const {mapKlineRows,validateRows,SERIES,WARMUP_BARS}=require('../tools/fetch_bybit_recent_klines.cjs');
const step=3600000,base=Math.floor(1700000000000/step)*step,server=base+5*step+1000;
const raw=[
 [String(base+4*step),'104','106','103','105','14','1400'],
 [String(base+3*step),'103','105','102','104','13','1300'],
 [String(base+2*step),'102','104','101','103','12','1200'],
 [String(base+step),'101','103','100','102','11','1100'],
 [String(base),'100','102','99','101','10','1000']
];
const rows=mapKlineRows(raw,step,server);
assert.deepEqual(rows.map(x=>x.open_time_ms),[base,base+step,base+2*step,base+3*step,base+4*step]);
assert.equal(rows.length,5);
assert.equal(rows[0].volume_quote,1000);
const withOpen=mapKlineRows([...raw,[String(base+5*step),'105','107','104','106','15','1500']],step,server);
assert.equal(withOpen.length,5,'forming candle must be excluded');
assert.equal(validateRows(rows,5,step,'TEST').length,5);
assert.throws(()=>validateRows([rows[0],rows[2]],2,step,'GAP'),/GAP/);
assert.equal(SERIES.length,6);
assert.equal(WARMUP_BARS,260);
process.stdout.write('PASS Bybit recent kline fetch helpers 8/8\n');
