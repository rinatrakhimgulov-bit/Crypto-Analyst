"""Replay registered hypotheses on exact R9b archive, one entry per arm per B7 hypothesis."""
import csv,json,hashlib,pathlib,sys,collections,bisect
import numpy as np
from patterns import Bar,validate
from minute_analyst import Forecast,trade_plan
from execution import evaluate,touched
from decision_hypotheses import Reader
root=pathlib.Path(sys.argv[1]);upper=pathlib.Path(sys.argv[2]);period,symbol=sys.argv[3:5]
M=60000;H=3600000
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((p.parent/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(x['sha256'] for x in manifest['files'] if x['bar']=='1m')
with p.open() as f:bars=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
validate(bars,M)
base=bars[0].ts;idx=lambda t:(t-base)//M
upper_data=json.loads(upper.read_text())
assert upper_data['summary']['symbol']==symbol and upper_data['summary']['hours']==672 and upper_data['summary']['blocked']==0
contexts={x['context']['at']:x['context'] for x in upper_data['unified']}
def context(t,side):
    k=t//H*H+1000
    if k>t:k-=H
    c=contexts.get(k)
    if c is None:return dict(globalTrend='UNKNOWN',phase='UNKNOWN',alignment='UNKNOWN')
    assert c['status']=='VALID' and c['global'] in ('UP','DOWN') and 0<=t-k<H
    assert c['frames']['day']['structure']==c['global']
    return dict(globalTrend=c['global'],phase=c['phase'],alignment='WITH' if (side=='LONG')==(c['global']=='UP') else 'AGAINST')
arrays={s:[(s*b.o,s*(b.h if s==1 else b.l),s*(b.l if s==1 else b.h),s*b.c,b.v) for b in bars] for s in (1,-1)}
ranges=np.array([b.h-b.l for b in bars])
scale=np.zeros(len(bars))
scale[20:]=np.maximum(np.median(np.lib.stride_tricks.sliding_window_view(ranges,20)[:-1],axis=1),np.array([b.c for b in bars[20:]])*.00005)
arms=('CONTROL','CORR_BREAK','CORR_CONFIRM','CONT')
def run(c):
    j=idx(c['fill']);end=j+4320;assert j>=40 and end<=len(bars) and bars[j].o==c['entry']
    s=1 if c['side']=='LONG' else -1;side=c['side'];a=arrays[s];f=Forecast(side,c['target'])
    lookup={b.ts:b for b in bars[j:end]}
    baseline=evaluate(side,c['entry'],c['stop'],c['target'],c['fill'],{},lookup)
    out={};counts=collections.Counter();reader=Reader();pending={}
    for i in range(j,end):
        b=bars[i];at=b.ts+60500
        # Process scheduled fills before using this minute's OHLC.
        for k,q in list(pending.items()):
            if q['i']!=i:continue
            del pending[k]
            gap=bars[i-1]
            if touched(gap,side,q['structural'],f.target)[0]:
                out[k]=dict(result='AMBIGUOUS_PRE_FILL');continue
            plan=trade_plan(f,b.o,q['structural']) if b.v>0 else None
            if plan is None:
                counts[k+'_INVALID_RR']+=1;continue
            r=evaluate(side,b.o,plan['stop'],f.target,b.ts,{},lookup)
            r.update(delayMinutes=i-j,signalAt=q['at'],structural=q['structural'],context=context(q['at'],side))
            out[k]=r
        if touched(b,side,float('-inf') if s==1 else float('inf'),f.target)[0]=='TP':
            for k in arms:
                if k not in out:out[k]=dict(result='TARGET_BEFORE_ENTRY')
            break
        if len(out)==len(arms):break
        for e in reader.step(i,a,float(scale[i])):
            counts[e.kind]+=1
            if e.kind not in arms or e.kind in out or e.kind in pending or i+2>=end:continue
            structural=s*(e.structural-.25*scale[i])
            if trade_plan(f,b.c,structural):
                pending[e.kind]=dict(i=i+2,structural=structural,at=at)
            else:counts[e.kind+'_INVALID_RR']+=1
    for k in arms:out.setdefault(k,dict(result='NO_ENTRY'))
    return dict(at=c['at'],fill=c['fill'],side=side,route=c['route'],target=f.target,context=context(c['fill']+60500,side),baseline=baseline,arms=out,events=dict(counts))
cases=[]
for f in sorted((root/'results').glob('*/reaction-report-'+symbol+'.json')):
    for c in json.loads(f.read_text())['outcomes']:cases.append(run(c))
assert cases
pathlib.Path(f'decision-{period}-{symbol}.json').write_text(json.dumps(dict(period=period,symbol=symbol,cases=cases),ensure_ascii=False))
print('DECISION_R10B '+json.dumps(dict(period=period,symbol=symbol,n=len(cases),arms={k:dict(collections.Counter(c['arms'][k]['result'] for c in cases)) for k in arms})))
