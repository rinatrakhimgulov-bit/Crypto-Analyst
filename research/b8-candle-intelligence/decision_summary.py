import pathlib,json,sys,collections,statistics
data=[json.loads(p.read_text()) for p in pathlib.Path(sys.argv[1]).rglob('decision-*.json')]
assert len(data)==6
cases=[dict(c,period=d['period'],symbol=d['symbol']) for d in data for c in d['cases']]
arms=('BASELINE','CONTROL','CORR_BREAK','CORR_CONFIRM','CONT')
def stats(rows,k):
    rs=[c['baseline'] if k=='BASELINE' else c['arms'][k] for c in rows]
    counts=collections.Counter(r['result'] for r in rs);closed=counts['TP']+counts['SL'];net=sum(r['net'] for r in rs if r['result'] in ('TP','SL'))
    entered=closed+counts['UNRESOLVED_DATA']
    return dict(n=len(rows),counts=dict(counts),entered=entered,closed=closed,winRate=counts['TP']/closed if closed else None,netR=net,realizedRPerHypothesis=net/len(rows) if rows else None,unresolved=counts['UNRESOLVED_DATA'],medianDelay=statistics.median([r['delayMinutes'] for r in rs if 'delayMinutes' in r]) if any('delayMinutes' in r for r in rs) else None)
def report(rows):return {k:stats(rows,k) for k in arms}
groups=collections.defaultdict(list)
for c in cases:
    for key in ('period','symbol','side'):groups[key+':'+c[key]].append(c)
    for key in ('globalTrend','phase','alignment'):groups[key+':'+c['context'][key]].append(c)
z=dict(all=report(cases),groups={k:report(v) for k,v in sorted(groups.items())},events=dict(sum((collections.Counter(c['events']) for c in cases),collections.Counter())),limits=['72h horizon from B7 reference fill, unresolved not losses or wins','Realized R not complete PnL with open positions','Grouping by context at B7 activation, signal context retained separately','No per-episode matched-control inference; arms independently select first eligible entry','Development periods, no authority'],decisionAuthority='NONE')
pathlib.Path('decision-summary.json').write_text(json.dumps(z,indent=2))
print('DECISION_SUMMARY '+json.dumps(dict(all=z['all'],events=z['events'],groups={k:v for k,v in z['groups'].items() if k.startswith('globalTrend:') or k.startswith('period:')})))
