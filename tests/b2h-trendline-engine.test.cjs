'use strict';
const assert = require('node:assert/strict');
const B2H = require('./analysis-esm-parity-helper.cjs').compareEngine('../src/analysis/b2h-trendline-engine.mjs', '../src/analysis/b2h-trendline-engine.js', 'B2HTrendlineEngine');

const HOUR = 3600000;
const policy = {
  version: 'b2h-causal-lines-v1',
  b1_contract_version: 'b1-v1',
  b2a_engine_version: '2.0.0-b2a',
  b2a_policy_version: 'b2a-causal-swing-v1',
  b1_validator_version: 'b1-validator-v1',
  b1_quality_policy_version: 'b1-quality-v1',
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  atr_period: 3,
  max_pivots_per_side: 12,
  min_anchor_separation_bars: 4,
  max_anchor_age_bars: 40,
  max_active_lines_per_side: 8,
  min_touch_episode_bars: 3,
  min_inter_anchor_touch_episodes: 0,
  max_line_lifetime_bars: 45,
  finality_safety_lag_ms: 1000,
  max_slope_atr_per_bar: 2,
  touch_tolerance_atr: 0.35,
  break_buffer_atr: 0.25,
  near_line_atr: 0.75
};

function fixture(asOfIndex = 59) {
  const count = 60;
  const candles = [];
  for (let i=0;i<count;i++) {
    let low=128, close=130, high=132;
    // Two rising swing-low anchors, followed by three later contacts with
    // the projected support ray. The contacts are deliberately not pivots.
    if (i===5) { low=100; close=102; high=103; }
    if (i===15) { low=110; close=112; high=113; }
    if (i===20) { low=114.8; close=116.2; high=117.2; }
    if (i===25) { low=119.8; close=121.2; high=122.2; }
    if (i===30) { low=124.8; close=126.2; high=127.2; }
    candles.push({
      open_time_ms:i*HOUR, close_time_ms:(i+1)*HOUR,
      open:close-0.2, high, low, close,
      closed_state:'CONFIRMED', canonical_symbol:'BTCUSDT',
      market_type:'linear', timeframe:'1h'
    });
  }
  const asOf=(asOfIndex+1)*HOUR+1000;
  const pivots=[
    {pivot_id:'L5',type:'SWING_LOW',price:100,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED'},
    {pivot_id:'L15',type:'SWING_LOW',price:110,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED'}
  ].filter(p=>p.available_at_ms<=asOf);
  const sequenceHistory=pivots.map(p=>({...p,sequence_status:'ACCEPTED_AT_AVAILABILITY'}));
  const snapshot={
    snapshot_id:'fixture-btc-1h',canonical_symbol:'BTCUSDT',market_type:'linear',
    contract_version:'b1-v1',analysis_as_of_ms:asOf,provider_server_time_ms:asOf,
    provider_metadata:{time_source:'provider'},
    candles_by_timeframe:{'1h':candles.slice(0,asOfIndex+1)}
  };
  const quality={status:'VALID',snapshot_id:snapshot.snapshot_id,validator_version:'b1-validator-v1',
    policy_version:'b1-quality-v1',checked_at_ms:asOf};
  const b2a={status:'VALID',snapshot_id:snapshot.snapshot_id,symbol:'BTCUSDT',timeframe:'1h',
    analysis_as_of_ms:asOf,engine_version:'2.0.0-b2a',policy_version:'b2a-causal-swing-v1',
    admission:{status:'ADMITTED',snapshot_id:snapshot.snapshot_id},pivots:pivots.slice()};
  const b2b={status:'VALID',snapshot_id:snapshot.snapshot_id,symbol:'BTCUSDT',timeframe:'1h',
    analysis_as_of_ms:asOf,engine_version:'2.2.0-b2b',policy_version:'b2b-swing-sequence-v3',
    admission:{status:'ADMITTED',snapshot_id:snapshot.snapshot_id,b2a_engine_version:'2.0.0-b2a',b2a_policy_version:'b2a-causal-swing-v1'},raw_pivots:pivots.slice(),sequence_history:sequenceHistory.slice()};
  return {snapshot,quality,quality_report:quality,b2a,b2a_result:b2a,b2b,b2b_result:b2b,asOf};
}

function run() {
  let passed=0;
  const test=(name,fn)=>{fn();passed++;process.stdout.write('PASS '+name+'\n');};
  test('valid causal rising support candidate',()=>{
    const f=fixture(); const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.ok(r.lines.some(x=>x.type==='RISING_SUPPORT' && x.anchor_pivot_ids.join(',')==='L5,L15'));
    assert.ok(r.lines.every(line=>line.available_at_ms<=f.asOf));
    assert.ok(r.lines.every(line=>line.events.every(event=>event.available_at_ms<=f.asOf)));
  });
  test('ray equation and ATR-normalized slope match anchor prices',()=>{
    const f=fixture();
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(line);
    assert.equal(line.geometry_kind,'RAY');
    assert.equal(line.equation_version,'PRICE_PER_CANDLE_INDEX_V1');
    assert.equal(line.slope_per_bar,(line.anchor_price_2-line.anchor_price_1)/(line.anchor_index_2-line.anchor_index_1));
    assert.equal(line.anchor_price_1+line.slope_per_bar*(line.anchor_index_2-line.anchor_index_1),line.anchor_price_2);
    assert.equal(line.slope_atr_per_bar,line.slope_per_bar/line.atr_at_second_anchor);
    assert.equal(line.ray_origin_index,line.anchor_index_2);
  });
  test('line availability is the later anchor availability',()=>{
    const f=fixture(); const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.equal(line.available_at_ms,17*HOUR+1000);
  });
  test('no line before second anchor is available',()=>{
    const f=fixture(15);
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.lines.length,0);
  });
  test('local quality validation timestamp may be later than provider market cutoff',()=>{
    const f=fixture();
    f.quality.checked_at_ms=f.asOf+5000;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
  });
  test('mismatched B2B snapshot fails closed',()=>{
    const f=fixture(); f.b2b.snapshot_id='other';
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'BLOCKED');
    assert.equal(r.lines.length,0);
  });
  test('forming or not-yet-final candle data fails closed',()=>{
    const f=fixture(); f.snapshot.candles_by_timeframe['1h'][59].closed_state='FORMING';
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
  });
  test('falling support uses descending swing-low geometry',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[5].low=120;rows[5].high=123;rows[5].open=121;rows[5].close=122;
    rows[15].low=110;rows[15].high=113;rows[15].open=111;rows[15].close=112;
    const pivots=[
      {pivot_id:'L5D',type:'SWING_LOW',price:120,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED'},
      {pivot_id:'L15D',type:'SWING_LOW',price:110,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED'}
    ];
    f.b2a.pivots=pivots.slice();f.b2b.raw_pivots=pivots.slice();f.b2b.sequence_history=pivots.map(p=>({...p,sequence_status:'ACCEPTED_AT_AVAILABILITY'}));
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.ok(r.lines.some(x=>x.type==='FALLING_SUPPORT' && x.anchor_pivot_ids.join(',')==='L5D,L15D'));
  });
  test('falling support closes through below its projected ray',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[5].low=120;rows[5].high=123;rows[5].open=121;rows[5].close=122;
    rows[15].low=110;rows[15].high=113;rows[15].open=111;rows[15].close=112;
    rows[20].low=99;rows[20].high=102;rows[20].open=101;rows[20].close=100;
    const pivots=[
      {pivot_id:'L5D',type:'SWING_LOW',price:120,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED'},
      {pivot_id:'L15D',type:'SWING_LOW',price:110,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED'}
    ];
    f.b2a.pivots=pivots.slice();f.b2b.raw_pivots=pivots.slice();f.b2b.sequence_history=pivots.map(p=>({...p,sequence_status:'ACCEPTED_AT_AVAILABILITY'}));
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.type==='FALLING_SUPPORT');
    assert.ok(line);
    assert.ok(line.events.some(x=>x.type==='CLOSE_THROUGH' && x.candle_time_ms===20*HOUR));
  });
  test('rising resistance uses ascending swing-high geometry',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[5].high=130;rows[5].low=127;rows[5].open=127.8;rows[5].close=128;
    rows[15].high=140;rows[15].low=137;rows[15].open=137.8;rows[15].close=138;
    const pivots=[
      {pivot_id:'H5R',type:'SWING_HIGH',price:130,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED'},
      {pivot_id:'H15R',type:'SWING_HIGH',price:140,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED'}
    ];
    f.b2a.pivots=pivots.slice();f.b2b.raw_pivots=pivots.slice();f.b2b.sequence_history=pivots.map(p=>({...p,sequence_status:'ACCEPTED_AT_AVAILABILITY'}));
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.ok(r.lines.some(x=>x.type==='RISING_RESISTANCE' && x.anchor_pivot_ids.join(',')==='H5R,H15R'));
  });
  test('rising resistance closes through above its projected ray',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[5].high=130;rows[5].low=127;rows[5].open=127.8;rows[5].close=128;
    rows[15].high=140;rows[15].low=137;rows[15].open=137.8;rows[15].close=138;
    rows[20].high=151;rows[20].low=148;rows[20].open=149;rows[20].close=150;
    const pivots=[
      {pivot_id:'H5R',type:'SWING_HIGH',price:130,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED'},
      {pivot_id:'H15R',type:'SWING_HIGH',price:140,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED'}
    ];
    f.b2a.pivots=pivots.slice();f.b2b.raw_pivots=pivots.slice();f.b2b.sequence_history=pivots.map(p=>({...p,sequence_status:'ACCEPTED_AT_AVAILABILITY'}));
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.type==='RISING_RESISTANCE');
    assert.ok(line);
    assert.ok(line.events.some(x=>x.type==='CLOSE_THROUGH' && x.candle_time_ms===20*HOUR));
  });
  test('falling resistance uses symmetric high-pivot geometry',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    for(let i=0;i<rows.length;i++){
      let high=132, low=128, close=130;
      if(i===5){high=150;low=147;close=148;}
      if(i===15){high=140;low=137;close=138;}
      if(i===20){high=135.2;low=132.8;close=133.8;}
      if(i===25){high=130.2;low=127.8;close=128.8;}
      if(i===30){high=125.2;low=122.8;close=123.8;}
      rows[i].high=high; rows[i].low=low; rows[i].close=close; rows[i].open=close-0.2;
    }
    const fallingPivots=[
      {pivot_id:'H5',type:'SWING_HIGH',price:150,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED'},
      {pivot_id:'H15',type:'SWING_HIGH',price:140,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED'}
    ];
    f.b2a.pivots=fallingPivots; f.b2b.raw_pivots=fallingPivots; f.b2b.sequence_history=fallingPivots.map(p=>({...p,sequence_status:'ACCEPTED_AT_AVAILABILITY'}));
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.ok(r.lines.some(x=>x.type==='FALLING_RESISTANCE' && x.anchor_pivot_ids.join(',')==='H5,H15'));
  });
  test('prefix replay preserves already-available line geometry',()=>{
    const early=fixture(30), late=fixture(59);
    const a=B2H.analyze({...early,policy,timeframe:'1h',analysis_as_of_ms:early.asOf});
    const b=B2H.analyze({...late,policy,timeframe:'1h',analysis_as_of_ms:late.asOf});
    const x=a.lines.find(v=>v.anchor_pivot_ids.join(',')==='L5,L15');
    const y=b.lines.find(v=>v.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(x && y);
    assert.equal(x.line_id,y.line_id);
    assert.equal(x.slope_per_bar,y.slope_per_bar);
    assert.equal(x.available_at_ms,y.available_at_ms);
  });
  test('same input produces deterministic output',()=>{
    const f=fixture();
    const a=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const b=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(JSON.stringify(a),JSON.stringify(b));
  });
  test('inter-anchor close violations reject a false rising support line',()=>{
    const f=fixture();
    const c=f.snapshot.candles_by_timeframe['1h'][10];
    c.open=95;c.high=97;c.low=94;c.close=96;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.equal(r.lines.some(x=>x.anchor_pivot_ids.join(',')==='L5,L15'),false);
    assert.ok(r.diagnostics.rejections.INTER_ANCHOR_CLOSE_VIOLATION>=1);
  });
  test('inter-anchor close violations reject a false falling resistance line',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    for(let i=0;i<rows.length;i++){
      let high=132,low=128,close=130;
      if(i===5){high=150;low=147;close=148;}
      if(i===15){high=140;low=137;close=138;}
      rows[i].high=high;rows[i].low=low;rows[i].close=close;rows[i].open=close-0.2;
    }
    const p=[
      {pivot_id:'H5',type:'SWING_HIGH',price:150,source_time_ms:5*HOUR,confirmed_at_ms:7*HOUR,available_at_ms:7*HOUR+1000,sequence_status:'ACCEPTED_AT_AVAILABILITY'},
      {pivot_id:'H15',type:'SWING_HIGH',price:140,source_time_ms:15*HOUR,confirmed_at_ms:17*HOUR,available_at_ms:17*HOUR+1000,sequence_status:'ACCEPTED_AT_AVAILABILITY'}
    ];
    rows[10].open=155;rows[10].high=157;rows[10].low=154;rows[10].close=156;
    f.b2a.pivots=p.slice();f.b2b.raw_pivots=p.slice();f.b2b.sequence_history=p.slice();
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.equal(r.lines.some(x=>x.anchor_pivot_ids.join(',')==='H5,H15'),false);
    assert.ok(r.diagnostics.rejections.INTER_ANCHOR_CLOSE_VIOLATION>=1);
  });
  test('configured inter-anchor contact requirement rejects untested two-point lines',()=>{
    const f=fixture();
    const p={...policy,min_inter_anchor_touch_episodes:1};
    const r=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.equal(r.lines.some(x=>x.anchor_pivot_ids.join(',')==='L5,L15'),false);
    assert.ok(r.diagnostics.rejections.INTER_ANCHOR_TOUCHES_INSUFFICIENT>=1);
  });
  test('consecutive inter-anchor contacts count as one independent episode',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    for(const i of [10,11,12]){rows[i].low=104;rows[i].high=107;rows[i].open=106;rows[i].close=106.5;}
    const p={...policy,min_inter_anchor_touch_episodes:1};
    const r=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(line);
    assert.equal(line.inter_anchor_touch_episodes,1);
  });
  test('inter-anchor contacts need the configured bar separation to count twice',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[10].low=104;rows[10].high=107;rows[10].open=106;rows[10].close=106.5;
    rows[12].low=106;rows[12].high=109;rows[12].open=108;rows[12].close=108.5;
    const p={...policy,min_inter_anchor_touch_episodes:2};
    const r=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.lines.some(x=>x.anchor_pivot_ids.join(',')==='L5,L15'),false);
    assert.ok(r.diagnostics.rejections.INTER_ANCHOR_TOUCHES_INSUFFICIENT>=1);
  });
  test('inter-anchor contacts separated by the minimum bars count as independent',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[10].low=104;rows[10].high=107;rows[10].open=106;rows[10].close=106.5;
    rows[13].low=107;rows[13].high=110;rows[13].open=109;rows[13].close=109.5;
    const p={...policy,min_inter_anchor_touch_episodes:2};
    const r=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(line);
    assert.equal(line.inter_anchor_touch_episodes,2);
  });
  test('independent contacts count episodes, not consecutive candles',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    for(const i of [21,22]){rows[i].low=115;rows[i].high=118;rows[i].open=117;rows[i].close=117.5;}
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(line.independent_touch_count>=3);
    assert.equal(line.events.filter(x=>x.type==='THIRD_TOUCH_CONFIRMED').length,1);
    const firstEpisode=line.events.filter(x=>['WICK_TOUCH','LINE_CONTACT'].includes(x.type) && x.candle_time_ms>=20*HOUR && x.candle_time_ms<=22*HOUR);
    assert.equal(firstEpisode.length,1);
    const third=line.events.find(x=>x.type==='THIRD_TOUCH_CONFIRMED');
    assert.equal(third.available_at_ms,21*HOUR+1000);
  });
  test('close-through and reclaim are separate causal events',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    rows[20].open=115;rows[20].high=116;rows[20].low=109;rows[20].close=110;
    rows[21].open=118;rows[21].high=124;rows[21].low=117;rows[21].close=122;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(line.events.some(x=>x.type==='CLOSE_THROUGH'));
    assert.ok(line.events.some(x=>x.type==='INVALIDATED'));
    assert.ok(line.events.some(x=>x.type==='RECLAIM'));
    const br=line.events.find(x=>x.type==='CLOSE_THROUGH');
    const rc=line.events.find(x=>x.type==='RECLAIM');
    assert.ok(rc.available_at_ms>br.available_at_ms);
  });
  test('line expires at its configured lifetime boundary',()=>{
    const f=fixture();
    const p={...policy,max_line_lifetime_bars:20};
    const r=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.equal(line.state,'EXPIRED');
    assert.ok(!r.current_lines.some(x=>x.line_id===line.line_id));
    assert.ok(r.candidate_lines.some(x=>x.line_id===line.line_id&&x.current_selection_status==='INELIGIBLE_STATE'));
    assert.ok(line.events.some(x=>x.type==='EXPIRED' && x.available_at_ms===36*HOUR+1000));
  });
  test('near-line approach is not mislabeled as a wick touch',()=>{
    const f=fixture();
    const c=f.snapshot.candles_by_timeframe['1h'][20];
    c.low=120;c.high=122;c.open=121;c.close=121.5;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const line=r.lines.find(x=>x.anchor_pivot_ids.join(',')==='L5,L15');
    assert.ok(line.events.some(x=>x.type==='NEAR_LINE'));
    assert.equal(line.events.some(x=>x.type==='WICK_TOUCH' && x.candle_time_ms===20*HOUR),false);
  });
  test('future B2B pivots are ignored until their availability cutoff',()=>{
    const f=fixture(30);
    const baseline=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const future={pivot_id:'L40',type:'SWING_LOW',price:140,source_time_ms:40*HOUR,
      confirmed_at_ms:42*HOUR,available_at_ms:42*HOUR+1000,sequence_status:'ACCEPTED_AT_AVAILABILITY'};
    f.b2b.sequence_history.push(future);
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.equal(r.diagnostics.pivot_count,2);
    assert.equal(r.lines.some(x=>x.anchor_pivot_ids.includes('L40')),false);
    assert.equal(JSON.stringify(r),JSON.stringify(baseline));
  });
  test('ambiguous raw pivots are retained as evidence but excluded from lines',()=>{
    const f=fixture();
    const p={pivot_id:'AMB25',type:'SWING_LOW',price:119.8,source_time_ms:25*HOUR,
      confirmed_at_ms:27*HOUR,available_at_ms:27*HOUR+1000,sequence_status:'AMBIGUOUS_FOR_SEQUENCE'};
    f.b2a.pivots.push(p);f.b2b.raw_pivots.push(p);
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'VALID');
    assert.equal(r.diagnostics.pivot_count,2);
    assert.equal(r.lines.some(x=>x.anchor_pivot_ids.includes('AMB25')),false);
  });
  test('mismatched B2A snapshot fails closed',()=>{
    const f=fixture();f.b2a.snapshot_id='other';
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'BLOCKED');
    assert.equal(r.lines.length,0);
  });
  test('candidate cap and ranking are deterministic',()=>{
    const f=fixture();
    const rows=f.snapshot.candles_by_timeframe['1h'];
    const pivots=[];
    for(let n=0;n<12;n++){
      const i=4+n*4,price=100+n*2,c=rows[i];
      c.low=price;c.open=price+1;c.close=price+2;c.high=price+4;
      pivots.push({pivot_id:'CAP'+n,type:'SWING_LOW',price,source_time_ms:i*HOUR,
        confirmed_at_ms:(i+2)*HOUR,available_at_ms:(i+2)*HOUR+1000,sequence_status:'ACCEPTED_AT_AVAILABILITY'});
    }
    f.b2a.pivots=pivots.slice();f.b2b.raw_pivots=pivots.slice();f.b2b.sequence_history=pivots.slice();
    const p={...policy,max_pivots_per_side:12,max_active_lines_per_side:3,min_anchor_separation_bars:4};
    const a=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    const b=B2H.analyze({...f,policy:p,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(a.status,'VALID');
    assert.equal(a.lines.length,3);
    assert.equal(JSON.stringify(a.lines.map(x=>x.line_id)),JSON.stringify(b.lines.map(x=>x.line_id)));
    assert.ok(a.candidate_lines.length>=a.lines.length);
    assert.deepEqual(a.current_lines,b.current_lines);
    for(const side of ['SUPPORT','RESISTANCE']) {
      const expected=a.candidate_lines.filter(x=>x.type.endsWith('_'+side)&&['ACTIVE','THIRD_TOUCH_CONFIRMED','RECLAIMED'].includes(x.state)).slice(0,p.max_active_lines_per_side);
      assert.deepEqual(a.current_lines.filter(x=>x.type.endsWith('_'+side)).map(x=>x.line_id),expected.map(x=>x.line_id));
    }
    assert.ok(a.current_lines.every(x=>x.current_selection_status==='SELECTED'));
  });
  test('B2A pivot price must match its source candle extreme',()=>{
    const f=fixture();f.b2a.pivots[0].price+=1;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2A_PIVOT_PRICE_MISMATCH');
  });
  test('B2A pivots confirmed after the snapshot cutoff fail closed',()=>{
    const f=fixture();
    f.b2a.pivots[0].confirmed_at_ms=f.asOf;
    f.b2a.pivots[0].available_at_ms=f.asOf+policy.finality_safety_lag_ms;
    f.b2b.raw_pivots[0].confirmed_at_ms=f.asOf;
    f.b2b.raw_pivots[0].available_at_ms=f.asOf+policy.finality_safety_lag_ms;
    f.b2b.sequence_history[0].confirmed_at_ms=f.asOf;
    f.b2b.sequence_history[0].available_at_ms=f.asOf+policy.finality_safety_lag_ms;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2A_PIVOT_AVAILABLE_AFTER_CUTOFF');
  });
  test('B2A pivot source candle must exist in the admitted snapshot',()=>{
    const f=fixture();f.b2a.pivots[0].source_time_ms=10*HOUR+1000;f.b2a.pivots[0].confirmed_at_ms=11*HOUR;f.b2a.pivots[0].available_at_ms=11*HOUR+1000;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2A_PIVOT_SOURCE_CANDLE_MISSING');
  });
  test('B2B raw pivot set must exactly match B2A pivots',()=>{
    const f=fixture();f.b2b.raw_pivots.pop();
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2B_RAW_PIVOT_SET_INCOMPLETE');
  });
  test('B2B sequence history must be causally ordered',()=>{
    const f=fixture();f.b2b.sequence_history.reverse();
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2B_PIVOT_CAUSAL_ORDER_INVALID');
  });
  test('candle gaps fail closed before geometry generation',()=>{
    const f=fixture();f.snapshot.candles_by_timeframe['1h'].splice(10,1);
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'CANDLE_GAP_OR_OVERLAP');
  });
  test('B2A pivots confirmed after the cutoff fail closed',()=>{
    const f=fixture();f.b2a.pivots[0].confirmed_at_ms=f.asOf+HOUR;f.b2a.pivots[0].available_at_ms=f.asOf+HOUR+1000;
    f.b2b.raw_pivots[0].confirmed_at_ms=f.b2a.pivots[0].confirmed_at_ms;f.b2b.raw_pivots[0].available_at_ms=f.b2a.pivots[0].available_at_ms;
    f.b2b.sequence_history[0].confirmed_at_ms=f.b2a.pivots[0].confirmed_at_ms;f.b2b.sequence_history[0].available_at_ms=f.b2a.pivots[0].available_at_ms;
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2A_PIVOT_AVAILABLE_AFTER_CUTOFF');
  });
  test('accepted raw pivots cannot be omitted from B2B sequence history',()=>{
    const f=fixture();f.b2b.sequence_history.pop();
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(r.status,'INVALID');
    assert.equal(r.admission.reasons[0].code,'B2B_SEQUENCE_HISTORY_INCOMPLETE');
  });
  test('input is not mutated and output is immutable',()=>{
    const f=fixture(); const before=JSON.stringify(f);
    const r=B2H.analyze({...f,policy,timeframe:'1h',analysis_as_of_ms:f.asOf});
    assert.equal(JSON.stringify(f),before);
    assert.ok(Object.isFrozen(r) && Object.isFrozen(r.lines));
  });
  process.stdout.write('B2-H tests: '+passed+'/37 PASS\n');
}
run();
