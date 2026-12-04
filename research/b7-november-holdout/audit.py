import csv,json,pathlib,sys
from collections import Counter
from statistics import median
root,lower=map(pathlib.Path,sys.argv[1:3]);symbol=sys.argv[3]
M=60000
with (lower/(symbol+'_1.csv')).open() as f:
    rows={int(r[0]):tuple(map(float,r[1:5])) for r in list(csv.reader(f))[1:]}
a=[]
for week in ('2026-11-02','2026-11-09','2026-11-16','2026-11-23'):
    p=root/week/('reaction-report-'+symbol+'.json')
    for x in json.loads(p.read_text())['outcomes']:
        t=x['fill'];e=x['entry'];s=1 if x['side']=='LONG' else -1
        risk=s*(e-x['stop']);assert risk>0 and abs(s*(x['target']-e)/risk-2)<1e-8
        assert rows[t][0]==e
        sl=tp=None;first='NO_TOUCH';dual=False;mae=0.;mfe=0.;mae_before_tp=0.
        for k in range(t,t+4320*M,M):
            o,h,l,c=rows[k]
            v=s*((h if s==1 else l)-e)/risk
            d=s*((l if s==1 else h)-e)/risk
            mae=min(mae,d);mfe=max(mfe,v)
            if tp is None:mae_before_tp=min(mae_before_tp,d)
            hit_sl=d<=-1;hit_tp=v>=2
            # Explicit barrier comparison avoids floating rounding at exactly the level.
            hit_sl=l<=x['stop'] if s==1 else h>=x['stop']
            hit_tp=h>=x['target'] if s==1 else l<=x['target']
            if first=='NO_TOUCH' and (hit_sl or hit_tp):
                first='SL' if hit_sl else 'TP';dual=hit_sl and hit_tp
            if hit_sl and sl is None:sl=k
            if hit_tp and tp is None:tp=k
        a.append(dict(symbol=symbol,week=week,at=x['at'],route=x['route'],side=x['side'],fill=t,entry=e,stop=x['stop'],target=x['target'],first=first,dual=dual,sl=sl,tp=tp,mae=mae,mfe=mfe,maeBeforeTP=mae_before_tp if tp is not None else None,direction72=s*(rows[t+4319*M][3]-e)/e))
assert len(a)==len({(x['at'],x['side'],x['route']) for x in a})
pathlib.Path('b7-november-'+symbol+'.json').write_text(json.dumps(dict(cases=a)))
print('B7_NOVEMBER '+json.dumps(dict(symbol=symbol,n=len(a),first=dict(Counter(x['first'] for x in a)),target72=sum(x['tp'] is not None for x in a),afterSL72=sum(x['sl'] is not None and x['tp'] is not None and x['sl']<x['tp'] for x in a),medianTargetMinutes=median([(x['tp']-x['fill'])/M for x in a if x['tp'] is not None]) if any(x['tp'] is not None for x in a) else None)))
