// Manual SPOT journal UI. Actual fills only, separate from analytical observations.
import {openTradeArchive,readTradeArchive,saveTradeEvents,restoreTradeBackup} from '../../src/journal/trade-archive.mjs';
import {projectTradeLedger,accountFromLedger} from '../../src/journal/trade-ledger.mjs';
import {planWithAccount} from '../../src/core/smart-calculator/account-context.mjs';
const fmt=n=>Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:8}):'—';
const accountId='manual-spot';
export function mountTradingWorkspace(document,host,{getPlan,getCandidate}){
 const w=document.defaultView,el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
 const panel=el('details');panel.id='tradeJournalSpot';panel.append(el('summary','Торговый журнал · SPOT'));host.append(panel);
 const intro=el('p','Записывай только фактические исполнения на бирже. Отдельная локальная база; аналитический журнал не изменяется. Комиссии вводятся в USDT.');panel.append(intro);
 const state=el('p','Открытие базы…');state.id='tradeJournalStatus';state.setAttribute('role','status');panel.append(state);
 const positions=el('div');positions.id='tradeJournalPositions';panel.append(positions);
 const form=el('form');form.style.cssText='display:grid;gap:8px;margin:12px 0';panel.append(form);
 function field(container,id,label,type='text',v=''){const l=el('label',label);l.style.cssText='display:grid;gap:4px;min-width:0;font-size:13px';const i=el('input');i.id=id;i.type=type;if(type==='number'){i.inputMode='decimal';i.step='any'}i.value=v;i.required=true;i.style.cssText='width:100%;min-height:40px;box-sizing:border-box';l.append(i);container.append(l);return i}
 function button(container,label,id){const b=el('button',label);b.type='button';b.id=id;b.className='btn';b.style.cssText='min-height:44px;width:100%';container.append(b);return b}
 const action=el('select');action.id='tradeJournalAction';for(const [v,t] of [['OPEN_FILL','Покупка'],['CLOSE_FILL','Продажа / частичное закрытие']]){const o=el('option',t);o.value=v;action.append(o)}form.append(action);
 const symbol=field(form,'tradeJournalSymbol','Инструмент (например BTC-USDT)');
 const selectLabel=el('label','Закрываемая покупка');selectLabel.style.cssText='display:grid;gap:4px';const lot=el('select');lot.id='tradeJournalLot';selectLabel.append(lot);form.append(selectLabel);selectLabel.hidden=true;
 const id=field(form,'tradeJournalFillId','Уникальный ID исполнения с биржи');
 const qty=field(form,'tradeJournalQty','Фактическое количество актива','number');
 const price=field(form,'tradeJournalPrice','Фактическая цена исполнения','number');
 const fee=field(form,'tradeJournalFee','Фактическая комиссия, USDT','number');
 const time=field(form,'tradeJournalTime','Дата и время исполнения (местное)','datetime-local');
 const localTime=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
 time.value=localTime();
 const link=el('label');const linked=el('input');linked.type='checkbox';linked.id='tradeJournalLink';link.append(linked,document.createTextNode(' Привязать к показанной гипотезе B7'));form.append(link);
 const confirm=el('label');const confirmed=el('input');confirmed.type='checkbox';confirmed.id='tradeJournalConfirmed';confirm.append(confirmed,document.createTextNode(' Это фактически исполненная сделка, не план.'));form.append(confirm);
 const save=button(form,'Записать исполнение','tradeJournalSave');save.disabled=true;
 const refresh=button(panel,'Обновить журнал','tradeJournalRefresh');const exp=button(panel,'Экспорт торгового журнала JSON','tradeJournalExport');const imp=el('input');imp.type='file';imp.accept='.json,application/json';imp.id='tradeJournalImport';panel.append(el('p','Восстановление резервной копии (JSON):'),imp);
 const advanced=el('details');advanced.id='spotExactPlan';advanced.append(el('summary','Точный расчёт по параметрам биржи'));host.append(advanced);
 advanced.append(el('p','Введи актуальный шаг количества, шаг цены и минимальную сумму ордера из OKX. Полный учёт открытых покупок требуется для ограничения капитала.')); 
 const af=el('div');af.style.cssText='display:grid;gap:8px';advanced.append(af);
 const step=field(af,'spotExactQtyStep','Шаг количества (lotSz)','number'),tick=field(af,'spotExactTick','Шаг цены (tickSz)','number'),min=field(af,'spotExactMinimum','Минимальный номинал USDT (если отсутствует — 0)','number'),minQty=field(af,'spotExactMinQty','Минимальное количество (minSz)','number'),slip=field(af,'spotExactSlip','Резерв проскальзывания на покупку, %','number','0'),max=field(af,'spotExactMax','Максимум открытых покупок','number','20'),cap=field(af,'spotExactCap','Максимум вложений в одну монету, %','number','100');
 const check=el('label');const complete=el('input');complete.type='checkbox';complete.id='spotExactConfirmed';check.append(complete,document.createTextNode(' Подтверждаю актуальные баланс, свободные USDT, параметры инструмента и полный список покупок в журнале.'));af.append(check);
 const run=button(af,'Проверить размер покупки','spotExactRun');const exact=el('p','Ожидание параметров');exact.id='spotExactOutput';exact.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';af.append(exact);
 let db=null,busy=false,archive=null,projection=null;
 const n=i=>i.value.trim()===''?NaN:Number(i.value);
 function invalidate(){complete.checked=false;exact.textContent='Данные изменились. Подтверди параметры и пересчитай.';}
 function layout(){const closing=action.value==='CLOSE_FILL';selectLabel.hidden=!closing;symbol.disabled=closing;link.hidden=closing;linked.checked=false;confirmed.checked=false}
 action.addEventListener('change',layout);layout();
 function render(){
  projection=projectTradeLedger(archive.events,Date.now());if(projection.status!=='VALID')throw Error(projection.reason);
  const own=projection.positions.filter(p=>p.mode==='SPOT'&&p.accountId===accountId);
  positions.replaceChildren();const pnl=projection.realizedByAccount.find(x=>x.mode==='SPOT'&&x.accountId===accountId)?.netPnl??0;
  positions.append(el('p','Открытые покупки: '+own.length+' · Реализованный PnL: '+fmt(pnl)+' USDT'));
  const selected=lot.value;lot.replaceChildren();
  for(const p of own){const d=el('div');d.style.cssText='border-top:1px solid #354354;padding:8px 0;overflow-wrap:anywhere';d.textContent=p.symbol+' · '+fmt(p.remainingQuantity)+' · вложено '+fmt(p.remainingCost)+' USDT · '+(p.status==='EXIT_DUE'?'72 часа истекли; проверь выход':'до '+new Date(p.deadline).toLocaleString('ru-RU'));positions.append(d);const o=el('option',p.symbol+' · '+fmt(p.remainingQuantity)+' · '+new Date(p.filledAt).toLocaleString('ru-RU'));o.value=p.id;lot.append(o)}
  if(own.some(p=>p.id===selected))lot.value=selected;
  if(!own.length)positions.append(el('p','Нет записанных открытых покупок.'));
 }
 async function load(){if(!db)db=await openTradeArchive(w.indexedDB);archive=await readTradeArchive(db,Date.now());render();}
 async function task(fn){if(busy)return;busy=true;save.disabled=true;refresh.disabled=true;exp.disabled=true;imp.disabled=true;run.disabled=true;
  try{await fn();}catch(e){state.textContent='Ошибка: '+String(e.message||e);invalidate();}
  finally{busy=false;save.disabled=!db||!archive;refresh.disabled=false;exp.disabled=!db||!archive;imp.disabled=!db||!archive;run.disabled=false;}}
 refresh.addEventListener('click',()=>task(async()=>{await load();invalidate();state.textContent='Журнал прочитан.';}));
 save.addEventListener('click',()=>task(async()=>{
  if(!confirmed.checked)throw Error('Подтверди фактическое исполнение.');
  await load();const closing=action.value==='CLOSE_FILL',p=projection.positions.find(x=>x.id===lot.value&&x.mode==='SPOT'&&x.accountId===accountId);
  if(closing&&!p)throw Error('Выбери открытую покупку.');
  const sym=closing?p.symbol:symbol.value.trim().toUpperCase(),fid=id.value.trim();
  if(!/^[A-Z0-9]+-USDT$/.test(sym)||!fid||fid.length>150)throw Error('Нужны инструмент и ID исполнения.');
  const c=getCandidate(),observationId=!closing&&linked.checked&&c?.symbol===sym&&c.key?c.key:null;
  if(!closing&&linked.checked&&!observationId)throw Error('Нет соответствующей гипотезы.');
  const e={id:JSON.stringify([accountId,sym,fid]),type:action.value,confirmed:true,mode:'SPOT',accountId,symbol:sym,quantity:n(qty),price:n(price),fee:n(fee),currency:'USDT',at:Date.parse(time.value)};
  if(closing)Object.assign(e,{openId:p.id,funding:0});else Object.assign(e,{side:'LONG',observationId});
  archive=await saveTradeEvents(db,[e],Date.now());render();confirmed.checked=false;linked.checked=false;id.value='';qty.value='';price.value='';fee.value='';time.value=localTime();invalidate();state.textContent='Исполнение сохранено.';
 }));
 exp.addEventListener('click',()=>task(async()=>{await load();const u=w.URL.createObjectURL(new w.Blob([JSON.stringify(archive,null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='crypto-analyst-trades-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();w.setTimeout(()=>w.URL.revokeObjectURL(u),1000);state.textContent='Экспорт подготовлен.';}));
 imp.addEventListener('change',()=>task(async()=>{if(!imp.files?.[0])return;try{const data=JSON.parse(await imp.files[0].text());await load();archive=await restoreTradeBackup(db,data,Date.now());render();invalidate();state.textContent='Резервная копия проверена и восстановлена.';}finally{imp.value='';}}));
 af.addEventListener('input',e=>{if(e.target!==complete)invalidate()});
 run.addEventListener('click',()=>task(async()=>{
  if(!complete.checked){exact.textContent='Подтверди актуальность счёта.';return;}
  await load();const p=getPlan(),now=Date.now();
  if(!p||p.stale){exact.textContent='Нет актуального расчёта.';return;}
  const conf={mode:'SPOT',accountId,confirmed:true,complete:true,asOf:now,balance:p.balance,available:p.freeCash};
  const a=accountFromLedger(archive.events,conf,now);if(a.status!=='VALID'){exact.textContent='Нет расчёта: '+a.reason;return;}
  if(!(n(minQty)>0)){exact.textContent='Укажи minSz.';return;}
  const r=planWithAccount('SPOT',{symbol:p.symbol,side:'LONG',allocationPct:p.pct,entry:p.entry,target:p.target,buyFee:p.buyFeePct/100,sellFee:p.sellFeePct/100,entrySlip:n(slip)/100,qtyStep:n(step),minNotional:n(min),tickSize:n(tick),maxPositions:n(max),maxSymbolPct:n(cap)},a.snapshot,now);
  if(r.status!=='VALID'||r.quantity<n(minQty)){exact.textContent='Нет расчёта: '+(r.reason||'MIN_QTY');return;}
  exact.textContent=['Размер покупки: '+fmt(r.cost)+' USDT','Количество: '+fmt(r.quantity),'Лимит TP: '+fmt(r.limitPrice),'Чистая прибыль: '+fmt(r.netProfit)+' USDT','Остаток свободных средств: '+fmt(r.remainingCash)+' USDT','Ориентировочная безубыточность: '+fmt(r.breakeven),'Ручной расчёт, не ордер.'].join('\n');
 }));
 task(async()=>{await load();state.textContent='Локальный торговый журнал готов.'});
 return {invalidate};
}
