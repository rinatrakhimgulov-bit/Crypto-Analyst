'use strict';
const SCANNER_UI_COMPAT_BLOB = '7378e0e5c8f73450ec544eaa45d156d7c62b67cc';
const SCANNER_UI_BOOTSTRAP_COMPAT_BLOB = '8152cbedc30ae824c591e9c05842d57c5709dd5c';

function createScannerUiController(dependencies) {
  const deps = dependencies || {};
  const nativeDocument = deps.document;
  const nativeWindow = deps.window;
  const NativeAbortController = deps.AbortController;
  const NativeMutationObserver = deps.MutationObserver;
  const NativeCustomEvent = deps.CustomEvent;
  const NativeDate = deps.Date;
  const nativeSetInterval = deps.setInterval;
  const nativeClearInterval = deps.clearInterval;
  if (!nativeDocument || !nativeWindow ||
      typeof NativeAbortController !== 'function' ||
      typeof NativeMutationObserver !== 'function' ||
      typeof NativeCustomEvent !== 'function' ||
      typeof NativeDate !== 'function' || typeof NativeDate.now !== 'function' ||
      typeof nativeSetInterval !== 'function' || typeof nativeClearInterval !== 'function') {
    throw new TypeError('SCANNER_UI_CONTROLLER_DEPS');
  }

  let mounted = false;
  let host = null;
  let originalChildren = [];
  let activeScanner = null;
  let cleanups = [];
  let observers = new Set();
  let abortControllers = new Set();
  let intervals = new Set();
  let trackedNodes = new WeakSet();

  function trackNode(node) {
    if (!node || typeof node.addEventListener !== 'function' || trackedNodes.has(node)) return node;
    trackedNodes.add(node);
    const originalAdd = node.addEventListener.bind(node);
    const originalRemove = node.removeEventListener.bind(node);
    const originalDescriptor = Object.getOwnPropertyDescriptor(node, 'addEventListener');
    let restoreTracked=false;
    Object.defineProperty(node, 'addEventListener', {
      configurable: true,
      writable: true,
      value(type, listener, options) {
        originalAdd(type, listener, options);
        if(!restoreTracked){restoreTracked=true;cleanups.push(() => {
          if (originalDescriptor) Object.defineProperty(node, 'addEventListener', originalDescriptor);
          else delete node.addEventListener;
          trackedNodes.delete(node);
        });}
        cleanups.push(() => originalRemove(type, listener, options));
      }
    });

    return node;
  }

  function trackedTarget(target, kind) {
    return new Proxy(target, {
      get(object, property) {
        if (property === 'addEventListener') {
          return (type, listener, options) => {
            object.addEventListener(type, listener, options);
            cleanups.push(() => object.removeEventListener(type, listener, options));
          };
        }
        if (kind === 'document' && property === 'createElement') {
          return (...args) => trackNode(object.createElement(...args));
        }
        if (kind === 'document' && property === 'querySelectorAll') {
          return (...args) => Array.from(object.querySelectorAll(...args), node => trackNode(node));
        }
        if (kind === 'window' && property === 'dispatchEvent') {
          return event => {
            if (!mounted && event && event.type === 'ca-market-catalog') return false;
            return object.dispatchEvent(event);
          };
        }
        const value = Reflect.get(object, property, object);
        return typeof value === 'function' ? value.bind(object) : value;
      }
    });
  }

  function releaseResources() {
    for (const instance of abortControllers) { try { instance.abort(); } catch (_) {} }
    abortControllers.clear();
    for (const observer of observers) { try { observer.disconnect(); } catch (_) {} }
    observers.clear();
    for (const interval of intervals) { try { nativeClearInterval(interval); } catch (_) {} }
    intervals.clear();
    for (const cleanup of cleanups.splice(0).reverse()) { try { cleanup(); } catch (_) {} }
    trackedNodes = new WeakSet();
  }

  function mount(options) {
    if (mounted) return false;
    if (!options || !options.scanner || typeof options.scanner.run !== 'function' ||
        typeof options.scanner.cancel !== 'function' || !options.gate ||
        typeof options.gate.cooldownUntil !== 'function' ||
        typeof options.fetchUniverse !== 'function' ||
        typeof options.isImpulseWatch !== 'function') {
      throw new Error('SCANNER_UI_DEPS');
    }

    host = nativeDocument.getElementById('caScanner');
    if (!host) return false;
    originalChildren = Array.from(host.childNodes || []);
    cleanups = [];
    observers = new Set();
    abortControllers = new Set();
    intervals = new Set();
    trackedNodes = new WeakSet();

    const document = trackedTarget(nativeDocument, 'document');
    const window = trackedTarget(nativeWindow, 'window');
    const AbortController = class extends NativeAbortController {
      constructor(...args) { super(...args); abortControllers.add(this); }
      abort(...args) { abortControllers.delete(this); return super.abort(...args); }
    };
    const MutationObserver = class extends NativeMutationObserver {
      constructor(callback) { super(callback); observers.add(this); }
      disconnect() { observers.delete(this); return super.disconnect(); }
    };
    const CustomEvent = NativeCustomEvent;
    const Date = NativeDate;
    const setInterval = (callback, delay, ...args) => {
      const id = nativeSetInterval(callback, delay, ...args);
      intervals.add(id);
      return id;
    };
    const nativeScanner = options.scanner;
    const scanner = Object.freeze({
      run(markets, interval, runOptions = {}) {
        const onProgress = runOptions && runOptions.onProgress;
        const wrappedOptions = typeof onProgress === 'function'
          ? { ...runOptions, onProgress: progress => { if (mounted) onProgress(progress); } }
          : runOptions;
        return nativeScanner.run(markets, interval, wrappedOptions);
      },
      cancel(...args) { return nativeScanner.cancel(...args); }
    });
    activeScanner = nativeScanner;

    function mountScannerUI({scanner,gate,fetchUniverse,isImpulseWatch}) {
      // @scanner-ui-body:start

 if(!scanner||typeof scanner.run!=='function'||typeof scanner.cancel!=='function'||!gate||typeof gate.cooldownUntil!=='function'||typeof fetchUniverse!=='function'||typeof isImpulseWatch!=='function')throw Error('SCANNER_UI_DEPS');
 const host=document.getElementById('caScanner');if(!host)return;
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const button=(label,fn)=>{const n=el('button','btn',label);n.type='button';n.addEventListener('click',fn);return n};
 host.replaceChildren(el('h2','','Сканер рынка'),el('p','ca-sub','OKX · события на закрытых свечах, не торговые сигналы.'));
 const controls=el('div','ca-scan-controls'),status=el('p','ca-scan-status','Загрузка рынка…'),results=el('div','ca-scan-results'),filters=el('div','ca-scan-filters');
 status.id='caScanStatus';status.setAttribute('role','status');
 const tf=el('select','ca-quote-select');tf.id='caScanTf';tf.setAttribute('aria-label','Таймфрейм скринера');
 for(const [v,label] of [['60','1H'],['240','4H'],['D','1D']]){const n=el('option','',label);n.value=v;tf.append(n)}tf.value='240';
 const filter=el('select','ca-quote-select');filter.id='caScanFilter';filter.setAttribute('aria-label','Фильтр событий');
 for(const [v,label] of [['ALL','Все события'],['ZONE','Рядом с зоной'],['EVENT','Изменение структуры'],['RETEST','Ретест'],['IMPULSE','Импульс'],['SQUEEZE','Сжатие волатильности'],['SETUP','Сценарии B7']]){const n=el('option','',label);n.value=v;filter.append(n)}
 let markets=[],rows=[],busy=false,controller=null,generation=0,cancelled=false,catalogAt=0,hasRun=false,lastRunAt=0;
 const progress=el('progress');progress.id='caScanProgress';progress.max=1;progress.value=0;
 const catalogBtn=button('Обновить рынок',refresh);catalogBtn.id='caUniverseRefresh';
 const startBtn=button('Сканировать',start);startBtn.id='caScanStart';startBtn.disabled=true;
 const stopBtn=button('Остановить',()=>{auto.checked=false;cancel();sync()});stopBtn.id='caScanStop';stopBtn.disabled=true;
 const auto=el('input');auto.type='checkbox';auto.id='caScanAuto';
 const autoLabel=el('label','ca-scan-auto');autoLabel.append(auto,el('span','','Автосканирование · пока приложение открыто'));
 const summary=el('div','ca-scan-summary');
 const metric=(label,id)=>{const box=el('div','ca-scan-metric'),value=el('strong','','0');value.id=id;box.append(el('small','',label),value);summary.append(box);return value};
 const checked=metric('Проверено','caScanChecked'),found=metric('Событий','caScanFound');
 const diagnostics=el('details','ca-scan-diagnostics');const diagTitle=el('summary','','Блокировки: 0'),diagBody=el('div','ca-scan-diagnostic-list');diagnostics.append(diagTitle,diagBody);diagnostics.hidden=true;
 controls.append(tf,startBtn,catalogBtn,stopBtn);filters.append(filter,progress);host.append(controls,autoLabel,status,summary,filters,results,diagnostics);
 function sync(){catalogBtn.disabled=busy;tf.disabled=busy;startBtn.disabled=busy||!markets.length;stopBtn.disabled=!busy&&!auto.checked;}
 function cancel(){if(!busy)return;cancelled=true;generation++;controller?.abort();scanner.cancel();status.textContent='Остановка…';}
 function tags(row){
  const f=row?.features;if(row?.status!=='VALID'||!f)return [];
  const out=[];
  for(const z of f.zones||[])out.push(['ZONE',(z.side==='SUPPORT'?'Поддержка':'Сопротивление')+' · '+z.distanceAtr.toFixed(2)+' ATR']);
  for(const e of f.events||[])out.push(['EVENT',e.type+' · '+(e.direction||'')]);
  for(const r of f.retests||[])out.push(['RETEST',(r.status==='RETEST_SUCCESSFUL'?'Ретест удержан':'Ретест не удержан')+' · реконструкция']);
  if(f.impulse&&isImpulseWatch(f.impulse.classification))out.push(['IMPULSE',f.impulse.classification+' · '+(f.impulse.direction||'')]);
  if(f.squeeze?.state==='SQUEEZE'||f.squeeze?.event==='RELEASE')out.push(['SQUEEZE',f.squeeze.event==='RELEASE'?'Выход из Squeeze':'Сжатие · '+f.squeeze.bars+' баров']);
  for(const s of f.setups||[])out.push(['SETUP',s.type+' · '+s.status]);
  return out;
 }
 function fresh(row,now){return row?.status==='VALID'&&Number.isSafeInteger(row.asOfMs)&&row.asOfMs<=now+2000&&now-row.asOfMs<=120000}
 function draw(){
  results.replaceChildren();diagBody.replaceChildren();const now=Date.now(),key=filter.value;let visible=0,total=0,blocked=0,stale=0;
  for(const row of rows){
   if(row.status!=='VALID'){blocked++;const reason=row.reason==='INSUFFICIENT_LISTING_HISTORY'?'Недостаточно истории контракта: '+row.maxFullBars+' / '+row.requiredBars+' свечей':row.reason||row.status;diagBody.append(el('p','',row.symbol+' · '+reason));continue;}
   if(!fresh(row,now)){stale++;continue;}
   const signals=tags(row);total+=signals.length;
   const selected=key==='ALL'?signals:signals.filter(s=>s[0]===key);
   if(!selected.length)continue;
   visible++;
   const card=el('button','ca-scan-card ca-scan-event');card.type='button';card.dataset.symbol=row.symbol;card.dataset.interval=row.interval;card.setAttribute('aria-label',row.symbol+' · '+selected.map(s=>s[1]).join(', ')+' · к графику');
   const title=el('div','ca-scan-title');title.append(el('strong','',row.symbol),el('span','',({'60':'1H','240':'4H',D:'1D'})[row.interval]||row.interval));
   const chipBox=el('div','ca-scan-tags');for(const [kind,label] of selected){const chip=el('span','',label);chip.dataset.kind=kind;chipBox.append(chip)}
   const time=el('small','','Снимок: '+new Date(row.asOfMs).toLocaleTimeString('ru-RU'));
   card.append(title,chipBox,time);results.append(card);
  }
  checked.textContent=rows.length+' / '+markets.length;found.textContent=String(total);
  diagTitle.textContent='Блокировки: '+blocked+(stale?' · устарело: '+stale:'');diagnostics.hidden=!blocked&&!stale;
  if(stale)diagBody.append(el('p','','Устаревшие результаты скрыты. Запустите новый скан.'));
  if(!visible)results.append(el('p','ca-scan-empty',busy?'Поиск рыночных событий…':!hasRun?'Запустите сканирование. Здесь появятся только найденные события.':key!=='ALL'?'Нет событий по выбранному фильтру.':stale?'Нет актуальных событий. Обновите сканирование.':'Значимых событий не обнаружено.'));
 }
 results.addEventListener('click',event=>{const card=event.target?.closest?.('button[data-symbol][data-interval]');if(!card||!results.contains(card))return;const row=rows.find(r=>r.symbol===card.dataset.symbol&&r.interval===card.dataset.interval);if(!fresh(row,Date.now())||!tags(row).length){draw();return}window.dispatchEvent(new CustomEvent('ca-scan-open',{detail:{symbol:row.symbol,interval:row.interval}}))});
 async function loadCatalog(id,signal){
  const u=await fetchUniverse(signal);if(id!==generation)return false;
  markets=u.markets;catalogAt=u.asOfMs;window.dispatchEvent(new CustomEvent('ca-market-catalog',{detail:{symbols:markets.map(m=>m.symbol),asOfMs:catalogAt}}));
  progress.max=Math.max(1,markets.length);return true;
 }
 async function refresh(){
  if(busy)return;busy=true;cancelled=false;const id=++generation;controller=new AbortController();sync();status.textContent='Загрузка списка OKX…';
  try{if(!await loadCatalog(id,controller.signal))return;rows=[];hasRun=false;progress.value=0;status.textContent='Рынок готов · '+markets.length+' контрактов. Запустите сканирование.';}
  catch(e){if(id===generation)status.textContent='Ошибка каталога: '+String(e?.message||e);}
  finally{busy=false;controller?.abort();controller=null;if(cancelled)status.textContent='Остановлено.';sync();draw();}
 }
 async function start(){
  if(busy||!markets.length||document.hidden)return;
  if(Date.now()<gate.cooldownUntil()){status.textContent='Лимит OKX. Повторите после завершения паузы.';return}
  busy=true;cancelled=false;const id=++generation;controller=new AbortController();rows=[];hasRun=true;progress.value=0;status.textContent='Сканирование…';sync();draw();
  try{
   if(Date.now()-catalogAt>120000){status.textContent='Обновление рынка…';if(!await loadCatalog(id,controller.signal))return;}
   if(!markets.length){status.textContent='Нет доступных контрактов.';return;}
   progress.max=markets.length;
   const output=await scanner.run(markets,tf.value,{onProgress:p=>{if(id!==generation)return;rows.push(p.row);progress.value=p.done;status.textContent='Проверено '+p.done+' / '+p.total;draw();}});
   if(id!==generation)return;rows=output.rows;lastRunAt=Date.now();status.textContent=(output.status==='RATE_LIMITED'?'Остановлено: лимит OKX. ':'Готово. ')+'Проверено '+rows.length+' / '+markets.length+' · допущено '+rows.filter(r=>r.status==='VALID').length;
  }
  catch(e){if(id===generation){lastRunAt=Date.now();status.textContent='Ошибка сканирования: '+String(e?.message||e);}}
  finally{busy=false;controller?.abort();controller=null;if(cancelled){lastRunAt=Date.now();status.textContent='Остановлено. Частичные результаты сохранены до следующего скана.';}sync();draw();}
 }
 filter.addEventListener('change',draw);tf.addEventListener('change',()=>{rows=[];hasRun=false;progress.value=0;lastRunAt=0;status.textContent=markets.length?'Таймфрейм изменён. Запустите сканирование.':'Обновите рынок.';draw()});
 auto.addEventListener('change',()=>{sync();if(auto.checked&&!busy&&!document.hidden)start()});
 new MutationObserver(()=>{if(!host.hidden)draw()}).observe(host,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else draw()});window.addEventListener('pagehide',cancel);
 setInterval(()=>{if(document.hidden)return;if(!host.hidden)draw();if(auto.checked&&!busy&&markets.length&&Date.now()-lastRunAt>=90000&&Date.now()>=gate.cooldownUntil())start()},15000);
 draw();
 refresh();

      // @scanner-ui-body:end
    }

    try {
      mountScannerUI({ ...options, scanner });
      mounted = true;
      return true;
    } catch (error) {
      try { nativeScanner.cancel(); } catch (_) {}
      releaseResources();
      if (host) host.replaceChildren(...originalChildren);
      host = null;
      originalChildren = [];
      activeScanner = null;
      throw error;
    }
  }

  function unmount() {
    if (!mounted) return false;
    mounted = false;
    let cancelError = null;
    try { if (activeScanner) activeScanner.cancel(); } catch (error) { cancelError = error; }
    releaseResources();
    if (host) host.replaceChildren(...originalChildren);
    host = null;
    originalChildren = [];
    activeScanner = null;
    if (cancelError) throw cancelError;
    return true;
  }

  function getLifecycleState() {
    return Object.freeze({
      mounted,
      listeners: cleanups.length,
      observers: observers.size,
      abortControllers: abortControllers.size,
      intervals: intervals.size
    });
  }

  return Object.freeze({ mount, unmount, isMounted: () => mounted, getLifecycleState });
}

module.exports = { createScannerUiController };
