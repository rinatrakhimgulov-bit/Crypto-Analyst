'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { runStructure, runZones, STEP, LAG, QUALITY } = require('./shadow_context_replay_base.cjs');
const { analyze: analyzeH } = require('../src/analysis/b2h-trendline-engine.js');
const B2I = require('../src/analysis/b2i-chart-pattern-engine.js');

const DATA_DIR = process.env.SHADOW_REPLAY_DATA_DIR || 'shadow_recent_data';
const BYBIT_REPOSITORY = 'mestoness/btc-eth-candles-history';
const BYBIT_COMMIT = '9ca04178df06ce649f00779a49e11094fe5b1c70';
const BYBIT_RAW_BASE = 'https://raw.githubusercontent.com/' + BYBIT_REPOSITORY + '/' + BYBIT_COMMIT + '/';
const FILES = {
  BTCUSDT: { '1h': 'BTCUSDT_60.csv', '4h': 'BTCUSDT_240.csv', '1d': 'BTCUSDT_D.csv' },
  ETHUSDT: { '1h': 'ETHUSDT_60.csv', '4h': 'ETHUSDT_240.csv', '1d': 'ETHUSDT_D.csv' }
};
const K = { '1h': 6, '4h': 6, '1d': 4 };
const WINDOW = 260;
const POLICY_H = {
  version: 'b2h-trendln-benchmark-v1',
  b1_contract_version: '1.1.0',
  b1_validator_version: '1.1.0',
  b1_quality_policy_version: QUALITY,
  b2a_engine_version: '2.0.0-b2a',
  b2a_policy_version: 'b2a-causal-swing-v1',
  b2b_engine_version: '2.2.0-b2b',
  b2b_policy_version: 'b2b-swing-sequence-v3',
  atr_period: 14,
  max_pivots_per_side: 16,
  max_anchor_age_bars: 160,
  min_anchor_separation_bars: 5,
  max_active_lines_per_side: 4,
  min_touch_episode_bars: 3,
  min_inter_anchor_touch_episodes: 1,
  max_line_lifetime_bars: 200,
  max_slope_atr_per_bar: 0.10,
  touch_tolerance_atr: 0.35,
  break_buffer_atr: 0.25,
  near_line_atr: 0.75,
  finality_safety_lag_ms: LAG
};
const OUT_HTML = 'stage_b_structure_manual_review_workbench.html';
const OUT_KEY = 'stage_b_structure_manual_review_answer_key.json';
const OUT_META = 'stage_b_structure_manual_review_metadata.json';

