import {createUpper,createLower,scopeFor,referenceAtOpen,minuteAnatomy,M,F,H,STEP} from './runtime.mjs';
import {mountFuturesPreview,activeHypotheses} from './futures-preview.mjs';
import {mountSpotPreview} from './spot-preview.mjs';
const names={UP:'Вверх',DOWN:'Вниз',UNESTABLISHED:'Не определено'};
const fmt=x=>Number.isFinite(x)?x.toLocaleString('ru-RU',{maximumFractionDigits:8}):'—';
const utc=x=>Number.isFinite(x)?new Date(x).toLocaleString('ru-RU',{timeZone:'UTC'})+' UTC':'—';
const mount=({document,state,fetchSnapshot,enabled})=>{
 const old=document.getElementById('b7SetupCard');if(!old)return null;
 const card=document.createElement('section');card.className='card';card.id='integratedR1Card';old.parentNode.insertBefore(card,old);
 const title=document.createElement('h3');title.textContent='B7 · Объединённое ядро R1';card.append(title);
 const status=document.createElement('p');status.id='integratedR1Status';card.append(status);
 const futures=mountFuturesPreview(document,card);
 const optionalSpot=document.createElement('details');const spotTitle=document.createElement('summary');spotTitle.textContent='Дополнительно: SPOT (только покупки)';optionalSpot.append(spotTitle);card.append(optionalSpot);const spot=mountSpotPreview(document,optionalSpot);
 const diagnostic=document.createElement('details');const diagnosticTitle=document.createElement('summary');diagnosticTitle.textContent='Подробности анализа B7';diagnostic.append(diagnosticTitle);const body=document.createElement('div');body.className='kv-list';diagnostic.append(body);card.append(diagnostic);
 const note=document.createElement('p');note.className='meta';note.textContent='Наблюдения закрытых свечей. Исследовательские гипотезы, не торговые сигналы. RR 1:2. Историческая точность цели не равна win rate.';card.append(note);
 old.hidden=true;old.style.display='none';
 const row=(k,v)=>{const a=document.createElement('div');a.className='kv-row';const l=document.createElement('span'),r=document.createElement('span');l.className='kv-k';r.className='kv-v';l.textContent=k;r.textContent=v;a.append(l,r);body.append(a)};
 let active=null,busy=false,disposed=false,timer=null,abort=null;
 function reset(symbol){return {symbol,upper:createUpper(symbol),lower:createLower(symbol),rows:{},ctx:null,trace:null,lastMinute:null,lastFive:null,lastHour:null,candidates:[],observedAt:null}}
 function paint(s,err){
  const valid=err||!s||!s.ctx||!s.trace?null:s;futures.update(valid);spot.update(valid);body.replaceChildren();if(err||!s||!s.ctx||!s.trace){status.textContent='WAIT · '+(err||'Ожидание согласованных данных');return}
  const sides=[...new Set(activeHypotheses(s).map(c=>c.side))];status.textContent=sides.length?sides.join(' / ')+' · гипотезы B7 (решение: WAIT)':'WAIT · Наблюдение';
  row('Инструмент',s.symbol);row('Глобальная структура',names[s.ctx.global]??s.ctx.global);row('Фаза 4H',s.ctx.phase);row('Структура 1H',names[s.ctx.frames.h1.structure]??s.ctx.frames.h1.structure);row('Структура 15M / 5M',(names[s.trace.s15]??s.trace.s15)+' / '+(names[s.trace.s5]??s.trace.s5));row('Контекст B7',s.trace.reason);
  row('Анализ 5M',utc(s.trace.at));row('Получено приложением',utc(s.observedAt));
  if(s.anatomy){row('1M тело / верхняя / нижняя тень',[s.anatomy.bodyFraction,s.anatomy.upperWickFraction,s.anatomy.lowerWickFraction].map(v=>v==null?'—':(100*v).toFixed(1)+'%').join(' / '))}
  for(const c of s.candidates.slice(-3)){row('Гипотеза '+c.side,c.route+' · '+utc(c.at));row('SL (исходный)',fmt(c.stop));row('Расчётное открытие',c.ref?.status==='REFERENCE_ONLY'?fmt(c.ref.entry):utc(Math.ceil(c.at/F)*F));row('TP (2R)',c.ref?.status==='REFERENCE_ONLY'?fmt(c.ref.target):'После доступности цены открытия');row('Статус',c.ref?.status==='INVALID_AT_OPEN'?'Недействительна':c.outcome??'Только наблюдение')}
 }
 async function fetchFrame(s,k,signal){
  const raw=await fetchSnapshot(s.symbol,k,{limit:400,signal});
  if(raw.provider_id!=='okx-v5-rest'||raw.venue!=='okx'||raw.market_type!=='linear_perpetual'||raw.canonical_symbol!==s.symbol.replace('USDT','/USDT')||!Array.isArray(raw.closed)||raw.closed.length!==400)throw Error('OKX_SCOPE_OR_COVERAGE_'+k);
  if(!raw.closed.every((b,i)=>b.confirmed===true&&b.closeTs===b.ts+STEP[k]&&(!i||b.ts-raw.closed[i-1].ts===STEP[k])))throw Error('OKX_CLOSED_GRID_'+k);
  s.rows[k]=raw.closed.map(b=>({...b,end:b.closeTs}));return raw.provider_server_time_ms;
 }
 async function cycle(){
  if(disposed||busy)return;busy=true;
  const symbol=state.symbol;
  try{
   if(!enabled){paint(null,'Доступно только для OKX');return}
   if(document.hidden)return;
   if(!active||active.symbol!==symbol){active=reset(symbol);paint(active)}
   let s=active;const ctl=new AbortController();abort=ctl;
   // Native confirmed 1m from the same existing gated adapter. Never synthesize candles.
   const now=await fetchFrame(s,'1',ctl.signal),t=Math.floor((now-500)/M)*M;
   const hour=Math.floor(t/H)*H,five=Math.floor(t/F)*F;
   if(s.lastHour!==hour){
    await Promise.all(['D','240','60'].map(k=>fetchFrame(s,k,ctl.signal)));
    if(s.lastHour!==null&&hour-s.lastHour!==H){s.upper=createUpper(symbol);s.lower=createLower(symbol);s.lastFive=null;s.candidates=[]}
    s.ctx=s.upper.observe(s.rows,hour+1000);s.lastHour=hour;
   }
   if(s.lastFive!==five){
    await Promise.all(['15','5'].map(k=>fetchFrame(s,k,ctl.signal)));
    // A missed cycle is an explicit new session for the lower state; no fabricated transitions.
    if(s.lastFive!==null&&five-s.lastFive!==F){s.lower=createLower(symbol);s.candidates=[]}
    s.trace=s.lower.observe(s.rows,s.ctx,five+1000);s.lastFive=five;
    const observed=Date.now();
    for(const c of s.trace.candidates)if(observed<Math.ceil(c.at/F)*F)s.candidates.push({...c,observedAt:observed});
   }
   if(state.symbol!==symbol||active!==s||ctl.signal.aborted)return;
   if(s.lastMinute!==t){
    s.anatomy=minuteAnatomy(s.rows['1'],t);s.lastMinute=t;
    for(const c of s.candidates){
     const bar=s.rows['1'].find(b=>b.ts===Math.ceil(c.at/F)*F);
     if(!c.ref)c.ref=referenceAtOpen(c,bar);
     if(c.ref?.status==='REFERENCE_ONLY'&&!c.outcome){
      for(const b of s.rows['1'].filter(b=>b.ts>=c.ref.fill)){
       const long=c.side==='LONG',sl=long?b.low<=c.ref.stop:b.high>=c.ref.stop,tp=long?b.high>=c.ref.target:b.low<=c.ref.target;
       if(sl||tp){c.outcome=sl?'SL достигнут':'TP достигнут';break}
      }
     }
    }
    s.candidates=s.candidates.filter(c=>!c.outcome&&c.ref?.status!=='INVALID_AT_OPEN'&&t<(c.ref?.fill??c.at)+72*H);
   }
   s.observedAt=Date.now();paint(s);
  }catch(e){if(state.symbol===symbol){active=reset(symbol);paint(null,String(e.message||e))}}
  finally{busy=false;abort=null;if(!disposed)timer=setTimeout(cycle,15000)}
 }
 const tick=()=>{if(active&&active.symbol!==state.symbol){abort?.abort();active=null;paint(null,'Смена инструмента')}};
 const monitor=setInterval(tick,250);
 cycle();
 return {dispose(){disposed=true;clearTimeout(timer);clearInterval(monitor);abort?.abort()},read:()=>active?{symbol:active.symbol,context:active.ctx,trace:active.trace,anatomy:active.anatomy,candidates:active.candidates}:null};
};
globalThis.__CAIntegratedR1=Object.freeze({mount});
