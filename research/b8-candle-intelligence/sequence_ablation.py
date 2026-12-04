"""R10a: diagnostic ablation of ordered candle features, conditional on frozen core.
No trading decision, no search over hyperparameters, no fresh holdout claim.
"""
import json,pathlib,sys,collections,datetime,math
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.metrics import log_loss
root=pathlib.Path(sys.argv[1])
data={}
for f in root.rglob('regime-*.json'):
    x=json.loads(f.read_text());m=x['summary'];key=m['period'],m['symbol']
    assert key not in data
    data[key]=x
assert {('oct','BTCUSDT'),('oct','ETHUSDT'),('nov','BTCUSDT'),('nov','ETHUSDT')}<=set(data)
rows=[dict(r,period=p,symbol=s) for (p,s),x in data.items() for r in x['rows'] if r['contextStatus']=='VALID']
assert len({(r['symbol'],r['side'],r['t']) for r in rows})==len(rows),'duplicated observations'
# Group by contiguous calendar intervals, purge future measurement across split.
train_periods={'oct'} if len(data)==4 else {p for p,s in data if p not in ('oct','nov')}
test_periods={'nov'} if len(data)==4 else {'oct','nov'}
assert train_periods
test=[r for r in rows if r['period'] in test_periods]
boundary=min(r['t'] for r in test)
train=[r for r in rows if r['period'] in train_periods and r['t']+62*60000<boundary]
assert train and test and max(r['t']+62*60000 for r in train)<boundary
classes=['A','F','M']
def features(r,mode):
    d={'symbol':r['symbol'],'side':r['side'],'global':r['globalTrend'],'phase':r['phase'],'alignment':r['alignment'],
       'regimeAlignment':r['globalTrend']+'/'+r['phase']+'/'+r['alignment']}
    # Baseline also knows the mandatory preceding adverse displacement.
    d['prior']=max(-30.,min(30.,float(r['prior'])))
    if mode=='context':return d
    for n in (5,10,20):
        s=r['color'+str(n)]
        for k in ('A','F','N'):d[f'count{n}_{k}']=s.count(k)/n
    if mode=='counts':return d
    for i,c in enumerate(r['color20']):d[f'color{i}']=c
    d['sequence5']=r['color5']
    # Interactions predeclared, not picked by looking at outcomes.
    d['regimeSeq5']=r['globalTrend']+'/'+r['alignment']+'/'+r['color5']
    if mode=='ordered':return d
    assert len(r['stages'])==4 and all(len(x)==7 for x in r['stages'])
    for i,a in enumerate(r['stages']):
        for j,v in enumerate(a):d[f'stage{i}_{j}']=max(-30.,min(30.,float(v)))
    for i in range(1,4):
        for j in range(7):d[f'change{i}_{j}']=max(-30.,min(30.,float(r['stages'][i][j]-r['stages'][i-1][j])))
    if mode=='geometry':return d
    s=1 if r['side']=='LONG' else -1
    # Raw code direction relative to B7, not a claim that every pattern is directional.
    for offset,name,code in r['pats']:
        assert -9<=offset<=0
        k=f'pattern_{name}_{"positive" if code*s>0 else "negative"}'
        d[k]=d.get(k,0)+1
        d[k+'_latest']=max(d.get(k+'_latest',-10),offset)
    return d
def label(r):return r['future']['30']['label']
ytrain=[label(r) for r in train];ytest=np.array([label(r) for r in test])
assert set(ytrain)==set(classes)
def metrics(p,idx):
    if not len(idx):return dict(n=0)
    y=ytest[idx];q=p[idx];one=np.array([[int(v==k) for k in classes] for v in y])
    f=q[:,1];order=np.argsort(-f,kind='stable')
    n=max(1,math.ceil(.1*len(idx)));top=order[:n]
    return dict(n=len(idx),fav=float(np.mean(y=='F')),logLoss=float(log_loss(y,q,labels=classes)),
        brier=float(np.mean(np.sum((q-one)**2,axis=1))),
        top10Count=n,top10Fav=float(np.mean(y[top]=='F')),
        top10Adverse=float(np.mean(y[top]=='A')),meanFavProbability=float(f.mean()))
groups={'ALL':list(range(len(test)))}
for i,r in enumerate(test):
    for k in ('period','symbol','globalTrend','phase','alignment'):
        groups.setdefault(k+':'+r[k],[]).append(i)
    for k in ('globalTrend','phase'):
        groups.setdefault(k+':'+r[k]+'/'+r['alignment'],[]).append(i)
    day=datetime.datetime.fromtimestamp(r['t']/1000,datetime.timezone.utc).date()
    week=day-datetime.timedelta(days=day.weekday())
    groups.setdefault('week:'+str(week),[]).append(i)
groups={k:np.array(v,dtype=int) for k,v in groups.items()}
models={}
preds={}
for mode in ('context','counts','ordered','geometry','patterns'):
    model=make_pipeline(DictVectorizer(),StandardScaler(with_mean=False),LogisticRegression(C=.1,max_iter=1500,solver='lbfgs'))
    model.fit([features(r,mode) for r in train],ytrain)
    assert list(model.classes_)==classes
    p=model.predict_proba([features(r,mode) for r in test]);assert np.isfinite(p).all()
    preds[mode]=p
    models[mode]={'metrics':{k:metrics(p,i) for k,i in groups.items()},'nFeatures':len(model[0].feature_names_)}
# Paired log-loss changes aggregated by time block, no iid p-values.
weeks=[k for k in groups if k.startswith('week:')]
delta={}
for mode in ('counts','ordered','geometry','patterns'):
    d={k:models[mode]['metrics'][k]['logLoss']-models['context']['metrics'][k]['logLoss'] for k in groups}
    delta[mode]=dict(all=d['ALL'],weeks={k:d[k] for k in weeks},byGroup={k:v for k,v in d.items() if not k.startswith('week:')})
z=dict(trainPeriods=sorted(train_periods),testPeriods=sorted(test_periods),train=len(train),test=len(test),models=models,deltaVsContext=delta,
    warnings=['Development data already inspected, not independent R11 holdout','Overlapping time windows and correlated markets','Top decile selected retrospectively for diagnostic ranking only, not entry rule','30m outcome is a proxy, not PnL','R8 stage aggregates, not full per-candle geometry'],decisionAuthority='NONE')
pathlib.Path('r10-ablation.json').write_text(json.dumps(z,indent=2))
print('R10_ABLATION '+json.dumps(dict(train=len(train),test=len(test),trainPeriods=sorted(train_periods),testPeriods=sorted(test_periods),models={k:dict(nFeatures=v['nFeatures'],**v['metrics']['ALL']) for k,v in models.items()},deltaVsContext={k:{'all':v['all'],'weeks':v['weeks']} for k,v in delta.items()})))
