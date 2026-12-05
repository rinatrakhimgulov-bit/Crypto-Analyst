"""Preregistered variants; no fitting or thresholds changed after replay."""
import collections,datetime as dt,heapq,json,pathlib,random,statistics,sys
PERIODS=('2026-02-02','2026-09-07')
SYMBOLS=('BTCUSDT','ETHUSDT')
VARIANTS={'baseline':(), 'phase':('phase',),'phase_eff':('phase','efficiency'),'phase_zone':('phase','zone'),'phase_avwap_high':('phase','vwapHigh'),'phase_avwap_low':('phase','vwapLow'),'phase_eff_zone_avwap':('phase','efficiency','zone','vwapHigh')}
def select(rows,name):return [x for x in rows if all(x['contextFeatures'][f] is True for f in VARIANTS[name])]
def run(rows,fee=.0015,one=False):
 cash=1000.;heap=[];peak=1000.;dd=0.;n=0;tp=0;skips=0;active=collections.Counter();peakn=0
 def settle(t):
  nonlocal cash,peak,dd
  while heap and heap[0][0]<=t:
   _,_,pnl,s=heapq.heappop(heap);cash+=50+pnl;active[s]-=1
   equity=cash+50*len(heap);peak=max(peak,equity);dd=max(dd,peak-equity)
 for x in sorted(rows,key=lambda x:(x['at'],x['entryAt'],x['symbol'],x['route'])):
  settle(x['at'])
  if cash<50 or len(heap)>=20 or one and active[x['symbol']]:skips+=1;continue
  cash-=50;n+=1;tp+=x['outcome']=='TP';active[x['symbol']]+=1;heapq.heappush(heap,(x['exitAt'],n,50*(x['grossReturn']-fee),x['symbol']));peakn=max(peakn,len(heap))
 settle(float('inf'))
 return dict(n=n,tp=tp,skipped=skips,pnl=cash-1000,closedDD=dd,peakPositions=peakn)
def stat(rows):
 return {name:{'eligible':len(a),'hits':sum(x['outcome']=='TP' for x in a),'meanNet':statistics.mean(x['grossReturn']-.0015 for x in a) if a else None,'portfolio':run(a),'fee003':run(a,.003),'onePerSymbol':run(a,one=True)} for name in VARIANTS for a in [select(rows,name)]}
def key(x):
 start=int(dt.datetime.fromisoformat(x['period']).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
 # Actual target distance is retrospective; controls are descriptive, not live entry rules.
 return (x['symbol'],x['period'],(x['at']-start)//604800000,x['route'],sum(x['target']/x['entry']-1>=b for b in [.005,.01,.02,.04]))
def matched(rows,name):
 a=select(rows,name);p=select(rows,'baseline' if name=='phase' else 'phase')
 pool=collections.defaultdict(list);counts=collections.Counter(key(x) for x in a)
 for x in p:pool[key(x)].append(x)
 assert all(len(pool[k])>=n for k,n in counts.items())
 if not a:return {'status':'EMPTY','n':0}
 movable=sum(n for k,n in counts.items() if len(pool[k])>n)
 rng=random.Random(20261205);values=[];profits=[]
 for _ in range(2000):
  draw=[x for k,n in sorted(counts.items()) for x in rng.sample(pool[k],n)]
  values.append(statistics.mean(x['grossReturn']-.0015 for x in draw));profits.append(run(draw)['pnl'])
 def summary(v):
  s=sorted(v);return {'mean':statistics.mean(v),'q025':s[49],'q975':s[1949]}
 return {'status':'DESCRIPTIVE' if movable else 'NO_RANDOMIZABLE','n':len(a),'randomizable':movable,'observedMeanNet':statistics.mean(x['grossReturn']-.0015 for x in a),'observedPnl':run(a)['pnl'],'nullMeanNet':summary(values),'nullPnl':summary(profits)}
root=pathlib.Path(sys.argv[1]);files=list(root.rglob('context-cases-*.json'));assert len(files)==4
assert {tuple(f.stem.removeprefix('context-cases-').rsplit('-',1)[::-1]) for f in files}=={(s,p) for s in SYMBOLS for p in PERIODS}
rows=[x for f in sorted(files) for x in json.loads(f.read_text())]
assert len({(x['symbol'],x['period'],x['at'],x['route']) for x in rows})==len(rows)
assert all(x['strict'] is False and x['outcome'] in ('TP','TIME') and x['at']<=x['entryAt']<x['exitAt'] and x['decision_authority']=='NONE' for x in rows)
report={'n':len(rows),'combined':stat(rows),'byPeriod':{p:stat([x for x in rows if x['period']==p]) for p in PERIODS},'bySymbolPeriod':{s+' '+p:stat([x for x in rows if x['period']==p and x['symbol']==s]) for s in SYMBOLS for p in PERIODS},'missing':{f:sum(x['contextFeatures'][f] is None for x in rows) for f in ('phase','efficiency','zone','vwapHigh','vwapLow')},'matched':{v:matched(rows,v) for v in VARIANTS if v!='baseline'},'caveat':'New calendar windows for the fixed comparisons, not guaranteed unexamined by earlier unrelated research. Long-only SWAP hypotheses executed on native SPOT, closed equity DD not MTM. Fixed 72h timeout, estimated costs, no SL; overlapping outcomes, descriptive matched count null, no significance. No tuning or production integration.'}
pathlib.Path('context-summary.json').write_text(json.dumps(report,indent=2,allow_nan=False));print('CONTEXT_SUMMARY '+json.dumps(report,allow_nan=False))
