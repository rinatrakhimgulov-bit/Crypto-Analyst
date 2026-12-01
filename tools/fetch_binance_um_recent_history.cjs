'use strict';

const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');

const BASE_URL='https://data.binance.vision/data/futures/um';
const OUT_DIR=process.env.SHADOW_REPLAY_DATA_DIR||'shadow_recent_data';
const WARMUP_BARS=400;
const BUFFER_BARS={ '1h':20, '4h':20, '1d':20 };
const SERIES=[
  {symbol:'BTCUSDT',timeframe:'1h',interval:'1h',step_ms:3600000,target_bars:27712},
  {symbol:'BTCUSDT',timeframe:'4h',interval:'4h',step_ms:14400000,target_bars:6913},
  {symbol:'BTCUSDT',timeframe:'1d',interval:'1d',step_ms:86400000,target_bars:1135},
  {symbol:'ETHUSDT',timeframe:'1h',interval:'1h',step_ms:3600000,target_bars:27712},
  {symbol:'ETHUSDT',timeframe:'4h',interval:'4h',step_ms:14400000,target_bars:6913},
  {symbol:'ETHUSDT',timeframe:'1d',interval:'1d',step_ms:86400000,target_bars:1135}
];
function assert(condition,message){if(!condition)throw new Error(message);}
function ymd(date){return date.toISOString().slice(0,10);}
function monthKey(date){return date.toISOString().slice(0,7);}
function shiftMonth(date,delta){return new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+delta,1));}
function parseArchiveCsv(csv,stepMs,serverTimeMs){
  const rows=[];
  for(const line of csv.trim().split(/\r?\n/)){
    if(!line)continue;
    const p=line.split(',');
    const openTime=Number(p[0]);
    if(!Number.isSafeInteger(openTime))continue; // optional CSV header
    assert(p.length>=8,'BINANCE_ARCHIVE_ROW_TOO_SHORT');
    const closeTime=Number(p[6]);
    const values=[p[1],p[2],p[3],p[4],p[5],p[7]].map(Number);
    assert(Number.isSafeInteger(closeTime)&&values.every(Number.isFinite),'BINANCE_ARCHIVE_ROW_INVALID');
    assert(closeTime===openTime+stepMs-1,'BINANCE_ARCHIVE_INTERVAL_MISMATCH');
    if(closeTime+500>serverTimeMs)continue;
    rows.push({open_time_ms:openTime,close_time_ms:openTime+stepMs,
      open:values[0],high:values[1],low:values[2],close:values[3],
      volume_base:values[4],volume_quote:values[5]});
  }
  return rows.sort((a,b)=>a.open_time_ms-b.open_time_ms);
}
function validateRows(rows,expectedCount,stepMs,label){
  assert(rows.length>=expectedCount,label+'_INSUFFICIENT_CLOSED_ROWS:'+rows.length+'/'+expectedCount);
  const selected=rows.slice(-expectedCount),seen=new Set();
  for(let i=0;i<selected.length;i++){
    const c=selected[i];
    assert(c.open_time_ms%stepMs===0,label+'_OFF_GRID:'+c.open_time_ms);
    assert(!seen.has(c.open_time_ms),label+'_DUPLICATE:'+c.open_time_ms);seen.add(c.open_time_ms);
    assert([c.open,c.high,c.low,c.close,c.volume_base,c.volume_quote].every(Number.isFinite),label+'_NON_FINITE');
    assert(c.open>0&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high),label+'_OHLC_INVALID');
    if(i)assert(c.open_time_ms-selected[i-1].open_time_ms===stepMs,label+'_GAP:'+(selected[i-1].open_time_ms)+'->'+c.open_time_ms);
  }
  return selected;
}
async function fetchBytes(url){
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
    try{
      const response=await fetch(url,{headers:{'User-Agent':'Crypto-Analyst-Research-Archive/1.0'},signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw new Error('HTTP_'+response.status+' '+url);
      return Buffer.from(await response.arrayBuffer());
    }catch(error){
      lastError=error;
      if(String(error&&error.message).includes('HTTP_404'))break;
      if(attempt<2)await new Promise(r=>setTimeout(r,300*(attempt+1)));
    }
  }
  throw lastError;
}
async function fetchVerifiedZip(relativePath){
  const zipUrl=BASE_URL+'/'+relativePath;
  const [zip,checksumBytes]=await Promise.all([fetchBytes(zipUrl),fetchBytes(zipUrl+'.CHECKSUM')]);
  const checksumText=checksumBytes.toString('utf8').trim();
  const expected=(checksumText.match(/[a-f0-9]{64}/i)||[])[0];
  assert(expected,'BINANCE_ARCHIVE_CHECKSUM_FORMAT_INVALID '+relativePath);
  const actual=crypto.createHash('sha256').update(zip).digest('hex');
  assert(actual.toLowerCase()===expected.toLowerCase(),'BINANCE_ARCHIVE_CHECKSUM_MISMATCH '+relativePath);
  const temp=path.join(OUT_DIR,'.archive-'+crypto.createHash('sha1').update(relativePath).digest('hex')+'.zip');
  fs.writeFileSync(temp,zip);
  let csv;
  try{csv=execFileSync('unzip',['-p',temp],{encoding:'utf8',maxBuffer:64*1024*1024});}
  finally{fs.rmSync(temp,{force:true});}
  return {csv,sha256:actual,url:zipUrl,bytes:zip.length};
}
function archivePlan(series,now){
  const total=WARMUP_BARS+series.target_bars+BUFFER_BARS[series.timeframe];
  const startMs=Math.floor((now-total*series.step_ms)/series.step_ms)*series.step_ms;
  const startDate=new Date(startMs);
  const currentMonth=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  // Monthly ZIPs for the preceding month may not exist during the first week.
  // Use official daily ZIPs during that publication window; preserve SHA-256 verification.
  const monthlyBoundary=now.getUTCDate()<=7?shiftMonth(currentMonth,-1):currentMonth;
  const months=[];
  for(let d=shiftMonth(startDate,0);d<monthlyBoundary;d=shiftMonth(d,1))months.push(new Date(d));
  const days=[];
  const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  const latestPublishedDay=today-86400000;
  for(let t=Math.max(monthlyBoundary.getTime(),shiftMonth(startDate,0).getTime());t<latestPublishedDay;t+=86400000)days.push(new Date(t));
  return {total,startMs,months,days};
}
async function fetchSeries(series,now){
  const plan=archivePlan(series,now);
  const tasks=[
    ...plan.months.map(date=>{
      const ym=monthKey(date),filename=series.symbol+'-'+series.interval+'-'+ym+'.zip';
      return {package:'monthly',period:ym,relative:'monthly/klines/'+series.symbol+'/'+series.interval+'/'+filename};
    }),
    ...plan.days.map(date=>{
      const day=ymd(date),filename=series.symbol+'-'+series.interval+'-'+day+'.zip';
      return {package:'daily',period:day,relative:'daily/klines/'+series.symbol+'/'+series.interval+'/'+filename};
    })
  ];
  const rows=[],archives=[],missingArchives=[];
  const concurrency=8;
  for(let offset=0;offset<tasks.length;offset+=concurrency){
    const batch=tasks.slice(offset,offset+concurrency);
    const results=await Promise.all(batch.map(async task=>{
      try{return {task,archive:await fetchVerifiedZip(task.relative)};}
      catch(error){
        if(task.package==='daily'&&String(error&&error.message).includes('HTTP_404')){
          return {task,missing:{package:'daily',period:task.period,relative_path:task.relative,reason:'NOT_PUBLISHED_OR_UNAVAILABLE'}};
        }
        throw error;
      }
    }));
    for(const result of results){
      if(result.missing){missingArchives.push(result.missing);continue;}
      const {task,archive}=result;
      rows.push(...parseArchiveCsv(archive.csv,series.step_ms,now.getTime()));
      archives.push({package:task.package,period:task.period,url:archive.url,sha256:archive.sha256,bytes:archive.bytes});
    }
  }
  rows.sort((a,b)=>a.open_time_ms-b.open_time_ms);
  const expected=WARMUP_BARS+series.target_bars+BUFFER_BARS[series.timeframe];
  const selected=validateRows(rows,expected,series.step_ms,series.symbol+'_'+series.timeframe);
  const filename=series.symbol+'_'+({'1h':'60','4h':'240','1d':'D'}[series.timeframe])+'.csv';
  const lines=selected.map(r=>[r.open_time_ms,r.open,r.high,r.low,r.close,r.volume_base,r.volume_quote].join(','));
  fs.writeFileSync(path.join(OUT_DIR,filename),'open_time,open,high,low,close,volume,turnover\n'+lines.join('\n')+'\n');
  return {symbol:series.symbol,timeframe:series.timeframe,interval:series.interval,
    warmup_bars:WARMUP_BARS,target_bars:series.target_bars,buffer_bars:BUFFER_BARS[series.timeframe],
    rows:selected.length,start:new Date(selected[0].open_time_ms).toISOString(),
    end:new Date(selected[selected.length-1].close_time_ms).toISOString(),
    archive_count:archives.length,archives,missing_archives:missingArchives};
}
async function main(){
  fs.mkdirSync(OUT_DIR,{recursive:true});
  const now=new Date();
  const metadata={source:'Binance official public USD-M futures archive',base_url:'https://data.binance.vision/data/futures/um',
    market_type:'USD-M perpetual futures',checksum:'SHA-256 per ZIP archive',warmup_bars:WARMUP_BARS,
    captured_at:now.toISOString(),series:[],missing_archives:[]};
  for(const series of SERIES){
    const result=await fetchSeries(series,now);
    metadata.series.push(result);
    metadata.missing_archives.push(...result.missing_archives);
    process.stdout.write(JSON.stringify({symbol:result.symbol,timeframe:result.timeframe,rows:result.rows,archives:result.archive_count,missing_archives:result.missing_archives.length,start:result.start,end:result.end})+'\n');
  }
  fs.writeFileSync(path.join(OUT_DIR,'metadata.json'),JSON.stringify(metadata,null,2)+'\n');
  process.stdout.write('Verified and wrote '+metadata.series.length+' dense futures series to '+OUT_DIR+'\n');
}
if(require.main===module){main().catch(error=>{process.stderr.write((error&&error.stack)||String(error));process.exitCode=1;});}
module.exports={fetchVerifiedZip,parseArchiveCsv,validateRows,archivePlan,SERIES,WARMUP_BARS,BUFFER_BARS};
