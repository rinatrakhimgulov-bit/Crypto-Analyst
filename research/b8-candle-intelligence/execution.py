"""Frozen B8 R1 research execution accounting. No trade timeout, no retargeting."""
from math import ceil,isfinite
from patterns import Bar
FEE_AND_SLIPPAGE=.0005 # per notional side; matches historical B7 modeled cost
FUNDING_RESERVE=.0005 # fixed entry-notional reserve, not actual funding
def next_second(at):
    return (at//1000+1)*1000
def touched(b,side,stop,target):
    if b.v<=0:return None,False
    sl=b.l<=stop if side=='LONG' else b.h>=stop
    tp=b.h>=target if side=='LONG' else b.l<=target
    return ('SL' if sl else 'TP' if tp else None),sl and tp
def geometry(side,entry,stop,target):
    s=1 if side=='LONG' else -1
    risk=s*(entry-stop);reward=s*(target-entry)
    return reward/risk if risk>0 and reward>0 else None
def evaluate(side,entry,stop,target,fill,seconds,minute):
    """Use native seconds until covered boundary, then native minutes. Stop-first on ambiguous bar.
    Missing followup is censored, never a market exit."""
    s=1 if side=='LONG' else -1
    risk=s*(entry-stop)
    if risk<=0 or s*(target-entry)<=0:raise ValueError('GEOMETRY')
    rr=geometry(side,entry,stop,target)
    t=fill;ambiguous=False;fine=0;coarse=0
    while True:
        if t in seconds:b=seconds[t];step=1000;fine+=1
        elif t%60000==0 and t in minute:b=minute[t];step=60000;coarse+=1
        else:return dict(result='UNRESOLVED_DATA',fill=fill,entry=entry,stop=stop,target=target,rr=rr,seconds=fine,minutes=coarse)
        hit,dual=touched(b,side,stop,target)
        if hit:
            exit=(min(b.o,stop) if s==1 else max(b.o,stop)) if hit=='SL' else target
            gross=s*(exit-entry)/risk
            net=gross-((entry+exit)*FEE_AND_SLIPPAGE+entry*FUNDING_RESERVE)/risk
            return dict(result=hit,fill=fill,entry=entry,stop=stop,target=target,rr=rr,exit=exit,exitBar=t,exitResolution=step,ambiguous=dual,gross=gross,net=net,seconds=fine,minutes=coarse)
        t+=step
def select_cases(cases,n):
    """Predeclared balanced pilot: earliest two per direction, then earliest remaining.
    Full option includes all. Selection is based only on direction and chronological order."""
    a=sorted(cases,key=lambda c:(c['at'],c['route']))
    if n=='all':return a
    chosen=[]
    for side in ('LONG','SHORT'):
        chosen.extend([c for c in a if c['side']==side][:2])
    ids={(c['at'],c['route']) for c in chosen}
    chosen.extend([c for c in a if (c['at'],c['route']) not in ids][:max(0,int(n)-len(chosen))])
    return sorted(chosen,key=lambda c:(c['at'],c['route']))
