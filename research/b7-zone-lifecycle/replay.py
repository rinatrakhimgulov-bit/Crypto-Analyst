"""Consume exact frozen zone capture and original minute archives after zone run completes."""
import csv,json,pathlib,sys
from lifecycle import ZoneLife,describe,STEP
def read(p):return json.loads(p.read_text())
def main(zone_dir,reference,symbol,period):
    u=read(zone_dir/'mtf_data'/('zones-upper-'+symbol+'.json'))
    upper={x['at']:x for x in u};assert len(upper)==672
    l=[x for f in sorted(zone_dir.glob('results/*/zones-lower-'+symbol+'.json')) for x in read(f)]
    assert len(l)==8064 and all(b['at']-a['at']==STEP for a,b in zip(l,l[1:]))
    with (reference/'lower'/(symbol+'_1.csv')).open() as f:
        m={int(x['timestamp']):{k:float(x[k]) for k in ('open','high','low','close')} for x in csv.DictReader(f)}
    cases=read(zone_dir/('zone-cases-'+period+'-'+symbol+'.json'))
    byat={}
    for x in cases:byat.setdefault(x['at'],[]).append(x)
    models={tf:ZoneLife() for tf in ('day','h4','h1','m15','m5')}
    out=[]
    for x in l:
        at=x['at'];t=at-1000;bars=[m[t-STEP+i*60000] for i in range(5)]
        bar=dict(closedAt=t,open=bars[0]['open'],close=bars[-1]['close'],high=max(b['high'] for b in bars),low=min(b['low'] for b in bars))
        assert bar['close']==x['price']
        p=upper[x['parentSourceAt']]
        assert p['scope']==x['scope'] and p['at']<=at<p['at']+3600000
        frames={**p['frames'],**x['frames']}
        lifecycle={tf:model.observe(at,x['scope'],bar,frames[tf]['zones']) for tf,model in models.items()}
        for c in byat.get(at,[]):
            assert c['signalPrice']==x['price']
            # No next-open data in signal features; separate fill description for comparison only.
            result={tf:{'signal':describe(z,c['signalPrice'],c['signalTarget']) if c['signalTarget'] is not None else None,'fill':describe(z,c['entry'],c['target'])} for tf,z in lifecycle.items()}
            out.append({**c,'zoneLifecycle':result})
    assert len(out)==len(cases)
    return out
if __name__=='__main__':
    a,b,s,p=sys.argv[1:];rows=main(pathlib.Path(a),pathlib.Path(b),s,p)
    pathlib.Path('zone-lifecycle-'+p+'-'+s+'.json').write_text(json.dumps(rows,allow_nan=False))
    print('LIFECYCLE_SHARD',s,p,len(rows))
