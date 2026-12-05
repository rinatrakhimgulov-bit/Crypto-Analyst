"""Matched-count risk control, fixed selections; retrospective, not a significance test."""
import argparse,collections,datetime as dt,json,pathlib,random
import numpy as np
import mtm as m

def strata(x):
    start=int(dt.datetime.fromisoformat(x['period']).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
    return (x['symbol'],x['period'],(x['at']-start)//604800000,x['route'],sum(x['target']/x['entry']-1>=b for b in [.005,.01,.02,.04]))

class FastRisk:
    def __init__(self,rows,bars):
        self.length=0;self.offsets={};self.paths={}
        for p in sorted({p for p,s in bars}):
            bs=[b for (q,s),b in bars.items() if q==p];start=max(min(b) for b in bs);end=min(max(b) for b in bs);n=(end-start)//m.M+1
            self.offsets[p]=(self.length,start);self.length+=n
        for x in rows:
            offset,start=self.offsets[x['period']];f=x['entryAt'];e=x['exitAt'];i=offset+(f-start)//m.M;j=offset+(e-start)//m.M;b=bars[x['period'],x['symbol']]
            path=np.array([x['entry']]+[b[t-m.M][3] for t in range(f+m.M,e,m.M)])
            self.paths[m.key(x)]=(i,j,m.LOT*(path/x['entry']-1-.0015))
    def run(self,rows):
        a,cash,skips,_,peak=m.admit(rows,.0015);f=np.zeros(self.length);d=np.zeros(self.length);duration=0
        for x in a:
            i,j,path=self.paths[m.key(x)];f[i:j]+=path;d[j]+=x['pnl'];duration+=j-i
        nav=1000+np.cumsum(d)+f;hi=np.maximum.accumulate(np.maximum(nav,1000));dd=np.max((hi-nav)/hi)
        return {'pnl':cash-1000,'ddPct':float(dd*100),'accepted':len(a),'positionMinutes':duration,'peakReserved':peak}

def dist(xs):
    return {'mean':float(np.mean(xs)),'q025':float(np.quantile(xs,.025)),'q975':float(np.quantile(xs,.975))}

def compare(rows,bars,variant,draws=2000):
    parent='baseline' if variant=='phase' else 'phase'
    sel=lambda v:[x for x in rows if all(x['contextFeatures'][f] is True for f in m.VARIANTS[v])]
    chosen=sel(variant);pool=collections.defaultdict(list);counts=collections.Counter(strata(x) for x in chosen)
    for x in sel(parent):pool[strata(x)].append(x)
    assert all(len(pool[k])>=n for k,n in counts.items())
    if not chosen:return {'status':'EMPTY','eligible':0,'parent':parent}
    r=FastRisk(rows,bars);obs=r.run(chosen);slow=m.evaluate(chosen,bars)
    assert abs(obs['ddPct']-100*slow['minuteMarkDDPct'])<1e-8 and abs(obs['pnl']-slow['pnl'])<1e-8
    rng=random.Random(20261205);results=[]
    for _ in range(draws):results.append(r.run([x for k,n in sorted(counts.items()) for x in rng.sample(pool[k],n)]))
    movable=sum(n for k,n in counts.items() if len(pool[k])>n)
    return {'status':'DESCRIPTIVE' if movable else 'NO_RANDOMIZABLE','parent':parent,'eligible':len(chosen),'randomizable':movable,'draws':draws,'observed':obs,'control':{k:dist([r[k] for r in results]) for k in obs},'observedPnlAboveControlFraction':sum(r['pnl']<obs['pnl'] for r in results)/draws,'observedDDLowerControlFraction':sum(r['ddPct']>obs['ddPct'] for r in results)/draws}

def main():
    p=argparse.ArgumentParser();p.add_argument('--archives',required=True);p.add_argument('--exploration');p.add_argument('--output',required=True);a=p.parse_args()
    rows,bars,sources=m.load(a.archives,a.exploration);out={}
    periods=sorted({p for p,s in bars})
    groups={'discovery':('2026-04-06','2026-07-06'),'additional':('2026-03-02','2026-05-11')} if a.exploration else {'combined':periods,**{p:[p] for p in periods}}
    for group,ps in groups.items():
        b={k:v for k,v in bars.items() if k[0] in ps};r=[x for x in rows if x['period'] in ps];out[group]={}
        for v in ['phase','phase_eff']:
            out[group][v]=compare(r,b,v);print(group,v,json.dumps(out[group][v]),flush=True)
    pathlib.Path(a.output).write_text(json.dumps({'n':len(rows),'groups':out,'sources':sources,'limitations':'Equal eligible counts per symbol/week/route/actual TP band from parent, not exact invested exposure or executable random strategy. Overlapping outcomes, empirical distributions not significance. Minute-boundary mark, no intraminute worst-case. $1000, $50, max20, fee .15%.'},indent=2,allow_nan=False))
if __name__=='__main__':main()
