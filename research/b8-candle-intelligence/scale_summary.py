import json,pathlib,sys
from collections import Counter
a=[r for p in pathlib.Path(sys.argv[1]).glob('**/*-scale.json') for r in json.loads(p.read_text())['cases']]
assert len(a)==32 and len({(r['symbol'],r['at'],r['side']) for r in a})==32
def summary(rows):
    out={}
    for m in ('nativeBaseline','r1','30S','30S_15S','30S_15S_5S','ALL'):
        q=[r[m] if m in ('nativeBaseline','r1') else r['r2'][m] for r in rows]
        closed=[x for x in q if x['result'] in ('TP','SL')];count=Counter(x['result'] for x in q)
        out[m]=dict(counts=dict(count),n=len(closed),winRate=count['TP']/len(closed) if closed else None,net=sum(x['net'] for x in closed),afterOldSL=sum(x.get('enteredAfterOriginalStopTouch',False) for x in q),
                    afterOldSLTP=sum(x.get('enteredAfterOriginalStopTouch',False) and x['result']=='TP' for x in q))
    return out
z=dict(n=len(a),all=summary(a),bySide={s:summary([r for r in a if r['side']==s]) for s in ('LONG','SHORT')},bySymbol={s:summary([r for r in a if r['symbol']==s]) for s in ('BTCUSDT','ETHUSDT')})
pathlib.Path('b8-scale-summary.json').write_text(json.dumps(z,indent=2))
print('B8_SCALE_SUMMARY '+json.dumps(z))
