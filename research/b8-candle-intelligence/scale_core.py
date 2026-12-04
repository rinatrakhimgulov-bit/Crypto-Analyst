"""Fixed 30s structure, stop and clock; incremental directional confirmation ablation."""
from collections import deque
from statistics import median
from target_core import Target
from patterns import combine,validate
from execution import geometry
ARMS={'30S':(30,), '30S_15S':(30,15), '30S_15S_5S':(30,15,5), 'ALL':(30,15,5,1)}
class ScaleCore:
    def __init__(self,target,*,scope,available_at,mode):
        if type(target) is not Target or mode not in ARMS or not scope or type(available_at) is not int:raise ValueError('CONTRACT')
        self.target=target;self.scope=scope;self.available=available_at;self.mode=mode
        self.last=None;self.at=None;self.terminal=False;self.pending=[];self.bars=deque(maxlen=32);self.ranges=deque(maxlen=20)
        self.pivot=None;self.serial=0
    def observe(self,b,snapshot):
        at=snapshot['at'];t=self.target;s=t.sign
        if snapshot['scope']!=self.scope or snapshot['version']!='b8-core-r1' or snapshot['decisionAuthority']!='NONE':raise ValueError('SCOPE')
        if type(at) is not int or at<self.available or not b.ts+1000<=snapshot['sourceAt']<=at:raise ValueError('AVAILABILITY')
        if self.last is not None and (b.ts!=self.last+1000 or at<=self.at):raise ValueError('GAP')
        validate([b],1000);self.last=b.ts;self.at=at
        def lo(x):return s*(x.l if s==1 else x.h)
        def hi(x):return s*(x.h if s==1 else x.l)
        def net(x):return s*(x.c-x.o)
        if b.v>0 and hi(b)>=s*t.target:self.terminal=True
        if self.terminal:return dict(terminal='TARGET_REACHED',proposal=None,phase='TARGET_REACHED')
        if self.pivot and b.v>0 and lo(b)<=s*self.pivot['stop']:self.pivot=None
        self.pending.append(b)
        if (b.ts+1000)%30000:return dict(terminal=None,proposal=None,phase='OBSERVING')
        a=self.pending;self.pending=[]
        if len(a)!=30 or a[0].ts%30000 or a[0].ts<self.available:return dict(terminal=None,proposal=None,phase='OBSERVING')
        x=combine(a);q=None;features={};reasons=[]
        if self.pivot and self.pivot['confirmedAt']<=a[0].ts and x.v>0 and net(x)>0 and s*(x.c-self.pivot['level'])>0:
            rr=geometry(t.side,x.c,self.pivot['stop'],t.target)
            for k in ARMS[self.mode]:
                f=snapshot['frames'].get(k)
                if not f or f['closedAt']!=b.ts+1000 or f['availableAt']>at or f['status']!='VALID':
                    reasons.append('FRAME_'+str(k));continue
                d=f['dynamics'];an=f.get('anatomy') or {}
                loc=an.get('closeLocation')
                loc=(loc if s==1 else 1-loc) if loc is not None else None
                vol=d['volume'].get('volumeBodyBalance')
                ok=s*d['net']>0 and loc is not None and loc>=.5 and vol is not None and s*vol>=0
                features[str(k)]=dict(net=s*d['net'],location=loc,volumeBalance=s*vol if vol is not None else None,ok=ok)
                if not ok:reasons.append('OPPOSED_'+str(k))
            if rr is None or rr<2:reasons.append('RR')
            if not reasons:q=dict(side=t.side,entry=x.c,stop=self.pivot['stop'],target=t.target,rr=rr,signalAt=at,pivotId=self.pivot['id'],features=features)
        self.bars.append(x);prior=list(self.ranges);self.ranges.append(x.h-x.l)
        if len(self.bars)>=3:
            left,mid,right=list(self.bars)[-3:]
            if all(z.v>0 for z in (left,mid,right)) and lo(mid)<min(lo(left),lo(right)) and (net(left)<0 or net(mid)<0) and s*right.c>s*mid.c and prior:
                buffer=median(prior)*.25;stop=s*(lo(mid)-buffer)
                if buffer>0 and stop>0 and s*(t.target-stop)>0:
                    self.serial+=1;self.pivot=dict(id=self.serial,stop=stop,level=s*max(hi(mid),hi(right)),confirmedAt=at,pivotAt=mid.ts)
        return dict(terminal=None,proposal=q,reasons=reasons,features=features,phase='READY' if q else 'BLOCKED' if reasons else 'OBSERVING')
