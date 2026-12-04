"""Same archived 32 cases, plus native-minute full cohort. No lower-TF analytics."""
import csv,json,hashlib,pathlib,sys
from collections import Counter
from patterns import Bar,combine,aggregate
from minute_analyst import Forecast,MinuteAnalyst,trade_plan,N
from execution import evaluate,touched,next_second
root=pathlib.Path(sys.argv[1]);archive=pathlib.Path(sys.argv[2]);symbol=sys.argv[3];week=sys.argv[4];scope='OKX:'+symbol
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((root/'lower'/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
def read(p):
    with p.open() as f:return [Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
native=read(p);lookup={b.ts:b for b in native}
old=json.loads((archive/f'{symbol}-{week}-trade.json').read_text())
report=json.loads((root/'results'/week/f'reaction-report-{symbol}.json').read_text())
bridge=json.loads((root/'results'/week/f'bridge-{symbol}.json').read_text())
assert len(report['outcomes'])==len(bridge['cases'])
pilot={(c['at'],c['side']):c for c in old['cases']}
def eq(a,b):return a.ts==b.ts and all(abs(x-y)<=1e-8*max(1,abs(x),abs(y)) for x,y in zip((a.o,a.h,a.l,a.c,a.v,a.q),(b.o,b.h,b.l,b.c,b.v,b.q)))
def calc(c,mode,seconds=None):
    f=Forecast(c['side'],c['target']);fill=c['fill']
    hist=[b for b in native if b.ts<fill][-N:];assert len(hist)==N
    # Without seconds the reference-derived target is first available at the first minute close.
    # Pilot prefix can receive it after first actual traded second, but only 1m candles are read.
    prefix=mode=='PREFIX15'
    if prefix:
        first=next(b for b in seconds if b.ts>=fill and b.v>0);available=first.ts+1500
    else:available=fill+60500
    core=MinuteAnalyst(f,scope=scope,available_at=available,history=hist)
    horizon=fill+(72*3600000 if mode=='CLOSED72' else 15*60000)
    sm={b.ts:b for b in seconds} if seconds else {}
    if prefix:
        def events():
            a=[]
            for b in seconds:
                if b.ts<fill or b.ts>=horizon:continue
                a.append(b)
                k=len(a)
                if k%5==0 and b.ts+1500>=available:
                    yield combine(a),k,b.ts+1500
                if k==60:a=[]
        stream=events()
    else:stream=((lookup[t],60,t+60500) for t in range(fill,horizon,60000) if t in lookup)
    pending=None;counts=Counter();rejected=0;first_proposal=None;last=None
    for b,k,at in stream:
        # For prefix the future fill can be inside the currently forming minute; evaluate
        # only from already scheduled signal with immutable structural boundary. For closed
        # use next full minute strictly after observed availability. No hindsight fill.
        if pending and b.ts+k*1000>=pending['fill']:
            q=pending;pending=None;t=q['fill']
            fillbar=sm.get(t) if prefix else lookup.get(t)
            # If no native seconds, intervening full minute after signal may contain
            # target/structural touch. Treat as ambiguous, do not claim a saved trade.
            if prefix:
                gap=[sm[z] for z in range(q['observedThrough'],t,1000) if z in sm]
            else:gap=[lookup[z] for z in range(q['observedThrough'],t,60000) if z in lookup]
            if any(touched(z,q['side'],q['structural'],q['target'])[0] for z in gap):
                return dict(result='AMBIGUOUS_PRE_FILL',states=dict(counts),firstProposal=first_proposal)
            plan=trade_plan(f,fillbar.o,q['structural']) if fillbar and fillbar.v>0 else None
            if plan:
                res=evaluate(plan['side'],plan['entry'],plan['stop'],plan['target'],t,sm,lookup)
                res.update(signalAt=q['signalAt'],delaySeconds=(t-fill)/1000,structural=q['structural'],states=dict(counts),firstProposal=first_proposal)
                return res
            rejected+=1
        last=core.observe(b,elapsed=k,at=at,scope=scope);counts[last['phase']]+=1
        if last['terminal']:return dict(result='TARGET_BEFORE_ENTRY',states=dict(counts),firstProposal=first_proposal)
        q=last['proposal']
        if q and pending is None:
            assert q['side']==c['side'] and q['target']==c['target'] and abs(q['rr']-2)<1e-7
            t=next_second(at) if prefix else (at//60000+1)*60000
            if t<horizon:
                pending={**q,'fill':t,'observedThrough':b.ts+k*1000}
                if first_proposal is None:first_proposal=dict(at=at,entry=q['entry'],structural=q['structural'])
    return dict(result='CENSORED_TIMING',states=dict(counts),firstProposal=first_proposal,rejected=rejected)
cases=[]
for c,oldmode in zip(report['outcomes'],bridge['cases']):
    assert all(c[k]==oldmode['original'][k] for k in ('at','side','route','fill','entry','stop','target'))
    key=(c['at'],c['side']);p=pilot.get(key)
    arms={'CLOSED72':calc(c,'CLOSED72')}
    if p:
        z=archive/p['archive']['file'];assert hashlib.sha256(z.read_bytes()).hexdigest()==p['archive']['sha256']
        sec=read(z);assert all(eq(x,lookup[x.ts]) for x in aggregate(sec,60000))
        arms['CLOSED15']=calc(c,'CLOSED15',sec)
        arms['PREFIX15']=calc(c,'PREFIX15',sec)
    cases.append(dict(symbol=symbol,week=week,at=c['at'],side=c['side'],target=c['target'],pilot=bool(p),baseline=oldmode['baseline'],arms=arms))
    print('B8_MINUTE_CASE '+json.dumps(dict(at=c['at'],side=c['side'],pilot=bool(p),arms={k:v['result'] for k,v in arms.items()})),flush=True)
pathlib.Path(f'{symbol}-{week}-minute.json').write_text(json.dumps(dict(cases=cases),indent=2))
