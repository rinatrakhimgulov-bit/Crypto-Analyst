"""Fixed phase-age and displacement comparisons, plus native SPOT minute risk."""
import collections,json,math,pathlib,random,statistics,sys,zipfile
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'b7-context-risk'))
import mtm
PERIODS=('2025-10-06','2026-01-05','2026-06-01','2026-11-02');SYMBOLS=('BTCUSDT','ETHUSDT')
VARIANTS={'baseline':(), 'phase':('phase',),'known_phase':('known',),'late':('known','late'),'below':('known','below'),'late_below':('known','late','below')}
def select(rows,v):return [x for x in rows if all(x['contextFeatures'][f] is True for f in VARIANTS[v])]
def stat(rows,bars):
 out={}
 for v in VARIANTS:
  a=select(rows,v)
  episodes=collections.defaultdict(list)
  for x in a:episodes[(x['symbol'],x['period'],x['trajectory']['episodeId'])].append(x['grossReturn']-.0015)
  out[v]={'eligible':len(a),'hits':sum(x['outcome']=='TP' for x in a),'episodes':len(episodes),'meanNet':statistics.mean(x['grossReturn']-.0015 for x in a) if a else None,'equalEpisodeMean':statistics.mean(statistics.mean(z) for z in episodes.values()) if episodes else None,'portfolio':mtm.evaluate(a,bars),'fee003':mtm.evaluate(a,bars,.003),'onePerSymbol':mtm.evaluate(a,bars,one=True)}
 return out
def key(x,within):
 return (x['symbol'],x['period'],x['trajectory']['episodeId'] if within else (x['at']-x['trajectory']['phaseStartAt'])//604800000,x['route'],sum(x['target']/x['entry']-1>=b for b in [.005,.01,.02,.04]))
def compare(rows,v):
 # Compare fixed gate against known phase. Match within same observed episode, not across phases.
 chosen=select(rows,v);pool=collections.defaultdict(list);counts=collections.Counter(key(x,True) for x in chosen)
 for x in select(rows,'known_phase'):pool[key(x,True)].append(x)
 assert all(len(pool[k])>=n for k,n in counts.items())
 if not chosen:return {'status':'EMPTY','n':0}
 rng=random.Random(20261205);values=[];profits=[]
 for _ in range(2000):
  a=[x for k,n in sorted(counts.items()) for x in rng.sample(pool[k],n)]
  values.append(statistics.mean(x['grossReturn']-.0015 for x in a));profits.append(mtm.admit(a,.0015)[1]-1000)
 def dist(a):
  s=sorted(a);return {'mean':statistics.mean(a),'q025':s[49],'q975':s[1949]}
 n=sum(n for k,n in counts.items() if len(pool[k])>n)
 return {'status':'DESCRIPTIVE' if n else 'NO_RANDOMIZABLE','eligible':len(chosen),'randomizable':n,'observedMeanNet':statistics.mean(x['grossReturn']-.0015 for x in chosen),'observedPnl':mtm.admit(chosen,.0015)[1]-1000,'controlMeanNet':dist(values),'controlPnl':dist(profits)}
root=pathlib.Path(sys.argv[1]);archives=pathlib.Path('phase-risk-archives');archives.mkdir(exist_ok=True)
dirs=sorted(p for p in root.iterdir() if p.is_dir());assert len(dirs)==len(PERIODS)*len(SYMBOLS)
assert {p.name for p in dirs}=={'phase-trajectory-'+p+'-'+s for p in PERIODS for s in SYMBOLS}
for d in dirs:
 with zipfile.ZipFile(archives/(d.name+'.zip'),'w',compression=zipfile.ZIP_DEFLATED) as z:
  for f in d.rglob('*'):
   if f.is_file():z.write(f,f.relative_to(d).as_posix())
rows,bars,sources=mtm.load(archives)
assert len({(x['period'],x['symbol'],x['at'],x['route']) for x in rows})==len(rows)
groups={'combined':(rows,bars),**{p:([x for x in rows if x['period']==p],{k:v for k,v in bars.items() if k[0]==p}) for p in PERIODS},**{s+' '+p:([x for x in rows if x['period']==p and x['symbol']==s],{k:v for k,v in bars.items() if k[0]==p}) for p in PERIODS for s in SYMBOLS}}
out={'n':len(rows),'groups':{p:stat(a,b) for p,(a,b) in groups.items()},'matched':{v:compare(rows,v) for v in ('late','below','late_below')},'sources':sources,'limitations':'Additional fixed calendar comparisons, not guaranteed never examined elsewhere. All candidate features causal closed hourly observations; left-censored phases excluded from age and origin variants. Matching uses actual TP band retrospectively. Repeated trades within episodes dependent; minute mark not intraminute worst-case. No automatic decision or engine change.'}
pathlib.Path('phase-trajectory-summary.json').write_text(json.dumps(out,indent=2,allow_nan=False))
print('PHASE_TRAJECTORY_SUMMARY '+json.dumps({'n':len(rows),'groups':out['groups'],'matched':out['matched']},allow_nan=False))
