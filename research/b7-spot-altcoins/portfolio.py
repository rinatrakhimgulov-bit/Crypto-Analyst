import json,pathlib,sys,csv,heapq,statistics
root=pathlib.Path(sys.argv[1]);paths=list(root.rglob('spot-cases-*.json'));assert len(paths)==12
expected={(s,p) for s in ["SOLUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","LINKUSDT","AVAXUSDT"] for p in ['2026-04-06','2026-07-06']}
assert {tuple(f.stem.removeprefix('spot-cases-').rsplit('-',1)[::-1]) for f in paths}==expected
rows=[x for p in paths for x in json.loads(p.read_text())];skips=sum(x['status']!='TRADE' for x in rows)
def run(rows,fee,one_per_symbol=False):
 cash=1000.;openq=[];trades=[];skipped=0;peak=1000.;dd=0.;peakn=0;mincash=cash;active={};profits=0;losses=0
 def settle(t):
  nonlocal cash,peak,dd,profits,losses
  while openq and openq[0][0]<=t:
   _,i,r=heapq.heappop(openq);cash+=50+r['pnl'];active[r['symbol']]-=1
   equity=cash+50*len(openq);peak=max(peak,equity);dd=max(dd,peak-equity)
   r['cashAfterExit']=cash;r['realizedEquity']=equity
   profits+=max(r['pnl'],0);losses+=min(r['pnl'],0)
 for r in sorted(rows,key=lambda x:(x['at'],x['entryAt'],x['symbol'],x['route'])):
  settle(r['at'])
  # Only cash available at actual signal time; reserve before next modeled fill.
  if cash<50 or len(openq)>=20 or (one_per_symbol and active.get(r['symbol'],0)>0):skipped+=1;continue
  cash-=50;active[r['symbol']]=active.get(r['symbol'],0)+1
  pnl=50*(r['grossReturn']-fee)
  r=dict(r,pnl=pnl,allocated=50,fee=fee)
  heapq.heappush(openq,(r['exitAt'],len(trades),r));trades.append(r)
  peakn=max(peakn,len(openq));mincash=min(mincash,cash)
 settle(float('inf'))
 assert abs(cash-1000-sum(r['pnl'] for r in trades))<1e-7
 tp=[r for r in trades if r['outcome']=='TP'];fail=[r for r in trades if r['outcome']=='TIME']
 return dict(n=len(trades),tp=len(tp),time=len(fail),skipped=skipped,final=cash,pnl=cash-1000,closedDD=dd,peakPositions=peakn,minCash=mincash,profit=profits,loss=losses,medianTPmin=statistics.median(r['minutes'] for r in tp) if tp else None,meanTP=statistics.mean(r['pnl'] for r in tp) if tp else None,meanTime=statistics.mean(r['pnl'] for r in fail) if fail else None,worstTime=min((r['pnl'] for r in fail),default=None)),trades
a=[r for r in rows if r['status']=='TRADE' and not r['strict']]
strict=[r for r in rows if r['status']=='TRADE' and r['strict']]
result=dict(longSignals=len(a)+skips,invalidTargets=skips,eligible=len(a),targetHits=sum(r['outcome']=='TP' for r in a),hits24=sum(r['outcome']=='TP' and r['minutes']<=1440 for r in a),hits48=sum(r['outcome']=='TP' and r['minutes']<=2880 for r in a),byPeriod={p:run([r for r in a if r['period']==p],.0015)[0] for p in sorted({r['period'] for r in a})},feeSensitivity={str(f):run(a,f)[0] for f in (.001,.0015,.002,.003)},strict=run(strict,.0015)[0],onePerSymbol=run(a,.0015,True)[0])
def stats(q):
 eligible=[x for x in q if x['status']=='TRADE' and not x['strict']]
 return dict(longSignals=len(eligible)+sum(x['status']!='TRADE' for x in q),eligible=len(eligible),targetHits=sum(x['outcome']=='TP' for x in eligible),hits24=sum(x['outcome']=='TP' and x['minutes']<=1440 for x in eligible),hits48=sum(x['outcome']=='TP' and x['minutes']<=2880 for x in eligible),unconstrainedMeanNet=statistics.mean(x['grossReturn']-.0015 for x in eligible) if eligible else None,portfolio=run(eligible,.0015)[0])
result['bySymbol']={s:stats([x for x in rows if x['symbol']==s]) for s in sorted({s for s,p in expected})}
result['bySymbolPeriod']={s+' '+p:stats([x for x in rows if x['symbol']==s and x['period']==p]) for s,p in sorted(expected)}
result['main'],trades=run(a,.0015)
with open('spot-trades.csv','w',newline='') as f:
 if trades:
  w=csv.DictWriter(f,fieldnames=trades[0].keys());w.writeheader();w.writerows(trades)
pathlib.Path('spot-summary.json').write_text(json.dumps(result,indent=2))
print('SPOT_SUMMARY '+json.dumps(result))
