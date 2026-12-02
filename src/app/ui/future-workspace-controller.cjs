'use strict';

const FUTURE_WORKSPACE_COMPAT_BLOB = 'f9f5084a61d62724907e7b4e013d0a5605b503d0';

function createFutureWorkspaceController(deps = {}) {
  const { window, document, journalState, Event, MutationObserver, Date, requestAnimationFrame, scannerConfig = null } = deps;
  if (!window || typeof window.addEventListener !== 'function' || typeof window.dispatchEvent !== 'function' ||
      !document || typeof document.querySelector !== 'function' || typeof document.getElementById !== 'function' ||
      !journalState || typeof journalState !== 'object' ||
      typeof Event !== 'function' || typeof MutationObserver !== 'function' ||
      typeof Date !== 'function' || typeof requestAnimationFrame !== 'function') {
    throw new TypeError('FUTURE_WORKSPACE_DEPS');
  }
  if(scannerConfig&&(!Array.isArray(scannerConfig.starterMarkets)||typeof scannerConfig.getSymbol!=='function'||typeof scannerConfig.selectMarket!=='function'))throw new TypeError('FUTURE_WORKSPACE_SCANNER_DEPS');
  let mounted = false;
  function mount() {
    if (mounted) return false;
    // @future-workspace-body:start
const by=id=>document.getElementById(id);
  const main=document.querySelector('.ca-main'), panel=by('analysisTabContent'), brand=document.querySelector('.ca-sidebar .brand');
  if(!main||!panel||!brand||document.body.classList.contains('ca-future'))return false;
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
  fullscreen.id='caFullscreen';fullscreen.setAttribute('aria-label','Развернуть график');fullscreen.setAttribute('aria-pressed','false');
  const controls=top.querySelector('.controls'), price=top.querySelector('.price-box');
  // Original selector buttons stay in the DOM as the sole authority for instrument and timeframe changes.
  controls.hidden=true;controls.classList.add('ca-legacy-controls');
  const svg=(path)=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
  const iconPaths={trend:'<path d="m3 17 7-7 4 4 7-9m-6 0h6v6"/>',target:'<circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="4"/><path d="m11 13 9-9m-4 0h4v4"/>',bars:'<path d="M4 20v-6h3v6zM10 20V9h3v11zM16 20V4h3v16z"/>',layers:'<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',bolt:'<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',book:'<path d="M12 5c-3-3-7-3-10-2v16c4-1 7 0 10 2 3-2 6-3 10-2V3c-3-1-7-1-10 2v16"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',candles:'<path d="M6 3v4m0 8v6m6-18v9m0 6v3m6-18v3m0 8v7"/><rect x="4" y="7" width="4" height="8" rx=".5"/><rect x="10" y="12" width="4" height="6" rx=".5"/><rect x="16" y="6" width="4" height="8" rx=".5"/>'};
  function makeSelect(id,sourceId,attr,label,onSync){
    const select=el('select','ca-quote-select');select.id=id;select.setAttribute('aria-label',label);
    if(scannerConfig){
    const original=[...by(sourceId).querySelectorAll('button')];
    for(const button of original){const opt=el('option','',button.textContent.trim());opt.value=button.dataset[attr];select.append(opt)}
    const sync=()=>{const active=[...by(sourceId).querySelectorAll('button')].find(x=>x.classList.contains('active'));if(active)select.value=active.dataset[attr]};
    sync();select.addEventListener('change',()=>[...by(sourceId).querySelectorAll('button')].find(x=>x.dataset[attr]===select.value)?.click());
    const observer=new MutationObserver(sync);observer.observe(by(sourceId),{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
      return select;
    }
    const container=by(sourceId);let original=[];
    const refreshOptions=()=>{
      const next=[...container.querySelectorAll('button')];
      const values=new Set(next.map(button=>button.dataset[attr]));
      [...select.options].forEach(option=>{if(!values.has(option.value))option.remove()});
      for(const button of next){
        let option=[...select.options].find(item=>item.value===button.dataset[attr]);
        if(!option){option=el('option','',button.textContent.trim());option.value=button.dataset[attr];select.append(option)}
        else option.textContent=button.textContent.trim();
      }
      original=next;
      const active=original.find(button=>button.classList.contains('active'));
      if(active){select.value=active.dataset[attr];if(typeof onSync==='function')onSync(select.value)}
    };
    refreshOptions();select.addEventListener('change',()=>original.find(x=>x.dataset[attr]===select.value)?.click());
    const observer=new MutationObserver(refreshOptions);
    observer.observe(container,{attributes:true,childList:true,subtree:true,attributeFilter:['class']});
    return select;
  }
  const instrument=el('div','ca-instrument'),coin=el('span','ca-coin','₿'),instrumentText=el('div','ca-instrument-text'),instrumentName=el('small','','Bitcoin / Tether');
  const updateInstrumentLabel=value=>{
    const ticker=value||'BTCUSDT',base=ticker.replace(/USDT$/,'');
    coin.textContent=ticker==='BTCUSDT'?'₿':ticker==='ETHUSDT'?'Ξ':base.slice(0,3);
    coin.classList.toggle('eth',ticker==='ETHUSDT');
    instrumentName.textContent=ticker==='BTCUSDT'?'Bitcoin / Tether':ticker==='ETHUSDT'?'Ethereum / Tether':base+' / Tether';
  };
  const symbol=makeSelect('caSymbol','symbolSeg','symbol','Торговый инструмент',scannerConfig?undefined:updateInstrumentLabel);
  instrumentText.append(symbol,instrumentName);instrument.append(coin,instrumentText);
  if(scannerConfig){
  symbol.addEventListener('change',()=>{coin.textContent=symbol.value==='ETHUSDT'?'Ξ':symbol.value==='BTCUSDT'?'₿':symbol.value.slice(0,1);coin.classList.toggle('eth',symbol.value==='ETHUSDT');instrumentName.textContent=symbol.value==='ETHUSDT'?'Ethereum / Tether':symbol.value==='BTCUSDT'?'Bitcoin / Tether':symbol.value.slice(0,-4)+' / Tether'});
  }else symbol.addEventListener('change',()=>updateInstrumentLabel(symbol.value));
  const timeframe=makeSelect('caInterval','tfSeg','tf','Таймфрейм'),quoteTools=el('div','ca-quote-tools');
  const layers=btn('',()=>{const on=panel.classList.toggle('ca-layers-open');layers.setAttribute('aria-expanded',String(on));const d=panel.querySelector('.chart-layer-details');if(d)d.open=on;window.dispatchEvent(new Event('resize'));},'btn');
  layers.id='caLayerToggle';layers.setAttribute('aria-label','Слои графика');layers.setAttribute('aria-expanded','false');layers.innerHTML=svg(iconPaths.candles);
  fullscreen.innerHTML=svg(iconPaths.expand);
  quoteTools.append(timeframe,layers,fullscreen);top.append(instrument,price,quoteTools);
  const diagnostic=el('div','ca-quote-diagnostics');
  diagnostic.append(by('liveDiagnostics'),by('lastUpdate'));top.append(diagnostic);
  // Keep the full provenance text available; compact only its visual representation.
  const sourceLabel=by('priceSourceLabel'),compactSource=el('span','ca-source-compact');
  sourceLabel.classList.add('ca-source-original');price.append(compactSource);
  const refreshSource=()=>{
    const full=sourceLabel.textContent.trim();
    const venue=full.match(/\b(OKX|Bybit)\b/i)?.[0]||'';
    const kind=/\bWS\b/i.test(full)&&!/устарел|REST/i.test(full)?'WS':/REST/i.test(full)?'REST':'';
    const warning=/устарел|ошибка|недоступ|stale/i.test(full);
    compactSource.textContent=[venue,kind,warning?'устарело':''].filter(Boolean).join(' · ')||'Источник: —';
    compactSource.title=full;compactSource.setAttribute('aria-label',full);
    compactSource.className='ca-source-compact '+(warning?'status-warn':sourceLabel.classList.contains('status-ok')?'status-ok':'');
  };
  new MutationObserver(refreshSource).observe(sourceLabel,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class']});refreshSource();
  // Full diagnostics remain in the data tab/menu.
  const legend=el('div','ca-chart-key');
  for(const [label,cls] of [['Сопротивление (R)','resistance'],['Поддержка (S)','support'],['Структура (HL / HH)','structure']]){
    const row=el('div'),mark=el('i',cls);row.append(mark,el('span','',label));legend.append(row);
  }
  const chartStage=panel.querySelector('.chart-wrap');chartStage.append(legend);
  function updateLegend(){
    const valid=by('b2Status')?.textContent?.startsWith('VALID')===true;
    const enabled=key=>panel.querySelector('[data-chart-layer="'+key+'"]')?.getAttribute('aria-pressed')==='true';
    legend.hidden=!valid||!['zones','pivots','trendlines'].some(enabled);
    legend.children[0].hidden=!enabled('zones');legend.children[1].hidden=!enabled('zones');
    legend.children[2].hidden=!enabled('pivots')&&!enabled('trendlines');
  }
  const layerObserver=new MutationObserver(updateLegend);
  panel.querySelectorAll('[data-chart-layer]').forEach(x=>layerObserver.observe(x,{attributes:true,attributeFilter:['aria-pressed']}));
  const ids={chart:'analysisTabBtn',analysis:'structureTabBtn',scenarios:'scenariosTabBtn',data:'dataTabBtn',decision:'decisionTabBtn',journal:'journalTabBtn'};
  const panels=['analysisTabContent','structureTabContent','scenarioTabContent','dataTabContent','decisionTabContent','journalCard'].map(by);
  const scanner=el('section','ca-scanner');scanner.id='caScanner';scanner.hidden=true;scanner.append(el('h2','','Скринер'),el('p','','Скринер расширенного списка активов ещё не реализован. Доступны текущие инструменты BTC и ETH на графике.'));main.append(scanner);
  const menu=el('div','ca-menu');menu.hidden=true;menu.setAttribute('aria-label','Другие разделы');
  const nav=el('nav','ca-bottom-nav');nav.setAttribute('aria-label','Главная навигация');
  const paths={chart:'<path d="M3 19V9m5 7V4m5 16V10m5 7V5"/><path d="M1 12h4v4H1zM6 7h4v5H6zM11 12h4v4h-4zM16 8h4v5h-4z"/>',scanner:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',analysis:'<path d="M3 19V12m6 7V6m6 13V9m6 10V3"/>',journal:'<path d="M12 5c-3-3-7-3-10-2v16c4-1 7 0 10 2 3-2 6-3 10-2V3c-3-1-7-1-10 2v16"/>',menu:'<path d="M3 5h18M3 12h18M3 19h18"/>'};
  let active='chart';const navButtons={};let syncLandscape=()=>{};
  function highlight(key){active=key;main.classList.toggle('ca-chart-only',key==='chart');syncLandscape();Object.entries(navButtons).forEach(([k,b])=>{if(k===key)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')})}
  function open(key){
    menu.hidden=true;scanner.hidden=true;
    if(key==='scanner'){panels.forEach(p=>p.hidden=true);scanner.hidden=false;highlight('scanner');return}
    const target=by(ids[key]);if(!target)return;target.click();
    highlight(['chart','journal'].includes(key)?key:'analysis');
    document.querySelector('.app')?.scrollTo(0,0);
    if(key==='chart')window.dispatchEvent(new Event('resize'));
  }
  for(const [key,label] of [['chart','График'],['scanner','Скринер'],['analysis','Анализ'],['journal','Журнал'],['menu','Меню']]){
    const b=btn('',()=>{if(key==='menu'){menu.hidden=!menu.hidden;return}open(key)},'');b.dataset.caNav=key;
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[key]+'</svg>';b.append(el('span','',label));nav.append(b);navButtons[key]=b;
  }
  for(const [key,label] of [['analysis','Рыночная структура'],['scenarios','Сценарии B7'],['decision','Аналитическое решение'],['data','Качество и источник данных'],['journal','Журнал и резервные копии']])menu.append(btn(label,()=>open(key)));
  menu.append(btn('Обновить рыночные данные',()=>{by('refreshBtn').click();menu.hidden=true}),diagnostic);
  const headerActions=el('div','ca-header-actions');
  const statusButton=btn('',()=>open('data'),'ca-header-button');statusButton.setAttribute('aria-label','Качество данных');statusButton.innerHTML=svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>');
  const settings=btn('',()=>{menu.hidden=!menu.hidden},'ca-header-button');settings.setAttribute('aria-label','Меню');settings.innerHTML=svg('<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>');
  headerActions.append(statusButton,settings);header.append(headerActions);
  document.body.append(nav,menu);highlight('chart');
  const summary=el('section','ca-summary'),journal=el('section','ca-summary');
  const summaryTabs=el('div','ca-summary-tabs'),rows=el('div',''),timeline=el('div','ca-timeline'),counts=el('div','ca-journal-counts');
  summary.append(summaryTabs,rows,btn('Открыть подробный анализ',()=>open(view==='scenario'?'scenarios':view==='impulse'?'data':'analysis')));
  const journalHead=el('div','ca-journal-heading');journalHead.innerHTML=svg(iconPaths.book);const journalTitle=el('div');journalTitle.append(el('h2','','Журнал рынка'),el('p','ca-sub','История наблюдений · выводы · стратегия'));journalHead.append(journalTitle);journal.append(journalHead,timeline,counts);
  const analysisOverview=el('div','ca-analysis-overview');analysisOverview.append(summary);by('structureTabContent').prepend(analysisOverview);
  journal.classList.add('ca-journal-overview');const journalCard=by('journalCard');journalCard.insertBefore(journal,journalCard.querySelector('.card-header')?.nextSibling||null);
  const scenario=el('section','ca-scenario'),scenarioText=el('div'),scenarioReason=el('p'),scenarioBadge=el('span','decision-pill decision-WAIT','WAIT');
  const scenarioMeta=el('div','ca-scenario-meta');
  scenarioMeta.append(el('span','','Цель: не определена'),el('span','','Отмена: см. сценарии B7'),el('span','','Вероятность: Не рассчитана'));
  scenarioText.append(el('strong','','Аналитический сценарий'),scenarioReason);
  const scenarioIcon=el('div','ca-scenario-icon');scenarioIcon.innerHTML=svg(iconPaths.target);
  const scenarioLink=btn('Подробнее о решении',()=>open('decision'));scenarioLink.classList.add('ca-scenario-link');
  scenario.append(scenarioIcon,scenarioText,scenarioBadge,scenarioMeta,scenarioLink);
  analysisOverview.append(scenario);
  // Secondary pages share the original live DOM nodes and handlers.
  const sections=[['analysis','structureTabContent','Структура'],['scenarios','scenarioTabContent','Сценарии'],['data','dataTabContent','Данные'],['decision','decisionTabContent','Решение']];
  for(const [key,id,label] of sections){
    const target=by(id),heading=el('header','ca-page-heading'),headingText=el('div'),detail=el('p');
    headingText.append(el('h1','','Анализ рынка'),detail);
    const syncHeading=()=>detail.textContent=label+' · '+symbol.value+' · '+timeframe.selectedOptions[0]?.textContent;
    syncHeading();symbol.addEventListener('change',syncHeading);timeframe.addEventListener('change',syncHeading);
    const sectionNav=el('nav','ca-analysis-nav');sectionNav.setAttribute('aria-label','Разделы анализа');
    for(const [dest,unused,name] of sections){const b=btn(name,()=>open(dest),'ca-section-button');b.dataset.caAnalysis=dest;if(dest===key)b.setAttribute('aria-current','page');sectionNav.append(b)}
    heading.append(headingText,sectionNav);target.prepend(heading);
  }
  const backup=el('details','ca-journal-group');backup.id='caJournalBackup';backup.append(el('summary','','Хранение и резервные копии'));
  const toolbar=journalCard.querySelector('.journal-toolbar'),saveArea=el('div','ca-journal-primary');
  saveArea.append(by('journalSaveBtn'));journalCard.insertBefore(saveArea,toolbar);
  journalCard.insertBefore(backup,toolbar);backup.append(toolbar,by('cloudAuthPanel'),by('driveBackupPanel'));
  const subtitles=[...journalCard.querySelectorAll(':scope > .journal-subtitle')];
  const followup=el('details','ca-journal-group');followup.id='caJournalFollowup';followup.append(el('summary','','Добавить отметку'));
  const followupTitle=subtitles.find(n=>n.textContent.includes('Отметка по'));
  if(followupTitle){const form=followupTitle.nextElementSibling;journalCard.insertBefore(followup,followupTitle);followup.append(form);followupTitle.remove();}
  const list=by('journalList'),listTitle=subtitles.find(n=>n.textContent.includes('Последние наблюдения'));
  if(listTitle&&list){journalCard.insertBefore(listTitle,backup);journalCard.insertBefore(list,backup);}
  menu.prepend(el('h2','ca-menu-title','Рабочее пространство'));
  scanner.querySelector('p').classList.add('ca-sub');
  scanner.append(el('h3','','Доступные рынки'));
  const scannerMarkets=el('div','ca-market-list');
  for(const option of symbol.options){
    const name=option.value;const b=btn('',()=>{symbol.value=name;symbol.dispatchEvent(new Event('change'));open('chart');},'ca-market-row');
    const logo=el('span','ca-coin'+(name==='ETHUSDT'?' eth':''),name==='ETHUSDT'?'Ξ':'₿');
    const caption=el('div');caption.append(el('strong','',name),el('small','',name==='ETHUSDT'?'Ethereum / Tether':'Bitcoin / Tether'));b.append(logo,caption,el('span','ca-market-arrow','›'));scannerMarkets.append(b);
  }
  scanner.append(scannerMarkets);
  if(scannerConfig){
  function registerMarket(name){
    if(!scannerConfig.okxPreview||typeof name!=='string'||!/^[A-Z0-9]+USDT$/.test(name))return;
    if(!Array.from(symbol.options).some(o=>o.value===name)){
      const opt=el('option','',name.slice(0,-4)+'/USDT');opt.value=name;symbol.append(opt);
    }
    if(!Array.from(by('symbolSeg').querySelectorAll('button')).some(b=>b.dataset.symbol===name)){
      const b=el('button','',name);b.type='button';b.dataset.symbol=name;by('symbolSeg').append(b);
    }
  }
  // Verified live catalogue from 2026-12-01 is only a starter list, not current liquidity evidence.
  const starter=scannerConfig.starterMarkets;
  if(scannerConfig.okxPreview){
    starter.forEach(registerMarket);
    symbol.title='Стартовый список проверенных контрактов OKX; каталог обновляется отдельно.';
  }
  window.addEventListener('ca-market-catalog',event=>{
    const names=event.detail?.symbols;
    if(!scannerConfig.okxPreview||!Array.isArray(names)||names.length>25||!names.length||names.some(n=>typeof n!=='string'||!/^[A-Z0-9]+USDT$/.test(n)))return;
    const active=scannerConfig.getSymbol(),keep=new Set(['BTCUSDT','ETHUSDT',...names,active]);
    for(const o of Array.from(symbol.options))if(!keep.has(o.value))o.remove();
    for(const b of Array.from(by('symbolSeg').querySelectorAll('button')))if(!keep.has(b.dataset.symbol))b.remove();
    keep.forEach(registerMarket);
    symbol.value=active;symbol.title='Актуальный отбор OKX · '+new Date(event.detail.asOfMs).toLocaleTimeString('ru-RU');
  });
  window.addEventListener('ca-scan-open',event=>{
    const {symbol:name,interval}=event.detail||{};
    if(!scannerConfig.okxPreview||typeof name!=='string'||!/^[A-Z0-9]+USDT$/.test(name)||!['60','240','D'].includes(interval))return;
    registerMarket(name);
    open('chart');scannerConfig.selectMarket?.(name,interval);
    symbol.value=name;timeframe.value=interval;
    symbol.dispatchEvent(new Event('change'));timeframe.dispatchEvent(new Event('change'));
  });
  }

  menu.append(by('analysisDisclaimer'));
  // Keep the existing zoom/reset/cursor handlers; replace only the layer shortcut.
  const rail=chartStage.querySelector('.ca-chart-tools');rail.classList.add('ca-tool-rail');
  const oldLayer=rail.querySelector('[data-ca-chart-action="layers"]');if(oldLayer)oldLayer.hidden=true;
  const railLayers=btn('',()=>layers.click(),'ca-chart-tool');railLayers.id='caRailLayers';railLayers.setAttribute('aria-label','Слои графика');railLayers.title='Слои графика';railLayers.innerHTML=svg(iconPaths.layers);rail.append(railLayers);
  new MutationObserver(()=>railLayers.setAttribute('aria-expanded',layers.getAttribute('aria-expanded'))).observe(layers,{attributes:true,attributeFilter:['aria-expanded']});railLayers.setAttribute('aria-expanded','false');
  // Automatic landscape chart focus, not the browser Fullscreen API.
  const landscape=window.matchMedia('(orientation: landscape) and (max-width: 1100px) and (max-height: 600px)');
  let landscapePanels=false;
  const landscapeToggle=btn('',()=>{landscapePanels=!landscapePanels;syncLandscape();},'ca-chart-tool ca-landscape-toggle');
  landscapeToggle.id='caLandscapePanels';landscapeToggle.innerHTML=svg(iconPaths.expand);rail.prepend(landscapeToggle);
  const landscapeQuote=el('div','ca-landscape-quote');landscapeQuote.setAttribute('aria-label','Инструмент и источник цены');chartStage.append(landscapeQuote);
  const refreshLandscapeQuote=()=>{
    landscapeQuote.textContent=[symbol.value,timeframe.selectedOptions[0]?.textContent,by('livePrice').textContent.trim(),compactSource.textContent].filter(Boolean).join(' · ');
    landscapeQuote.title=sourceLabel.textContent;
    landscapeQuote.classList.toggle('status-warn',compactSource.classList.contains('status-warn'));
  };
  const quoteObserver=new MutationObserver(refreshLandscapeQuote);
  [by('livePrice'),compactSource].forEach(n=>quoteObserver.observe(n,{subtree:true,childList:true,characterData:true,attributes:true}));
  symbol.addEventListener('change',refreshLandscapeQuote);timeframe.addEventListener('change',refreshLandscapeQuote);
  syncLandscape=()=>{
    const eligible=landscape.matches&&active==='chart';
    const focus=eligible&&!landscapePanels;
    document.body.classList.toggle('ca-landscape-focus',focus);
    landscapeToggle.hidden=!eligible;
    landscapeToggle.setAttribute('aria-label',focus?'Показать панели':'Развернуть график');
    landscapeToggle.title=landscapeToggle.getAttribute('aria-label');
    landscapeToggle.setAttribute('aria-pressed',String(focus));
    if(focus){menu.hidden=true;document.querySelector('.app')?.scrollTo(0,0);}
    refreshLandscapeQuote();
  };
  const onOrientation=()=>{landscapePanels=false;syncLandscape();};
  if(landscape.addEventListener)landscape.addEventListener('change',onOrientation);else landscape.addListener(onOrientation);
  syncLandscape();

  let view='structure';const tabs={};
  for(const [key,label] of [['structure','Структура'],['scenario','Сценарий'],['impulse','Импульс']]){
    const b=btn('',()=>{view=key;render()},'');b.innerHTML=svg(iconPaths[key==='structure'?'trend':key==='scenario'?'target':'bars']);b.append(el('span','',label));b.setAttribute('aria-pressed',String(key===view));summaryTabs.append(b);tabs[key]=b;
  }
  const value=(id)=>by(id)?.textContent?.trim()||'—';
  const kv=(id,re)=>{const row=[...(by(id)?.querySelectorAll('.kv-row')||[])].find(n=>re.test(n.querySelector('.kv-k')?.textContent||''));return row?.querySelector('.kv-v')?.textContent?.trim()||'—'};
  function item(label,val){const n=el('div','ca-summary-row'),icon=el('div','ca-row-icon'),content=el('div');icon.innerHTML=svg(iconPaths[/Структура|решение/.test(label)?'trend':/зоны|Поддержка|Сопротивление/.test(label)?'layers':/Импульс/.test(label)?'bolt':'bars']);const text=el('span','',val);text.title=val;content.append(el('strong','',label),text);n.append(icon,content);return n}
  function render(){
    Object.entries(tabs).forEach(([key,b])=>b.setAttribute('aria-pressed',String(view===key)));
    const b2Valid=value('b2Status').startsWith('VALID');
    const advancedValid=b2Valid&&/^READ-ONLY · [^·]+ · VALID · /.test(value('advancedAnalyticsStatus'));
    updateLegend();
    const decision=/^(LONG|SHORT|WAIT)$/.test(value('decisionBadge'))?value('decisionBadge'):'WAIT';
    const reason=by('decisionReasons')?.querySelector('li')?.textContent||'Ожидание данных';
    const structure=b2Valid?kv('b2StructureList',/^Структура$/):'Нет подтверждённых данных';
    const near=(re)=>{if(!advancedValid)return '—';const v=kv('advancedAnalyticsList',re).split(' · ')[0];return v.startsWith('Нет активной зоны')?'Нет зоны':v};
    const selected=view==='structure'?[['Структура',structure],['Ключевые зоны','S: '+near(/^Ближайшая поддержка$/)+'\nR: '+near(/^Ближайшее сопротивление$/)],['Импульс',advancedValid?kv('advancedAnalyticsList',/импульс/i):'—'],['Контекст',b2Valid?kv('advancedAnalyticsList',/режим/i):'—']]:view==='scenario'?[['Базовое решение',decision],['Причина',reason],['Кандидаты B7',value('b7Status')]]:[['Режим',advancedValid?kv('advancedAnalyticsList',/режим/i):'—'],['Импульс',advancedValid?kv('advancedAnalyticsList',/импульс/i):'—'],['ATR',value('tileAtr')],['Объём',value('tileVol')]];
    rows.replaceChildren(...selected.map(([a,b])=>item(a,b)));
    scenarioBadge.textContent=decision;scenarioBadge.className='decision-pill decision-'+decision;scenarioReason.textContent=reason;scenarioReason.title=reason;
    const source=journalState.envelope;
    if(!journalState.ready){timeline.replaceChildren(el('div','ca-sub','Чтение журнала…'));counts.textContent='';return}
    const observations=source.observations.slice().sort((a,b)=>b.capturedAtMs-a.capturedAtMs).slice(0,3);
    timeline.replaceChildren(...(observations.length?observations.map(record=>{const n=el('div','ca-timeline-entry');n.append(el('strong','',record.market.symbol+' · '+record.decision),el('small','',new Date(record.capturedAtMs).toLocaleString('ru-RU')),el('span','ca-observation-text',(record.analysisSnapshot.reasons||[])[0]||'Наблюдение сохранено'));return n}):[el('div','ca-sub','Пока нет сохранённых наблюдений.')]));
    counts.replaceChildren(...[['Записи',source.observations.length],['Отметки',source.followups.length],['Сделки',source.actualTrades.length]].map(([label,count])=>{const box=el('span','ca-count-chip');box.append(el('span','',label),el('strong','',String(count)));return box}));
    if(journalState.readOnly)counts.append(el('small','','Только чтение'));
  }
  let pending=false;const refresh=()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;render()})};
  const observer=new MutationObserver(refresh);
  ['b2Status','b2StructureList','advancedAnalyticsStatus','advancedAnalyticsList','decisionBadge','decisionReasons','b7Status','tileAtr','tileVol','journalList','journalCount','journalStatus'].map(by).filter(Boolean).forEach(n=>observer.observe(n,{childList:true,subtree:true,characterData:true,attributes:true}));
  document.querySelectorAll('#symbolSeg button,#tfSeg button').forEach(b=>b.addEventListener('click',refresh));
  by('chartModeSeg')?.querySelector('[data-chart-mode="structure"]')?.click();
  // Default visual subset only: keep all engines and individual layer switches intact.
  for(const key of ['emas','events','retests']){
    const b=panel.querySelector('[data-chart-layer="'+key+'"]');
    if(b?.getAttribute('aria-pressed')==='true')b.click();
  }
  render();window.dispatchEvent(new Event('resize'));

    // @future-workspace-body:end
    mounted = true;
    return true;
  }
  return Object.freeze({ mount, isMounted: () => mounted });
}

module.exports = { createFutureWorkspaceController };
