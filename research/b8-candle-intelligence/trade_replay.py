"""First predeclared pilot (four per instrument/week) or full cohort via dispatch.
B7 frozen; B8 R1 phase rule frozen. Native 1s for entry and subsequent covered execution.
15min is *coverage*, not an opportunity expiry or exit. Pending timing after coverage is censored."""
import csv,hashlib,json,pathlib,sys,time,urllib.request,urllib.parse,decimal
from collections import Counter
from core import CandleCore,N
from patterns import Bar,aggregate
from hypothesis import B7Plan,HypothesisObserver
from execution import next_second,touched,geometry,evaluate,select_cases
root=pathlib.Path(sys.argv[1]);symbol=sys.argv[2];week=sys.argv[3];limit=sys.argv[4];out=pathlib.Path(sys.argv[5]);out.mkdir(parents=True,exist_ok=True)
scope='OKX:'+symbol;inst=symbol[:-4]+'-USDT-SWAP';url='https://www.okx.com/api/v5/market/history-candles'
manifest=json.loads((root/'lower'/f'{symbol}-manifest.json').read_text())
p=root/'lower'/f'{symbol}_1.csv'
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
with p.open() as f:native=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
lookup={b.ts:b for b in native}
report=json.loads((root/'results'/week/f'reaction-report-{symbol}.json').read_text())
timing=json.loads((root/'results'/week/f'bridge-{symbol}.json').read_text())
modes=['baseline','frozen_5m','independent_1m','strict_5m','cadence_1m','bridge_1m','bridge_gate']
assert len(report['outcomes'])==len(timing['cases'])
prior={}
for c,r in zip(report['outcomes'],timing['cases']):
    assert all(c[k]==r['original'][k] for k in ('at','side','route','fill','entry','stop','target'))
    prior[(c['at'],c['route'])]=r
chosen=select_cases(report['outcomes'],limit)
# No outcome used in selection. Archive seconds downloaded per candidate; local cache within shard.
cache={}
def fetch(begin,end):
    cursor=end;rows={};pages=0
    while cursor>begin:
        if cursor-100000>=begin and all(t in cache for t in range(cursor-100000,cursor,1000)):
            for t in range(cursor-100000,cursor,1000):rows[t]=cache[t]
            cursor-=100000;continue
        q=urllib.parse.urlencode(dict(instId=inst,bar='1s',after=cursor,limit=100))
        for attempt in range(5):
            try:
                with urllib.request.urlopen(urllib.request.Request(url+'?'+q,headers={'User-Agent':'CryptoAnalyst-B8-research/1.0','Accept':'application/json'}),timeout=30) as f:j=json.load(f)
                assert j['code']=='0' and j['data'],j
                break
            except Exception:
                if attempt==4:raise
                time.sleep(2**attempt)
        data=j['data'];ts=[int(r[0]) for r in data]
        assert all(t<cursor for t in ts) and all(a>b for a,b in zip(ts,ts[1:])),('PAGINATION',cursor)
        for r in data:
            t=int(r[0]);assert len(r)==9 and r[8]=='1' and t%1000==0
            if begin<=t<end:
                assert t not in rows
                o,h,l,c,contracts,v,q=map(decimal.Decimal,r[1:8])
                assert all(x.is_finite() for x in (o,h,l,c,contracts,v,q)) and 0<l<=min(o,c)<=max(o,c)<=h and min(contracts,v,q)>=0
                a=[t,r[1],r[2],r[3],r[4],r[6],r[7]]
                if t in cache:assert cache[t]==a
                rows[t]=a;cache[t]=a
        cursor=min(ts);pages+=1;time.sleep(.35)
    assert sorted(rows)==list(range(begin,end,1000)),('MISSING_NATIVE_DATA',len(rows))
    file=out/f'{symbol}-{end}-1s.csv'
    with file.open('w',newline='') as f:
        w=csv.writer(f);w.writerow(['ts','open','high','low','close','volume','turnover']);w.writerows(rows[t] for t in sorted(rows))
    return [Bar(t,*map(float,rows[t][1:])) for t in sorted(rows)],dict(file=file.name,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),pages=pages)
