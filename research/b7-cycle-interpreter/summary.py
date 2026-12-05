import json,pathlib,sys,statistics,heapq,csv
root=pathlib.Path(sys.argv[1]);files=list(root.rglob('cycle-cases-*.json'))
periods=['2026-04-06','2026-07-06','2026-03-02','2026-05-11'];symbols=['BTCUSDT','ETHUSDT']
expected={(s,p) for s in symbols for p in periods}
assert {tuple(f.stem.removeprefix('cycle-cases-').rsplit('-',1)[::-1]) for f in files}==expected
rows=[x for f in files for x in json.loads(f.read_text())]
assert len({(x['symbol'],x['period'],x['at'],x['route']) for x in rows})==len(rows)
def run(q,fee=.0015):
 cash=1000.;heap=[];peak=1000.;dd=0.;n=0;tp=0;skip=0;peakn=0
 def settle(t):
  nonlocal cash,peak,dd
  while heap and heap[0][0]<=t:
   _,_,pnl=heapq.heappop(heap);cash+=50+pnl;equity=cash+50*len(heap);peak=max(peak,equity);dd=max(dd,peak-equity)
 for x in sorted(q,key=lambda r:(r['at'],r['entryAt'],r['symbol'],r['route'])):
  settle(x['at'])
  if cash<50 or len(heap)>=20:skip+=1;continue
  cash-=50;n+=1;tp+=x['outcome']=='TP';heapq.heappush(heap,(x['exitAt'],n,50*(x['grossReturn']-fee)));peakn=max(peakn,len(heap))
 settle(float('inf'))
 return dict(n=n,tp=tp,time=n-tp,skipped=skip,final=cash,pnl=cash-1000,closedDD=dd,peakPositions=peakn)
def stat(q):
 out={}
 for name in ['baseline','phaseOnly','phaseH1','phaseMemory','prior72Against']:
  a=q if name=='baseline' else [x for x in q if x['cycle']['variants'][name]]
  out[name]=dict(n=len(a),coverage=len(a)/len(q) if q else None,tp=sum(x['outcome']=='TP' for x in a),hit=sum(x['outcome']=='TP' for x in a)/len(a) if a else None,meanNet=statistics.mean(x['grossReturn']-.0015 for x in a) if a else None,portfolio=run(a),fee003=run(a,.003))
 return out
report=dict(discovery=stat([x for x in rows if x['period'] in periods[:2]]),validation=stat([x for x in rows if x['period'] in periods[2:]]),byPeriod={p:stat([x for x in rows if x['period']==p]) for p in periods},bySymbolPeriod={s+' '+p:stat([x for x in rows if x['symbol']==s and x['period']==p]) for s,p in sorted(expected)})
pathlib.Path('cycle-summary.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print('CYCLE_SUMMARY '+json.dumps(report,allow_nan=False))
