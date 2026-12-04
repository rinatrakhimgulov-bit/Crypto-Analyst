"""Development coverage report. Failed/missing shards explicitly identified."""
import json,pathlib,sys,collections
root=pathlib.Path(sys.argv[1])
expected={(p,s) for p in ('2026-06-01','2026-08-10','2026-09-07') for s in ('BTCUSDT','ETHUSDT')}
data={}
for f in root.rglob('regime-*.json'):
    x=json.loads(f.read_text());m=x['summary'];key=m['period'],m['symbol']
    assert key in expected and key not in data
    data[key]=x
assert data,'No successful archive'
rows=[dict(r,period=p,symbol=s) for (p,s),x in data.items() for r in x['rows']]
known=[r for r in rows if r['contextStatus']=='VALID']
def stats(a):
    n=len(a);c=collections.Counter(r['future']['30']['label'] for r in a)
    return dict(n=n,F=c['F'],A=c['A'],M=c['M'],fav=c['F']/n if n else None)
def group(keys):
    d=collections.defaultdict(list)
    for r in known:d[' / '.join(str(r[k]) for k in keys)].append(r)
    return {k:stats(v) for k,v in sorted(d.items())}
z=dict(expected=sorted(expected),completed=sorted(data),missing=sorted(expected-set(data)),
    n=len(rows),known=len(known),unknown=len(rows)-len(known),globalTrend=group(['globalTrend']),phase=group(['phase']),
    alignment=group(['globalTrend','alignment']),cross=group(['globalTrend','phase','alignment']),
    periods=group(['period','symbol','globalTrend']),decisionAuthority='NONE')
pathlib.Path('expanded-summary.json').write_text(json.dumps(z,indent=2))
print('EXPANDED_R9B '+json.dumps(z))
