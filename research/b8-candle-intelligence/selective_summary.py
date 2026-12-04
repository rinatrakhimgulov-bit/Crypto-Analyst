import pathlib,json,sys,collections,statistics
data=[json.loads(p.read_text()) for p in pathlib.Path(sys.argv[1]).rglob('selective-*.json')]
assert len(data)==6
cases=[dict(c,period=d['period'],symbol=d['symbol']) for d in data for c in d['cases']]
assert len(cases)==771
arms=('BASELINE','CONTROL','VOLUME','WICK_DOWN','BOTH_DOWN')
def stats(rows,k):
    rs=[c['baseline'] if k=='BASELINE' else c['arms'][k] for c in rows]
    counts=collections.Counter(r['result'] for r in rs);closed=counts['TP']+counts['SL'];net=sum(r['net'] for r in rs if r['result'] in ('TP','SL'))
    entered=closed+counts['UNRESOLVED_DATA']
    return dict(n=len(rows),counts=dict(counts),entered=entered,entryRate=entered/len(rows) if rows else None,closed=closed,winRate=counts['TP']/closed if closed else None,netR=net,realizedRPerHypothesis=net/len(rows) if rows else None,netRPerClosed=net/closed if closed else None,unresolved=counts['UNRESOLVED_DATA'],medianDelay=statistics.median([r['delayMinutes'] for r in rs if 'delayMinutes' in r]) if any('delayMinutes' in r for r in rs) else None)
def report(rows):return {k:stats(rows,k) for k in arms}
groups=collections.defaultdict(list)
for c in cases:
    for key in ('period','symbol','side'):groups[key+':'+c[key]].append(c)
    for key in ('globalTrend','phase','alignment'):groups[key+':'+c['context'][key]].append(c)
z=dict(all=report(cases),groups={k:report(v) for k,v in sorted(groups.items())},limits=['Retrospective development selection, not R11','72h unresolved censored, realized R not full PnL','120m budget predeclared engineering choice, no calibration','Context group at B7 activation, decision context retained','Control and filters select independent first qualifying times; not matched causal inference'],decisionAuthority='NONE')
pathlib.Path('selective-summary.json').write_text(json.dumps(z,indent=2))
print('SELECTIVE_SUMMARY '+json.dumps(dict(all=z['all'],groups={k:v for k,v in z['groups'].items() if k.startswith('globalTrend:') or k.startswith('period:')})))
