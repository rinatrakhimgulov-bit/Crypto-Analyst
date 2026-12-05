"""Reproduce incremental matching from eight AVWAP and eight zone artifact ZIPs."""
import collections,datetime as dt,json,pathlib,statistics,sys,zipfile
def load(folder,prefix):
    files=list(pathlib.Path(folder).glob(prefix+'-2026-*.zip'));assert len(files)==8
    rows=[]
    for p in files:
        with zipfile.ZipFile(p) as z:rows+=json.loads(z.read(next(n for n in z.namelist() if n.startswith(prefix+'-cases-'))))
    key=lambda x:(x['symbol'],x['period'],x['at'],x['route'])
    out={key(x):x for x in rows};assert len(rows)==len(out)==625
    return out
a=load(sys.argv[1],'avwap');z=load(sys.argv[2],'zone');assert a.keys()==z.keys()
for k,x in a.items():
    y=z[k];assert all(x[f]==y[f] for f in ('entry','target','grossReturn','outcome','cycle'))
    x['zone']=y['zoneFeatures']['h4']['signal']['oppositeBetween']>0
def anchor(x,tf,kind):
    a=[a for a in x['avwap'][tf]['anchors'] if any(r==kind or kind=='STRUCTURAL_BREAK' and ('BOS' in r or 'CHOCH' in r or 'INITIAL_' in r) for r in a['reasons'])]
    assert len(a)==1;return a[0]['distancePct']<0
def key(x,mode):
    start=int(dt.datetime.fromisoformat(x['period']).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
    c=x['cycle'];k=(x['symbol'],x['period'],(x['at']-start)//604800000,x['route'],c['phase'],sum(x['target']/x['entry']-1>=b for b in [.005,.01,.02,.04]))
    if mode>=1:k+=(c['h1']['relation'],c['h4']['efficiency']>.7700868487636904)
    if mode>=2:k+=(x['zone'],)
    return k
def match(rows,tf,kind,mode):
    g=collections.defaultdict(lambda:[[],[]])
    for x in rows:g[key(x,mode)][anchor(x,tf,kind)].append(x['grossReturn']-.0015)
    a=[(min(map(len,v)),statistics.mean(v[1])-statistics.mean(v[0])) for v in g.values() if all(v)]
    n=sum(w for w,d in a)
    return {'nPerArmEquivalent':n,'belowMinusAbovePp':100*sum(w*d for w,d in a)/n if n else None,'strata':len(a)}
def stat(a):return {'n':len(a),'tp':sum(x['outcome']=='TP' for x in a),'netPct':100*statistics.mean(x['grossReturn']-.0015 for x in a) if a else None}
groups={'discovery':[x for x in a.values() if x['period'] in ('2026-04-06','2026-07-06')],'additional':[x for x in a.values() if x['period'] in ('2026-03-02','2026-05-11')]}
report={}
for p,a in groups.items():
    report[p]={}
    for tf in ('day','h4','h1'):
        report[p][tf]={}
        for kind in ('MAJOR_SWING_HIGH','MAJOR_SWING_LOW','STRUCTURAL_BREAK','VOLUME_SPIKE'):
            report[p][tf][kind]={'above':stat([x for x in a if not anchor(x,tf,kind)]),'below':stat([x for x in a if anchor(x,tf,kind)]),'matched':{str(m):match(a,tf,kind,m) for m in range(3)},'phaseOnly':{'above':stat([x for x in a if x['cycle']['variants']['phaseOnly'] and not anchor(x,tf,kind)]),'below':stat([x for x in a if x['cycle']['variants']['phaseOnly'] and anchor(x,tf,kind)]),'matched':match([x for x in a if x['cycle']['variants']['phaseOnly']],tf,kind,2)}}
pathlib.Path('avwap-matched.json').write_text(json.dumps(report,indent=2,allow_nan=False))
