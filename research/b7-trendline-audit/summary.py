import collections,datetime as dt,json,pathlib,statistics,sys
root=pathlib.Path(sys.argv[1]);files=list(root.rglob('trend-cases-*.json'));assert len(files)==8
q=[x for f in files for x in json.loads(f.read_text())];assert len(q)==625 and len({(x['symbol'],x['period'],x['at'],x['route']) for x in q})==625
quality=collections.Counter()
for f in root.rglob('trend-quality-*.json'):quality.update(json.loads(f.read_text()))
def stat(a):return {'n':len(a),'hit':sum(x['outcome']=='TP' for x in a)/len(a) if a else None,'net':statistics.mean(x['grossReturn']-.0015 for x in a) if a else None}
def key(x):
    start=int(dt.datetime.fromisoformat(x['period']).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
    return (x['symbol'],x['period'],(x['at']-start)//604800000,x['route'],x['cycle']['phase'],sum(x['target']/x['entry']-1>=b for b in [.005,.01,.02,.04]))
def contrast(rows,tf,fn):
    valid=[x for x in rows if x['trendlines'][tf]['status']=='VALID']
    yes=[x for x in valid if fn(x['trendlines'][tf]['lines'])];no=[x for x in valid if not fn(x['trendlines'][tf]['lines'])]
    g=collections.defaultdict(lambda:[[],[]])
    for x in valid:g[key(x)][fn(x['trendlines'][tf]['lines'])].append(x['grossReturn']-.0015)
    a=[(min(map(len,v)),statistics.mean(v[1])-statistics.mean(v[0])) for v in g.values() if all(v)];n=sum(w for w,d in a)
    return {'present':stat(yes),'absent':stat(no),'blocked':len(rows)-len(valid),'matchedPresentMinusAbsent':sum(w*d for w,d in a)/n if n else None,'equivalentPerArm':n}
tests={'support_below':lambda a:any(x['role']=='SUPPORT' and x['distancePct']<=0 for x in a),'resistance_above':lambda a:any(x['role']=='RESISTANCE' and x['distancePct']>=0 for x in a),'third_touch':lambda a:any(x['state']=='THIRD_TOUCH_CONFIRMED' for x in a),'reclaimed':lambda a:any(x['state']=='RECLAIMED' for x in a)}
groups={'discovery':[x for x in q if x['period'] in ('2026-04-06','2026-07-06')],'additional':[x for x in q if x['period'] in ('2026-03-02','2026-05-11')]}
report={'n':len(q),'quality':dict(quality),'groups':{p:{tf:{k:contrast(a,tf,f) for k,f in tests.items()} for tf in ['day','h4','h1']} for p,a in groups.items()},'caveat':'Selected current B2H trendline geometry at respective closed parent bar. Repeated observations, not unique lines. Not all detected or missed lines; no independent visual ground truth. Matching observational, small, same explored windows; no trading gate.'}
pathlib.Path('trend-summary.json').write_text(json.dumps(report,indent=2,allow_nan=False));print('TREND_SUMMARY '+json.dumps(report,allow_nan=False))
