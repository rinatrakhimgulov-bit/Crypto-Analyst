"""B8 R3: one candle stream, no sub-minute analytical frames or B7 risk inputs."""
from collections import deque
from dataclasses import dataclass,asdict
from statistics import median
from math import isfinite
from copy import deepcopy
from patterns import Bar,validate,catalog,measure,WARMUP
from execution import geometry
N=max(100,WARMUP+21)
# Only explicitly directional reversal codes are interpreted. All 61 are retained.
REVERSAL=frozenset(('CDLENGULFING','CDLHARAMI','CDLHARAMICROSS','CDL3INSIDE','CDL3OUTSIDE',
    'CDLMORNINGSTAR','CDLEVENINGSTAR','CDLMORNINGDOJISTAR','CDLEVENINGDOJISTAR',
    'CDLPIERCING','CDLDARKCLOUDCOVER'))
@dataclass(frozen=True)
class Forecast:
    side:str
    target:float
    def __post_init__(self):
        if self.side not in ('LONG','SHORT') or not isfinite(self.target) or self.target<=0:raise ValueError('FORECAST')
    @property
    def sign(self):return 1 if self.side=='LONG' else -1
def trade_plan(forecast,entry,structural):
    """Fixed target, exact 2R. Reject when the 2R stop would be inside observed invalidation."""
    s=forecast.sign;reward=s*(forecast.target-entry)
    if reward<=0:return None
    stop=entry-s*reward/2
    if stop<=0 or s*(stop-structural)>1e-10:return None
    return dict(side=forecast.side,entry=entry,stop=stop,target=forecast.target,rr=geometry(forecast.side,entry,stop,forecast.target),structural=structural)
