"""R4 research-only: sequential candle interpretation, immutable B7 side/target."""
from collections import deque
from statistics import median
from minute_analyst import MinuteAnalyst,trade_plan
from execution import touched,FEE_AND_SLIPPAGE,FUNDING_RESERVE

class SequenceAnalyst(MinuteAnalyst):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs)
        self.seq=deque(maxlen=6)
        self.episode=None
        self.position=None
        self.last_phase='OBSERVING'
    def observe(self,b,*,elapsed,at,scope):
        if elapsed!=60:raise ValueError('R4_CLOSED_ONLY')
        s=self.forecast.sign
        hist=list(self.history)
        prev=s*hist[-1].c
        r=median(x.h-x.l for x in hist[-20:])
        v=median(x.v for x in hist[-20:])
        out=super().observe(b,elapsed=elapsed,at=at,scope=scope)
        out['proposal']=None
        out['version']='b8-sequence-r4'
        out['phase']='OBSERVING'
        if out['terminal']:
            out['phase']='TARGET_REACHED'
            return out
        if r<=0 or v<=0 or b.v<=0:
            self.seq.clear();self.episode=None
            out['phase']='DATA_WAIT'
            return out
        f=dict(c=s*b.c,lo=s*(b.l if s==1 else b.h),hi=s*(b.h if s==1 else b.l),
               delta=(s*b.c-prev)/r,body=s*(b.c-b.o)/r,
               loc=out['features']['favorableCloseLocation'] or 0,
               wick=out['features']['adverseWick'] or 0,vol=b.v/v,
               opposed=bool(out['features']['opposedPatterns']))
        self.seq.append(f)
        q=list(self.seq)
        # Adverse episode is reset after a completed reclaim or a new leg.
        if self.episode is None and f['delta']<-.25:
            self.episode=dict(low=f['lo'],peak=prev,adverse=[],reclaim=None)
        e=self.episode
        phase='OBSERVING'
        if e is not None:
            e['peak']=max(e['peak'],prev)
            if f['lo']<e['low']:
                e['low']=f['lo'];e['reclaim']=None
            if f['delta']<0:
                e['adverse'].append((-f['delta'],f['vol']))
                e['adverse']=e['adverse'][-8:]
            phase='CORRECTION'
            a=e['adverse']
            # Price progress per normalized volume is a proxy, not order flow.
            weakened=len(a)>=2 and a[-1][0]<a[-2][0] and a[-1][0]/max(a[-1][1],.1)<a[-2][0]/max(a[-2][1],.1)
            rejection=f['wick']>=.30 and f['loc']>=.60
            if weakened or rejection:phase='ABSORPTION_PROXY'
            if (weakened or rejection) and f['delta']>=0 and f['loc']>=.60:
                e['reclaim']=f['hi'];phase='RECLAIM_FORMING'
            # require two independently closed favorable candles; a single reversal is not enough
            ready=(len(q)>=2 and e['reclaim'] is not None and
                   q[-2]['delta']>0 and f['delta']>0 and f['c']>e['reclaim'] and
                   f['loc']>=.60 and f['vol']>=.8 and not f['opposed'])
            if ready:
                plan=trade_plan(self.forecast,b.c,s*(e['low']-.25*r))
                phase='RESEARCH_READY' if plan else 'RR_BLOCKED'
                if plan:out['proposal']={**plan,'signalAt':at,'setupId':b.ts,'features':out['features']}
                self.episode=None
        elif len(q)>=3:
            # Continuation without a correction: require three progressive closes, not one impulse.
            z=q[-3:]
            if all(x['delta']>.15 and x['body']>0 for x in z) and sum(x['delta'] for x in z)>=1.2 and f['loc']>=.65 and f['vol']>=.8 and not f['opposed']:
                plan=trade_plan(self.forecast,b.c,s*(min(x['lo'] for x in z)-.25*r))
                phase='DIRECT_READY' if plan else 'RR_BLOCKED'
                if plan:out['proposal']={**plan,'signalAt':at,'setupId':b.ts,'features':out['features']}
        out['phase']=phase
        out['sequence']={'length':len(q),'episode':dict(e) if e else None,'latest':f}
        return out

class PositionSequence:
    """Fixed initial 2R geometry; optional early exit after sustained adverse closes."""
    def __init__(self,plan):
        self.plan=dict(plan);self.s=1 if plan['side']=='LONG' else -1
        self.risk=self.s*(plan['entry']-plan['stop'])
        self.peak=self.s*plan['entry'];self.prev=self.peak;self.moves=deque(maxlen=3)
    def close(self,b):
        c=self.s*b.c
        self.peak=max(self.peak,c)
        self.moves.append(c-self.prev);self.prev=c
        # only closed prices, with both loss of momentum and meaningful retracement
        return len(self.moves)==3 and all(x<0 for x in self.moves) and self.peak-c>=.5*self.risk and sum(self.moves)<=-.35*self.risk

def managed_evaluate(plan,fill,minute):
    """Barrier first; signal at close+500ms; exit at next strictly available minute open."""
    p=PositionSequence(plan);t=fill;pending=None;count=0
    side=plan['side'];entry=plan['entry'];stop=plan['stop'];target=plan['target'];risk=p.risk
    def result(kind,price,t,dual=False):
        gross=p.s*(price-entry)/risk
        net=gross-((entry+price)*FEE_AND_SLIPPAGE+entry*FUNDING_RESERVE)/risk
        return dict(result=kind,fill=fill,entry=entry,stop=stop,target=target,rr=plan['rr'],exit=price,exitBar=t,ambiguous=dual,gross=gross,net=net,minutes=count)
    while t in minute:
        b=minute[t];count+=1
        # At open, gap through a barrier takes priority over an already scheduled exit.
        if b.v>0:
            if p.s*(b.o-stop)<=0:return result('SL',b.o,t)
            if p.s*(b.o-target)>=0:return result('TP',target,t)
            if pending is not None and t>=pending:return result('EARLY_EXIT',b.o,t)
        hit,dual=touched(b,side,stop,target)
        if hit:return result(hit,stop if hit=='SL' else target,t,dual)
        if b.v>0 and pending is None and p.close(b):pending=t+120000
        if b.v<=0:p.moves.clear()
        t+=60000
    return dict(result='UNRESOLVED_DATA',fill=fill,entry=entry,stop=stop,target=target,rr=plan['rr'],minutes=count)
