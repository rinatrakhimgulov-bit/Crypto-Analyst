"""B8 atlas R6: explainable, causal matching. No trade authority."""
import json,operator,math
from pathlib import Path
from statistics import median,mean
from collections import deque
from copy import deepcopy
from patterns import validate
M=60000
ATLAS=Path(__file__).with_name('candle_interpretation_memory.json')
OPS={'>=':operator.ge,'<=':operator.le,'==':operator.eq}
def div(a,b):return a/b if b>0 else None
def geometry(b,s):
    r=b.h-b.l
    if r<=0:return None
    low=min(b.o,b.c)-b.l;high=b.h-max(b.o,b.c)
    return dict(body=s*(b.c-b.o)/r,absBody=abs(b.c-b.o)/r,
                adverseWick=(low if s==1 else high)/r,favorableWick=(high if s==1 else low)/r,
                close=(b.c-b.l)/r if s==1 else (b.h-b.c)/r)
def features(history,side):
    if side not in ('LONG','SHORT'):raise ValueError('SIDE')
    if len(history)<21:raise ValueError('WARMUP')
    validate(history[-21:],M)
    s=1 if side=='LONG' else -1
    b,p=history[-1],history[-2]
    base=median(x.h-x.l for x in history[-21:-1]);bv=median(x.v for x in history[-21:-1])
    if base<=0 or bv<=0 or b.v<=0 or b.h<=b.l:return {}
    f=geometry(b,s)
    f.update(rangeRel=(b.h-b.l)/base,volRel=b.v/bv)
    a0,a1=s*p.o,s*p.c;b0,b1=s*b.o,s*b.c
    f['bodyEngulf']=1 if a1<a0 and b1>b0 and b0<=a1 and b1>=a0 else -1 if a1>a0 and b1<b0 and b0>=a1 and b1<=a0 else 0
    f['inside']=int(b.h<=p.h and b.l>=p.l and (b.h<p.h or b.l>p.l))
    f['outside']=int(b.h>p.h and b.l<p.l)
    lo=lambda x:s*(x.l if s==1 else x.h)
    hi=lambda x:s*(x.h if s==1 else x.l)
    f['failedAdverse']=int(lo(b)<lo(p) and s*b.c>lo(p))
    f['failedFavorable']=int(hi(b)>hi(p) and s*b.c<hi(p))
    def seq(a):
        d=[s*(y.c-x.c)/base for x,y in zip(a,a[1:])]
        gs=[geometry(x,s) for x in a[1:]]
        if any(x is None for x in gs):return None
        return dict(net=sum(d),eff=sum(d)/sum(map(abs,d)) if any(d) else 0,
            up=mean(x>0 for x in d),adv=sum(max(0,-x) for x in d),fav=sum(max(0,x) for x in d),
            body=mean(abs(x.c-x.o) for x in a[1:]),vol=mean(x.v for x in a[1:]),
            ran=mean(x.h-x.l for x in a[1:]),aw=mean(x['adverseWick'] for x in gs),fw=mean(x['favorableWick'] for x in gs))
    a,z=seq(history[-11:-5]),seq(history[-6:])
    if a is not None and z is not None and all(x.v>0 for x in history[-11:]):
        f.update(net5=z['net'],prevNet5=a['net'],eff5=z['eff'],absEff5=abs(z['eff']),absNet5=abs(z['net']),
                 upFrac5=z['up'],adverseProgressRatio=div(z['adv'],a['adv']),favorableProgressRatio=div(z['fav'],a['fav']),
                 bodySizeRatio=div(z['body'],a['body']),volumeRatio=div(z['vol'],a['vol']),rangeRatio=div(z['ran'],a['ran']),
                 adverseWick5=z['aw'],favorableWick5=z['fw'])
    return f
class Atlas:
    def __init__(self,path=ATLAS):
        self.data=json.loads(Path(path).read_text())
        assert self.data['decisionAuthority']=='NONE'
        ids=[p['id'] for p in self.data['profiles']]
        assert len(ids)==len(set(ids))
    def match(self,history,side):
        f=features(history,side);found=[]
        for p in self.data['profiles']:
            evidence=[]
            for c in p['conditions']:
                v=f.get(c['feature'])
                if v is None or not math.isfinite(v) or not OPS[c['op']](v,c['value']):break
                evidence.append({**c,'actual':v})
            else:found.append(dict(id=p['id'],level=p['level'],label=p['label'],evidence=evidence))
        return dict(features=f,matches=found,status='OBSERVED' if found else 'UNKNOWN',decisionAuthority='NONE')
class Observer:
    """Profile activation/deactivation timestamps, not retroactive pivot labels."""
    def __init__(self,history,side,available_at,atlas=None):
        validate(history,M)
        if side not in ('LONG','SHORT') or len(history)<21:raise ValueError('CONTRACT')
        if history[-1].ts+M>available_at:raise ValueError('FUTURE_HISTORY')
        self.history=deque(history[-21:],maxlen=21);self.side=side;self.available=available_at
        self.atlas=atlas or Atlas();self.active=set();self.last_at=available_at-1
    def observe(self,b,at):
        if b.ts!=self.history[-1].ts+M or at<max(self.available,b.ts+M+500) or at<=self.last_at:raise ValueError('CAUSAL_ORDER')
        validate([self.history[-1],b],M)
        self.history.append(b);self.last_at=at
        result=self.atlas.match(list(self.history),self.side)
        active={m['id'] for m in result['matches']}
        result.update(at=at,candleAt=b.ts,activated=sorted(active-self.active),deactivated=sorted(self.active-active))
        self.active=active
        return deepcopy(result)
