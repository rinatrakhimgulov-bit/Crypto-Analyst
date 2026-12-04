"""Diagnostic catalog on already archived minute candles; not a B7 input or a trading test."""
import csv,hashlib,json,pathlib,sys
import numpy as np
from patterns import Bar,catalog,CATALOG,LOOKBACK
root=pathlib.Path(sys.argv[1]);symbol=sys.argv[2]
manifest=json.loads((root/'lower'/f'{symbol}-manifest.json').read_text())
out=dict(symbol=symbol,library='TA-Lib 0.6.8',catalog=list(CATALOG),decisionAuthority='NONE',frames={})
for k in (1,5,15):
    p=root/'lower'/f'{symbol}_{k}.csv'
    assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']==f'{k}m')
    with p.open() as f:
        a=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:] if int(r[0])<manifest['end_exclusive']]
    vals=catalog(a,k*60000)
    m=np.array([b.ts>=manifest['start'] for b in a])
    cut=int(len(a)*.7);past=catalog(a[:cut],k*60000)
    for name in CATALOG:np.testing.assert_array_equal(vals[name][:cut],past[name])
    counts={n:int(np.count_nonzero(v[m])) for n,v in vals.items()}
    out['frames'][f'{k}m']=dict(observations=int(m.sum()),patternsObserved=sum(v>0 for v in counts.values()),flags=sum(counts.values()),counts=counts,causalChecks=cut*len(CATALOG))
pathlib.Path(f'pattern-{symbol}.json').write_text(json.dumps(out,indent=2))
print('B8_CATALOG '+json.dumps(dict(symbol=symbol,patterns=len(CATALOG),frames={k:{x:y for x,y in v.items() if x!='counts'} for k,v in out['frames'].items()})))
