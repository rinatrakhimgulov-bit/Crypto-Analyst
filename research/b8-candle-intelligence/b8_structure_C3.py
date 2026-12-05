"""C3: local structure inside frozen B7. Native minute stream; no trades, no SL.
Run python b8_structure_C3.py /mnt/data. Radius w = w closed bars to each side.
Pivot is known only at right-window close +500ms. Parent target available at
reference fill, not necessarily at original B7 signal. No target outside parent.
"""
import sys,pathlib,json,zipfile,hashlib,io,bisect
import numpy as np,pandas as pd
P=pathlib.Path(sys.argv[1]); M=60000; H=4320; W=(5,15,30)
R=json.loads((P/'b8_risk_diagnostics_report.json').read_text())
def structure(a,w):
 h,l,c=a[:,1],a[:,2],a[:,3]; n=len(a)
 ph=(pd.Series(h)==pd.Series(h).rolling(2*w+1,center=True).max()).to_numpy();pl=(pd.Series(l)==pd.Series(l).rolling(2*w+1,center=True).min()).to_numpy()
 high=[];low=[];last={1:None,-1:None};broken={1:False,-1:False};prev=0;prevj=None;events=[];pivots=[]
 for j in range(2*w,n):
  k=j-w
  for s,flag,p,series in ((1,ph[k],h[k],h),(-1,pl[k],l[k],l)):
   if not flag or np.count_nonzero(series[k-w:k+w+1]==p)!=1:continue
   old=last[s];kind='FIRST' if old is None else ('HH' if p>old[0] else 'LH' if p<old[0] else 'EH') if s==1 else ('HL' if p>old[0] else 'LL' if p<old[0] else 'EL')
   last[s]=(p,k,j,kind);broken[s]=False;bisect.insort(high if s==1 else low,(p,k,j));pivots.append((j,k,s,p,kind))
  # Retire prior reference levels permanently when a close passes them.
  del high[:bisect.bisect_right(high,(c[j],n,n))];del low[bisect.bisect_left(low,(c[j],-1,-1)):]
  for s in (1,-1):
   v=last[s]
   if v is None or broken[s] or s*(c[j]-v[0])<=0:continue
   broken[s]=True;kind='INITIAL' if not prev else 'BOS' if s==prev else 'CHOCH'
   ref=(high[0] if high else None) if s==1 else (low[-1] if low else None)
   events.append(dict(j=j,side=s,kind=kind,broken=v[0],pivot=v[1],confirmed=v[2],pivotKind=v[3],reference=ref,elapsed=None if prevj is None else j-prevj));prev=s;prevj=j
 return events,pivots
# Prefix invariance: extending the series cannot revise previously known events.
rng=np.random.default_rng(42);c=100+np.cumsum(rng.normal(0,.1,1000));a=np.c_[c,c+.05,c-.05,c,np.ones(len(c))]
for w in W:
 e,p=structure(a,w);e0,p0=structure(a[:600],w);assert e0==[x for x in e if x['j']<600] and p0==[x for x in p if x[0]<600]
