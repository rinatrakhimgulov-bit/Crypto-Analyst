"""B8 hypothesis-aware observer. B7 plan stays frozen. No production entry authority."""
from dataclasses import dataclass,asdict
from collections import deque
from math import isfinite,isclose
from copy import deepcopy
from patterns import Bar,validate,combine
@dataclass(frozen=True)
class B7Plan:
    id:str
    scope:str
    side:str
    source_at:int
    reference_at:int
    available_at:int
    entry:float
    stop:float
    target:float
    def __post_init__(self):
        if not self.id or not self.scope or self.side not in ('LONG','SHORT'):raise ValueError('PLAN_SCOPE_SIDE')
        if any(type(x) is not int for x in (self.source_at,self.reference_at,self.available_at)) or not self.source_at<self.reference_at<=self.available_at:raise ValueError('PLAN_TIME')
        if not all(isfinite(x) and x>0 for x in (self.entry,self.stop,self.target)):raise ValueError('PLAN_PRICE')
        if self.risk<=0 or not isclose(self.sign*(self.target-self.entry),2*self.risk,rel_tol=1e-8,abs_tol=1e-9):raise ValueError('ORIGINAL_RR')
    @property
    def sign(self):return 1 if self.side=='LONG' else -1
    @property
    def risk(self):return self.sign*(self.entry-self.stop)
# Raw codes of these explicitly directional patterns are interpreted relative to B7.
# Doji, spinning top, neutral geometry and all other codes stay raw.
DIRECTIONAL=frozenset(('CDLENGULFING','CDLHARAMI','CDLHARAMICROSS','CDL3INSIDE','CDL3OUTSIDE',
    'CDL3WHITESOLDIERS','CDL3BLACKCROWS','CDLMORNINGSTAR','CDLEVENINGSTAR',
    'CDLMORNINGDOJISTAR','CDLEVENINGDOJISTAR','CDLPIERCING','CDLDARKCLOUDCOVER'))
def oriented_patterns(flags,sign):
    return {'aligned':{k:v for k,v in flags.items() if k in DIRECTIONAL and v*sign>0},
            'opposed':{k:v for k,v in flags.items() if k in DIRECTIONAL and v*sign<0},
            'unclassified':{k:v for k,v in flags.items() if k not in DIRECTIONAL}}
def oriented(frame,sign):
    a=frame.get('anatomy') or {};d=frame.get('dynamics') or {}
    return dict(closedAt=frame.get('closedAt'),availableAt=frame.get('availableAt'),
        signedNet=sign*d['net'] if 'net' in d else None,
        signedVelocity=sign*d['velocity'] if 'velocity' in d else None,
        signedVelocityChange=sign*d['velocityChange'] if d.get('velocityChange') is not None else None,
        favorableCloseLocation=(a['closeLocation'] if sign==1 else 1-a['closeLocation']) if a.get('closeLocation') is not None else None,
        adverseWick=a.get('lowerFraction' if sign==1 else 'upperFraction'),
        favorableWick=a.get('upperFraction' if sign==1 else 'lowerFraction'),
        bodyFraction=a.get('bodyFraction'),volumeRateRelative=d.get('volumeRateRelative'),
        signedBodyVolumeBalance=sign*d['volume']['volumeBodyBalance'] if d.get('volume',{}).get('volumeBodyBalance') is not None else None,
        patterns=oriented_patterns(frame.get('patterns',{}),sign))
