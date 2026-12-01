'use strict';
const SCANNER_UI_COMPAT_BLOB = '2bd279facf414ffd5cd34c93aef7d2fd720933a5';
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
    Object.defineProperty(node, 'addEventListener', {
      configurable: true,
      writable: true,
      value(type, listener, options) {
        originalAdd(type, listener, options);
        cleanups.push(() => originalRemove(type, listener, options));
      }
    });
    cleanups.push(() => {
      if (originalDescriptor) Object.defineProperty(node, 'addEventListener', originalDescriptor);
      else delete node.addEventListener;
      trackedNodes.delete(node);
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
 const by=id=>document.getElementById(id);
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const button=(label,fn)=>{const n=el('button','btn',label);n.type='button';n.addEventListener('click',fn);return n};
 host.replaceChildren(el('h2','','Скринер рынка'),el('p','ca-sub','OKX · USDT perpetual · поиск ситуаций на закрытых свечах, не торговые сигналы.'));
 const controls=el('div','ca-scan-controls'),status=el('p','ca-scan-status','Обновите список ликвидных контрактов.'),results=el('div','ca-scan-results'),filters=el('div','ca-scan-filters');
 status.id='caScanStatus';status.setAttribute('role','status');
 const tf=el('select','ca-quote-select');tf.id='caScanTf';tf.setAttribute('aria-label','Таймфрейм скринера');
 for(const [v,label] of [['60','1H'],['240','4H'],['D','1D']]){const n=el('option','',label);n.value=v;tf.append(n)}tf.value='240';
 const filter=el('select','ca-quote-select');filter.id='caScanFilter';filter.setAttribute('aria-label','Фильтр событий');
 for(const [v,label] of [['ALL','Все результаты'],['WATCH','Есть события'],['ZONE','Рядом с зоной'],['EVENT','Изменение структуры'],['RETEST','Ретест'],['IMPULSE','Импульс'],['SQUEEZE','Squeeze'],['SETUP','Сценарии B7'],['BLOCKED','Ошибки и блокировки']]){const n=el('option','',label);n.value=v;filter.append(n)}
 let markets=[],rows=[],busy=false,controller=null,generation=0,cancelled=false,catalogAt=0,lastRunStatus='';
 const progress=el('progress');progress.id='caScanProgress';progress.max=1;progress.value=0;
 const catalogBtn=button('Обновить рынок',refresh);catalogBtn.id='caUniverseRefresh';
 const startBtn=button('Сканировать',start);startBtn.id='caScanStart';startBtn.disabled=true;
 const stopBtn=button('Остановить',cancel);stopBtn.id='caScanStop';stopBtn.disabled=true;
 controls.append(catalogBtn,tf,startBtn,stopBtn);filters.append(filter,progress);host.append(controls,status,filters,results);
 function sync(){catalogBtn.disabled=busy;tf.disabled=busy;startBtn.disabled=busy||!markets.length;stopBtn.disabled=!busy;}
 function cancel(){if(!busy)return;cancelled=true;generation++;controller?.abort();scanner.cancel();status.textContent='Остановка…';}
 function tags(row){
  const f=row?.features;if(row?.status!=='VALID'||!f)return [];
  const out=[];
  for(const z of f.zones||[])out.push(['ZONE',(z.side==='SUPPORT'?'Поддержка':'Сопротивление')+' · '+z.distanceAtr.toFixed(2)+' ATR']);
  for(const e of f.events||[])out.push(['EVENT',e.type+' · '+(e.direction||'')]);
  for(const r of f.retests||[])out.push(['RETEST',(r.status==='RETEST_SUCCESSFUL'?'Ретест удержан':'Ретест не удержан')+' · реконструкция']);
  if(f.impulse&&isImpulseWatch(f.impulse.classification))out.push(['IMPULSE',f.impulse.classification+' · '+(f.impulse.direction||'')]);
  if(f.squeeze?.state==='SQUEEZE'||f.squeeze?.event==='RELEASE')out.push(['SQUEEZE',f.squeeze.event==='RELEASE'?'Выход из Squeeze':'Squeeze · '+f.squeeze.bars+' баров']);
  for(const s of f.setups||[])out.push(['SETUP',s.type+' · '+s.status]);
  return out;
 }
 function draw(){
  results.replaceChildren();let visible=0;const now=Date.now();
  for(const m of markets){
   const row=rows.find(x=>x.symbol===m.symbol),stale=row?.status==='VALID'&&now-row.asOfMs>120000;
   const signals=stale?[]:tags(row),key=filter.value;
   if(key==='WATCH'&&!signals.length||!['ALL','WATCH','BLOCKED'].includes(key)&&!signals.some(s=>s[0]===key)||key==='BLOCKED'&&!(row&&row.status!=='VALID'||stale))continue;
   visible++;
   const card=el('article','ca-scan-card');card.dataset.symbol=m.symbol;
   const title=el('div','ca-scan-title');title.append(el('strong','',m.symbol),el('span','',stale?'Устарело':row?.status||'Не проверен'));
   const stats=el('p','ca-sub','Оборот (снимок каталога) ≈ '+(m.approxTurnoverUSDT/1e6).toFixed(1)+' млн USDT · Спред '+m.spreadBps.toFixed(1)+' б.п.');
   const context=el('p','ca-sub',row?.status==='VALID'&&!stale?[row.features?.structure,row.features?.regime,row.features?.impulse?.classification].filter(Boolean).join(' · ')||'Контекст не определён':row?.reason==='INSUFFICIENT_LISTING_HISTORY'?'Недостаточно истории контракта: максимум '+row.maxFullBars+' из '+row.requiredBars+' закрытых свечей':row?.reason||'История ещё не проверена');
   const chipBox=el('div','ca-scan-tags');for(const [,label] of signals)chipBox.append(el('span','',label));
   if(row?.status==='VALID'&&!stale&&!signals.length)chipBox.append(el('span','','Нет событий по фильтрам'));
   const time=el('small','',row?.asOfMs?'Снимок: '+new Date(row.asOfMs).toLocaleTimeString('ru-RU'):'');
   const open=button('Открыть график',()=>{cancel();window.dispatchEvent(new CustomEvent('ca-scan-open',{detail:{symbol:m.symbol,interval:tf.value}}))});
   open.title='Открыть график и загрузить его данные независимо от статуса сканирования';
   card.append(title,stats,context,chipBox,time,open);results.append(card);
  }
  if(!visible)results.append(el('p','ca-sub',markets.length?'Нет результатов по выбранному фильтру.':'Список пока пуст.'));
 }
 async function refresh(){
  if(busy)return;busy=true;cancelled=false;const id=++generation;controller=new AbortController();sync();status.textContent='Загрузка списка OKX…';
  try{const u=await fetchUniverse(controller.signal);if(id!==generation)return;markets=u.markets;catalogAt=u.asOfMs;window.dispatchEvent(new CustomEvent('ca-market-catalog',{detail:{symbols:markets.map(m=>m.symbol),asOfMs:catalogAt}}));rows=[];progress.max=Math.max(1,markets.length);progress.value=0;status.textContent='Отобрано '+markets.length+' из '+u.eligibleCount+' подходящих. История не проверена.';draw();}
  catch(e){if(id===generation)status.textContent='Ошибка каталога: '+String(e?.message||e)+'. Стартовые инструменты доступны в списке графика.';}
  finally{busy=false;controller=null;if(cancelled)status.textContent='Остановлено.';sync();}
 }
 async function start(){
  if(busy||!markets.length)return;
  if(Date.now()-catalogAt>120000){status.textContent='Каталог устарел. Обновите рынок.';return}
  if(Date.now()<gate.cooldownUntil()){status.textContent='Лимит OKX. Повторите после завершения паузы.';return}
  busy=true;cancelled=false;const id=++generation;rows=[];progress.max=markets.length;progress.value=0;status.textContent='Сканирование… Проверено 0 / '+markets.length;sync();draw();
  try{const output=await scanner.run(markets,tf.value,{onProgress:p=>{if(id!==generation)return;rows.push(p.row);progress.value=p.done;status.textContent='Проверено '+p.done+' / '+p.total;draw();}});if(id!==generation)return;lastRunStatus=output.status;status.textContent=(output.status==='RATE_LIMITED'?'Остановлено: лимит OKX. ':'Готово. ')+'Проверено '+output.rows.length+' / '+markets.length+' · допущено '+rows.filter(r=>r.status==='VALID').length;}
  catch(e){if(id===generation)status.textContent='Ошибка сканирования: '+String(e?.message||e);}
  finally{busy=false;if(cancelled)status.textContent='Остановлено. Частичные результаты сохранены до следующего скана.';sync();draw();}
 }
 filter.addEventListener('change',draw);tf.addEventListener('change',()=>{rows=[];progress.value=0;status.textContent=markets.length?'Таймфрейм изменён. Запустите сканирование.':'Обновите список ликвидных контрактов.';draw()});
 new MutationObserver(()=>{if(host.hidden)cancel();else draw()}).observe(host,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else draw()});window.addEventListener('pagehide',cancel);
 setInterval(()=>{if(!host.hidden&&!document.hidden)draw()},15000);
 draw();
 // Refresh only the catalogue, never auto-scan. Chart remains directly selectable offline.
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
