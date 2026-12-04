"""B8 R2: independent target-only research decision core.
Only side and target cross the analytical boundary. Metadata is transport, not analysis.
Frozen R1, B7 and large core are not imported or modified."""
from dataclasses import dataclass,asdict
from collections import deque
from statistics import median
from math import isfinite
from copy import deepcopy
from patterns import Bar,combine,validate
from execution import geometry
@dataclass(frozen=True)
class Target:
    side:str
    target:float
    def __post_init__(self):
        if self.side not in ('LONG','SHORT') or not isfinite(self.target) or self.target<=0:raise ValueError('TARGET')
    @property
    def sign(self):return 1 if self.side=='LONG' else -1
class TargetCore:
    """Independent per-target state. One-sided hypotheses, no old entry/SL accepted."""
    def __init__(self,target,*,scope,available_at,mode='STRUCTURE'):
        if type(target) is not Target or not scope or type(available_at) is not int or mode not in ('STRUCTURE','CONTEXT'):raise ValueError('CONTRACT')
        self.target=target;self.scope=scope;self.available=available_at;self.mode=mode
        self.last=None;self.last_at=None;self.pending15=[];self.pending5=[]
        self.bars=deque(maxlen=32);self.ranges=deque(maxlen=20)
        self.pivot=None;self.pivot_seq=0;self.terminal=False;self.previous30=None;self.latest30=None
        self.events=deque(maxlen=256);self.phase='OBSERVING';self.last_signal=None
    def emit(self,at,kind,**data):self.events.append(dict(at=at,kind=kind,**data))
    def observe(self,b,snapshot):
        at=snapshot['at'];t=self.target;s=t.sign
        if snapshot['scope']!=self.scope or snapshot['version']!='b8-core-r1' or snapshot['decisionAuthority']!='NONE':raise ValueError('SCOPE')
        if type(at) is not int or at<self.available or not b.ts+1000<=snapshot['sourceAt']<=at:raise ValueError('AVAILABILITY')
        if self.last is not None and (b.ts!=self.last+1000 or at<=self.last_at):raise ValueError('GAP')
        validate([b],1000);combine([b])
        frames=snapshot['frames']
        if any(f and (f['closedAt']>b.ts+1000 or f['availableAt']>at) for f in frames.values()):raise ValueError('FUTURE')
        self.last=b.ts;self.last_at=at
        def lo(x):return s*(x.l if s==1 else x.h)
        def hi(x):return s*(x.h if s==1 else x.l)
        def net(x):return s*(x.c-x.o)
        if b.v>0 and hi(b)>=s*t.target and not self.terminal:
            self.terminal=True;self.phase='TARGET_REACHED';self.emit(at,'TARGET_REACHED')
        if self.terminal:return self.output(at,None,None)
        # A local setup can break; this does NOT invalidate the B7 target.
        if self.pivot and b.v>0 and lo(b)<=s*self.pivot['stop']:
            self.emit(at,'LOCAL_SETUP_BROKEN',pivot=self.pivot['id']);self.pivot=None;self.phase='OBSERVING'
        f30=frames.get(30)
        if f30 and f30['closedAt']==b.ts+1000 and f30['closedAt']-30000>=self.available:
            self.previous30=self.latest30;self.latest30=s*f30['dynamics']['net']
        self.pending15.append(b);self.pending5.append(b)
        if (b.ts+1000)%15000==0:
            a=self.pending15;self.pending15=[]
            if len(a)==15 and a[0].ts%15000==0 and a[0].ts>=self.available:
                x=combine(a);self.bars.append(x)
                prior=list(self.ranges);self.ranges.append(x.h-x.l)
                if len(self.bars)>=3:
                    left,mid,right=list(self.bars)[-3:]
                    # Causal trough: middle adverse extreme is confirmed only at right close.
                    # Require evidence of a preceding adverse move, actual traded bars, and recovery.
                    if all(z.v>0 for z in (left,mid,right)) and lo(mid)<min(lo(left),lo(right)) and (net(left)<0 or net(mid)<0) and s*right.c>s*mid.c and prior:
                        buffer=median(prior)*.25
                        if buffer>0:
                            stop=s*(lo(mid)-buffer);level=s*max(hi(mid),hi(right))
                            if stop>0 and s*(t.target-stop)>0:
                                self.pivot_seq+=1;self.pivot=dict(id=self.pivot_seq,stop=stop,breakLevel=level,confirmedAt=at,pivotAt=mid.ts)
                                self.phase='RECOVERY_FORMING';self.emit(at,'PIVOT_CONFIRMED',**self.pivot)
        candidate=None;features=None
        if (b.ts+1000)%5000==0:
            a=self.pending5;self.pending5=[]
            if len(a)==5 and a[0].ts%5000==0 and self.pivot and a[0].ts>=self.available:
                x=combine(a);f=frames.get(5);f1=frames.get(1)
                # Must break the observed recovery level AFTER the 15s confirmation.
                if x.v>0 and self.pivot['confirmedAt']<=a[0].ts and s*(x.c-self.pivot['breakLevel'])>0 and net(x)>0:
                    rr=geometry(t.side,x.c,self.pivot['stop'],t.target)
                    d=f['dynamics'] if f else {};an=f['anatomy'] if f else None
                    close_loc=(an['closeLocation'] if s==1 else 1-an['closeLocation']) if an and an['closeLocation'] is not None else None
                    balance=d.get('volume',{}).get('volumeBodyBalance')
                    supportive30=self.latest30 is not None and (self.latest30>0 or self.previous30 is not None and self.latest30>self.previous30)
                    context_ok=supportive30 and close_loc is not None and close_loc>=.65 and balance is not None and s*balance>0 and f1 is not None and s*f1['dynamics']['net']>=0
                    features=dict(supportive30=supportive30,closeLocation=close_loc,bodyVolumeBalance=s*balance if balance is not None else None,
                                  volumeRateRelative=d.get('volumeRateRelative'),patterns={str(k):v['patterns'] for k,v in frames.items() if v},
                                  minutePatterns=snapshot['minute']['patterns'],contextOK=context_ok)
                    self.phase='BREAKOUT_OBSERVED'
                    if rr is not None and rr>=2 and snapshot['status']=='VALID' and (self.mode=='STRUCTURE' or context_ok):
                        candidate=dict(side=t.side,entry=x.c,stop=self.pivot['stop'],target=t.target,rr=rr,signalAt=at,pivotId=self.pivot['id'],features=features)
                        self.last_signal=candidate;self.phase='RESEARCH_READY';self.emit(at,'RESEARCH_READY',pivot=self.pivot['id'],rr=rr)
        return self.output(at,candidate,features)
    def output(self,at,candidate,features):
        return deepcopy(dict(version='b8-target-r2',target=asdict(self.target),at=at,scope=self.scope,phase=self.phase,
            terminal='TARGET_REACHED' if self.terminal else None,localSetup=self.pivot,proposal=candidate,features=features,memory=list(self.events),
            decision='WAIT',decisionAuthority='NONE'))
