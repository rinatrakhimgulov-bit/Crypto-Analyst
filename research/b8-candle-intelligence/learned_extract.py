"""Offline labels never enter feature vector or the entry gate."""
import csv,json,hashlib,pathlib,sys
import numpy as np
from patterns import Bar
from minute_analyst import Forecast,trade_plan
from execution import FEE_AND_SLIPPAGE,FUNDING_RESERVE
from learned_reader import feature_matrix,signed_features,structural,M
root=pathlib.Path(sys.argv[1]);period,symbol=sys.argv[2:4]
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((p.parent/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
with p.open() as f:bars=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
a,pat=feature_matrix(bars)
base=bars[0].ts
idx=lambda t:(t-base)//M
cases=[]
for f in sorted((root/'results').glob('*/reaction-report-'+symbol+'.json')):
    for c in json.loads(f.read_text())['outcomes']:
        cases.append({**c,'week':f.parent.name,'symbol':symbol})
assert cases
X=[];records=[];meta=[]
def outcome(s,e,stop,target,j,end):
    b=a[j:end]
    risk=s*(e-stop)
    sl=b[:,2]<=stop if s==1 else b[:,1]>=stop
    tp=b[:,1]>=target if s==1 else b[:,2]<=target
    hit=np.flatnonzero((sl|tp)&(b[:,4]>0))
    if not len(hit):return 'UNRESOLVED',None
    k=int(hit[0]);price=(min(b[k,0],stop) if s==1 else max(b[k,0],stop)) if sl[k] else target
    gross=s*(price-e)/risk
    net=gross-((e+price)*FEE_AND_SLIPPAGE+e*FUNDING_RESERVE)/risk
    return ('SL' if sl[k] else 'TP'),float(net)
for cid,c in enumerate(cases):
    f=Forecast(c['side'],c['target']);s=f.sign;start=idx(c['fill'])
    assert start>=240 and bars[start].ts==c['fill'] and a[start,0]==c['entry']
    end=start+4320
    assert end<=len(a)
    # Strict chronological split: training/calibration labels cannot extend into November.
    if period=='oct':
        import datetime as dt
        boundary=dt.datetime(2026,11,2,tzinfo=dt.timezone.utc) if c['week']=='2026-10-26' else dt.datetime(2026,10,26,tzinfo=dt.timezone.utc)
        cutoff=idx(int(boundary.timestamp()*1000))
        end=min(end,cutoff)
    baseline=outcome(s,c['entry'],c['stop'],c['target'],start,end)
    meta.append(dict(id=cid,week=c['week'],symbol=symbol,side=c['side'],baseline=baseline,cutoff=base+end*M))
    touched=(a[start:end,1]>=f.target if s==1 else a[start:end,2]<=f.target)&(a[start:end,4]>0)
    hits=np.flatnonzero(touched)
    stop_at=start+int(hits[0]) if len(hits) else end
    # Decision every five closed minute observations; this is sampling cadence, not a new timeframe.
    for i in range(start,min(stop_at,end-2),5):
        if a[i,4]<=0:continue
        st=structural(a,i,f.side)
        if trade_plan(f,float(a[i,3]),st) is None:continue
        x=signed_features(a,pat,i,start,f.side,f.target)
        j=i+2 # signal at close+500ms, next full minute strictly after
        gap=a[i+1]
        if gap[4]>0 and ((gap[1]>=f.target if s==1 else gap[2]<=f.target)):
            continue # target occurs before fill; never execute
        if gap[4]>0 and (gap[2]<=st if s==1 else gap[1]>=st):
            kind,net='CANCELLED',None
        else:
            p=trade_plan(f,float(a[j,0]),st) if a[j,4]>0 else None
            if p is None:kind,net='CANCELLED',None
            else:kind,net=outcome(s,p['entry'],p['stop'],p['target'],j,end)
        X.append(x);records.append((cid,i-start,kind,net))
assert len(X)==len(records)
np.savez_compressed(f'{period}-{symbol}.npz',X=np.array(X,dtype=np.float32),
    cid=np.array([r[0] for r in records]),delay=np.array([r[1]+2 for r in records]),
    kind=np.array([r[2] for r in records]),net=np.array([r[3] if r[3] is not None else np.nan for r in records]))
pathlib.Path(f'{period}-{symbol}.json').write_text(json.dumps(meta))
print('R5_EXTRACT '+json.dumps(dict(period=period,symbol=symbol,cases=len(meta),samples=len(records))))
