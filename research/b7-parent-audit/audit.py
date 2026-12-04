import json,csv,sys,pathlib,collections as C,datetime as dt,statistics as st
root=pathlib.Path(sys.argv[1]);dir=pathlib.Path(sys.argv[2]);symbol=sys.argv[3]
F=300000
report=json.loads((dir/f'reaction-report-{symbol}.json').read_text())
trace={x['at']:x for x in map(json.loads,(dir/f'reaction-{symbol}.jsonl').read_text().splitlines())}
bars={}
with (root/f'{symbol}_5.csv').open() as f:
 for r in csv.DictReader(f):bars[int(r['ts'])]=float(r['open']),float(r['high']),float(r['low']),float(r['close'])
assert len(trace)==10080
def day(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).date().isoformat()
def win(t):return next(w for w in report['windows'] if w['start']<=t<w['end'])
def phase(p):return p if isinstance(p,str) else json.dumps(p,sort_keys=True)
def move(at,side,n):
 fill=((at+F-1)//F)*F
 seq=[bars.get(fill+i*F) for i in range(n)]
 if any(x is None for x in seq):return None
 return side*(seq[-1][3]/seq[0][0]-1)
def sign(g):return {'UP':1,'DOWN':-1}.get(g,0)
def stats(a):
 out={'n':len(a)}
 for h in (12,48,288,864):
  v=[x['returns'][str(h)] for x in a if x['returns'][str(h)] is not None]
  out[str(h)]={'n':len(v),'positive':sum(x>0 for x in v),'meanPct':100*sum(v)/len(v) if v else None}
 return out
rows=[];daily={};last={};errors=[]
for at,x in sorted(trace.items()):
 p=x['parent'];g=x['global'];s=sign(g);w=win(at);key=(w['start'],p['day']['closedAt'])
 if p['day']['structure']!=g:errors.append(['daily_structure',at])
 for k,step in [('day',86400000),('h4',14400000),('h1',3600000)]:
  if p[k]['closedAt']+500>at or at-p[k]['closedAt']>=step+500:errors.append(['frame_finality',at,k])
  pk=(w['start'],k,p[k]['closedAt']);v=p[k]['structure']
  if pk in last and last[pk]!=v:errors.append(['same_bar_changed',at,k])
  last[pk]=v
 if key not in daily:daily[key]={'at':at,'day':day(at),'window':day(w['start']),'global':g,'evidence':p['evidence'],'h4':p['h4']['structure'],'h1':p['h1']['structure'],'returns':{str(n):move(at,s,n) if s else None for n in (12,48,288,864)}}
 rows.append({'at':at,'window':day(w['start']),'group':w['group'],'global':g,'h4':p['h4']['structure'],'h1':p['h1']['structure'],'phase':p['phase'],'evidence':p['evidence'],'aligned4h':p['h4']['structure']==g,'aligned1h':p['h1']['structure']==g})
assert not errors,errors[:5]
byat={x['at']:x for x in rows};cases=[]
for o in report['outcomes']:
 r=byat[o['at']].copy();s=sign(r['global']);assert s and o['side']==('LONG' if s==1 else 'SHORT')
 r.update({'side':o['side'],'route':o['route'],'result':o['result'],'net':o.get('net'),'returns':{str(n):move(o['at'],s,n) for n in (12,48,288,864)}})
 cases.append(r)
groups=C.defaultdict(list)
for r in cases:
 for k in ('ALL',r['group'],r['window'],r['group']+'_'+str(r['aligned4h'])+'_'+str(r['aligned1h']),r['window']+'_'+str(r['aligned4h'])+'_'+str(r['aligned1h'])):groups[k].append(r)
summary={}
for k,a in groups.items():
 q=[x for x in a if x['result'] in ('SL','TP')]
 summary[k]={**stats(a),'TP':sum(x['result']=='TP' for x in q),'SL':sum(x['result']=='SL' for x in q),'net':sum(x['net'] for x in q)}
daily_groups={}
for w in report['windows']:
 a=[r for r in daily.values() if r['window']==day(w['start'])]
 daily_groups[day(w['start'])]={'stats':stats(a),'directions':dict(C.Counter(r['global'] for r in a)),'days':a}
out={'symbol':symbol,'observations':len(rows),'violations':errors,'daily':daily_groups,'summary':summary,'cases':cases}
pathlib.Path(f'parent-audit-{symbol}.json').write_text(json.dumps(out))
print('PARENT_AUDIT '+json.dumps({'symbol':symbol,'observations':len(rows),'violations':errors,'daily':{k:{'stats':v['stats'],'directions':v['directions']} for k,v in daily_groups.items()},'summary':summary}))
