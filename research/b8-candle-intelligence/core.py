"""B8 unified candle core R1. Pure sequential observation; no B7 imports or trading authority."""
from collections import deque
from dataclasses import dataclass
from math import isfinite
from statistics import median
from copy import deepcopy
from patterns import Bar,validate,combine,catalog,measure,CATALOG,WARMUP
FRAMES=(1,5,15,30)
LAG=500
N=max(100,WARMUP+21)
def ratio(a,b):return a/b if b>0 else None
def direction(d):return 'UP' if d>0 else 'DOWN' if d<0 else 'FLAT'
def flags(rows,step):
    return {k:int(v[-1]) for k,v in catalog(rows,step).items() if v[-1]}
def volume_profile(rows):
    # Classify candle bodies, not aggressor orders. A zero-trade second is not selling or buying.
    v={'up':0.,'down':0.,'flat':0.};q=dict(v)
    for b in rows:
        k='up' if b.c>b.o else 'down' if b.c<b.o else 'flat'
        v[k]+=b.v;q[k]+=b.q
    total=sum(v.values());turnover=sum(q.values())
    return dict(base=v,quote=q,totalBase=total,totalQuote=turnover,activeSeconds=sum(b.v>0 for b in rows),
                volumeBodyBalance=ratio(v['up']-v['down'],total),vwap=ratio(turnover,total))
def motion(rows,prior):
    if not rows:return None
    b=combine(rows)
    # First actual trade defines the parent open; carries do not extend traded extremes.
    traded=[r for r in rows if r.v>0]
    changes=[r.c-(traded[i-1].c if i else r.o) for i,r in enumerate(traded)]
    travel=sum(map(abs,changes));net=b.c-b.o
    n=len(rows);h=n//2
    v1=(combine(rows[:h]).c-b.o)/h if h else None
    v2=(b.c-combine(rows[:h]).c)/(n-h) if h else None
    high_indices=[i for i,r in enumerate(rows) if r.v>0 and r.h==b.h]
    low_indices=[i for i,r in enumerate(rows) if r.v>0 and r.l==b.l]
    order='NO_TRADES' if not traded else ('UNRESOLVED_WITHIN_CHILD' if high_indices[0]==low_indices[0] else 'HIGH_FIRST' if high_indices[0]<low_indices[0] else 'LOW_FIRST')
    signs=[direction(x) for x in changes if x]
    past=prior[-20:]
    rate=median([p.v for p in past]) if past else 0
    return dict(direction=direction(net),net=net,netPct=100*net/b.o,closeTravel=travel,efficiency=ratio(abs(net),travel),
                velocity=net/n,earlyVelocity=v1,lateVelocity=v2,velocityChange=v2-v1 if h else None,
                reversals=sum(x!=y for x,y in zip(signs,signs[1:])),extremeOrder=order,
                firstHighSecond=high_indices[0]+1 if traded else None,firstLowSecond=low_indices[0]+1 if traded else None,
                range=b.h-b.l,body=abs(net),upper=b.h-max(b.o,b.c),lower=min(b.o,b.c)-b.l,
                recoveryFromLow=ratio(b.c-b.l,b.h-b.l),retracementFromHigh=ratio(b.h-b.c,b.h-b.l),
                volumeRateRelative=ratio(b.v/n,rate),activeFraction=len(traded)/n,
                volume=volume_profile(rows))
def changes(previous,current,at,frame,state):
    out=[]
    for k in sorted(set(previous)|set(current)):
        a,b=previous.get(k),current.get(k)
        if a==b:continue
        kind='EMERGED' if a is None else 'CANCELLED' if b is None else 'CHANGED'
        out.append(dict(kind=kind,pattern=k,before=a,after=b,at=at,frame=frame,formationState=state))
    return out
