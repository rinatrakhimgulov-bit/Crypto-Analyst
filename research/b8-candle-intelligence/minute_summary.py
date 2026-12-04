import json,pathlib,sys
from collections import Counter
from statistics import median
a=[r for p in pathlib.Path(sys.argv[1]).glob('**/*-minute.json') for r in json.loads(p.read_text())['cases']]
assert len(a)==270 and len({(r['symbol'],r['at'],r['side']) for r in a})==270
pilot=[r for r in a if r['pilot']];assert len(pilot)==32
def summary(rows,modes):
    out={}
    for m in modes:
        q=[r['baseline'] if m=='BASELINE' else r['arms'][m] for r in rows];count=Counter(x['result'] for x in q)
        closed=[x for x in q if x['result'] in ('TP','SL')]
        out[m]=dict(counts=dict(count),n=len(closed),winRate=count['TP']/len(closed) if closed else None,net=sum(x['net'] for x in closed),rrMedian=median([x['rr'] for x in closed]) if closed and m!='BASELINE' else None,delayMedian=median([x['delaySeconds'] for x in closed]) if closed and m!='BASELINE' else None)
    return out
z=dict(n=len(a),pilotN=len(pilot),all=summary(a,('BASELINE','CLOSED72')),pilot=summary(pilot,('BASELINE','CLOSED15','PREFIX15','CLOSED72')),bySide={s:summary([r for r in a if r['side']==s],('BASELINE','CLOSED72')) for s in ('LONG','SHORT')},bySymbol={s:summary([r for r in a if r['symbol']==s],('BASELINE','CLOSED72')) for s in ('BTCUSDT','ETHUSDT')})
pathlib.Path('b8-minute-summary.json').write_text(json.dumps(z,indent=2));print('B8_MINUTE_SUMMARY '+json.dumps(z))
