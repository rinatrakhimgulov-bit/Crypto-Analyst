import json,pathlib,sys
from collections import Counter
from statistics import median
a=[r for p in pathlib.Path(sys.argv[1]).glob('**/*-r4.json') for r in json.loads(p.read_text())['cases']]
assert len(a)==270 and len({(r['symbol'],r['at'],r['side']) for r in a})==270
def summary(rows):
    out={}
    for m in ('BASELINE','CLOSED72','R4_FIXED','R4_MANAGED'):
        q=[r['baseline'] if m=='BASELINE' else r['arms'][m] for r in rows]
        counts=Counter(x['result'] for x in q)
        entered=[x for x in q if 'fill' in x]
        closed=[x for x in q if x['result'] in ('TP','SL','EARLY_EXIT')]
        net=sum(x['net'] for x in closed)
        out[m]=dict(counts=dict(counts),entered=len(entered),closed=len(closed),positiveRate=sum(x['net']>0 for x in closed)/len(closed) if closed else None,tpRate=counts['TP']/len(closed) if closed else None,netR=net,meanR=net/len(closed) if closed else None,netPerHypothesis=net/len(rows) if rows else None,delayMedian=median([x['delaySeconds'] for x in entered if 'delaySeconds' in x]) if any('delaySeconds' in x for x in entered) else None)
    return out
z=dict(n=len(a),all=summary(a),bySide={s:summary([r for r in a if r['side']==s]) for s in ('LONG','SHORT')},bySymbol={s:summary([r for r in a if r['symbol']==s]) for s in ('BTCUSDT','ETHUSDT')},byWeek={s:summary([r for r in a if r['week']==s]) for s in sorted({r['week'] for r in a})})
pathlib.Path('b8-r4-summary.json').write_text(json.dumps(z,indent=2))
print('B8_R4_SUMMARY '+json.dumps(z['all']))
