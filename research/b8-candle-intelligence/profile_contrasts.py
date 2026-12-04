"""R10c: predeclared small candle-profile contrasts in matched market context.
Descriptive development study, never a trade signal.
"""
import json,pathlib,sys,collections,datetime,math
root=pathlib.Path(sys.argv[1])
data={}
for f in root.rglob('regime-*.json'):
    x=json.loads(f.read_text());m=x['summary'];key=m['period'],m['symbol']
    assert key not in data;data[key]=x
assert len(data)==10
# R8 four stages: net, efficiency, signed body, adverse shadow, favorable shadow, relative volume, relative range.
# Restrict to comparable correction windows. Take earliest eligible sample per fixed 60-minute block
# per symbol/side, before seeing either features of interest or label.
rows=[]
for (period,symbol),d in data.items():
    for r in d['rows']:
        if r['contextStatus']!='VALID':continue
        a,b,c,z=r['stages']
        if b[0]>=0 or c[0]>=0:continue
        rows.append(dict(r,period=period,symbol=symbol))
rows.sort(key=lambda r:r['t'])
seen=set();sample=[]
for r in rows:
    k=(r['symbol'],r['side'],r['t']//3600000)
    if k in seen:continue
    seen.add(k);sample.append(r)
def flags(r):
    a,b,c,z=r['stages']
    # Numerical definitions fixed before this run, not optimized.
    weak=abs(c[0])<abs(b[0]) and abs(c[1])<abs(b[1])
    wick=z[3]>c[3] and z[3]>z[4]
    reclaim=z[0]>0 and z[2]>0
    volume=z[5]>c[5]
    compression=z[6]<c[6]
    return dict(WEAK=weak,WICK=wick,RECLAIM=reclaim,VOLUME=volume,COMPRESSION=compression,
        WEAK_RECLAIM=weak and reclaim,WICK_RECLAIM=wick and reclaim,
        VOLUME_RECLAIM=volume and reclaim,WEAK_WICK_RECLAIM=weak and wick and reclaim)
names=list(flags(sample[0]))
# Context-matched direct standardization. Controls must share calendar window, symbol, B7 side,
# current global regime, phase and adverse displacement bin. No future-derived matching.
def key(r):
    p=abs(r['prior']);bin_='2-4' if p<4 else '4-8' if p<8 else '8+'
    return (r['period'],r['symbol'],r['side'],r['globalTrend'],r['phase'],bin_)
def rate(a):return sum(r['future']['30']['label']=='F' for r in a)/len(a)
def stats(a,name):
    g=collections.defaultdict(lambda:[[],[]])
    for r in a:g[key(r)][int(flags(r)[name])].append(r)
    raw=sum(len(v[1]) for v in g.values());matched=0;f=ctrl=0.;controlN=0;strata=0
    for b,x in g.values():
        if len(b)<3 or len(x)<3:continue
        n=len(x);matched+=n;controlN+=len(b);strata+=1;f+=n*rate(x);ctrl+=n*rate(b)
    return dict(n=len(a),occurrences=raw,matched=matched,controlN=controlN,strata=strata,
        favorable=f/matched if matched else None,control=ctrl/matched if matched else None,
        delta=(f-ctrl)/matched if matched else None,matchCoverage=matched/raw if raw else None)
dev=[r for r in sample if r['period'] not in ('oct','nov')]
check=[r for r in sample if r['period'] in ('oct','nov')]
def report(a):return {n:stats(a,n) for n in names}
out=dict(raw=len(rows),sample=len(sample),development=report(dev),comparison=report(check),
    byPeriod={p:report([r for r in sample if r['period']==p]) for p in sorted({r['period'] for r in sample})},
    byGlobal={k:report([r for r in sample if r['globalTrend']==k]) for k in ('UP','DOWN')},
    bySymbol={k:report([r for r in sample if r['symbol']==k]) for k in ('BTCUSDT','ETHUSDT')},
    limitations=['Already inspected periods, not fresh holdout','Fixed hourly thinning reduces, does not remove dependence','Only stage aggregates, not structural failed-extension event','Unmatched cases excluded, support reported','No significance claims, no PnL, no candidate promoted'],decisionAuthority='NONE')
pathlib.Path('r10c-profiles.json').write_text(json.dumps(out,indent=2))
print('R10C_PROFILES '+json.dumps({k:v for k,v in out.items() if k not in ('byPeriod','bySymbol')}))
