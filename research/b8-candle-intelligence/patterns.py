"""B8.2: independent, pinned classical-pattern reference. Raw codes are NOT probabilities or trade decisions."""
import numpy as np
import talib
from talib import abstract
from dataclasses import dataclass
from math import isfinite
CATALOG=tuple(sorted(talib.get_function_groups()['Pattern Recognition']))
assert talib.__version__=='0.6.8' and len(CATALOG)==61
LOOKBACK={name:abstract.Function(name).lookback for name in CATALOG}
WARMUP=max(LOOKBACK.values())+1
@dataclass(frozen=True)
class Bar:
    ts:int
    o:float
    h:float
    l:float
    c:float
    v:float
    q:float
def validate(rows,step):
    if not rows or any(b.ts%step or not all(isfinite(x) for x in (b.o,b.h,b.l,b.c,b.v,b.q)) or not 0<b.l<=min(b.o,b.c)<=max(b.o,b.c)<=b.h or min(b.v,b.q)<0 for b in rows):
        raise ValueError('OHLCV_GRID')
    if any(b.ts-a.ts!=step for a,b in zip(rows,rows[1:])):
        raise ValueError('GAP_OR_ORDER')
def catalog(rows,step):
    validate(rows,step)
    arrays=[np.array([getattr(b,k) for b in rows],dtype=np.float64) for k in ('o','h','l','c')]
    return {name:getattr(talib,name)(*arrays) for name in CATALOG}
def aggregate(rows,step):
    # Requires consecutive, aligned 1s data; never fills missing bars.
    validate(rows,1000)
    if step%1000 or rows[0].ts%step or len(rows)%(step//1000):raise ValueError('INCOMPLETE_AGGREGATE')
    n=step//1000
    return [combine(rows[i:i+n]) for i in range(0,len(rows),n)]
def combine(rows):
    if not rows:raise ValueError('EMPTY')
    # OKX no-trade seconds carry the preceding close; they are not actual trades.
    # A traded parent opens/closes at the first/last traded child. Empty parents
    # retain the carried close, with zero base volume and quote turnover.
    if any(b.v==0 and (b.q!=0 or not b.o==b.h==b.l==b.c) for b in rows):
        raise ValueError('INVALID_NO_TRADE_CHILD')
    traded=[b for b in rows if b.v>0]
    if not traded:
        if any(b.c!=rows[0].c for b in rows):raise ValueError('NO_TRADE_PRICE_CHANGE')
        return Bar(rows[0].ts,rows[0].c,rows[0].c,rows[0].c,rows[0].c,0,0)
    return Bar(rows[0].ts,traded[0].o,max(b.h for b in traded),min(b.l for b in traded),traded[-1].c,sum(b.v for b in traded),sum(b.q for b in traded))
def measure(b,prior):
    if len(prior)<20:raise ValueError('WARMUP')
    past=prior[-20:]
    ratio=lambda x,y:x/y if y>0 else None
    r=b.h-b.l;body=abs(b.c-b.o)
    return dict(body=body,upper=b.h-max(b.o,b.c),lower=min(b.o,b.c)-b.l,
                bodyFraction=ratio(body,r),upperFraction=ratio(b.h-max(b.o,b.c),r),lowerFraction=ratio(min(b.o,b.c)-b.l,r),
                closeLocation=ratio(b.c-b.l,r),volumeRelative=ratio(b.v,float(np.median([p.v for p in past]))),
                bodyRelative=ratio(body,float(np.median([abs(p.c-p.o) for p in past]))),
                rangeRelative=ratio(r,float(np.median([p.h-p.l for p in past]))),
                decisionAuthority='NONE')
def read_prefix(history,seconds,parent_start,elapsed,asof):
    # Only complete 1s bars with modeled 500ms availability; history is closed 1m data.
    if elapsed not in (5,15,30,45,55,60) or asof<parent_start+elapsed*1000+500:raise ValueError('AVAILABILITY')
    visible=[b for b in seconds if parent_start<=b.ts<parent_start+elapsed*1000]
    validate(visible,1000)
    if len(visible)!=elapsed or visible[0].ts!=parent_start:raise ValueError('PREFIX_COVERAGE')
    if not history or history[-1].ts+60000!=parent_start or len(history)<WARMUP:raise ValueError('HISTORY')
    partial=combine(visible)
    result=catalog(history+[partial],60000)
    # A nonzero raw TA-Lib result can describe neutral geometry, not necessarily direction.
    flags={name:int(x[-1]) for name,x in result.items() if x[-1]!=0}
    return dict(state='CONFIRMED' if elapsed==60 else 'FORMING',elapsed=elapsed,patterns=flags,noTrades=partial.v==0,activeSeconds=sum(b.v>0 for b in visible),anatomy=measure(partial,history),
                volumeByChildBody={'up':sum(b.v for b in visible if b.c>b.o),'down':sum(b.v for b in visible if b.c<b.o),'flat':sum(b.v for b in visible if b.c==b.o)},
                decisionAuthority='NONE')