class HypothesisObserver:
    def __init__(self,plan):
        if not isinstance(plan,B7Plan):raise ValueError('PLAN')
        self.plan=plan;self.last=None;self.last_at=None;self.extreme=plan.entry
        self.max_favorable=0.;self.max_adverse=0.;self.terminal=None
        self.previous5=None;self.adverse_seen=False;self.recovery_run=0
        self.phase='OBSERVING';self.events=deque(maxlen=256);self.ready_seen=False
        self.first_stop=None;self.first_target=None
    def observe(self,b,snapshot):
        p=self.plan;s=p.sign
        at=snapshot.get('at')
        if snapshot.get('scope')!=p.scope or snapshot.get('version')!='b8-core-r1' or snapshot.get('decisionAuthority')!='NONE':raise ValueError('CORE_SCOPE')
        if type(at) is not int or at<p.available_at or snapshot.get('sourceAt') is None or not b.ts+1000<=snapshot['sourceAt']<=at:raise ValueError('TIME')
        if b.ts<p.reference_at:raise ValueError('PRE_REFERENCE')
        if self.last is None and b.ts!=p.reference_at:raise ValueError('INITIAL_COVERAGE')
        if self.last is not None and (b.ts!=self.last+1000 or at<=self.last_at):raise ValueError('GAP_OR_ORDER')
        validate([b],1000);combine([b])
        frames=snapshot.get('frames',{})
        for frame in frames.values():
            if frame and (frame['closedAt']>b.ts+1000 or frame['availableAt']>at):raise ValueError('FUTURE_FRAME')
        if snapshot['minute']['availableAt']>at:raise ValueError('FUTURE_MINUTE')
        self.last=b.ts;self.last_at=at
        # Terminal events refer to actual traded prices, not carried zero-volume bars.
        if b.v>0:
            adverse=b.l if s==1 else b.h;favorable=b.h if s==1 else b.l
            self.max_favorable=max(self.max_favorable,s*(favorable-p.entry))
            self.max_adverse=max(self.max_adverse,-s*(adverse-p.entry))
            if s*(adverse-self.extreme)<0:self.extreme=adverse
            sl=s*(adverse-p.stop)<=0;tp=s*(favorable-p.target)>=0
            if sl and self.first_stop is None:self.first_stop=b.ts
            if tp and self.first_target is None:self.first_target=b.ts
            if self.terminal is None and (sl or tp):
                self.terminal='INVALIDATED' if sl else 'TARGET_REACHED'
                self.events.append(dict(at=at,kind=self.terminal,ambiguous=sl and tp))
        features={str(k):oriented(v,s) for k,v in frames.items() if v}
        minute=oriented(snapshot['minute'],s)
        # Study an adverse leg followed by two distinct improving favorable 5s closes.
        # This is an uncalibrated research sequence, not a probability or a live signal.
        f=frames.get(5)
        if f and f['closedAt']-5000>=p.reference_at and (self.previous5 is None or f['closedAt']>self.previous5['closedAt']):
            n=s*f['dynamics']['net'];prev=self.previous5
            old=self.phase
            if n<0:
                self.phase='ADVERSE_WEAKENING' if prev and prev['net']<0 and abs(n)<abs(prev['net']) else 'ADVERSE_MOVEMENT'
                self.adverse_seen=True;self.recovery_run=0
            elif n>0 and self.adverse_seen:
                self.recovery_run+=1
                self.phase='RECOVERY_OBSERVED' if self.recovery_run>=2 else 'RECOVERY_FORMING'
            elif n>0:self.phase='FAVORABLE_MOVEMENT'
            else:self.phase='STALL';self.recovery_run=0
            if self.phase!=old:self.events.append(dict(at=at,kind='PHASE',before=old,after=self.phase,evidenceClosedAt=f['closedAt']))
            self.previous5={'closedAt':f['closedAt'],'net':n}
        price=b.c;risk=s*(price-p.stop);reward=s*(p.target-price)
        rr=reward/risk if risk>0 and reward>0 else None
        # No moving target or stop to manufacture RR; observed close is NOT an executed fill.
        eligible=self.terminal is None and snapshot.get('status')=='VALID' and b.v>0 and rr is not None and rr>=2
        research_ready=eligible and self.phase=='RECOVERY_OBSERVED'
        if research_ready and not self.ready_seen:
            self.ready_seen=True;self.events.append(dict(at=at,kind='RESEARCH_READY',observedPrice=price,rr=rr))
        return deepcopy(dict(version='b8-hypothesis-r1',plan=asdict(p),at=at,price=price,
            phase=self.phase,terminal=self.terminal,firstStop=self.first_stop,firstTarget=self.first_target,
            maxFavorableR=self.max_favorable/p.risk,maxAdverseR=self.max_adverse/p.risk,
            signedProgress=s*(price-p.entry)/p.risk,distanceToOriginalTarget=reward,distanceToOriginalStop=risk,
            rrAtObservedPrice=rr,eligibleGeometry=eligible,researchReady=research_ready,frames=features,minute=minute,
            memory=list(self.events),decision='WAIT',decisionAuthority='NONE'))
