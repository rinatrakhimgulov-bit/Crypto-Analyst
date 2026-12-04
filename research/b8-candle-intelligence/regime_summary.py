"""R9 descriptive context audit. No fitting and no new trade rules."""
import json,pathlib,sys,collections,datetime
data=[json.loads(p.read_text()) for p in pathlib.Path(sys.argv[1]).rglob('regime-*.json')]
assert len(data)==4
def stats(a):
    n=len(a);c=collections.Counter(r['future']['30']['label'] for r in a)
    return dict(n=n,F=c['F'],A=c['A'],M=c['M'],fav=c['F']/n if n else None)
rows=[]
for d in data:
    for r in d['rows']:
        rows.append(dict(r,period=d['summary']['period'],symbol=d['summary']['symbol']))
assert len(rows)==7606
valid=[r for r in rows if r['contextStatus']=='VALID']
def grouped(a,keys):
    groups=collections.defaultdict(list)
    for r in a:groups[' / '.join(str(r[k]) for k in keys)].append(r)
    return {k:stats(v) for k,v in sorted(groups.items())}
def colorcontrast(a):
    out={}
    for sig,n in collections.Counter(r['color5'] for r in a if r['period']=='oct').most_common(12):
        if n<30:continue
        d={}
        for per in ('oct','nov'):
            v=[r for r in a if r['period']==per]
            x=[r for r in v if r['color5']==sig]
            b=[r for r in v if r['color5']!=sig and sorted(r['color5'])==sorted(sig)]
            d[per]=dict(exact=stats(x),sameCountsOtherOrder=stats(b))
        out[sig]=d
    return out
groups=collections.defaultdict(list)
for r in valid:groups[(r['globalTrend'],r['phase'],r['alignment'])].append(r)
report=dict(n=len(rows),known=len(valid),unknown=len(rows)-len(valid),
    sources=[x['summary'] for x in data],
    globalByPeriod=grouped(valid,['period','globalTrend','alignment']),
    phaseByPeriod=grouped(valid,['period','phase','alignment']),
    marketByContext=grouped(valid,['period','symbol','globalTrend','phase','alignment']),
    sequences={' / '.join(k):colorcontrast(a) for k,a in sorted(groups.items()) if len(a)>=100},
    limits=['No independent observations assumption; overlapping windows','Global UP/DOWN only in frozen context; RANGE_CONTEXT is 4h phase','No new dates; no new entry rules','Missing context stays UNKNOWN; no forward fill beyond archived hour','No proof of predictive edge'],decisionAuthority='NONE')
pathlib.Path('regime-summary.json').write_text(json.dumps(report,indent=2))
print('REGIME_SUMMARY '+json.dumps({k:v for k,v in report.items() if k not in ('sequences','marketByContext','sources')}))
