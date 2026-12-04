"""Development replay: bounded search, unchanged target, no repeated attempts after first signal."""
import csv,json,hashlib,pathlib,sys,collections
import numpy as np
from patterns import Bar,validate
from minute_analyst import Forecast,trade_plan
from execution import evaluate,touched
from selective_profiles import profile,flags
root=pathlib.Path(sys.argv[1]);upper=pathlib.Path(sys.argv[2]);period,symbol=sys.argv[3:5]
M=60000;H=3600000;MAX_WAIT=120
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((p.parent/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(x['sha256'] for x in manifest['files'] if x['bar']=='1m')
with p.open() as f:bars=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
validate(bars,M)
a=np.array([[b.o,b.h,b.l,b.c,b.v] for b in bars])
base=bars[0].ts;idx=lambda t:(t-base)//M
u=json.loads(upper.read_text());assert u['summary']['symbol']==symbol and u['summary']['hours']==672 and u['summary']['blocked']==0
contexts={x['context']['at']:x['context'] for x in u['unified']}
def context(at,side):
    t=at//H*H+1000
    if t>at:t-=H
    c=contexts.get(t)
    if c is None:return dict(globalTrend='UNKNOWN',phase='UNKNOWN',alignment='UNKNOWN')
    assert c['status']=='VALID' and c['global'] in ('UP','DOWN') and 0<=at-t<H
    for k,step in [('day',24*H),('h4',4*H),('h1',H)]:
        assert c['frames'][k]['closedAt']==(t-500)//step*step
    return dict(globalTrend=c['global'],phase=c['phase'],alignment='WITH' if (side=='LONG')==(c['global']=='UP') else 'AGAINST')
arms=('CONTROL','VOLUME','WICK_DOWN','BOTH_DOWN')
def run(c):
    j=idx(c['fill']);end=j+4320;assert j>=40 and end<=len(bars) and bars[j].o==c['entry']
    side=c['side'];s=1 if side=='LONG' else -1;f=Forecast(side,c['target'])
    lookup={b.ts:b for b in bars[j:end]}
    baseline=evaluate(side,c['entry'],c['stop'],c['target'],c['fill'],{},lookup)
    out={};attempts={}
    for i in range(j,min(j+MAX_WAIT-1,end-2)):
        b=bars[i];at=b.ts+60500
        # The candidate is never observed after the target is already reached.
        if touched(b,side,float('-inf') if s==1 else float('inf'),f.target)[0]=='TP':
            for k in arms:out.setdefault(k,dict(result='TARGET_BEFORE_ENTRY'))
            break
        if b.ts//M%5:continue
        ctx=context(at,side)
        if ctx['globalTrend']=='UNKNOWN':continue
        q=profile(a,i,s)
        if q is None:continue
        # One attempt per arm after a qualifying profile and feasible signal-close geometry.
        if trade_plan(f,b.c,q['structural']) is None:continue
        for k,ok in flags(q,ctx['globalTrend']).items():
            if not ok or k in out:continue
            attempts[k]=dict(signalAt=at,context=ctx,profile=q)
            gap=bars[i+1];fill=bars[i+2]
            if touched(gap,side,q['structural'],f.target)[0]:
                out[k]=dict(result='AMBIGUOUS_PRE_FILL');continue
            # A zero-volume fill minute cannot verify an executable opening price.
            # Do not retry or silently discard these cases.
            if fill.v<=0:
                out[k]=dict(result='UNVERIFIED_FILL');continue
            if (s==1 and fill.o<=q['structural']) or (s==-1 and fill.o>=q['structural']):
                out[k]=dict(result='INVALIDATED_AT_OPEN');continue
            plan=trade_plan(f,fill.o,q['structural'])
            if plan is None:
                out[k]=dict(result='INVALID_RR_AT_OPEN');continue
            r=evaluate(side,fill.o,plan['stop'],f.target,fill.ts,{},lookup)
            r.update(delayMinutes=i+2-j,signalAt=at,context=ctx)
            out[k]=r
        if len(out)==len(arms):break
    for k in arms:out.setdefault(k,dict(result='WAIT_EXPIRED'))
    return dict(at=c['at'],fill=c['fill'],side=side,route=c['route'],target=f.target,context=context(c['fill']+60500,side),baseline=baseline,arms=out,attempts=attempts)
cases=[]
for f in sorted((root/'results').glob('*/reaction-report-'+symbol+'.json')):
    for c in json.loads(f.read_text())['outcomes']:cases.append(run(c))
assert cases
pathlib.Path(f'selective-{period}-{symbol}.json').write_text(json.dumps(dict(period=period,symbol=symbol,cases=cases)))
print('SELECTIVE_R10D '+json.dumps(dict(period=period,symbol=symbol,n=len(cases),arms={k:dict(collections.Counter(c['arms'][k]['result'] for c in cases)) for k in arms})))