class MinuteAnalyst:
    def __init__(self,forecast,*,scope,available_at,history):
        if type(forecast) is not Forecast or not scope or type(available_at) is not int:raise ValueError('CONTRACT')
        validate(history,60000)
        if len(history)<N:raise ValueError('WARMUP')
        self.forecast=forecast;self.scope=scope;self.available=available_at
        self.history=deque(history[-N:],maxlen=N)
        self.last_at=None;self.partial=None;self.elapsed=0;self.terminal=False
        self.correction=None;self.setup=None;self.serial=0
        self.previous_flags={};self.events=deque(maxlen=256)
        self.phase='OBSERVING'
    def emit(self,at,kind,**data):self.events.append(dict(at=at,kind=kind,**data))
    def observe(self,b,*,elapsed,at,scope):
        """b is cumulative 1m OHLCV, either observed prefix or closed minute; not a smaller timeframe."""
        if scope!=self.scope or type(elapsed) is not int or not 1<=elapsed<=60 or type(at) is not int or at<max(self.available,b.ts+elapsed*1000):raise ValueError('AVAILABILITY')
        validate([b],60000)
        if self.last_at is not None and at<=self.last_at:raise ValueError('ORDER')
        if self.history[-1].ts+60000!=b.ts:raise ValueError('HISTORY_GAP')
        if self.partial is not None:
            p=self.partial
            if b.ts!=p.ts or elapsed<=self.elapsed or b.v<p.v or b.q<p.q:raise ValueError('PREFIX_ORDER')
            if p.v>0 and (b.o!=p.o or b.h<p.h or b.l>p.l):raise ValueError('PREFIX_GEOMETRY')
        self.last_at=at;self.partial=b;self.elapsed=elapsed
        f=self.forecast;s=f.sign
        hist=list(self.history)
        def lo(x):return s*(x.l if s==1 else x.h)
        def hi(x):return s*(x.h if s==1 else x.l)
        def net(x):return s*(x.c-x.o)
        a=measure(b,hist);v=median(x.v for x in hist[-20:]);r=median(x.h-x.l for x in hist[-20:])
        flags={k:int(x[-1]) for k,x in catalog(hist+[b],60000).items() if x[-1]} if b.v>0 else {}
        for k in sorted(set(flags)|set(self.previous_flags)):
            old,new=self.previous_flags.get(k),flags.get(k)
            if old!=new:self.emit(at,'PATTERN_CHANGED',pattern=k,before=old,after=new,confirmed=elapsed==60)
        self.previous_flags=flags
        loc=a['closeLocation'];loc=loc if s==1 or loc is None else 1-loc
        wick=a['lowerFraction' if s==1 else 'upperFraction']
        vol_rate=b.v*60/elapsed/v if v>0 else None
        aligned=[k for k,x in flags.items() if k in REVERSAL and s*x>0]
        opposed=[k for k,x in flags.items() if k in REVERSAL and s*x<0]
        features=dict(anatomy=a,patterns=flags,alignedPatterns=aligned,opposedPatterns=opposed,
                      favorableCloseLocation=loc,adverseWick=wick,relativeVolumeRate=vol_rate,
                      rangeRelative=(b.h-b.l)/r if r>0 else None,signedNet=net(b))
        proposal=None
        if b.v>0 and hi(b)>=s*f.target and not self.terminal:
            self.terminal=True;self.phase='TARGET_REACHED';self.emit(at,'TARGET_REACHED')
        if not self.terminal and b.v>0:
            # One local episode, with real candle sequence memory. No market trend/pivot engine.
            if self.setup and lo(b)<=s*self.setup['structural']:
                self.emit(at,'LOCAL_REJECTION_FAILED',setup=self.setup['id'])
                self.setup=None
            if self.correction is not None and lo(b)<self.correction['extreme']:
                self.correction['extreme']=lo(b)
            if net(b)<0 and (self.correction is None or self.setup is None and self.correction['start']>b.ts):
                self.correction=dict(start=b.ts,extreme=lo(b));self.phase='CORRECTION'
                self.emit(at,'CORRECTION')
            # Only prior confirmed rejection may trigger a subsequent candle's continuation.
            if self.setup and self.setup['minute']<b.ts and net(b)>0 and s*b.c>s*self.setup['level']:
                self.phase='CONTINUATION'
                if loc is not None and loc>=.6 and vol_rate is not None and vol_rate>=.8 and not opposed:
                    q=trade_plan(f,b.c,self.setup['structural'])
                    if q:
                        proposal={**q,'signalAt':at,'setupId':self.setup['id'],'features':features}
                        self.phase='RESEARCH_READY'
            # Learn from a forming rejection, but only confirmed 1m rejections can anchor entry.
            adverse_context=self.correction is not None or any(net(x)<0 for x in hist[-3:])
            rejection=(wick is not None and wick>=.35 and loc is not None and loc>=.65) or (bool(aligned) and loc is not None and loc>=.5)
            if adverse_context and rejection and r>0 and b.h-b.l>=.5*r and vol_rate is not None and vol_rate>=.8:
                if not proposal:self.phase='REJECTION_FORMING' if elapsed<60 else 'REJECTION_CONFIRMED'
                if elapsed==60:
                    extreme=min(lo(b),self.correction['extreme']) if self.correction else lo(b)
                    structural=s*(extreme-.25*r)
                    if structural>0:
                        self.serial+=1;self.setup=dict(id=self.serial,minute=b.ts,level=s*hi(b),structural=structural)
                        self.emit(at,'REJECTION_CONFIRMED',**self.setup)
                        self.correction=None
        if elapsed==60:
            if flags:self.emit(at,'CANDLE_CONFIRMED',patterns=flags)
            self.history.append(b);self.partial=None;self.elapsed=0;self.previous_flags={}
        return deepcopy(dict(version='b8-minute-r3',forecast=asdict(f),scope=scope,at=at,elapsed=elapsed,
            phase=self.phase,terminal='TARGET_REACHED' if self.terminal else None,features=features,
            localSetup=self.setup,proposal=proposal,memory=list(self.events),decision='WAIT',decisionAuthority='NONE'))
