import {planRisk} from '../../core/manual-risk-planner.mjs';
export function mountManualRiskPlanner(document){
 const parent=document.getElementById('decisionTabContent');if(!parent||document.getElementById('manualRiskPlanner'))return false;
 const panel=document.createElement('details');panel.id='manualRiskPlanner';panel.className='card';panel.style.minWidth='0';
 const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const summary=el('summary','Калькулятор риска · ручной сценарий');summary.style.cursor='pointer';panel.append(summary);
 const hint=el('p','Линейные USDT-контракты. Введите собственный баланс, цены и издержки. Не рассчитывает ликвидацию, не отправляет ордера и не гарантирует исполнение стопа. Размер в единицах базового актива, не количество контрактов OKX.');hint.className='note-box';panel.append(hint);
 const form=el('form');form.style.display='grid';form.style.gap='8px';const inputs={};
 function field(key,label,initial=''){
  const l=el('label',label);l.style.display='grid';l.style.gap='4px';l.style.minWidth='0';
  const i=el('input');i.id='manualRisk_'+key;i.type='number';i.inputMode='decimal';i.step='any';i.value=initial;i.style.width='100%';i.style.boxSizing='border-box';i.required=true;l.append(i);form.append(l);inputs[key]=i;
 }
 const sideLabel=el('label','Направление');const side=el('select');side.id='manualRisk_side';for(const v of ['LONG','SHORT']){const o=el('option',v);o.value=v;side.append(o)}sideLabel.append(side);form.append(sideLabel);
 field('balance','Баланс, USDT');field('riskPct','Риск, % от баланса','1');field('maxRiskPct','Ваш предел риска, %','1');field('entry','Цена входа');field('stop','Стоп-лосс');field('target','Тейк-профит');field('leverage','Выбранное плечо','1');field('maxLeverage','Ваш предел плеча','3');field('marginPct','Лимит маржи и резерва, % баланса','25');field('feeBps','Комиссия за одну сторону, б.п. (1 б.п. = 0,01%)');field('slippageBps','Неблагоприятное проскальзывание на каждое исполнение, б.п.');field('fundingBps','Резерв funding за весь срок сделки, б.п.');field('qtyStep','Шаг количества в единицах базового актива');
 const button=el('button','Рассчитать');button.type='submit';button.className='btn';form.append(button);panel.append(form);
 const output=el('div','Ожидание ввода');output.id='manualRiskOutput';output.className='note-box';output.setAttribute('role','status');output.style.whiteSpace='pre-wrap';output.style.overflowWrap='anywhere';panel.append(output);
 const messages={INPUT_REQUIRED:'Заполните все поля, включая издержки.',POSITIVE_INPUT:'Баланс, цены и шаг должны быть положительными.',RISK_LIMIT:'Риск превышает заданный предел или недопустим.',LEVERAGE_LIMIT:'Плечо превышает заданный предел или недопустимо.',MARGIN_LIMIT:'Некорректный лимит маржи.',COST_RANGE:'Некорректные издержки.',PRICE_ORDER:'Проверьте порядок входа, стопа и цели.',SIZE_OR_PRECISION:'Допустимый размер меньше шага или расчёт вне диапазона точности.'};
 const fmt=n=>Number(n.toPrecision(10)).toLocaleString('ru-RU',{maximumFractionDigits:12});
 form.addEventListener('input',()=>{output.textContent='Параметры изменены. Пересчитайте сценарий.'});
 form.addEventListener('submit',e=>{e.preventDefault();const x={side:side.value};for(const [k,i] of Object.entries(inputs))x[k]=i.value.trim()===''?NaN:Number(i.value);const r=planRisk(x);
 if(r.status!=='VALID'){output.textContent='Нет расчёта: '+(messages[r.reason]||r.reason);return;}
 output.textContent=['Количество: '+fmt(r.quantity),'Номинал: '+fmt(r.notional)+' USDT','Начальная маржа: '+fmt(r.initialMargin)+' USDT','Маржа + резерв: '+fmt(r.marginWithReserve)+' USDT','Расчётный убыток при стопе: '+fmt(r.modeledLoss)+' USDT ('+fmt(r.riskPctUsed)+'%)','Расчётный результат при цели: '+fmt(r.modeledReward)+' USDT','Чистый R:R: 1 : '+fmt(r.netRR),'Ограничитель: '+(r.limitingFactor==='RISK'?'риск':'маржа'),...(!r.targetNetPositive?['Цель не покрывает смоделированные издержки.']:[]),'Ликвидация, фактический шаг контракта и исполнение не проверены.'].join('\n');
 });parent.append(panel);return true;
}