checks=[];parents=[];records=[]
for m in R['manifests']:
 p,sym=m['period'],m['symbol']
 with zipfile.ZipFile(P/m['archive']) as z:
  raw=z.read(next(n for n in z.namelist() if n.endswith('/'+sym+'_1.csv')));assert hashlib.sha256(raw).hexdigest()==m['sha256']
  if p in ('june','aug','sep','nov'):
   cs=json.loads(z.read(next(n for n in z.namelist() if n.startswith('selective-') or n.startswith('landmark-'))))['cases'];cs=[{**c,'entry':c['baseline']['entry'],'target':c['baseline']['target']} for c in cs]
  elif p=='oct':cs=[c for n in z.namelist() if n.endswith('reaction-report-'+sym+'.json') for c in json.loads(z.read(n))['outcomes']]
  else:cs=json.loads(z.read('b7-december-'+sym+'.json'))['cases']
 d=pd.read_csv(io.BytesIO(raw));ts=d.timestamp.to_numpy(np.int64);a=d[['open','high','low','close','volume']].to_numpy(float);assert (np.diff(ts)==M).all() and np.isfinite(a).all() and (a[:,:4]>0).all() and (a[:,4]>0).all();assert (a[:,1]>=np.maximum(a[:,0],a[:,3])).all() and (a[:,2]<=np.minimum(a[:,0],a[:,3])).all()
 lookup={(c['at'],c['side'],c['route']):c for c in cs};assert len(lookup)==len(cs)
 shard=[x for x in R['cases'] if (x['period'],x['symbol'])==(p,sym)];assert len(shard)==len(cs)
 structs={w:structure(a,w) for w in W}
 for x in shard:
  c=lookup[x['at'],x['side'],x['route']];assert all(c[k]==x[k] for k in ('fill','entry','target'));i=int((x['fill']-ts[0])//M);assert ts[i]==x['fill'] and a[i,0]==x['entry'];s=1 if x['side']=='LONG' else -1;T=x['target'];end=min(i+H,len(a));hits=np.flatnonzero((a[i:end,1]>=T) if s==1 else (a[i:end,2]<=T));hit=i+int(hits[0]) if len(hits) else None;assert (hit is not None)==x['hit'];stop=hit if hit is not None else end;cid=f'{p}:{sym}:{x["at"]}:{x["side"]}:{x["route"]}'
  for w,(ev,pv) in structs.items():
   jj=[e['j'] for e in ev];evs=ev[bisect.bisect_left(jj,i):bisect.bisect_left(jj,stop)];pp=[e[0] for e in pv];pvs=pv[bisect.bisect_left(pp,i):bisect.bisect_left(pp,stop)]
   parents.append(dict(case=cid,period=p,symbol=sym,radius=w,hit=x['hit'],mature=x['mature'],minutes=stop-i,breaks=len(evs),changes=sum(e['kind']=='CHOCH' for e in evs),pivots=len(pvs)))
   for n,e in enumerate(evs):
    j=e['j'];k=j+2;assert e['confirmed']<=j and e['pivot']+w==e['confirmed'];q=e['side'];ref=e['reference'];price=a[j,3];r=dict(case=cid,period=p,symbol=sym,radius=w,kind=e['kind'],side='LONG' if q==1 else 'SHORT',relation='WITH' if q==s else 'AGAINST',parentSide=x['side'],parentTarget=T,age=j-i+1,availableAt=int(ts[j]+M+500),pivotAt=int(ts[e['pivot']]),pivotConfirmedAt=int(ts[e['confirmed']]+M+500),brokenLevel=e['broken'],pivotKind=e['pivotKind'],sinceLastBreak=e['elapsed'],close=price,reference=None if ref is None else ref[0],referenceKnownAt=None if ref is None else int(ts[ref[2]]+M+500),status='NO_LEVEL',remainingPct=100*s*(T-price)/price,levelHit=None,delay=None,maePct=None,mfePct=None)
    if ref is not None:
     L=ref[0];assert ref[2]<=j and q*(L-price)>0
     if s*(T-L)<0:r['status']='OUTSIDE_PARENT'
     elif k>=stop or s*(T-a[k,0])<=0:r['status']='PARENT_ENDED_BEFORE_OBSERVATION'
     elif q*(L-a[k,0])<=0:r['status']='LEVEL_ALREADY_PASSED'
     else:
      assert s*(T-L)>=0 and ts[k]>=r['availableAt'];r['status']='OBSERVED';r['referenceOpen']=a[k,0];r['observationAt']=int(ts[k]);r['distancePct']=100*q*(L-a[k,0])/a[k,0]
      nxt=next((v['j']+1 for v in evs[n+1:] if v['side']!=q),stop);lim=max(k,min(stop,nxt))
      if lim==k:r['status']='NO_OBSERVATION'
      else:
       ar=a[k:lim];hf=q*((ar[:,1] if q==1 else ar[:,2])-a[k,0]);lf=q*((ar[:,2] if q==1 else ar[:,1])-a[k,0]);hh=np.flatnonzero(hf>=q*(L-a[k,0])-1e-10);t=int(hh[0]) if len(hh) else None;r['levelHit']=t is not None;r['delay']=t+1 if t is not None else None;r['observedMinutes']=lim-k;r['maePct']=100*max(0.,-float(lf[:t+1 if t is not None else len(lf)].min()))/a[k,0];r['mfePct']=100*max(0.,float(hf[:t+1 if t is not None else len(hf)].max()))/a[k,0];r['termination']='LEVEL' if t is not None else 'OPPOSITE_BREAK' if nxt<stop else 'PARENT_END'
    records.append(r)
 checks.append(dict(period=p,symbol=sym,parents=len(shard),sha256=m['sha256']));print(p,sym,len(shard),flush=True)
E=pd.DataFrame(records);C=pd.DataFrame(parents);assert len(C)==1321*3
U=E.sort_values(['availableAt','case'],kind='stable').drop_duplicates(['period','symbol','radius','availableAt','side']);o=E[E.status=='OBSERVED'];assert (((o.parentTarget-o.reference)*o.parentSide.map({'LONG':1,'SHORT':-1}))>=0).all()
def med(v):return float(np.median(v)) if len(v) else None
def summary(e,c):
 o=e[e.status=='OBSERVED'];z=o[o.levelHit==True];return dict(parents=len(c),parentsWithBreak=int((c.breaks>0).sum()),parentsWithChange=int((c.changes>0).sum()),medianBreaks=med(c.breaks),medianChanges=med(c.changes),uniqueEvents=len(e),kinds={k:int(v) for k,v in e.kind.value_counts().items()},medianBetweenBreakMinutes=med(e.sinceLastBreak.dropna()),medianAgeMinutes=med(e.age),statuses={k:int(v) for k,v in e.status.value_counts().items()},observed=len(o),hit=len(z),hitRate=round(100*len(z)/len(o),4) if len(o) else None,medianDistancePct=med(o.distancePct),medianHitMinutes=med(z.delay.dropna()),medianMAEPct=med(o.maePct),byRelation={k:dict(n=len(g),hit=int((g.levelHit==True).sum()),medianHitMinutes=med(g.loc[g.levelHit==True,'delay'])) for k,g in o.groupby('relation')})
report=dict(contract='Causal close break of latest confirmed swing, BOS repeat / CHOCH change in break direction (proxy), local reference nearest prior confirmed not close-broken pivot; no trading; stop diagnostic at opposite break or parent end, parent touch candle excluded; fixed radii 5/15/30 exploratory; no B7 SL; dedup earliest parent; no untouched validation',checks=checks,parents=1321,associations=len(E),scales={str(w):summary(U[U.radius==w],C[C.radius==w]) for w in W},periods={p:{str(w):summary(U[(U.radius==w)&(U.period==p)],C[(C.radius==w)&(C.period==p)]) for w in W} for p in C.period.unique()},durationGroups={str(w):{f'{lo}-{hi}':dict(n=len(g),medianChanges=med(g.changes),medianBreaks=med(g.breaks)) for lo,hi in [(0,60),(60,360),(360,720),(720,1440),(1440,2880),(2880,4321)] for g in [C[(C.radius==w)&(C.minutes>=lo)&(C.minutes<hi)]]} for w in W})
(P/'b8_structure_C3_report.json').write_text(json.dumps(report,indent=2,allow_nan=False));E.to_csv(P/'b8_structure_C3_events.csv',index=False);C.to_csv(P/'b8_structure_C3_parents.csv',index=False);print(json.dumps(report['scales'],indent=2))
