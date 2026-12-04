"""R2 matched replay of exact archived R1 32-case pilot, no new historical selection."""
import csv,json,hashlib,pathlib,sys
from collections import Counter
from patterns import Bar,aggregate
from core import CandleCore,N
from target_core import Target
from scale_core import ScaleCore,ARMS
from execution import next_second,geometry,evaluate,touched
root=pathlib.Path(sys.argv[1]);archive=pathlib.Path(sys.argv[2]);symbol=sys.argv[3];week=sys.argv[4]
scope='OKX:'+symbol
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((root/'lower'/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
def read(p):
    with p.open() as f:return [Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
native=read(p);lookup={b.ts:b for b in native}
old=json.loads((archive/f'{symbol}-{week}-trade.json').read_text())
def eq(a,b):return a.ts==b.ts and all(abs(x-y)<=1e-8*max(1,abs(x),abs(y)) for x,y in zip((a.o,a.h,a.l,a.c,a.v,a.q),(b.o,b.h,b.l,b.c,b.v,b.q)))
cases=[]
for c in old['cases']:
    # The archived TP was computed using original reference open; cannot deliver it earlier.
    # No old entry or SL is passed to the target-only observer.
    first=c['referenceAt'];fill=first//60000*60000;available=first+1500
    p=archive/c['archive']['file'];assert hashlib.sha256(p.read_bytes()).hexdigest()==c['archive']['sha256']
    sec=read(p);sm={b.ts:b for b in sec}
    assert all(eq(x,lookup[x.ts]) for x in aggregate(sec,60000))
    target=Target(c['side'],c['target'])
    observers={m:ScaleCore(target,scope=scope,available_at=available,mode=m) for m in ARMS}
    core=CandleCore(scope);hist=[b for b in native if b.ts<sec[0].ts][-N:]
    if len(hist)==N:core.seed_minutes(hist)
    pending={};done={};last={};counts={m:Counter() for m in observers};attempts={m:Counter() for m in observers}
    for b in sec:
        if b.ts==fill:
            hist=[x for x in native if x.ts<fill][-N:];assert len(hist)==N
            core.hist[60].clear();core.hist[60].extend(hist)
        # Actual second-open proxy; previous intervening second finality is later
        # than this open. Censor boundary ambiguity rather than infer a successful cancellation.
        for m,q in list(pending.items()):
            if b.ts!=q['fill']:continue
            del pending[m]
            gap=sm.get(b.ts-1000)
            if gap and touched(gap,q['side'],q['stop'],q['target'])[0]:
                done[m]=dict(result='AMBIGUOUS_PRE_FILL');continue
            rr=geometry(q['side'],b.o,q['stop'],q['target'])
            if b.v<=0 or rr is None or rr<2:
                attempts[m]['OPEN_REJECTED']+=1;continue
            result=evaluate(q['side'],b.o,q['stop'],q['target'],b.ts,sm,lookup)
            result.update(signalAt=q['signalAt'],delaySeconds=(b.ts-first)/1000,pivotId=q['pivotId'],side=q['side'])
            done[m]=result
        if len(done)==len(observers):break
        x=core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
        if b.ts<first:continue
        for m,o in observers.items():
            if m in done:continue
            r=o.observe(b,x);last[m]=r;counts[m][r['phase']]+=1
            q=r['proposal']
            if r['terminal'] and m not in pending:done[m]=dict(result='TARGET_BEFORE_ENTRY')
            elif q and m not in pending:
                assert q['side']==c['side'] and q['target']==c['target'] and q['rr']>=2
                pending[m]={**q,'fill':next_second(q['signalAt'])}
    for m in observers:
        if m not in done:done[m]=dict(result='CENSORED_TIMING')
        done[m]['states']=dict(counts[m]);done[m]['attempts']=dict(attempts[m])
        # Only evaluation/reporting sees original SL; it cannot affect R2.
        if done[m]['result'] in ('TP','SL','UNRESOLVED_DATA'):
            q=done[m]
            q['enteredAfterOriginalStopTouch']=any(b.v>0 and (b.l<=c['stop'] if target.sign==1 else b.h>=c['stop']) for b in sec if first<=b.ts<q['fill'])
    rec=dict(symbol=symbol,week=week,at=c['at'],side=c['side'],target=c['target'],oldStop=c['stop'],original=c['original'],nativeBaseline=c['nativeBaseline'],r1=c['b8'],r2=done)
    cases.append(rec)
    print('B8_SCALE_CASE '+json.dumps({k:v for k,v in rec.items() if k!='original'}),flush=True)
pathlib.Path(f'{symbol}-{week}-scale.json').write_text(json.dumps(dict(cases=cases),indent=2))
