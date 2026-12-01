(function initFutureWorkspace(){
  'use strict';
  const by=id=>document.getElementById(id);
  const main=document.querySelector('.ca-main'), panel=by('analysisTabContent'), brand=document.querySelector('.ca-sidebar .brand');
  if(!main||!panel||!brand||document.body.classList.contains('ca-future'))return;
  document.body.classList.add('ca-future');
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
  const btn=(text,action,cls='ca-link-button')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',action);return b};
  const title=brand.querySelector('.brand-title');title.replaceChildren(document.createTextNode('Crypto '),el('em','','Analyst'));
  brand.querySelector('.badge').textContent='АНАЛИЗ · ЖУРНАЛ · СТРАТЕГИЯ';
  const header=el('header','ca-brandbar');
  header.innerHTML='<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M34 12 A16 16 0 1 0 34 36" stroke="#edf2f8" stroke-width="8" fill="none"/><ellipse cx="24" cy="24" rx="24" ry="7" transform="rotate(-30 24 24)" stroke="#77a8d7" stroke-width="2" fill="none"/></svg>';
  header.append(brand);main.prepend(header);
  const top=main.querySelector('.topbar');
  const fullscreen=btn('⤢',()=>{main.classList.toggle('ca-fullscreen');fullscreen.setAttribute('aria-pressed',String(main.classList.contains('ca-fullscreen')));window.dispatchEvent(new Event('resize'));},'btn');
  fullscreen.id='caFullscreen';fullscreen.setAttribute('aria-label','Развернуть график');fullscreen.setAttribute('aria-pressed','false');top.querySelector('.controls').append(fullscreen);
  const ids={chart:'analysisTabBtn',analysis:'structureTabBtn',scenarios:'scenariosTabBtn',data:'dataTabBtn',decision:'decisionTabBtn',journal:'journalTabBtn'};
  const panels=['analysisTabContent','structureTabContent','scenarioTabContent','dataTabContent','decisionTabContent','journalCard'].map(by);
  const scanner=el('section','ca-scanner');scanner.id='caScanner';scanner.hidden=true;scanner.append(el('h2','','Скринер'),el('p','','Скринер расширенного списка активов ещё не реализован. Доступны текущие инструменты BTC и ETH на графике.'));main.append(scanner);
  const menu=el('div','ca-menu');menu.hidden=true;menu.setAttribute('aria-label','Другие разделы');
  const nav=el('nav','ca-bottom-nav');nav.setAttribute('aria-label','Главная навигация');
  const paths={chart:'<path d="M3 19V9m5 7V4m5 16V10m5 7V5"/><path d="M1 12h4v4H1zM6 7h4v5H6zM11 12h4v4h-4zM16 8h4v5h-4z"/>',scanner:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',analysis:'<path d="M3 19V12m6 7V6m6 13V9m6 10V3"/>',journal:'<path d="M12 5c-3-3-7-3-10-2v16c4-1 7 0 10 2 3-2 6-3 10-2V3c-3-1-7-1-10 2v16"/>',menu:'<path d="M3 5h18M3 12h18M3 19h18"/>'};
  let active='chart';const navButtons={};
  function highlight(key){active=key;Object.entries(navButtons).forEach(([k,b])=>{if(k===key)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')})}
  function open(key){
    menu.hidden=true;scanner.hidden=true;
    if(key==='scanner'){panels.forEach(p=>p.hidden=true);scanner.hidden=false;highlight('scanner');return}
    const target=by(ids[key]);if(!target)return;target.click();
    highlight(['chart','journal'].includes(key)?key:'analysis');
    if(key==='chart')window.dispatchEvent(new Event('resize'));
  }
  for(const [key,label] of [['chart','График'],['scanner','Скринер'],['analysis','Анализ'],['journal','Журнал'],['menu','Меню']]){
    const b=btn('',()=>{if(key==='menu'){menu.hidden=!menu.hidden;return}open(key)},'');b.dataset.caNav=key;
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[key]+'</svg>';b.append(el('span','',label));nav.append(b);navButtons[key]=b;
  }
  for(const [key,label] of [['analysis','Рыночная структура'],['scenarios','Сценарии B7'],['decision','Аналитическое решение'],['data','Качество и источник данных'],['journal','Журнал и резервные копии']])menu.append(btn(label,()=>open(key)));
  document.body.append(nav,menu);highlight('chart');
  const insights=el('div','ca-insights'),summary=el('section','ca-summary'),journal=el('section','ca-summary');
  const summaryTabs=el('div','ca-summary-tabs'),rows=el('div',''),timeline=el('div','ca-timeline'),counts=el('div','ca-journal-counts');
  summary.append(summaryTabs,rows,btn('Открыть подробный анализ',()=>open(view==='scenario'?'scenarios':view==='impulse'?'data':'analysis')));
  journal.append(el('h2','','Журнал рынка'),el('p','ca-sub','История наблюдений · выводы'),timeline,counts,btn('Открыть журнал',()=>open('journal')));
  insights.append(summary,journal);panel.append(insights);
  const scenario=el('section','ca-scenario'),scenarioText=el('div'),scenarioReason=el('p'),scenarioBadge=el('span','decision-pill decision-WAIT','WAIT');
  scenarioText.append(el('strong','','Аналитический сценарий'),scenarioReason);scenario.append(scenarioText,scenarioBadge,btn('Подробнее о решении',()=>open('decision')));
  panel.append(scenario,el('div','ca-mountains'),el('div','ca-footer','B — Journal Intelligence'));
  let view='structure';const tabs={};
  for(const [key,label] of [['structure','Структура'],['scenario','Сценарий'],['impulse','Импульс']]){
    const b=btn(label,()=>{view=key;render()},'');b.setAttribute('aria-pressed',String(key===view));summaryTabs.append(b);tabs[key]=b;
  }
  const value=(id)=>by(id)?.textContent?.trim()||'—';
  const kv=(id,re)=>{const row=[...(by(id)?.querySelectorAll('.kv-row')||[])].find(n=>re.test(n.querySelector('.kv-k')?.textContent||''));return row?.querySelector('.kv-v')?.textContent?.trim()||'—'};
  function item(label,val){const n=el('div','ca-summary-row');n.append(el('strong','',label),el('span','',val));return n}
  function render(){
    Object.entries(tabs).forEach(([key,b])=>b.setAttribute('aria-pressed',String(view===key)));
    const b2Valid=value('b2Status').startsWith('VALID');
    const advancedValid=value('advancedAnalyticsStatus').startsWith('VALID');
    const decision=/^(LONG|SHORT|WAIT)$/.test(value('decisionBadge'))?value('decisionBadge'):'WAIT';
    const reason=by('decisionReasons')?.querySelector('li')?.textContent||'Ожидание данных';
    const structure=b2Valid?kv('b2StructureList',/^Структура$/):'Нет подтверждённых данных';
    const selected=view==='structure'?[['Структура',structure],['Поддержка',b2Valid?kv('advancedAnalyticsList',/поддержк/i):'—'],['Сопротивление',b2Valid?kv('advancedAnalyticsList',/сопротивлен/i):'—'],['Контекст',b2Valid?kv('advancedAnalyticsList',/режим/i):'—']]:view==='scenario'?[['Базовое решение',decision],['Причина',reason],['Кандидаты B7',value('b7Status')]]:[['Режим',advancedValid?kv('advancedAnalyticsList',/режим/i):'—'],['Импульс',advancedValid?kv('advancedAnalyticsList',/импульс/i):'—'],['ATR',value('tileAtr')],['Объём',value('tileVol')]];
    rows.replaceChildren(...selected.map(([a,b])=>item(a,b)));
    scenarioBadge.textContent=decision;scenarioBadge.className='decision-pill decision-'+decision;scenarioReason.textContent=reason;
    const source=journalState.envelope;
    if(!journalState.ready){timeline.replaceChildren(el('div','ca-sub','Чтение журнала…'));counts.textContent='';return}
    const observations=source.observations.slice().sort((a,b)=>b.capturedAtMs-a.capturedAtMs).slice(0,3);
    timeline.replaceChildren(...(observations.length?observations.map(record=>{const n=el('div','ca-timeline-entry');n.append(el('strong','',record.market.symbol+' · '+record.decision),el('small','',new Date(record.capturedAtMs).toLocaleString('ru-RU')),el('span','',(record.analysisSnapshot.reasons||[])[0]||'Наблюдение сохранено'));return n}):[el('div','ca-sub','Пока нет сохранённых наблюдений.')]));
    counts.textContent='Наблюдения '+source.observations.length+' · Отметки '+source.followups.length+' · Сделки '+source.actualTrades.length+(journalState.readOnly?' · Только чтение':'');
  }
  let pending=false;const refresh=()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;render()})};
  const observer=new MutationObserver(refresh);
  ['b2Status','b2StructureList','advancedAnalyticsStatus','advancedAnalyticsList','decisionBadge','decisionReasons','b7Status','tileAtr','tileVol','journalList','journalCount','journalStatus'].map(by).filter(Boolean).forEach(n=>observer.observe(n,{childList:true,subtree:true,characterData:true,attributes:true}));
  document.querySelectorAll('#symbolSeg button,#tfSeg button').forEach(b=>b.addEventListener('click',refresh));
  by('chartModeSeg')?.querySelector('[data-chart-mode="structure"]')?.click();
  render();window.dispatchEvent(new Event('resize'));
})();