function assert(ok, message) { if (!ok) throw new Error(message); }
function sha256(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c])); }
function cell(s) { return '"' + String(s ?? '').replace(/"/g, '""') + '"'; }
async function loadCsv(symbol, timeframe, source) {
  const filename = FILES[symbol][timeframe];
  let csv;
  if (source === 'binance') {
    const full = path.join(DATA_DIR, filename);
    assert(fs.existsSync(full), 'MISSING_SERIES:' + full);
    csv = fs.readFileSync(full, 'utf8');
  } else {
    const response = await fetch(BYBIT_RAW_BASE + filename);
    assert(response.ok, 'BYBIT_ARCHIVE_FETCH_FAILED:' + filename + ':' + response.status);
    csv = await response.text();
  }
  const lines = csv.trim().split(/\r?\n/);
  const rows = lines.slice(1).filter(Boolean).map((line, i) => {
    const p = line.split(',').map(Number);
    assert(p.length >= 7 && p.every(Number.isFinite), 'INVALID_ROW:' + filename + ':' + i);
    const [open_time_ms, open, high, low, close, volume_base, volume_quote] = p;
    return { open_time_ms, close_time_ms: open_time_ms + STEP[timeframe],
      open, high, low, close, volume_base, volume_quote };
  });
  let invalid = 0, duplicates = 0, gaps = 0, offGrid = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Number.isSafeInteger(r.open_time_ms) || r.open <= 0 || r.low <= 0 ||
        r.high < Math.max(r.open, r.close, r.low) || r.low > Math.min(r.open, r.close, r.high) ||
        r.volume_base < 0 || r.volume_quote < 0) invalid++;
    if (r.open_time_ms % STEP[timeframe] !== 0) offGrid++;
    if (i) {
      const d = r.open_time_ms - rows[i - 1].open_time_ms;
      if (d === 0) duplicates++;
      else if (d !== STEP[timeframe]) gaps++;
    }
  }
  assert(!invalid && !duplicates && !gaps && !offGrid,
    'SERIES_INTEGRITY_FAILED:' + JSON.stringify({ filename, invalid, duplicates, gaps, offGrid }));
  assert(rows.length > WINDOW + K[timeframe] * WINDOW, 'INSUFFICIENT_REVIEW_SERIES:' + filename);
  return { rows, filename, sha256: sha256(csv), integrity: {
    rows: rows.length, invalid, duplicates, gaps, off_grid: offGrid,
    start: new Date(rows[0].open_time_ms).toISOString(),
    end: new Date(rows[rows.length - 1].open_time_ms).toISOString()
  } };
}
function svg(bars) {
  const W=1040,H=360,L=12,R=78,T=12,B=26;
  const hi=Math.max(...bars.map(x=>x.high)), lo=Math.min(...bars.map(x=>x.low));
  const span=Math.max(hi-lo,1e-9), step=(W-L-R)/bars.length, cw=Math.max(1,step*.62);
  const y=v=>T+(hi-v)/span*(H-T-B);
  let out='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Closed-candle price chart">';
  for(let i=0;i<=4;i++){
    const yy=T+i*(H-T-B)/4, price=hi-i*span/4;
    out+='<path d="M'+L+' '+yy+'H'+(W-R)+'" stroke="#29384a" stroke-width="1"/>';
    out+='<text x="'+(W-4)+'" y="'+(yy+4)+'" fill="#aab8ca" font-size="12" text-anchor="end">'+price.toFixed(hi>1000?0:2)+'</text>';
  }
  bars.forEach((c,i)=>{
    const x=L+i*step+step/2, color=c.close>=c.open?'#39c98a':'#ed6a72';
    const top=y(Math.max(c.open,c.close)), bot=y(Math.min(c.open,c.close));
    out+='<path d="M'+x+' '+y(c.high)+'V'+y(c.low)+'" stroke="'+color+'" stroke-width="1.2"/>';
    out+='<rect x="'+(x-cw/2)+'" y="'+top+'" width="'+cw+'" height="'+Math.max(1,bot-top)+'" fill="'+color+'"/>';
    if(i%20===0){
      out+='<text x="'+x+'" y="'+(H-6)+'" fill="#aab8ca" font-size="10" text-anchor="middle">'+i+'</text>';
    }
  });
  out+='<text x="'+L+'" y="'+(H-6)+'" fill="#aab8ca" font-size="10">'+new Date(bars[0].open_time_ms).toISOString().slice(0,10)+'</text>';
  out+='<text x="'+(W-R)+'" y="'+(H-6)+'" fill="#aab8ca" font-size="10" text-anchor="end">'+new Date(bars[bars.length-1].open_time_ms).toISOString().slice(0,10)+'</text></svg>';
  return out;
}
function makeCard(sample) {
  return '<section class="card" data-id="'+esc(sample.sample_id)+'" data-source="'+esc(sample.source)+'">'+
    '<div class="meta">'+esc(sample.sample_id)+' · '+esc(sample.source)+' · '+esc(sample.symbol)+' · '+esc(sample.timeframe)+' · cutoff '+esc(sample.cutoff_utc)+'</div>'+
    '<p class="hint">Only closed candles through this cutoff are shown. Candle indices are printed along the bottom (0–259).</p>'+
    svg(sample.bars)+
    '<div class="grid">'+
    '<label>Overall structure<select data-field="structure"><option value="">Not reviewed</option><option>UP</option><option>DOWN</option><option>RANGE</option><option>TRANSITION</option><option>UNESTABLISHED</option><option>UNCLEAR</option></select></label>'+
    '<label>Confidence (1–5)<select data-field="confidence"><option value="">Select</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>'+
    '<label>Swing highs (bar indices, comma-separated)<input data-field="swing_high_indices" placeholder="e.g. 24, 61, 103; NONE or UNCLEAR"></label>'+
    '<label>Swing lows (bar indices, comma-separated)<input data-field="swing_low_indices" placeholder="e.g. 38, 77, 121; NONE or UNCLEAR"></label>'+
    '<label>Structure event<select data-field="structure_event"><option value="">Not reviewed</option><option>NONE</option><option>BULLISH_BOS</option><option>BEARISH_BOS</option><option>BULLISH_CHOCH</option><option>BEARISH_CHOCH</option><option>UNCLEAR</option></select></label>'+
    '<label>Event candle index<input data-field="structure_event_index" placeholder="0–259; required if event is not NONE/UNCLEAR"></label>'+
    '<label>Support zones (low-high; separate with semicolons)<input data-field="support_zones" placeholder="e.g. 64200-64600; NONE or UNCLEAR"></label>'+
    '<label>Resistance zones (low-high; separate with semicolons)<input data-field="resistance_zones" placeholder="e.g. 65900-66300; NONE or UNCLEAR"></label>'+
    '<label>Rising support rays (anchor index pairs, separate with semicolons)<input data-field="rising_support_rays" placeholder="e.g. 24-61; NONE or UNCLEAR"></label>'+
    '<label>Falling resistance rays (anchor index pairs, separate with semicolons)<input data-field="falling_resistance_rays" placeholder="e.g. 31-72; NONE or UNCLEAR"></label>'+
    '<label>Falling support rays (anchor index pairs, separate with semicolons)<input data-field="falling_support_rays" placeholder="e.g. 40-88; NONE or UNCLEAR"></label>'+
    '<label>Rising resistance rays (anchor index pairs, separate with semicolons)<input data-field="rising_resistance_rays" placeholder="e.g. 18-56; NONE or UNCLEAR"></label>'+
    '<label>Channel types (all observed, separate with semicolons)<input data-field="channel_types" placeholder="RISING_CHANNEL; RANGE_CHANNEL; or NONE"></label>'+
    '<label>Geometric formations (all observed, separate with semicolons)<input data-field="geometric_patterns" placeholder="SYMMETRICAL_TRIANGLE; RISING_WEDGE; or NONE"></label>'+
    '<label>Trendline status<select data-field="trendline_status"><option value="">Not reviewed</option><option>NONE</option><option>VALID_SUPPORT</option><option>VALID_RESISTANCE</option><option>BOTH</option><option>WICK_ONLY_TEST</option><option>CLOSE_BREAK</option><option>RECLAIMED</option><option>UNCLEAR</option></select></label>'+
    '<label>Trendline confidence (1–5)<select data-field="trendline_confidence"><option value="">Select</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>'+
    '<label>Breakout/retest<select data-field="breakout_retest"><option value="">Not reviewed</option><option>NONE</option><option>BULLISH_BREAKOUT</option><option>BEARISH_BREAKOUT</option><option>SUCCESSFUL_RETEST</option><option>FAILED_RETEST</option><option>WAITING_RETEST</option><option>FALSE_BREAKOUT</option><option>UNCLEAR</option></select></label>'+
    '<label>Breakout/retest candle index<input data-field="breakout_retest_index" placeholder="0–259; required if event is not NONE/UNCLEAR"></label>'+
    '<label>Reviewer<input data-field="reviewer" placeholder="Initials"></label>'+
    '<label class="wide">Evidence / notes<textarea data-field="notes" placeholder="Describe swing sequence, level boundaries, ray anchors, channel boundaries, triangle/wedge geometry, candle-close break, retest and uncertainty."></textarea></label>'+
    '</div></section>';
}
function makeHtml(samples) {
  const cards=samples.map(makeCard).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stage B blinded structure review</title>'+
  '<style>:root{color-scheme:dark;font:15px system-ui;background:#10151d;color:#e8edf5}*{box-sizing:border-box}body{margin:0 auto;padding:12px;max-width:1120px}header{position:sticky;top:0;background:#10151df2;padding:12px 0;border-bottom:1px solid #344052;z-index:2}h1{font-size:20px;margin:0 0 6px}.muted,.meta,.hint{color:#aab8ca;font-size:12px}.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}button{padding:9px 13px;background:#233247;color:white;border:1px solid #52647a;border-radius:8px}.card{background:#171f2b;border:1px solid #344052;border-radius:12px;padding:12px;margin:14px 0}.meta{margin-bottom:6px}svg{display:block;width:100%;height:auto;background:#0d131b;border-radius:8px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}label{font-size:12px;color:#aab8ca}select,input,textarea{width:100%;margin-top:4px;padding:9px;background:#0e1621;color:#f2f5f9;border:1px solid #46566b;border-radius:7px;font:inherit}textarea{min-height:64px}.wide{grid-column:1/-1}@media(max-width:680px){header{position:static}.grid{grid-template-columns:1fr 1fr}.wide{grid-column:1/-1}}</style></head><body>'+
  '<header><h1>Stage B · blinded manual structure review</h1><div class="muted">'+samples.length+' charts · BTC/ETH · 1H/4H/1D · separate Bybit USDT-M and Binance USD-M archives · model outputs hidden. The answer key is a separate artifact and must stay sealed until annotations are frozen.</div><div class="toolbar"><button id="export">Export annotations CSV</button><button id="clear">Clear local annotations</button><span id="status">0 / '+samples.length+' reviewed</span></div></header><main>'+cards+'</main>'+
  '<script>const KEY="stageBStructureReviewV2";let saved={};try{saved=JSON.parse(localStorage.getItem(KEY)||"{}");}catch(e){}const cards=[...document.querySelectorAll(".card")];function read(c){const o={};c.querySelectorAll("[data-field]").forEach(x=>o[x.dataset.field]=x.value);return o;}function write(c,o){c.querySelectorAll("[data-field]").forEach(x=>{if(o&&o[x.dataset.field]!=null)x.value=o[x.dataset.field];});}function state(){const s={};cards.forEach(c=>s[c.dataset.id]=read(c));return s;}function persist(){saved=state();try{localStorage.setItem(KEY,JSON.stringify(saved));}catch(e){}update();}function update(){const required=["structure","confidence","reviewer","swing_high_indices","swing_low_indices","structure_event","support_zones","resistance_zones","rising_support_rays","falling_support_rays","rising_resistance_rays","falling_resistance_rays","trendline_status","trendline_confidence","channel_types","geometric_patterns","breakout_retest"];const answered=v=>v!=null&&String(v).trim()!=="";const noneOrUnclear=v=>["NONE","UNCLEAR","AMBIGUOUS","UNSCORABLE"].includes(String(v||"").trim().toUpperCase());const validIndex=v=>/^\\d+$/.test(String(v||"").trim())&&Number(v)>=0&&Number(v)<=259;const complete=s=>required.every(k=>answered(s[k]))&&(noneOrUnclear(s.structure_event)||validIndex(s.structure_event_index))&&(noneOrUnclear(s.breakout_retest)||validIndex(s.breakout_retest_index));const n=cards.filter(c=>complete(read(c))).length;document.getElementById("status").textContent=n+" / "+cards.length+" fully reviewed";}cards.forEach(c=>{write(c,saved[c.dataset.id]||{});c.addEventListener("input",persist);c.addEventListener("change",persist);});update();document.getElementById("export").onclick=()=>{const cols=["sample_id","source","structure","confidence","swing_high_indices","swing_low_indices","structure_event","structure_event_index","support_zones","resistance_zones","rising_support_rays","falling_resistance_rays","falling_support_rays","rising_resistance_rays","channel_types","geometric_patterns","trendline_status","trendline_confidence","breakout_retest","breakout_retest_index","reviewer","notes"];const rows=[cols.map(q=>"\\""+q+"\\"").join(",")];cards.forEach(c=>{const s=read(c);rows.push([c.dataset.id,c.dataset.source,...cols.slice(2).map(k=>s[k]||"")].map(v=>"\\""+String(v).replace(/"/g,"\\"\\"")+"\\"").join(","));});const blob=new Blob([rows.join("\\n")],"text/csv;charset=utf-8");const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="stage_b_structure_manual_annotations.csv";a.click();URL.revokeObjectURL(a.href);};document.getElementById("clear").onclick=()=>{if(confirm("Clear all locally saved annotations?")){saved={};cards.forEach(c=>c.querySelectorAll("[data-field]").forEach(x=>x.value=""));persist();}};</script></body></html>';
}
async function main() {
  const samples=[], answerKey=[], metadata={};
  for (const source of ['bybit','binance']) {
    metadata[source]={};
    for (const symbol of Object.keys(FILES)) {
      metadata[source][symbol]={};
      for (const timeframe of ['1h','4h','1d']) {
      const loaded=await loadCsv(symbol,timeframe,source), rows=loaded.rows;
      metadata[source][symbol][timeframe]={filename:loaded.filename,sha256:loaded.sha256,...loaded.integrity};
      const count=K[timeframe], maxEnd=rows.length-1, minEnd=WINDOW-1;
      const used=[];
      for(let i=0;i<count;i++){
        const target=Math.floor(minEnd+(maxEnd-minEnd)*(i+1)/(count+1));
        let end=target;
        while(used.some(x=>Math.abs(x-end)<WINDOW) && end<maxEnd) end++;
        if(used.some(x=>Math.abs(x-end)<WINDOW)) end=target;
        assert(end>=WINDOW-1 && end<rows.length,'SAMPLE_CUTOFF_INVALID');
        used.push(end);
        const bars=rows.slice(end-WINDOW+1,end+1);
        const cutoff=rows[end].close_time_ms+LAG;
        const sampleId=crypto.createHash('sha256').update('stage-b-blind-structure-v1|'+source+'|'+symbol+'|'+timeframe+'|'+cutoff).digest('hex').slice(0,12).toUpperCase();
        const providerId=source==='binance'?'binance-um-archive':'bybit-v5-rest-archive';
        const structure=runStructure(bars,symbol,timeframe,cutoff,'manual-review:'+sampleId,2,providerId,source);
        samples.push({sample_id:sampleId,source,symbol,timeframe,cutoff_utc:new Date(cutoff).toISOString(),bars});
        const zones=runZones(structure,symbol,timeframe);
        const trendlines=analyzeH({
          policy: POLICY_H, snapshot: structure.snapshot, quality_report: structure.quality,
          b2a_result: structure.a, b2b_result: structure.b,
          timeframe, analysis_as_of_ms: cutoff
        });
        assert(trendlines.status==='VALID','B2H_REVIEW_ENGINE_BLOCKED:'+JSON.stringify(trendlines.admission));
        const geometricPatterns=B2I.analyze({
          policy: {
            version:'b2i-geometric-patterns-v1',
            b1_quality_policy_version:QUALITY,
            b2h_engine_version:trendlines.engine_version,
            b2h_policy_version:trendlines.policy_version,
            finality_safety_lag_ms:LAG,
            parallel_slope_tolerance_atr_per_bar:0.02,
            flat_slope_threshold_atr_per_bar:0.015,
            min_channel_width_atr:2,
            max_channel_width_atr:20,
            max_channel_width_drift_ratio:0.25,
            max_formation_width_ratio:0.70,
            min_common_observation_bars:5,
            min_apex_bars:5,
            max_apex_bars:80,
            break_buffer_atr:0.25
          },
          snapshot:structure.snapshot,quality_report:structure.quality,
          b2h_result:trendlines,analysis_as_of_ms:cutoff,timeframe
        });
        assert(geometricPatterns.status==='VALID','B2I_REVIEW_ENGINE_BLOCKED:'+JSON.stringify(geometricPatterns.admission));
        answerKey.push({
          sample_id:sampleId,source,symbol,timeframe,analysis_as_of_ms:cutoff,
          bar_times:bars.map(bar=>({open_time_ms:bar.open_time_ms,close_time_ms:bar.close_time_ms})),
          bar_ohlc:bars.map(bar=>({open:bar.open,high:bar.high,low:bar.low,close:bar.close})),
          engine_versions:{b2a:structure.a.engine_version,b2c:structure.c.engine_version,b2d:zones.d.engine_version,b2e:zones.e.engine_version,b2h:trendlines.engine_version,b2i:geometricPatterns.engine_version},
          statuses:{b2a:structure.a.status,b2c:structure.c.status,b2d:zones.d.status,b2e:zones.e.status,b2h:trendlines.status,b2i:geometricPatterns.status},
          b2a:{pivots:structure.a.pivots,admission:structure.a.admission},
          b2b:{raw_pivots:structure.c.raw_pivots,active_pivots:structure.c.pivots},
          b2c:{structure_state:structure.c.structure_state,events:structure.c.events,admission:structure.c.admission},
          b2d:{zones:zones.d.zones,candidate_levels:zones.d.candidate_levels,admission:zones.d.admission},
          b2e:{lifecycles:zones.e.lifecycles,unmatched_breakouts:zones.e.unmatched_breakouts,admission:zones.e.admission},
          b2h:{lines:trendlines.lines,diagnostics:trendlines.diagnostics,admission:trendlines.admission},
          b2i:{channels:geometricPatterns.channels,formations:geometricPatterns.formations,diagnostics:geometricPatterns.diagnostics,admission:geometricPatterns.admission},
          provenance:{synthetic_b1_wrapper:true,provider_id:providerId,venue:source,dataset_repository:source==='bybit'?BYBIT_REPOSITORY:'Binance official USD-M futures archive',dataset_commit:source==='bybit'?BYBIT_COMMIT:null,source_file:loaded.filename,source_sha256:loaded.sha256}
        });
      }
    }
    }
  }
  samples.sort((a,b)=>a.sample_id.localeCompare(b.sample_id));
  answerKey.sort((a,b)=>a.sample_id.localeCompare(b.sample_id));
  fs.writeFileSync(OUT_HTML,makeHtml(samples));
  fs.writeFileSync(OUT_KEY,JSON.stringify({version:'stage-b-blind-answer-key-v2',generated_at:new Date().toISOString(),samples:answerKey},null,2)+'\n');
  fs.writeFileSync(OUT_META,JSON.stringify({version:'stage-b-blind-structure-review-v2',sample_count:samples.length,chart_bars:WINDOW,dataset:'Separate pinned Bybit USDT-M and Binance official USD-M archives; SHA-256 per normalized CSV',timeframes:K,source_metadata:metadata,labels_hidden_from_workbench:true,answer_key_separate_artifact:true,limitations:['Manual labels are not yet collected.','B1 admission in the answer-key replay is a synthetic archive wrapper.','This is a blinded annotation pack, not a validation result.']},null,2)+'\n');
  console.log(JSON.stringify({samples:samples.length,html:OUT_HTML,answer_key:OUT_KEY,metadata:OUT_META,series:metadata},null,2));
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
