"""Re-evaluate frozen trend-only R2 entries until first SL/TP, without time exits.
Historical event study, not portfolio simulation. No actual historical funding feed."""
import argparse, csv, json, pathlib, collections, bisect
STEP=900000
def load(path):
    with open(path,newline='') as f:
        rows=[(int(r['timestamp']),*[float(r[k]) for k in ('open','high','low','close')]) for r in csv.DictReader(f)]
    assert rows and all(b[0]-a[0]==STEP for a,b in zip(rows,rows[1:])), 'archive discontinuity'
    return rows
def replay(case,rows,times):
    h,o=case['hypothesis'],case['outcome']
    d=1 if h['side']=='LONG' else -1
    assert case['context']['global']==('UP' if d==1 else 'DOWN')
    if o['status']!='EVALUATED':
        return dict(symbol=case['symbol'],id=h['id'],kind='NOT_ENTERED',reason=o['status'])
    entry,stop,target=o['entry'],o['stop'],o['target']
    assert d*(entry-stop)>0 and abs(d*(target-entry)/d/(entry-stop)-2)<1e-8
    start=bisect.bisect_left(times,o['entryAt'])
    assert start<len(rows) and times[start]==o['entryAt'] and rows[start][1]==entry
    kind='OPEN_AT_ARCHIVE_END'; raw=None; exitat=None; ambiguous=False; exitbar=None
    for t,op,hi,lo,cl in rows[start:]:
        hs=lo<=stop if d==1 else hi>=stop
        ht=hi>=target if d==1 else lo<=target
        if d*(op-stop)<=0: kind,raw='STOP_GAP',op
        elif d*(op-target)>=0: kind,raw='TARGET',target
        elif hs: kind,raw,ambiguous='STOP',stop,ht
        elif ht: kind,raw='TARGET',target
        else: continue
        exitat=t+STEP;exitbar=[t,op,hi,lo,cl];break
    net=gross=None
    if raw is not None:
        gross=d*(raw-entry)/(d*(entry-stop))
        # Same fixed research cost convention, NOT actual cumulative funding.
        slip=fee=.0005
        ent=entry*(1+d*slip); st=stop*(1-d*slip); tp=target*(1-d*slip)
        funding=max(ent,st,tp)*.0005
        risk=d*(ent-st)+(ent+st)*fee+funding
        ex=raw*(1-d*slip)
        net=(d*(ex-ent)-(ent+ex)*fee-funding)/risk
    if o['kind']!='TIMEOUT':
        assert kind==o['kind'] and exitat==o['exitAt'] and abs(net-o['netR'])<1e-8
    return dict(symbol=case['symbol'],id=h['id'],direction=h['side'],globalTrend=case['context']['global'],family=h['family'],signalAt=h['reported_at'],entryAt=o['entryAt'],entry=entry,stop=stop,target=target,oldKind=o['kind'],oldNetR=o['netR'],kind=kind,exitAt=exitat,exitBar=exitbar,hours=(exitat-o['entryAt'])/3600000 if exitat is not None else None,grossR=gross,netR_fixed_reserve=net,ambiguous=ambiguous,evidence=h['evidence'],trace=h['trace'])
def summary(v):
    closed=[r for r in v if r['grossR'] is not None]
    return dict(total=len(v),closed=len(closed),exits=dict(collections.Counter(r['kind'] for r in v)),grossR=sum(r['grossR'] for r in closed),netR_fixed_reserve=sum(r['netR_fixed_reserve'] for r in closed),targetRate=sum(r['kind']=='TARGET' for r in closed)/len(closed) if closed else None)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--archive',required=True);p.add_argument('--artifacts',required=True);p.add_argument('--output',default='b7-sl-tp-only.json')
    a=p.parse_args();all=[]
    for symbol in ('BTCUSDT','ETHUSDT'):
        rows=load(pathlib.Path(a.archive)/(symbol+'_15.csv'));times=[r[0] for r in rows]
        path=pathlib.Path(a.artifacts)/('b7-r2-daily-trend-'+symbol)/'f-b7-r2-cases.jsonl'
        cases=[json.loads(line) for line in path.read_text().splitlines() if line.strip()]
        all.extend(replay(c,rows,times) for c in cases if c['kind']=='FIRST_SELECTION')
    assert len(all)==98 and len({(r['symbol'],r['id']) for r in all})==98
    groups={'ALL':summary(all)}
    for symbol in ('BTCUSDT','ETHUSDT'):
        v=[r for r in all if r['symbol']==symbol]
        groups[symbol]=summary(v)
        for side in ('LONG','SHORT'): groups[symbol+' '+side]=summary([r for r in v if r['direction']==side])
    report={'protocol':'B7_R2_FIXED_ENTRY_SL_TP_ONLY','sourceRun':47157688045,'sourceArchive':'9ca04178df06ce649f00779a49e11094fe5b1c70','limitations':['not portfolio PnL','fixed funding reserve, not actual cumulative funding','15m OHLC; stop first on ambiguous candles','no forced time exit; archive end open separately'],'summary':groups,'trades':all}
    pathlib.Path(a.output).write_text(json.dumps(report,indent=2))
    print('B7_SL_TP_ONLY '+json.dumps(groups))
