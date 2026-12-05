"""Reference-fill replay; immutable parent target, wider stop only."""
import csv,json,pathlib,sys,math
from collections import Counter
M=60000; H=4320; RRS=(2,1.5,1,.75,.5,.25)
root,lower=map(pathlib.Path,sys.argv[1:3]);period,symbol=sys.argv[3:5]
with (lower/(symbol+'_1.csv')).open() as f:
 rows={int(r[0]):tuple(map(float,r[1:7])) for r in list(csv.reader(f))[1:]}
assert sorted(rows)==list(range(min(rows),max(rows)+M,M))
assert all(0<l<=min(o,c)<=max(o,c)<=h and v>=0 and q>=0 and all(map(math.isfinite,(o,h,l,c,v,q))) for o,h,l,c,v,q in rows.values())
def run(bars,e,t,s,stop,rr):
 d=s*(t-e); risk=s*(e-stop);assert risk>0 and stop>0 and abs(d/risk-rr)<1e-8
 low=0.;peak=0.;dd=0.;dual=False
 for j,(o,h,l,c,v,q) in enumerate(bars):
  hit_tp=s*((h if s==1 else l)-t)>=0
  hit_sl=s*((l if s==1 else h)-stop)<=0
  if s*(o-stop)<=0:out='SL';price=o
  elif s*(o-t)>=0:out='TP';price=t
  elif hit_sl:out='SL';price=stop;dual=hit_tp
  elif hit_tp:out='TP';price=t
  else:out=None
  # Conservative adverse excursion: full exit candle bounded by protective barrier unless gap.
  adverse=s*((l if s==1 else h)-e)/risk
  favorable=s*((h if s==1 else l)-e)/risk
  if out=='SL':
   adverse=s*(price-e)/risk
   favorable=min(rr,max(0.,s*(o-e)/risk)) # same-bar unknown before stop
  elif out=='TP':
   favorable=rr
   adverse=max(-1.,adverse)
  low=min(low,adverse);dd=max(dd,peak-adverse);peak=max(peak,favorable)
  if out:return dict(outcome=out,j=j,price=price,grossR=s*(price-e)/risk,dual=dual,maeR=-low,drawdownProxyR=dd)
 return dict(outcome='TIME',j=len(bars)-1,price=bars[-1][3],grossR=s*(bars[-1][3]-e)/risk,dual=False,maeR=-low,drawdownProxyR=dd)
assert run([(100,105,95,101,1,1)],100,104,1,98,2)['outcome']=='SL'
assert run([(97,98,96,97,1,1)],100,104,1,98,2)['grossR']==-1.5
assert run([(100,101,96,97,1,1)],100,96,-1,102,2)['outcome']=='TP'
out=[];seen=set()
for p in sorted(root.glob('*/reaction-report-'+symbol+'.json')):
 for c in json.loads(p.read_text())['outcomes']:
  key=(c['at'],c['side'],c['route']);assert key not in seen;seen.add(key)
  fill,e,t=c['fill'],c['entry'],c['target'];s=1 if c['side']=='LONG' else -1
  assert fill>=c['at'] and rows[fill][0]==e
  d=s*(t-e);assert d>0 and abs(d/(s*(e-c['stop']))-2)<1e-8
  bars=[rows[k] for k in range(fill,fill+H*M,M)]
  for rr in RRS:
   risk=d/rr;stop=c['stop'] if rr==2 else e-s*risk
   if stop<=0:raise ValueError(('INVALID_STOP',symbol,fill,rr,stop))
   r=run(bars,e,t,s,stop,rr)
   out.append(dict(period=period,symbol=symbol,at=c['at'],route=c['route'],side=c['side'],entryAt=fill,exitAt=fill+(r['j']+1)*M,rr=rr,entry=e,stop=stop,target=t,riskPct=100*risk/e,**r))
assert len(out)==len(seen)*len(RRS)
pathlib.Path('risk-'+period+'-'+symbol+'.json').write_text(json.dumps(out,allow_nan=False))
print('RISK_SHARD '+json.dumps(dict(period=period,symbol=symbol,n=len(seen),outcomes={str(rr):dict(Counter(x['outcome'] for x in out if x['rr']==rr)) for rr in RRS})))
