"""Report actual core regime coverage, not candle returns."""
import json,pathlib,sys,collections,hashlib
symbol,start=sys.argv[1:3]
p=pathlib.Path('mtf_data')
m=json.loads((p/(symbol+'-manifest.json')).read_text())
for r in m['files']:
    code={'1Dutc':'D','4H':'240','1H':'60'}[r['bar']]
    assert hashlib.sha256((p/(symbol+'_'+code+'.csv')).read_bytes()).hexdigest()==r['sha256']
u=json.loads(pathlib.Path(f'frozen/unified-OKX-{symbol}.json').read_text())
assert u['summary']['hours']==672 and u['summary']['blocked']==0
rows=[x['context'] for x in u['unified']]
assert len(rows)==len({r['at'] for r in rows})==672
for r in rows:
    assert r['status']=='VALID' and r['global'] in ('UP','DOWN')
    for k,step in [('day',86400000),('h4',14400000),('h1',3600000)]:
        f=r['frames'][k]
        assert f['closedAt']==(r['at']-500)//step*step
        assert f.get('transitionAt') is None or f['transitionAt']<=r['at']
z=dict(symbol=symbol,start=start,hours=len(rows),globalTrend=dict(collections.Counter(r['global'] for r in rows)),phase=dict(collections.Counter(r['phase'] for r in rows)),cross=dict(collections.Counter(r['global']+'/'+r['phase'] for r in rows)),manifest=m,decisionAuthority='NONE')
pathlib.Path('survey.json').write_text(json.dumps(z,indent=2))
print('REGIME_SURVEY '+json.dumps({k:v for k,v in z.items() if k!='manifest'}))
