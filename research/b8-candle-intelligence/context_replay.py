"""Read frozen B7 archive without edits. Acquire independent seconds around preselected B7 plans."""
import csv,datetime as dt,hashlib,json,pathlib,sys,time,urllib.request,urllib.parse,decimal
from collections import Counter
from core import CandleCore,N
from patterns import Bar,aggregate
from hypothesis import B7Plan,HypothesisObserver
root=pathlib.Path(sys.argv[1]);symbol=sys.argv[2];out=pathlib.Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
scope='OKX:'+symbol;inst=symbol[:-4]+'-USDT-SWAP';url='https://www.okx.com/api/v5/market/history-candles'
manifest=json.loads((root/'lower'/f'{symbol}-manifest.json').read_text())
p=root/'lower'/f'{symbol}_1.csv'
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
with p.open() as f:native=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
lookup={b.ts:b for b in native}
# First available original candidate per side per symbol. Selection uses time and direction only,
# no later price, outcome, SL distance, or B8 feature. Follow-up is 15 minutes for diagnostic coverage,
# NOT a trade exit or a lifetime limit.
candidates=[]
for week in ('2026-10-05','2026-10-12','2026-10-19','2026-10-26'):
    r=json.loads((root/'results'/week/f'reaction-report-{symbol}.json').read_text())
    candidates.extend(r['outcomes'])
chosen=[]
for side in ('LONG','SHORT'):
    a=sorted((x for x in candidates if x['side']==side),key=lambda x:x['at'])
    if a:chosen.append(a[0])
assert chosen
def fetch(begin,end):
    cursor=end;rows={};pages=0
    while cursor>begin:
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
                rows[t]=[t,r[1],r[2],r[3],r[4],r[6],r[7]]
        cursor=min(ts);pages+=1;time.sleep(.25)
    assert sorted(rows)==list(range(begin,end,1000)),('MISSING_NATIVE_DATA',len(rows))
    file=out/f'{symbol}-{end}-1s.csv'
    with file.open('w',newline='') as f:
        w=csv.writer(f);w.writerow(['ts','open','high','low','close','volume','turnover']);w.writerows(rows[t] for t in sorted(rows))
    return [Bar(t,*map(float,rows[t][1:])) for t in sorted(rows)],dict(file=file.name,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),pages=pages)
def eq(a,b):return a.ts==b.ts and all(abs(x-y)<=1e-8*max(1,abs(x),abs(y)) for x,y in zip((a.o,a.h,a.l,a.c,a.v,a.q),(b.o,b.h,b.l,b.c,b.v,b.q)))
summary=[]
for c in chosen:
    fill=c['fill'];assert fill%60000==0 and c['at']<fill and c['entry']==lookup[fill].o
    begin=fill-40*60000;end=fill+15*60000
    seconds,archive=fetch(begin,end)
    derived=aggregate(seconds,60000)
    assert all(eq(x,lookup[x.ts]) for x in derived),'NATIVE_MINUTE_PARITY'
    core=CandleCore(scope)
    # Seed with only native closed minutes strictly preceding the first warmup second.
    history=[b for b in native if b.ts<begin][-N:]
    if len(history)>=N:core.seed_minutes(history)
    for b in seconds:
        if b.ts>=fill:break
        core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
    # Overlap verified before restoring a larger closed-only history.
    history=[b for b in native if b.ts<fill][-N:];assert len(history)==N
    core.hist[60].clear();core.hist[60].extend(history)
    # Do NOT expose native 1m open from the future: wait until first actual traded second.
    # B7 plan target is only admitted once original reference open is observable.
    first=next(b for b in seconds if b.ts>=fill and b.v>0)
    assert first.ts<fill+60000 and first.o==c['entry'],'REFERENCE_FIRST_TRADE'
    plan=B7Plan(f'{symbol}:{c["at"]}:{c["route"]}',scope,c['side'],c['at'],first.ts,first.ts+1500,c['entry'],c['stop'],c['target'])
    observer=HypothesisObserver(plan);counts=Counter();ready=0;first_ready=None;last=None;samples=[]
    for b in seconds:
        if b.ts<fill:continue
        x=core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
        if b.ts<first.ts:continue
        r=observer.observe(b,x);assert r['decision']=='WAIT' and r['decisionAuthority']=='NONE'
        assert (r['plan']['side'],r['plan']['entry'],r['plan']['stop'],r['plan']['target'])==(c['side'],c['entry'],c['stop'],c['target'])
        if r['researchReady']:
            assert r['terminal'] is None and r['rrAtObservedPrice']>=2
            ready+=1
            if first_ready is None:first_ready=dict(at=r['at'],observedPrice=r['price'],rr=r['rrAtObservedPrice'])
        counts[r['phase']]+=1;last=r
        if sum(counts.values())%60==0:samples.append(r)
    assert last
    summary.append(dict(side=c['side'],sourceAt=c['at'],referenceAt=first.ts,entry=c['entry'],stop=c['stop'],target=c['target'],archive=archive,nativeParity=len(derived),observations=sum(counts.values()),phases=dict(counts),researchReadyObservations=ready,firstResearchReady=first_ready,terminal=last['terminal'],firstStop=last['firstStop'],firstTarget=last['firstTarget'],samples=samples))
(out/f'{symbol}-context.json').write_text(json.dumps(summary,indent=2))
print('B8_CONTEXT '+json.dumps(dict(symbol=symbol,cases=[{k:v for k,v in x.items() if k!='samples'} for x in summary])))