def eq(a,b):return a.ts==b.ts and all(abs(x-y)<=1e-8*max(1,abs(x),abs(y)) for x,y in zip((a.o,a.h,a.l,a.c,a.v,a.q),(b.o,b.h,b.l,b.c,b.v,b.q)))
results=[]
for c in chosen:
    fill=c['fill'];assert fill%60000==0 and c['at']<fill and c['entry']==lookup[fill].o
    begin=fill-40*60000;end=fill+15*60000
    seconds,archive=fetch(begin,end);derived=aggregate(seconds,60000)
    assert all(eq(x,lookup[x.ts]) for x in derived),'NATIVE_MINUTE_PARITY'
    sm={b.ts:b for b in seconds}
    core=CandleCore(scope)
    history=[b for b in native if b.ts<begin][-N:]
    if len(history)>=N:core.seed_minutes(history)
    for b in seconds:
        if b.ts>=fill:break
        core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
    history=[b for b in native if b.ts<fill][-N:];assert len(history)==N
    core.hist[60].clear();core.hist[60].extend(history)
    first=next(b for b in seconds if b.ts>=fill and b.v>0)
    assert first.ts<fill+60000 and first.o==c['entry'],'REFERENCE_FIRST_TRADE'
    plan=B7Plan(f'{symbol}:{c["at"]}:{c["route"]}',scope,c['side'],c['at'],first.ts,first.ts+1500,c['entry'],c['stop'],c['target'])
    observer=HypothesisObserver(plan)
    scheduled=None;executed=None;last=None;attempts=Counter();ready_count=0;first_ready=None;states=Counter()
    for b in seconds:
        if b.ts<first.ts:
            if b.ts>=fill:core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
            continue
        # A previously scheduled fill is evaluated at the next eligible opening,
        # without reading the current candle's high/low/close first.
        if scheduled is not None and b.ts==scheduled['fill']:
            if last and last['terminal'] is not None:
                # A terminal touch in the intervening second may not have been
                # available before fill; conservatively censor instead of claiming saved SL.
                attempts['INTERVENING_BOUNDARY']+=1
                scheduled=None
            elif b.v==0:
                attempts['NO_TRADE_AT_FILL']+=1;scheduled=None
            else:
                rr=geometry(plan.side,b.o,plan.stop,plan.target)
                if rr is None or rr<2:
                    attempts['RR_OR_BOUNDARY_AT_OPEN']+=1;scheduled=None
                else:
                    executed=evaluate(plan.side,b.o,plan.stop,plan.target,b.ts,sm,lookup)
                    executed['signalAt']=scheduled['at'];executed['delaySeconds']=(b.ts-first.ts)/1000
                    break
        x=core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
        r=observer.observe(b,x);assert r['decision']=='WAIT' and r['decisionAuthority']=='NONE'
        assert (r['plan']['side'],r['plan']['entry'],r['plan']['stop'],r['plan']['target'])==(c['side'],c['entry'],c['stop'],c['target'])
        last=r;states[r['phase']]+=1
        if r['researchReady']:
            assert r['terminal'] is None and r['rrAtObservedPrice']>=2
            ready_count+=1
            if first_ready is None:first_ready=dict(at=r['at'],observedPrice=r['price'],rr=r['rrAtObservedPrice'])
            if scheduled is None:scheduled=dict(at=r['at'],fill=next_second(r['at']))
        if r['terminal'] and scheduled is None:break
    if executed is None:
        # Distinguish genuine pre-entry terminal invalidation from unobserved timing later.
        reason='CENSORED_TIMING'
        if last and last['terminal']:reason=last['terminal']
        if attempts['INTERVENING_BOUNDARY']:reason='AMBIGUOUS_PRE_FILL'
        executed=dict(result=reason)
    old=prior[(c['at'],c['route'])]
    native_baseline=evaluate(plan.side,plan.entry,plan.stop,plan.target,first.ts,sm,lookup)
    # Minute baseline is the original frozen comparator; seconds baseline exposes ordering differences.
    rec=dict(symbol=symbol,week=week,side=plan.side,at=c['at'],referenceAt=first.ts,entry=plan.entry,stop=plan.stop,target=plan.target,
             original={m:old[m] for m in modes},nativeBaseline=native_baseline,b8=executed,archive=archive,nativeParity=len(derived),
             observedSeconds=sum(states.values()),firstReady=first_ready,readyObservations=ready_count,attempts=dict(attempts),states=dict(states))
    results.append(rec)
    print('B8_CASE '+json.dumps({k:v for k,v in rec.items() if k not in ('original','archive','states')}),flush=True)
(out/f'{symbol}-{week}-trade.json').write_text(json.dumps(dict(symbol=symbol,week=week,available=len(report['outcomes']),selected=len(chosen),cases=results),indent=2))
print('B8_SHARD '+json.dumps(dict(symbol=symbol,week=week,available=len(report['outcomes']),selected=len(results),b8=dict(Counter(r['b8']['result'] for r in results)))))
