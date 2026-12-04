"""R9: read frozen large-core hourly context; stratify existing R8 observations."""
import json,pathlib,sys,collections,datetime,statistics
root=pathlib.Path(sys.argv[1]);upper=pathlib.Path(sys.argv[2]);period,symbol=sys.argv[3:5]
f=next(root.rglob(f'formation-{period}-{symbol}.json'))
data=json.loads(f.read_text());rows=data['rows']
u=json.loads(upper.read_text());assert u['summary']['symbol']==symbol and u['summary']['blocked']==0 and u['summary']['hours']==672
contexts={x['context']['at']:x['context'] for x in u['unified']}
assert len(contexts)==672
H=3600000
for t,c in contexts.items():
    assert c['status']=='VALID' and c['version']=='unified-r1' and c['global'] in ('UP','DOWN')
    assert json.loads(c['scope'])[-1]==symbol.replace('USDT','/USDT')
    assert c['frames']['day']['structure']==c['global']
    for k,step in [('day',24*H),('h4',4*H),('h1',H)]:
        f=c['frames'][k]
        assert f['closedAt']==(t-500)//step*step and f['closedAt']+500<=t
        assert f.get('transitionAt') is None or f['transitionAt']<=t
for r in rows:
    at=r['t']+60500
    t=at//H*H+1000
    if t>at:t-=H
    c=contexts.get(t)
    if c is None:
        r.update(globalTrend='UNKNOWN',phase='UNKNOWN',alignment='UNKNOWN',contextAt=None,contextStatus='OUTSIDE_ARCHIVED_HOURS')
        continue
    assert 0<=at-t<H
    # The next higher candle is closed but snapshot not yet published: never use
    # it in the gap between modeled availability and snapshot timestamp.
    aligned=(r['side']=='LONG')==(c['global']=='UP')
    r.update(globalTrend=c['global'],phase=c['phase'],alignment='WITH' if aligned else 'AGAINST',
        contextAt=t,contextStatus='VALID',local=c.get('local'))
def stats(a):
    n=len(a);k=collections.Counter(r['future']['30']['label'] for r in a)
    return dict(n=n,F=k['F'],A=k['A'],M=k['M'],fav=k['F']/n if n else None)
known=[r for r in rows if r['contextStatus']=='VALID']
summary=dict(period=period,symbol=symbol,n=len(rows),known=len(known),unknown=len(rows)-len(known),
    hourlyGlobal=dict(collections.Counter(c['global'] for c in contexts.values())),
    hourlyPhase=dict(collections.Counter(c['phase'] for c in contexts.values())),
    groups={str(k):stats([r for r in rows if r['globalTrend']==k]) for k in ('UP','DOWN','UNKNOWN')},
    phases={k:stats([r for r in known if r['phase']==k]) for k in sorted({r['phase'] for r in known})},
    alignment={k:stats([r for r in known if r['alignment']==k]) for k in ('WITH','AGAINST')},decisionAuthority='NONE')
out=dict(summary=summary,rows=rows)
pathlib.Path(f'regime-{period}-{symbol}.json').write_text(json.dumps(out,ensure_ascii=False))
print('REGIME_R9 '+json.dumps(summary))
