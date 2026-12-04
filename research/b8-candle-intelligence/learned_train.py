"""Chronological October fit/calibration; immutable November evaluation."""
import json,pathlib,sys
from collections import Counter
import numpy as np
root=pathlib.Path(sys.argv[1])
def load(period):
    sets=[]
    for symbol in ('BTCUSDT','ETHUSDT'):
        p=next(root.rglob(f'{period}-{symbol}.npz'))
        n=np.load(p);meta=json.loads(p.with_suffix('.json').read_text())
        sets.append((n,meta))
    X=np.concatenate([n['X'] for n,m in sets])
    meta=[];cid=[];kind=[];net=[];delay=[]
    for n,m in sets:
        cid.extend(n['cid']+len(meta));meta.extend(m)
        kind.extend(n['kind']);net.extend(n['net']);delay.extend(n['delay'])
    return X,np.array(cid),np.array(kind),np.array(net),np.array(delay),meta
def sigmoid(z):return 1/(1+np.exp(-np.clip(z,-35,35)))
def score(X,model):return sigmoid(np.clip((X-model['mean'])/model['scale'],-8,8)@model['w']+model['b'])
def fit(X,cid,kind,meta,mask):
    use=mask & np.isin(kind,['TP','SL'])
    a=X[use].astype(np.float64);y=(kind[use]=='TP').astype(float)
    assert len(set(y))==2
    cnt=np.bincount(cid[use],minlength=len(meta))
    weight=1/np.maximum(cnt[cid[use]],1);weight/=weight.sum()
    mean=np.average(a,axis=0,weights=weight);scale=np.sqrt(np.average((a-mean)**2,axis=0,weights=weight));scale=np.maximum(scale,1e-5)
    z=np.clip((a-mean)/scale,-8,8);w=np.zeros(z.shape[1]);b=float(np.log(np.dot(weight,y)/np.dot(weight,1-y)))
    for _ in range(250):
        err=(sigmoid(z@w+b)-y)*weight
        w-=.2*(z.T@err+.03*w);b-=.2*err.sum()
    return dict(mean=mean,scale=scale,w=w,b=b)
def run(scores,cid,kind,net,delay,meta,threshold,subset):
    chosen=[]
    for j in subset:
        ii=np.flatnonzero((cid==j)&(scores>=threshold)&(kind!='CANCELLED'))
        if len(ii):
            k=ii[0];chosen.append((j,str(kind[k]),float(net[k]),int(delay[k])))
    return chosen
def stat(chosen,subset):
    n=len(subset);counts=Counter(r[1] for r in chosen);closed=[r for r in chosen if np.isfinite(r[2])]
    total=sum(r[2] for r in closed)
    return dict(n=n,entered=len(chosen),counts=dict(counts),positive=sum(r[2]>0 for r in closed),closed=len(closed),winRate=counts['TP']/len(closed) if closed else None,netR=total,netPerHypothesis=total/n if n else None,delayMedian=float(np.median([r[3] for r in chosen])) if chosen else None)
def baseline(meta,subset):
    return stat([(j,meta[j]['baseline'][0],float(meta[j]['baseline'][1]) if meta[j]['baseline'][1] is not None else np.nan,0) for j in subset],subset)
X,cid,kind,net,delay,meta=load('oct')
train_ids=[j for j,m in enumerate(meta) if m['week']!='2026-10-26']
cal=[j for j,m in enumerate(meta) if m['week']=='2026-10-26']
model=fit(X,cid,kind,meta,np.isin(cid,train_ids))
pred=score(X,model)
thresholds=[.35,.45,.55,.65,.75,.85,.95,1.01]
sweep=[]
for t in thresholds:
    st=stat(run(pred,cid,kind,net,delay,meta,t,cal),cal)
    sweep.append(dict(threshold=t,**st))
# Refuse to promote a losing calibration; no trade remains valid. Minimum 10 closed for a nonzero policy.
valid=[r for r in sweep if r['closed']>=10 or r['threshold']>1]
best=max(valid,key=lambda r:(r['netPerHypothesis'],r['threshold']))
t=best['threshold']
Y,j,k,n,d,nov=load('nov')
p=score(Y,model);ids=list(range(len(nov)))
chosen=run(p,j,k,n,d,nov,t,ids)
z=dict(trainHypotheses=len(train_ids),calibrationHypotheses=len(cal),threshold=t,calibration=sweep,octCalibrationBaseline=baseline(meta,cal),
    november=stat(chosen,ids),novemberBaseline=baseline(nov,ids),
    bySide={side:dict(model=stat([r for r in chosen if nov[r[0]]['side']==side],[i for i in ids if nov[i]['side']==side]),baseline=baseline(nov,[i for i in ids if nov[i]['side']==side])) for side in ('LONG','SHORT')},
    bySymbol={s:stat([r for r in chosen if nov[r[0]]['symbol']==s],[i for i in ids if nov[i]['symbol']==s]) for s in ('BTCUSDT','ETHUSDT')})
# Diagnostic score distributions for future research, not threshold retuning.
z['novScoreQuantiles']=np.quantile(p,[0,.25,.5,.75,.9,.99,1]).tolist() if len(p) else []
pathlib.Path('b8-r5-summary.json').write_text(json.dumps(z,indent=2))
pathlib.Path('b8-r5-model.json').write_text(json.dumps({**{k:v.tolist() if isinstance(v,np.ndarray) else v for k,v in model.items()},'threshold':t,'researchOnly':True}))
print('B8_R5_SUMMARY '+json.dumps(z))
