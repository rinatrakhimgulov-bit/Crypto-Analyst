"""Fixed matched-count comparisons of shadow cycle variants, not a significance test.
Run after the eight original artifacts are complete. No new signals or thresholds."""
import collections,datetime as dt,heapq,json,math,pathlib,random,statistics,sys
W=7*86400000
BANDS=(.005,.01,.02,.04)
FEE=.0015
PERIODS=('2026-04-06','2026-07-06','2026-03-02','2026-05-11')
SYMBOLS=('BTCUSDT','ETHUSDT')
CONTRASTS=(('phaseOnly','baseline'),('phaseH1','phaseOnly'),('phaseMemory','phaseH1'),('prior72Against','baseline'))
def selected(x,k):return k=='baseline' or x['cycle']['variants'][k] is True
def key(x):
    start=int(dt.datetime.fromisoformat(x['period']).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
    return (x['symbol'],x['period'],(x['at']-start)//W,x['route'],sum(x['target']/x['entry']-1>=b for b in BANDS))
def portfolio(q,fee=FEE):
    cash=1000.;heap=[];peak=1000.;dd=0.;n=0;tp=0
    def settle(t):
        nonlocal cash,peak,dd
        while heap and heap[0][0]<=t:
            _,_,pnl=heapq.heappop(heap);cash+=50+pnl;eq=cash+50*len(heap);peak=max(peak,eq);dd=max(dd,peak-eq)
    for x in sorted(q,key=lambda r:(r['at'],r['entryAt'],r['symbol'],r['route'])):
        settle(x['at'])
        if cash<50 or len(heap)>=20:continue
        n+=1;cash-=50;tp+=x['outcome']=='TP';heapq.heappush(heap,(x['exitAt'],n,50*(x['grossReturn']-fee)))
    settle(float('inf'))
    return {'executed':n,'executedTP':tp,'portfolioPnL':cash-1000,'closedDD':dd}
def metrics(q):
    return {'eligible':len(q),'hit':sum(x['outcome']=='TP' for x in q)/len(q) if q else None,'meanNet':statistics.mean(x['grossReturn']-FEE for x in q) if q else None,**portfolio(q)}
def compare(q,variant,parent,reps=2000):
    pool=[x for x in q if selected(x,parent)];chosen=[x for x in q if selected(x,variant)]
    assert all(selected(x,parent) for x in chosen),'NON_NESTED_CONTRAST'
    observed=metrics(chosen)
    base={'variant':variant,'parent':parent,'pool':metrics(pool),'observed':observed,'coverage':len(chosen)/len(pool) if pool else None}
    if not chosen:return {**base,'control':None,'reason':'EMPTY_SELECTION'}
    groups=collections.defaultdict(list);counts=collections.Counter(key(x) for x in chosen)
    for x in pool:groups[key(x)].append(x)
    for a in groups.values():a.sort(key=lambda x:(x['at'],x['route']))
    n_nontrivial=sum(n for k,n in counts.items() if n<len(groups[k]))
    if not n_nontrivial:return {**base,'control':None,'reason':'NO_RANDOMIZABLE_STRATA','selectedFromNontrivialStrata':0}
    rng=random.Random(20261205);series=collections.defaultdict(list)
    for _ in range(reps):
        control=[x for k in sorted(counts) for x in rng.sample(groups[k],counts[k])]
        v=metrics(control)
        for k in ('hit','meanNet','portfolioPnL','closedDD','executed'):series[k].append(v[k])
    def describe(k,a):
        a=sorted(a);return {'mean':statistics.mean(a),'q025':a[int(.025*len(a))],'q975':a[min(len(a)-1,int(.975*len(a)))],'observedMinusMean':observed[k]-statistics.mean(a)}
    return {**base,'control':{k:describe(k,a) for k,a in series.items()},'selectedFromNontrivialStrata':n_nontrivial,'strata':len(counts),'reps':reps}
def load(root):
    paths=list(root.rglob('cycle-cases-*.json'));expected={(s,p) for s in SYMBOLS for p in PERIODS}
    assert len(paths)==len(expected)
    assert {tuple(f.stem.removeprefix('cycle-cases-').rsplit('-',1)[::-1]) for f in paths}==expected
    q=[]
    for f in paths:
        p,s=f.stem.removeprefix('cycle-cases-').rsplit('-',1)
        for x in json.loads(f.read_text()):
            assert x['period']==p and x['symbol']==s
            assert x['status']=='TRADE' and x['strict'] is False
            assert x['at']<x['entryAt']<x['exitAt'] and x['entry']>0 and x['target']>x['entry']
            assert x['outcome'] in ('TP','TIME') and math.isfinite(x['grossReturn'])
            assert x['cycle']['at']<=x['at'] and x['at']-x['cycle']['at']<3600000
            assert all(isinstance(x['cycle']['variants'][k],bool) for k,_ in CONTRASTS)
            q.append(x)
    assert len({(x['symbol'],x['period'],x['at'],x['route']) for x in q})==len(q)
    return q
def main(root,out):
    q=load(root)
    groups={'discovery':[x for x in q if x['period'] in PERIODS[:2]],'additional_windows':[x for x in q if x['period'] in PERIODS[2:]],**{p:[x for x in q if x['period']==p] for p in PERIODS}}
    report={'scope':'Matched-count descriptive comparison, not executable random strategy or statistical significance; conditioning on realized selected counts; overlapping trades and fixed bands; no retuning. Closed equity DD only.','n':len(q),'groups':{p:{a:compare(rows,a,b) for a,b in CONTRASTS} for p,rows in groups.items()}}
    pathlib.Path(out).write_text(json.dumps(report,indent=2,allow_nan=False))
if __name__=='__main__':main(pathlib.Path(sys.argv[1]),sys.argv[2])
