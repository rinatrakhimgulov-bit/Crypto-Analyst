"""Early candle landmark follow-up, frozen B7. Research only."""
import csv,json,hashlib,pathlib,sys,collections
import numpy as np
from patterns import Bar,validate
from execution import evaluate,touched
from minute_analyst import Forecast,trade_plan
root=pathlib.Path(sys.argv[1]);period,symbol=sys.argv[2:4];M=60000
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((p.parent/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(x['sha256'] for x in manifest['files'] if x['bar']=='1m')
with p.open() as f:bars=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
validate(bars,M)
a=np.array([[b.o,b.h,b.l,b.c,b.v] for b in bars]);ts=np.array([b.ts for b in bars]);base=bars[0].ts
def case(c):
    j=(c['fill']-base)//M;end=j+4320
    assert j>=60 and end<=len(a) and ts[j]==c['fill'] and a[j,0]==c['entry']
    s=1 if c['side']=='LONG' else -1;side=c['side'];f=Forecast(side,c['target'])
    hi=s*(a[:,1] if s==1 else a[:,2]);lo=s*(a[:,2] if s==1 else a[:,1]);v=a[:,4]
    def first(x):
        q=np.flatnonzero(x);return j+int(q[0]) if len(q) else end
    tp=first((hi[j:end]>=s*c['target'])&(v[j:end]>0));sl=first((lo[j:end]<=s*c['stop'])&(v[j:end]>0))
    kind='TP_FIRST' if tp<sl else 'SL_THEN_TP' if sl<tp<end else 'NO_TP' if tp==end else 'DUAL'
    assert kind!='DUAL'
    lookup={b.ts:b for b in bars[j:end]}
    baseline=evaluate(side,c['entry'],c['stop'],c['target'],c['fill'],{},lookup)
    out={}
    for n in (5,20,60):
        k=j+n+1;pre=int(np.searchsorted(ts,c['at']-60500,side='right'))
        assert pre>=n
        z=dict(preMajority=bool(np.mean(s*(a[pre-n:pre,3]-a[pre-n:pre,0])>0)>.5),alive=bool(min(tp,sl)>=j+n))
        out[str(n)]=z
        if not z['alive']:continue
        q=a[j:j+n];ref=a[j-60:j];scale=max(np.median(ref[:,1]-ref[:,2]),a[j-1,3]*.00005)
        z.update(majority=bool(np.mean(s*(q[:,3]-q[:,0])>0)>.5),positive=bool(s*(q[-1,3]-a[j-1,3])>0))
        if min(tp,sl)<k:r=dict(result='ORIGINAL_BARRIER_BEFORE_FILL')
        elif a[k,4]<=0:r=dict(result='UNVERIFIED_FILL')
        elif s*(f.target-a[k,0])<=0 or s*(a[k,0]-c['stop'])<=0:r=dict(result='INVALID_AT_OPEN')
        else:
            e=a[k,0];stop=e-s*(f.target-e)/2*s
            # e - (target-e)/2 is equivalent for both sides.
            if stop<=0:r=dict(result='INVALID_RR')
            else:r=evaluate(side,e,stop,f.target,int(ts[k]),{},lookup)
        z['delayed']=r
        if r['result'] in ('TP','SL','UNRESOLVED_DATA'):
            structural=s*(min(lo[j:j+n])-.25*scale)
            plan=trade_plan(f,a[k,0],structural)
            z['structural']=r if plan else dict(result='STRUCTURE_REJECT')
        else:z['structural']=r
    return dict(at=c['at'],fill=c['fill'],route=c['route'],side=side,kind=kind,baseline=baseline,landmarks=out)
cases=[case(c) for p in sorted((root/'results').glob('*/reaction-report-'+symbol+'.json')) for c in json.loads(p.read_text())['outcomes']]
assert cases
def stats(rs):
    c=collections.Counter(r['result'] for r in rs);closed=c['TP']+c['SL'];net=sum(r.get('net',0) for r in rs)
    return dict(n=len(rs),counts=dict(c),closed=closed,entered=closed+c['UNRESOLVED_DATA'],winRate=c['TP']/closed if closed else None,netR=net)
out=dict(period=period,symbol=symbol,n=len(cases),groups=dict(collections.Counter(c['kind'] for c in cases)),baseline=stats([c['baseline'] for c in cases]),landmarks={})
for n in ('5','20','60'):
    alive=[c for c in cases if c['landmarks'][n]['alive']]
    d=dict(alive=len(alive),preMajority=stats([c['baseline'] for c in cases if c['landmarks'][n]['preMajority']]),preOther=stats([c['baseline'] for c in cases if not c['landmarks'][n]['preMajority']]),profiles={})
    for k,fn in [('ALL',lambda z:True),('POSITIVE',lambda z:z['positive']),('NONPOSITIVE',lambda z:not z['positive']),('MAJORITY',lambda z:z['majority']),('BOTH',lambda z:z['positive'] and z['majority'])]:
        sel=[c for c in alive if fn(c['landmarks'][n])]
        d['profiles'][k]=dict(n=len(sel),originalTPFirst=sum(c['kind']=='TP_FIRST' for c in sel),delayed=stats([c['landmarks'][n]['delayed'] for c in sel]),structural=stats([c['landmarks'][n]['structural'] for c in sel]))
    out['landmarks'][n]=d
pathlib.Path(f'landmark-{period}-{symbol}.json').write_text(json.dumps(dict(summary=out,cases=cases),indent=2,default=lambda x:x.item() if isinstance(x,np.generic) else (_ for _ in ()).throw(TypeError(type(x).__name__))))
print('LANDMARK_STUDY '+json.dumps(out,default=lambda x:x.item() if isinstance(x,np.generic) else (_ for _ in ()).throw(TypeError(type(x).__name__))))
