import csv,json,sys,datetime as dt,statistics as st,collections as C,math,pathlib
root=pathlib.Path(sys.argv[1]);art=pathlib.Path(sys.argv[2]);symbol=sys.argv[3]
M=60000; F=300000
report=json.loads((art/'frozen'/f'reaction-report-{symbol}.json').read_text())
bridge=json.loads((art/f'bridge-{symbol}.json').read_text())
trace={x['at']:x for x in map(json.loads,(art/'frozen'/f'reaction-{symbol}.jsonl').read_text().splitlines())}
bars={}
with (root/f'{symbol}_1.csv').open() as f:
 for r in csv.DictReader(f):
  t=int(r['ts']); assert t not in bars and t%M==0
  b=tuple(float(r[k]) for k in ('open','high','low','close'))
  assert all(math.isfinite(v) and v>0 for v in b) and b[2]<=min(b[0],b[3])<=max(b[0],b[3])<=b[1]
  bars[t]=b
assert len(trace)==10080 and len(bridge['cases'])==len(report['outcomes'])
def day(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).date().isoformat()
def window(t):return next(w for w in report['windows'] if w['start']<=t<w['end'])
def signed_path(fill,sign,stop=None,target=None):
 if fill not in bars:return None
 entry=bars[fill][0]; result={}; hi=0.;lo=0.;first_sl=None;first_tp=None
 risk=sign*(entry-stop) if stop is not None else None
 for i in range(4320):
  t=fill+i*M;b=bars.get(t)
  if b is None:break
  hi=max(hi,sign*((b[1] if sign==1 else b[2])-entry)/entry)
  lo=min(lo,sign*((b[2] if sign==1 else b[1])-entry)/entry)
  if risk is not None:
   if first_sl is None and (b[2]<=stop if sign==1 else b[1]>=stop):first_sl=i
   if first_tp is None and (b[1]>=target if sign==1 else b[2]<=target):first_tp=i
  if i+1 in (60,240,1440,4320):
   result[str(i+1)]={'return':sign*(b[3]-entry)/entry,'mfe':hi,'mae':lo,'firstSL':first_sl,'firstTP':first_tp,'targetReached':first_tp is not None}
 return result
# Benchmark: all available non-hypothesis 5m cutoffs on same UTC day and daily direction.
# Fixed-horizon close returns are diagnostic only, never hypothetical exit rules.
candidate_ats={c['original']['at'] for c in bridge['cases']}
controls=C.defaultdict(list)
for at,x in trace.items():
 if at in candidate_ats or x['global'] not in ('UP','DOWN'):continue
 sign=1 if x['global']=='UP' else -1
 fill=((at+F-1)//F)*F
 p=signed_path(fill,sign)
 if p is not None:
  controls[(day(at),sign)].append(p)
def mean(xs):return sum(xs)/len(xs) if xs else None
def median(xs):return st.median(xs) if xs else None
cases=[]
for c in bridge['cases']:
 o=c['original'];at=o['at'];sign=1 if o['side']=='LONG' else -1
 x=trace[at];assert x['global']==('UP' if sign==1 else 'DOWN')
 row={'at':at,'day':day(at),'window':day(window(at)['start']),'group':o['group'],'side':o['side'],'route':o['route'],'s5':x['s5'],'s15':x['s15'],'eff5':x.get('eff5'),'eff15':x.get('eff15'),'modes':{m:c[m]['result'] for m in ['baseline','frozen_5m','bridge_1m']}}
 if o.get('target') is None or o.get('entry') is None or sign*(o['entry']-o['stop'])<=0:
  row['invalidOriginal']=True;cases.append(row);continue
 fill=o['fill'];entry=bars[fill][0];assert abs(entry-o['entry'])<=1e-8*max(1,entry)
 row['riskPct']=sign*(entry-o['stop'])/entry
 row['path']=signed_path(fill,sign,o['stop'],o['target'])
 # Within each original hypothesis's day/side, compare forward movement to controls.
 pool=controls[(day(at),sign)]
 row['matched']={}
 for h,v in row['path'].items():
  a=[p[h]['return'] for p in pool if h in p]
  row['matched'][h]={'count':len(a),'mean':mean(a),'positive':mean([q>0 for q in a]),'percentile':mean([1 if v['return']>q else .5 if v['return']==q else 0 for q in a])}
 row['trades']={}
 for m in ('baseline','frozen_5m','bridge_1m'):
  q=c[m]
  if q['result'] in ('TP','SL'):
   row['trades'][m]={'result':q['result'],'net':q['net'],'gross':q['gross'],'riskPct':abs(q['entry']-q['stop'])/q['entry'],'costR':q['gross']-q['net'],'delayMinutes':(q['fill']-fill)/M}
 cases.append(row)
def summarize(a):
 valid=[x for x in a if not x.get('invalidOriginal')]
 out={'hypotheses':len(a),'valid':len(valid),'riskMedianPct':median([100*x['riskPct'] for x in valid]),'horizons':{},'trades':{}}
 for h in ('60','240','1440','4320'):
  b=[x for x in valid if h in (x.get('path') or {})];v=[x['path'][h] for x in b]
  matched=[x['matched'][h] for x in b if x['matched'][h]['count']>0]
  out['horizons'][h]={'covered':len(b),'positive':mean([p['return']>0 for p in v]),'meanReturnPct':mean([100*p['return'] for p in v]),'targetReached':sum(p['targetReached'] for p in v),'targetAfterStop':sum(p['firstTP'] is not None and p['firstSL'] is not None and p['firstSL']<p['firstTP'] for p in v),'matchedCount':len(matched),'controlPositive':mean([p['positive'] for p in matched]),'candidateMatchedPositive':mean([x['path'][h]['return']>0 for x in b if x['matched'][h]['count']>0]),'meanPercentile':mean([p['percentile'] for p in matched])}
 for m in ('baseline','frozen_5m','bridge_1m'):
  q=[x['trades'][m] for x in valid if m in x['trades']]
  out['trades'][m]={'closed':len(q),'tp':sum(y['result']=='TP' for y in q),'net':sum(y['net'] for y in q),'gross':sum(y['gross'] for y in q),'medianRiskPct':median([100*y['riskPct'] for y in q]),'medianCostR':median([y['costR'] for y in q]),'medianDelayMinutes':median([y['delayMinutes'] for y in q])}
 return out
groups={'ALL':cases}
for x in cases:
 for key in (x['group'],x['window'],x['group']+'_'+x['side'],x['group']+'_'+x['route']):
  groups.setdefault(key,[]).append(x)
summary={k:summarize(v) for k,v in groups.items()}
out={'symbol':symbol,'cases':cases,'summary':summary}
pathlib.Path(f'failure-context-{symbol}.json').write_text(json.dumps(out,allow_nan=False))
print('CONTEXT_AUDIT '+json.dumps({'symbol':symbol,'summary':{k:v for k,v in summary.items() if k in ['DEVELOPMENT','VALIDATION','2025-05-05','2025-09-15']}},allow_nan=False))
