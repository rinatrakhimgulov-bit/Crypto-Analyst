"""Replay exact successful seconds probe archives; parity with frozen TA-Lib probe, not predictive validation."""
import csv,json,hashlib,pathlib,sys
from collections import Counter
from core import CandleCore,FRAMES,N
from patterns import Bar,aggregate,catalog,read_prefix
root=pathlib.Path(sys.argv[1]);symbol=sys.argv[2];scope='OKX:'+symbol
ref=json.loads((root/f'{symbol}-summary.json').read_text())
out=dict(symbol=symbol,windows=[],decisionAuthority='NONE')
def read(a):
    p=root/a['file'];assert hashlib.sha256(p.read_bytes()).hexdigest()==a['sha256']
    with p.open() as f:return [Bar(int(r[0]),*map(float,r[1:])) for r in list(csv.reader(f))[1:]]
for w in ref['windows']:
    sec=read(w['archives'][0]);native=read(w['archives'][1])
    end=w['end'];start=end-30*60000
    core=CandleCore(scope)
    # Warm seconds are processed too. Native minute history preceding the earliest second is only 60m,
    # so no seed is used: sequential warmup must be honest. For exact parent-pattern parity, use the
    # native 100m closed seed at observation start and separately retain only seconds-frame histories.
    for b in sec:
        if b.ts>=start:break
        core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
    # Restore native closed history at start using an explicit checkpoint, after verifying overlap.
    derived=aggregate(sec,60000);lookup={b.ts:b for b in native}
    def eq(a,b):return a.ts==b.ts and all(abs(x-y)<=1e-8*max(1,abs(x),abs(y)) for x,y in zip((a.o,a.h,a.l,a.c,a.v,a.q),(b.o,b.h,b.l,b.c,b.v,b.q)))
    assert all(eq(b,lookup[b.ts]) for b in derived)
    history=[b for b in native if b.ts<start];assert len(history)==100
    assert all(eq(b,lookup[b.ts]) for b in core.hist[60])
    core.hist[60].clear();core.hist[60].extend(history[-N:])
    # Independent reference per second frame, computed once on archive.
    expected={}
    for s in FRAMES:
        a=sec if s==1 else aggregate(sec,s*1000);v=catalog(a,s*1000)
        expected[s]={b.ts+s*1000:{k:int(x[i]) for k,x in v.items() if x[i]} for i,b in enumerate(a) if b.ts>=start}
    states=Counter();events=Counter();counts=Counter();prefix_checks=0;valid=0;observations=0
    samples=[];early={str(k):Counter() for k in (5,15,30,45,55)}
    parent_flags={}
    for b in sec:
        if b.ts<start:continue
        x=core.observe(b,scope=scope,at=b.ts+1500,available_at=b.ts+1500)
        observations+=1;valid+=x['status']=='VALID';m=x['minute'];states[m['state']]+=1
        assert x['decision']=='WAIT' and x['decisionAuthority']=='NONE'
        for s in x['updatedFrames']:
            f=x['frames'][s];assert f['patterns']==expected[s][f['closedAt']],('FRAME_PARITY',s,b.ts)
            counts[s]+=1
        assert all(f and f['availableAt']<=x['at'] for f in x['frames'].values())
        for e in m['events']:events[e['kind']]+=1
        k=m['elapsed'];t=m['start']
        if k in (5,15,30,45,55,60):
            h=[r for r in native if r.ts<t][-100:]
            a=[r for r in sec if t<=r.ts<t+60000]
            original=read_prefix(h,a,t,k,t+k*1000+500)
            assert m['patterns']==original['patterns'],('PREFIX_PARITY',t,k)
            for key,v in original['anatomy'].items():
                assert m['anatomy'][key]==v or (isinstance(v,float) and abs(m['anatomy'][key]-v)<1e-8),('ANATOMY_PARITY',key)
            prefix_checks+=1
            if k!=60:parent_flags[k]=m['patterns']
            else:
                final=m['patterns']
                for elapsed,f in parent_flags.items():
                    r=early[str(elapsed)];r['minutes']+=1;r['earlyFlags']+=len(f);r['finalFlags']+=len(final)
                    r['confirmedSameCode']+=sum(final.get(n)==v for n,v in f.items())
                    r['disappeared']+=sum(n not in final for n in f);r['changedCode']+=sum(n in final and final[n]!=v for n,v in f.items())
                    r['missedFinal']+=sum(n not in f for n in final)
                parent_flags={}
        if observations%300==0:samples.append(x)
    assert observations==1800 and valid==observations
    assert dict(early)==w['early'],'EARLY_REFERENCE_PARITY'
    out['windows'].append(dict(start=w['start'],observations=observations,valid=valid,frameParity=dict(counts),prefixParity=prefix_checks,
                               events=dict(events),states=dict(states),early={k:dict(v) for k,v in early.items()},samples=samples))
pathlib.Path(f'b8-core-{symbol}.json').write_text(json.dumps(out,indent=2))
print('B8_CORE '+json.dumps(dict(symbol=symbol,windows=[{k:v for k,v in x.items() if k!='samples'} for x in out['windows']])))
