"""Descriptive sequence statistics; no threshold fitting or entry decisions."""
import json,pathlib,sys,statistics,collections
root=pathlib.Path(sys.argv[1])
data={}
for p in root.rglob('formation-*.json'):
    x=json.loads(p.read_text());m=x['summary']
    data[m['period'],m['symbol']]=x['rows']
assert len(data)==4
def stats(a):
    if not a:return dict(n=0)
    c=collections.Counter(r['future']['30']['label'] for r in a)
    return dict(n=len(a),fav=c['F']/len(a),adv=c['A']/len(a),mixed=c['M']/len(a))
def profile(a):
    return [[round(statistics.median(r['stages'][i][j] for r in a),4) for j in range(7)] for i in range(4)] if a else None
def signature(r):
    return r['color5']
# Compare identical counts but different order, preventing a simple green/red-count confound.
def contrast(a,k):
    n=k.count('F');m=k.count('A');z=k.count('N')
    return [r for r in a if r['color5']!=k and r['color5'].count('F')==n and r['color5'].count('A')==m and r['color5'].count('N')==z]
def pool(period):return [r for (p,s),a in data.items() if p==period for r in a]
oct=pool('oct');nov=pool('nov')
# Select frequent sequences by occurrence only, not outcome.
top=[k for k,n in collections.Counter(map(signature,oct)).most_common(12) if n>=100]
sequences={}
for k in top:
    sequences[k]={}
    for per,a in [('oct',oct),('nov',nov)]:
        x=[r for r in a if signature(r)==k];b=contrast(a,k)
        sequences[k][per]=dict(exact=stats(x),sameCountsOtherOrder=stats(b))
# Sign-independent pattern presence, not interpreted as directional or causal; top by October frequency.
counts=collections.Counter(n for r in oct for n in {x[1] for x in r['pats']})
patterns={}
for k,n in counts.most_common(10):
    patterns[k]={per:stats([r for r in a if k in {x[1] for x in r['pats']}]) for per,a in [('oct',oct),('nov',nov)]}
z=dict(byPeriod={per:stats(a) for per,a in [('oct',oct),('nov',nov)]},
    byMarket={p+'-'+s:stats(a) for (p,s),a in data.items()},
    bySide={per:{s:stats([r for r in a if r['side']==s]) for s in ('LONG','SHORT')} for per,a in [('oct',oct),('nov',nov)]},
    stages={per:{k:profile([r for r in a if r['future']['30']['label']==k]) for k in ('F','A','M')} for per,a in [('oct',oct),('nov',nov)]},
    sequences=sequences,patterns=patterns,decisionAuthority='NONE')
pathlib.Path('formation-summary.json').write_text(json.dumps(z,indent=2))
print('FORMATION_SUMMARY '+json.dumps(z))
