import json,pathlib,sys
from collections import Counter
root=pathlib.Path(sys.argv[1]);files=sorted(root.glob('**/*-trade.json'))
assert len(files)==8,('MISSING_SHARDS',len(files))
data=[json.loads(p.read_text()) for p in files];a=[r for d in data for r in d['cases']]
assert len(a)==sum(d['selected'] for d in data)
assert len({(r['symbol'],r['at'],r['side']) for r in a})==len(a),'DUPLICATE_HYPOTHESIS'
modes=['baseline','frozen_5m','independent_1m','strict_5m','cadence_1m','bridge_1m','bridge_gate','nativeBaseline','b8']
def get(r,m):return r[m] if m in ('nativeBaseline','b8') else r['original'][m]
def summarize(rows):
    out={}
    for m in modes:
        x=[get(r,m) for r in rows];counts=Counter(y['result'] for y in x);closed=[y for y in x if y['result'] in ('TP','SL')]
        out[m]=dict(counts=dict(counts),closed=len(closed),winRate=counts['TP']/len(closed) if closed else None,net=sum(y['net'] for y in closed),meanNet=sum(y['net'] for y in closed)/len(closed) if closed else None)
    matched=[r for r in rows if r['b8']['result'] in ('TP','SL') and r['nativeBaseline']['result'] in ('TP','SL')]
    transitions=Counter(r['nativeBaseline']['result']+'->'+r['b8']['result'] for r in rows)
    # Strictly no pending/censored case counted as prevented stop or missed TP.
    return dict(n=len(rows),modes=out,transitions=dict(transitions),
                matched=dict(n=len(matched),baselineNet=sum(r['nativeBaseline']['net'] for r in matched),b8Net=sum(r['b8']['net'] for r in matched)),
                minRR=min((r['b8']['rr'] for r in rows if r['b8']['result'] in ('TP','SL','UNRESOLVED_DATA')),default=None),
                nativeParity=sum(r['nativeParity'] for r in rows),observedSeconds=sum(r['observedSeconds'] for r in rows))
summary=dict(available=sum(d['available'] for d in data),selected=len(a),all=summarize(a),bySide={s:summarize([r for r in a if r['side']==s]) for s in ('LONG','SHORT')},
    bySymbol={s:summarize([r for r in a if r['symbol']==s]) for s in ('BTCUSDT','ETHUSDT')},
    byWeek={w:summarize([r for r in a if r['week']==w]) for w in sorted({r['week'] for r in a})})
pathlib.Path('b8-trade-summary.json').write_text(json.dumps(summary,indent=2))
print('B8_TRADE_SUMMARY '+json.dumps(dict(available=summary['available'],selected=summary['selected'],all=summary['all'],bySide=summary['bySide'])))
