import {mountTradingWorkspace} from './trading-workspace.mjs';
// Presentation-only research card. B7's direction, target and WAIT authority are not changed.
const money=n=>Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:8}):'—';
export function allocation(balance,pct,freeCash){
 if(![balance,pct,freeCash].every(n=>typeof n==='number'&&Number.isFinite(n))||balance<=0||pct<=0||pct>100||freeCash<0||freeCash>balance)return {status:'INVALID'};
 const budget=balance*pct/100;
 if(!Number.isFinite(budget)||budget<=0)return {status:'INVALID'};
 return {status:budget<=freeCash?'VALID':'CASH_LIMIT',budget,pct,orderAuthority:false};
}
export function spotPreview({balance,pct,freeCash,entry,target,buyFeePct,sellFeePct}){
 const a=allocation(balance,pct,freeCash);if(a.status!=='VALID')return a;
 if(![entry,target,buyFeePct,sellFeePct].every(n=>typeof n==='number'&&Number.isFinite(n))||entry<=0||target<=entry||buyFeePct<0||sellFeePct<0||buyFeePct>=100||sellFeePct>=100)return {...a,status:'PRICE_OR_COST'};
 const quantity=a.budget/(entry*(1+buyFeePct/100)),net=quantity*target*(1-sellFeePct/100)-a.budget;
 if(!Number.isFinite(quantity)||!Number.isFinite(net)||quantity<=0)return {...a,status:'INVALID'};
 return {...a,status:net>0?'VALID':'TARGET_AFTER_COSTS',quantity,net,netPct:net/a.budget*100,bankPct:net/balance*100,notional:quantity*entry,orderAuthority:false};
}
export function mountSpotPreview(document,host){
 const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
 const box=el('section');box.id='spotResearchPreview';box.style.cssText='display:grid;gap:12px;margin:12px 0;min-width:0';
 const heading=el('h3','B7 · SPOT');heading.style.margin='0';box.append(heading);
 const status=el('p');status.style.cssText='margin:0;color:#aab8ca';box.append(status);
 const headline=el('div');headline.style.cssText='padding:14px;border:1px solid #354354;border-radius:12px;background:#18232e;overflow-wrap:anywhere';box.append(headline);
 const label=el('div','Расчётное открытие B7');label.style.cssText='font-size:13px;color:#aab8ca';const entryText=el('strong','—');entryText.style.cssText='display:block;font-size:26px;margin-top:5px';headline.append(label,entryText);
 const grid=el('div');grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px';
 const stat=(l)=>{const b=el('div');b.style.cssText='padding:10px;border:1px solid #354354;border-radius:10px;overflow-wrap:anywhere';const c=el('div',l);c.style.cssText='font-size:12px;color:#aab8ca';const v=el('strong','—');v.style.cssText='display:block;margin-top:5px;font-size:18px';b.append(c,v);grid.append(b);return v};
 const tp=stat('Take Profit'),potential=stat('Потенциал B7'),duration=stat('Макс. удержание'),direction=stat('Направление');duration.textContent='72 часа';direction.textContent='LONG only';box.append(grid);
 const source=el('p','Исследовательская гипотеза по фьючерсным данным OKX. Не спотовый сигнал.');source.style.cssText='font-size:12px;color:#aab8ca;margin:0';box.append(source);
 const choose=el('button','Открыть умный калькулятор');choose.type='button';choose.className='btn';choose.style.cssText='width:100%;min-height:44px';box.append(choose);
 const details=el('details');details.id='spotCalculatorPreview';const summary=el('summary','Умный калькулятор · SPOT');summary.style.cursor='pointer';details.append(summary);box.append(details);
 const form=el('form');form.style.cssText='display:grid;gap:10px;margin-top:10px';details.append(form);
 const inputs={};
 function field(k,name,v=''){const l=el('label',name);l.style.cssText='display:grid;gap:4px;min-width:0;font-size:13px';const i=el('input');i.id='spotCalc_'+k;i.type='number';i.inputMode='decimal';i.step='any';i.value=v;i.style.cssText='width:100%;min-height:40px;box-sizing:border-box';l.append(i);form.append(l);inputs[k]=i;}
 field('balance','Текущий капитал SPOT, USDT');field('pct','Доля капитала на покупку, %','5');field('freeCash','Свободные USDT (без занятых средств)');field('entry','Актуальная цена SPOT (ввести вручную)');field('target','TP исходной гипотезы / ручная цель');field('buyFeePct','Комиссия покупки, %');field('sellFeePct','Комиссия продажи, %');
 const info=el('p','Введи баланс и долю. Для расчёта прибыли нужны актуальная спотовая цена и обе комиссии.');info.style.cssText='font-size:12px;color:#aab8ca';form.append(info);
 const output=el('div','Ожидание ввода');output.id='spotCalcOutput';output.setAttribute('role','status');output.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;border:1px solid #354354;border-radius:10px';form.append(output);
 let current=null,currentKey=null,bound=null,workspace=null,selectedSymbol='';
 const value=k=>inputs[k].value.trim()===''?NaN:Number(inputs[k].value);
 function render(){
  const b=value('balance'),p=value('pct'),f=value('freeCash'),a=allocation(b,p,f);
  const basic=Number.isFinite(b)&&b>0&&Number.isFinite(p)&&p>0&&p<=100?money(b*p/100)+' USDT':'—';
  let msg='Доля капитала: '+(Number.isFinite(p)?money(p)+'%':'—')+'\nСумма покупки (с комиссией): '+basic;
  if(bound&&(!current||current.key!==bound)){output.textContent=msg+'\nГипотеза изменилась. Выберите актуальную гипотезу заново.';return;}
  if(a.status==='CASH_LIMIT'){output.textContent=msg+'\nНедостаточно свободного капитала.';return;}
  if(a.status!=='VALID'){output.textContent=msg+'\nУкажите и проверьте свободные USDT.';return;}
  const r=spotPreview({balance:b,pct:p,freeCash:f,entry:value('entry'),target:value('target'),buyFeePct:value('buyFeePct'),sellFeePct:value('sellFeePct')});
  if(r.status==='VALID'||r.status==='TARGET_AFTER_COSTS'){msg+='\nЧистый результат по TP: '+money(r.net)+' USDT ('+money(r.netPct)+'%)\nДоля прибыли от банка: '+money(r.bankPct)+'%\nОриентировочное количество: '+money(r.quantity);if(r.status!=='VALID')msg+='\nЦель не покрывает издержки.';}
  else msg+='\nВведите цены и комиссии для расчёта результата.';
  output.textContent=msg+'\nНе ордер. Шаг количества, ликвидность и исполнение не проверены.';
 }
 form.addEventListener('input',()=>{workspace?.invalidate();render();});form.addEventListener('submit',e=>{e.preventDefault();render()});
 inputs.target.addEventListener('input',()=>{bound=null;info.textContent='Ручная цель; связь с гипотезой снята.';render()});
 choose.addEventListener('click',()=>{workspace?.invalidate();details.open=true;if(current){inputs.target.value=String(current.target);bound=current.key;info.textContent='TP из B7 (фьючерсная исследовательская гипотеза). Актуальную спотовую цену введи отдельно.';}else{inputs.target.value='';bound=null;info.textContent='Нет актуальной гипотезы LONG. Только ручной расчёт.';}inputs.entry.value='';render();summary.scrollIntoView?.({block:'nearest'});});
 host.append(box);
 workspace=mountTradingWorkspace(document,box,{getCandidate:()=>current?{...current,symbol:selectedSymbol}:null,getPlan:()=>({symbol:selectedSymbol,balance:value('balance'),pct:value('pct'),freeCash:value('freeCash'),entry:value('entry'),target:value('target'),buyFeePct:value('buyFeePct'),sellFeePct:value('sellFeePct'),stale:!selectedSymbol||Boolean(bound&&current?.key!==bound)})});
 function update(s){
  const symbol=s?.symbol??'';
  const nextSymbol=/^[A-Z0-9]+USDT$/.test(symbol)?symbol.slice(0,-4)+'-USDT':'';
  if(nextSymbol!==selectedSymbol){selectedSymbol=nextSymbol;workspace?.invalidate();}
  // Only latest observed LONG candidate with known reference, no reached TP/SL label.
  const c=s?.candidates?.filter(c=>c.side==='LONG'&&c.ref?.status==='REFERENCE_ONLY'&&!c.outcome&&Number.isFinite(c.ref.entry)&&c.ref.entry>0&&Number.isFinite(c.ref.target)&&c.ref.target>c.ref.entry).at(-1);
  current=c?{key:JSON.stringify([symbol,c.at,c.route,c.ref.target]),entry:c.ref.entry,target:c.ref.target}:null;
  status.textContent=current?'Сформирована исследовательская гипотеза LONG · '+symbol:s?.candidates?.some(c=>c.side==='LONG'&&!c.ref)?'LONG · ожидается расчётная цена открытия':'WAIT · нет доступной гипотезы LONG';
  entryText.textContent=current?money(current.entry)+' USDT':'—';tp.textContent=current?money(current.target):'—';potential.textContent=current?'+'+money((current.target/current.entry-1)*100)+'%':'—';
  source.textContent='OKX SWAP · B7 остаётся исследовательским. '+(current?'Цены справочные, не исполнение на споте.':'SHORT не используется для SPOT.');
  if(currentKey!==current?.key){currentKey=current?.key;workspace?.invalidate();if(bound)render();}
 }
 update(null);return {update};
}
