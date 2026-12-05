import json,pathlib,sys,statistics
from collections import Counter
paths=list(pathlib.Path(sys.argv[1]).rglob('risk-2026-*.json'));assert len(paths)==4
rows=[x for p in paths for x in json.loads(p.read_text())]
assert len(rows)==len({(x['period'],x['symbol'],x['at'],x['route'],x['side'],x['rr']) for x in rows})
def select(a):
 last=-1;out=[]
 for r in sorted(a,key=lambda x:(x['entryAt'],x['symbol'],x['at'],x['route'],x['side'])):
  if r['entryAt']>=last:out.append(r);last=r['exitAt']
 return out
def metrics(a,cost):
 if not a:return dict(n=0)
 eq=peak=dd=stress=0.;values=[];incl=[]
 for x in sorted(a,key=lambda x:(x['exitAt'],x['entryAt'],x['symbol'],x['at'],x['route'])):
  fee=cost/x['riskPct'];v=x['grossR']-fee;values.append(v);incl.append(v/(1+fee))
  stress=max(stress,peak-eq+x['maeR']+fee,x['drawdownProxyR']+fee)
  eq+=v;peak=max(peak,eq);dd=max(dd,peak-eq)
 return dict(n=len(a),outcomes=dict(Counter(x['outcome'] for x in a)),tpPct=100*sum(x['outcome']=='TP' for x in a)/len(a),positivePct=100*sum(v>0 for v in values)/len(a),grossR=sum(x['grossR'] for x in a),netR=sum(values),meanNetR=statistics.mean(values),netRFeeInclusive=sum(incl),closedDD=dd,drawdownStressProxyR=stress,medianStopPct=statistics.median(x['riskPct'] for x in a))
z={}
for rr in (2,1.5,1,.75,.5,.25):
 a=[x for x in rows if x['rr']==rr];b=select(a)
 z[str(rr)]={'all':metrics(a,.15),'onePosition':metrics(b,.15),'byPeriod':{p:metrics([x for x in b if x['period']==p],.15) for p in sorted({x['period'] for x in a})},'bySymbol':{s:metrics([x for x in b if x['symbol']==s],.15) for s in ('BTCUSDT','ETHUSDT')},'costSensitivity':{str(c):metrics(b,c) for c in (.10,.15,.20,.30)}}
pathlib.Path('risk-envelope-summary.json').write_text(json.dumps(z,indent=2))
print('RISK_ENVELOPE_SUMMARY '+json.dumps({k:{'all':v['all'],'onePosition':v['onePosition'],'byPeriod':v['byPeriod']} for k,v in z.items()}))
