import sys,json,hashlib,pathlib,shutil
u,l=map(pathlib.Path,sys.argv[1:3]);s=sys.argv[3]
for p,codes in [(u,{'1Dutc':'D','4H':'240','1H':'60'}),(l,{'15m':'15','5m':'5','1m':'1'})]:
    m=json.loads((p/(s+'-manifest.json')).read_text())
    for r in m['files']:
        f=p/(s+'_'+codes[r['bar']]+'.csv')
        assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
shutil.copy(u/(s+'-manifest.json'),u/'upper-manifest.json')
