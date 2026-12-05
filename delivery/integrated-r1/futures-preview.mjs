import {planRisk} from '../../src/core/manual-risk-planner.mjs';
const DAY=86400000, HORIZON=3*DAY;
const finite=Number.isFinite;
export function activeHypotheses(s){
 const now=s?.observedAt;
 return (s?.candidates??[]).filter(c=>{
  if(!['LONG','SHORT'].includes(c.side)||c.outcome||c.ref?.status==='INVALID_AT_OPEN')return false;
  const r=c.ref;
  if(finite(now)&&finite(c.at)&&now>=(r?.fill??c.at)+HORIZON)return false;
  if(!r)return true;
  if(r.status!=='REFERENCE_ONLY'||![r.entry,r.stop,r.target].every(x=>finite(x)&&x>0))return false;
  const d=c.side==='LONG'?1:-1;
  return d*(r.entry-r.stop)>0&&d*(r.target-r.entry)>0;
 });
}
const key=(symbol,c)=>JSON.stringify([symbol,c.at,c.route,c.side,c.ref?.fill,c.ref?.entry,c.ref?.stop,c.ref?.target]);
export function mountFuturesPreview(document,host){
 const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
 const fmt=n=>finite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:8}):'—';
 const root=el('section');root.id='futuresResearchPreview';root.style.cssText='display:grid;gap:12px;min-width:0;margin:12px 0';
 root.append(el('h3','B7 · FUTURES · LONG / SHORT'));
 const summary=el('p');summary.id='futuresHypothesisStatus';root.append(summary);
 const note=el('p','Гипотезы исследования, не подтверждённые торговые сигналы. Ручное решение; исходное ядро сохраняет WAIT.');note.className='meta';root.append(note);
 const list=el('div');list.id='futuresHypothesisList';list.style.cssText='display:grid;gap:10px';root.append(list);
 const details=el('details');details.id='futuresCalculator';details.append(el('summary','Умный калькулятор · FUTURES'));root.append(details);
 const form=el('form');form.style.cssText='display:grid;gap:8px;margin:10px 0';details.append(form);
 const fields={};const field=(k,label,def='')=>{const l=el('label',label);l.style.cssText='display:grid;gap:4px;min-width:0';const i=el('input');i.id='futuresCalc_'+k;i.type='number';i.inputMode='decimal';i.step='any';i.value=def;i.style.cssText='width:100%;box-sizing:border-box;min-height:40px';l.append(i);form.append(l);fields[k]=i;return i};
 const sideLabel=el('label','Направление');const side=el('select');side.id='futuresCalc_side';for(const v of ['LONG','SHORT']){const o=el('option',v);o.value=v;side.append(o)}sideLabel.append(side);form.append(sideLabel);
 for(const [k,l] of [['entry','Цена открытия'],['stop','Stop Loss'],['target','Take Profit'],['balance','Подтверждённый капитал USDT'],['riskPct','Риск сделки, %'],['maxRiskPct','Лимит риска сделки, %'],['leverage','Плечо'],['maxLeverage','Допустимое плечо'],['marginPct','Доступная доля капитала под маржу, %'],['feeBps','Комиссия на сторону, б.п.'],['slippageBps','Проскальзывание на сторону, б.п.'],['fundingBps','Резерв funding, б.п.'],['qtyStep','Шаг количества базового актива']])field(k,l);
 const binding=el('p','Ручной расчёт. 1 б.п. = 0,01%.');form.append(binding);
 const out=el('p');out.id='futuresCalcOutput';out.setAttribute('role','status');out.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';form.append(out);
 let current=new Map(),bound=null;
 const values=()=>Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,i.value.trim()===''?NaN:Number(i.value)]));
 function render(){
  if(bound&&!current.has(bound)){out.textContent='Гипотеза устарела. Выбери актуальную или перейди к ручному расчёту.';return;}
  const r=planRisk({side:side.value,...values()});
  out.textContent=r.status==='VALID'?['Количество базового актива: '+fmt(r.quantity),'Номинал: '+fmt(r.notional)+' USDT','Маржа с резервом: '+fmt(r.marginWithReserve)+' USDT','Расчётный убыток SL: '+fmt(r.modeledLoss)+' USDT','Расчётный результат TP: '+fmt(r.modeledReward)+' USDT','Чистый RR: '+fmt(r.netRR),'Ликвидация, размер контракта, свободная маржа и суммарный риск не проверены. Не ордер.'].join('\n'):'Нет расчёта: '+r.reason;
 }
 const manual=el('button','Отвязать от гипотезы / ручной расчёт');manual.type='button';manual.className='btn';form.append(manual);
 manual.addEventListener('click',()=>{bound=null;binding.textContent='Ручной расчёт.';render()});
 for(const i of [side,fields.entry,fields.stop,fields.target])i.addEventListener('input',()=>{bound=null;binding.textContent='Параметры изменены вручную.'});
 form.addEventListener('input',render);form.addEventListener('submit',e=>{e.preventDefault();render()});
 function bind(k,c){bound=k;side.value=c.side;for(const f of ['entry','stop','target'])fields[f].value=String(c.ref[f]);binding.textContent='Исследовательская гипотеза '+c.side;details.open=true;render()}
 function update(s){
  const candidates=activeHypotheses(s);current=new Map(candidates.map(c=>[key(s.symbol,c),c]));
  const sides=[...new Set(candidates.map(c=>c.side))];
  summary.textContent=sides.length?sides.join(' / ')+' · исследовательские гипотезы':'WAIT · нет активных гипотез LONG или SHORT';
  list.replaceChildren();
  for(const [k,c] of current){const card=el('article');card.style.cssText='padding:12px;border:1px solid #354354;border-radius:12px;overflow-wrap:anywhere';card.append(el('strong',c.side+' · '+(c.route??'B7')));
   if(c.ref){const p=el('p',['Открытие: '+fmt(c.ref.entry),'SL: '+fmt(c.ref.stop),'TP: '+fmt(c.ref.target),'Потенциал движения: '+fmt(Math.abs(c.ref.target/c.ref.entry-1)*100)+'%'].join('\n'));p.style.whiteSpace='pre-wrap';card.append(p);const b=el('button','Рассчитать '+c.side);b.type='button';b.className='btn';b.addEventListener('click',()=>bind(k,c));card.append(b);}
   else card.append(el('p','Ожидается расчётная цена открытия.'));
   list.append(card);
  }
  render();
 }
 host.append(root);update(null);return {update};
}
