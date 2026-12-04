"""Independent B8 archive: two small predeclared windows, native 1s + independent 1m reference."""
import csv,datetime as dt,hashlib,json,pathlib,sys,time,urllib.request,urllib.parse,decimal
from patterns import Bar,aggregate,combine,catalog,CATALOG,LOOKBACK,WARMUP,read_prefix,validate
import numpy as np
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
symbol=sys.argv[2];assert symbol in ('BTCUSDT','ETHUSDT')
inst=symbol[:-4]+'-USDT-SWAP';url='https://www.okx.com/api/v5/market/history-candles'
windows=['2026-10-12T12:00:00','2026-11-16T12:00:00']
def fetch(bar,step,start,end):
    cursor=end;rows={};pages=0
    while cursor>start:
        q=urllib.parse.urlencode(dict(instId=inst,bar=bar,after=cursor,limit=100))
        for attempt in range(5):
            try:
                with urllib.request.urlopen(urllib.request.Request(url+'?'+q,headers={'User-Agent':'CryptoAnalyst-B8-research/1.0','Accept':'application/json'}),timeout=30) as f:j=json.load(f)
                assert j['code']=='0' and j['data'],j
                break
            except Exception:
                if attempt==4:raise
                time.sleep(2**attempt)
        data=j['data'];ts=[int(r[0]) for r in data]
        assert all(t<cursor for t in ts) and all(a>b for a,b in zip(ts,ts[1:])),('PAGINATION',bar)
        for r in data:
            t=int(r[0]);assert len(r)==9 and r[8]=='1' and t%step==0,('SCHEMA_FINALITY',bar,r)
            if start<=t<end:
                assert t not in rows
                o,h,l,c,contracts,v,q=map(decimal.Decimal,r[1:8])
                assert all(x.is_finite() for x in (o,h,l,c,contracts,v,q)) and 0<l<=min(o,c)<=max(o,c)<=h and min(contracts,v,q)>=0
                rows[t]=[t,r[1],r[2],r[3],r[4],r[6],r[7]]
        cursor=min(ts);pages+=1;time.sleep(.25)
    assert sorted(rows)==list(range(start,end,step)),('MISSING_NATIVE_DATA',bar,len(rows),(end-start)//step)
    p=root/f'{symbol}-{end}-{bar}.csv'
    with p.open('w',newline='') as f:
        w=csv.writer(f);w.writerow(['ts','open','high','low','close','volume','turnover']);w.writerows(rows[t] for t in sorted(rows))
    return [Bar(t,*map(float,rows[t][1:])) for t in sorted(rows)],dict(bar=bar,rows=len(rows),pages=pages,sha256=hashlib.sha256(p.read_bytes()).hexdigest(),file=p.name)
def parity(a,b):
    return a.ts==b.ts and all(abs(x-y)<=1e-8*max(1,abs(x),abs(y)) for x,y in zip((a.o,a.h,a.l,a.c,a.v,a.q),(b.o,b.h,b.l,b.c,b.v,b.q)))
summary=dict(symbol=symbol,source=url,library='TA-Lib 0.6.8',catalog=list(CATALOG),windows=[],decisionAuthority='NONE')
for name in windows:
    start=int(dt.datetime.fromisoformat(name).replace(tzinfo=dt.timezone.utc).timestamp()*1000);end=start+30*60000
    # 40 minutes of independent seconds warmup, and 100 minutes of native 1m history.
    sec,sa=fetch('1s',1000,start-40*60000,end)
    ref,ma=fetch('1m',60000,start-100*60000,end)
    native={b.ts:b for b in ref}
    derived=aggregate(sec,60000)
    checks=[parity(b,native[b.ts]) for b in derived]
    assert all(checks),('NATIVE_1M_PARITY',name,sum(checks),len(checks))
    frames={}
    for step in (1000,5000,15000,30000):
        a=sec if step==1000 else aggregate(sec,step)
        full=catalog(a,step);cut=len(a)//2
        prefix=catalog(a[:cut],step)
        for k in CATALOG:np.testing.assert_array_equal(full[k][:cut],prefix[k])
        mask=np.array([b.ts>=start for b in a])
        counts={k:int(np.count_nonzero(v[mask])) for k,v in full.items()}
        frames[str(step//1000)+'s']=dict(observations=int(mask.sum()),zeroVolume=sum(b.v==0 for b in a if b.ts>=start),patternsObserved=sum(v>0 for v in counts.values()),flags=sum(counts.values()),counts=counts,causalChecks=len(CATALOG)*cut)
    early={str(k):dict(earlyFlags=0,confirmedSameCode=0,disappeared=0,changedCode=0,finalFlags=0,missedFinal=0,minutes=0) for k in (5,15,30,45,55)}
    for t in range(start,end,60000):
        hist=[b for b in ref if b.ts<t][-100:]
        children=[b for b in sec if t<=b.ts<t+60000]
        final=read_prefix(hist,children,t,60,t+60500)['patterns']
        for k in (5,15,30,45,55):
            obs=read_prefix(hist,children,t,k,t+k*1000+500)
            assert obs==read_prefix(hist,children[:k],t,k,t+k*1000+500)
            f=obs['patterns'];s=early[str(k)];s['minutes']+=1;s['earlyFlags']+=len(f);s['finalFlags']+=len(final)
            s['confirmedSameCode']+=sum(final.get(n)==v for n,v in f.items())
            s['disappeared']+=sum(n not in final for n in f);s['changedCode']+=sum(n in final and final[n]!=v for n,v in f.items())
            s['missedFinal']+=sum(n not in f for n in final)
    summary['windows'].append(dict(start=name,end=end,archives=[sa,ma],nativeMinuteParity=len(checks),frames=frames,early=early))
(root/f'{symbol}-summary.json').write_text(json.dumps(summary,indent=2))
print('B8_SECONDS '+json.dumps(dict(symbol=symbol,windows=[dict(start=w['start'],nativeMinuteParity=w['nativeMinuteParity'],frames={k:{x:y for x,y in v.items() if x!='counts'} for k,v in w['frames'].items()},early=w['early']) for w in summary['windows']])))