class CandleCore:
    """One instrument, immutable return snapshots. Consume only consecutive confirmed native 1s."""
    def __init__(self,scope):
        if not isinstance(scope,str) or not scope:raise ValueError('SCOPE')
        self.scope=scope
        self.last=None;self.last_at=None
        self.hist={s:deque(maxlen=N) for s in (*FRAMES,60)}
        self.pending={s:[] for s in (*FRAMES,60)}
        self.last_frame={s:None for s in FRAMES}
        self.minute_flags={};self.minute_last=None;self.minute_start=None
        self.minute_events=deque(maxlen=256)
        self.previous_state=None;self.state_run=0
        self.total=0
    def seed_minutes(self,history):
        if self.last is not None:raise ValueError('ALREADY_STARTED')
        validate(history,60000)
        if len(history)<N:raise ValueError('MINUTE_WARMUP')
        self.hist[60].extend(history[-N:])
    def observe(self,b,*,scope,at,confirmed=True,available_at=None):
        # Caller supplies actual availability when live. Archive uses modeled finality.
        if scope!=self.scope or confirmed is not True:raise ValueError('SCOPE_OR_FINALITY')
        if type(at) is not int or type(available_at) is not int or not b.ts+1000<=available_at<=at:raise ValueError('AVAILABILITY')
        validate([b],1000);combine([b])
        if self.last is not None and (b.ts!=self.last+1000 or at<=self.last_at):raise ValueError('GAP_OR_ORDER')
        if self.last is None and b.ts%60000:raise ValueError('START_GRID')
        if self.last is None and self.hist[60] and self.hist[60][-1].ts+60000!=b.ts:raise ValueError('SEED_GRID')
        # Compute each native/derived frame only on its own closing boundary.
        # Histories contain closed bars only; no lookahead, no B7 timeframe modifications.
        prior_seconds=list(self.hist[1])
        new_frames={}
        for s in FRAMES:
            pending=self.pending[s];pending.append(b)
            if (b.ts+1000)%(s*1000):continue
            if len(pending)!=s:raise ValueError('FRAME_GRID')
            x=combine(pending);prior=list(self.hist[s]);self.hist[s].append(x)
            f=flags(prior+[x],s*1000) if len(prior)>=WARMUP else {}
            status='VALID' if len(prior)>=max(WARMUP,20) else 'WARMUP'
            anatomy=measure(x,prior) if len(prior)>=20 else None
            dyn=motion(pending,prior_seconds)
            before=self.last_frame[s]
            record=dict(frame=s,closedAt=b.ts+1000,availableAt=available_at,status=status,anatomy=anatomy,
                        patterns=f,dynamics=dyn,events=changes(before['patterns'] if before else {},f,at,s,'CLOSED'),
                        direction=direction(x.c-x.o),decisionAuthority='NONE')
            self.last_frame[s]=record;new_frames[s]=record;self.pending[s]=[]
        p=self.pending[60];p.append(b)
        start=p[0].ts;elapsed=len(p);complete=elapsed==60
        if start%60000 or elapsed>60:raise ValueError('MINUTE_GRID')
        if self.minute_start!=start:
            self.minute_start=start;self.minute_flags={};self.minute_last=None;self.minute_events.clear()
            self.previous_state=None;self.state_run=0
        minute=combine(p);history=list(self.hist[60])
        m=motion(p,prior_seconds)
        anatomy=measure(minute,history) if len(history)>=20 else None
        warm=len(history)>=max(WARMUP,20)
        # Re-evaluate the *same* forming minute on each observed second, not only a fixed checkpoint.
        # Before the first trade, no geometrical pattern is asserted.
        f=flags(history+[minute],60000) if warm and minute.v>0 else {}
        state='CONFIRMED' if complete else 'FORMING'
        ev=changes(self.minute_flags,f,at,60,state)
        if complete:
            ev += [dict(kind='CONFIRMED',pattern=k,before=v,after=v,at=at,frame=60,formationState=state) for k,v in sorted(f.items())]
        self.minute_events.extend(ev)
        delta=None if self.minute_last is None else {k:m[k]-self.minute_last[k] for k in ('body','upper','lower','velocity','net','range')}
        # Descriptive state from observed geometry, NOT calibrated entry rules.
        # "RECOVERY" refers to motion relative to this minute's open, not market reversal.
        label='NO_TRADES' if minute.v==0 else 'INITIAL'
        if minute.v>0 and delta is not None:
            current=m['direction'];previous=self.minute_last['direction']
            if current!='FLAT' and previous not in (current,'FLAT'):label='OPEN_CROSS'
            elif delta['net']==0:label='NO_NET_CHANGE'
            elif abs(m['net'])<abs(self.minute_last['net']):label='BODY_CONTRACTION'
            elif abs(m['net'])>abs(self.minute_last['net']):label='BODY_EXPANSION'
            else:label='NEUTRAL_CHANGE'
        self.state_run=self.state_run+1 if label==self.previous_state else 1;self.previous_state=label
        self.minute_flags=f;self.minute_last=m
        minute_record=dict(start=start,elapsed=elapsed,progress=elapsed/60,status=state,warmup=not warm,
                           availableAt=available_at,anatomy=anatomy,patterns=f,dynamics=m,delta=delta,
                           state=label,stateRunSeconds=self.state_run,events=ev,eventMemory=list(self.minute_events),
                           decisionAuthority='NONE')
        if complete:
            if history and history[-1].ts+60000!=minute.ts:raise ValueError('MINUTE_HISTORY_GAP')
            self.hist[60].append(minute);self.pending[60]=[]
        self.last=b.ts;self.last_at=at;self.total+=1
        return deepcopy(dict(version='b8-core-r1',scope=scope,at=at,sourceAt=available_at,status='VALID' if warm and all(x and x['status']=='VALID' for x in self.last_frame.values()) else 'WARMUP',frames=self.last_frame,updatedFrames=list(new_frames),minute=minute_record,decisionAuthority='NONE',decision='WAIT'))
