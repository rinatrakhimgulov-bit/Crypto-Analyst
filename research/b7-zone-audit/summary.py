"""Descriptive audit. No fitted gate or optimization. Candidate-time and fill geometry separate."""
import collections,datetime as dt,json,pathlib,statistics,sys
root=pathlib.Path(sys.argv[1]);files=list(root.rglob('zone-cases-*.json'))
periods=['2026-04-06','2026-07-06','2026-03-02','2026-05-11'];symbols=['BTCUSDT','ETHUSDT']
assert len(files)==8
assert {tuple(f.stem.removeprefix('zone-cases-').rsplit('-',1)[::-1]) for f in files}=={(s,p) for s in symbols for p in periods}
q=[x for f in files for x in json.loads(f.read_text())]
assert len(q)==625 and len({(x['symbol'],x['period'],x['at'],x['route']) for x in q})==625
def stat(a):return dict(n=len(a),hit=sum(x['outcome']=='TP' for x in a)/len(a) if a else None,meanNet=statistics.mean(x['grossReturn']-.0015 for x in a) if a else None)
def key(x):
    start=int(dt.datetime.fromisoformat(x['period']).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
    return (x['symbol'],x['period'],(x['at']-start)//604800000,x['route'],x['cycle']['phase'],sum(x['target']/x['entry']-1>=b for b in [.005,.01,.02,.04]))
def contrast(a,tf,mode):
    f=lambda x:x['zoneFeatures'][tf][mode]
    valid=[x for x in a if f(x) is not None]
    yes=[x for x in valid if f(x)['oppositeBetween']>0];no=[x for x in valid if f(x)['oppositeBetween']==0]
    groups=collections.defaultdict(lambda:[[],[]])
    for x in valid:groups[key(x)][int(f(x)['oppositeBetween']>0)].append(x['grossReturn']-.0015)
    matched=[(min(map(len,g)),statistics.mean(g[0])-statistics.mean(g[1])) for g in groups.values() if all(g)]
    n=sum(w for w,_ in matched)
    return dict(obstacle=stat(yes),clear=stat(no),missing=len(a)-len(valid),clearMinusObstacleMatched=sum(w*d for w,d in matched)/n if n else None,commonStratumEquivalentPerArm=n,inside=sum(f(x)['oppositeInside'] for x in valid),noZones=sum(f(x)['count']==0 for x in valid))
groups={'discovery':[x for x in q if x['period'] in periods[:2]],'additional':[x for x in q if x['period'] in periods[2:]],**{p:[x for x in q if x['period']==p] for p in periods}}
report={'n':len(q),'caveat':'SWAP zone geometry vs native SPOT result, original roles not verified active, no new causal strategy. Fill geometry uses next open, only descriptive at entry; signal geometry uses current closed SWAP 5m and provisional 2R target. Matching by actual target geometry is retrospective. Small, overlapping samples; no significance claim. All periods previously studied.','groups':{p:{mode:{tf:contrast(a,tf,mode) for tf in ['day','h4','h1','m15','m5']} for mode in ['signal','fill']} for p,a in groups.items()}}
pathlib.Path('zone-summary.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print('ZONE_SUMMARY '+json.dumps(report,allow_nan=False))
