"""Minute-boundary risk audit of frozen B7 selections; no changes to signal engine."""
import argparse,collections,csv,hashlib,heapq,io,json,math,pathlib,zipfile
M=60000; INITIAL=1000.; LOT=50.
VARIANTS={'baseline':(), 'phase':('phase',),'phase_eff':('phase','efficiency'),'phase_zone':('phase','zone'),'phase_avwap_high':('phase','vwapHigh'),'phase_avwap_low':('phase','vwapLow'),'phase_eff_zone_avwap':('phase','efficiency','zone','vwapHigh')}
KEYMAP={'phase':'phaseAgainst','efficiency':'h4EffHigh','zone':'h4ZoneAhead','vwapHigh':'h4VwapHighBelow','vwapLow':'h4VwapLowBelow'}
def key(x):return (x['period'],x['symbol'],x['at'],x['route'])
def load(folder,exploration=None):
    paths=sorted(pathlib.Path(folder).glob('*.zip'));assert paths
    bars={};raw={};cases={}; sources=[]
    for p in paths:
        with zipfile.ZipFile(p) as z:
            names=z.namelist(); matches=[n for n in names if pathlib.PurePosixPath(n).name.startswith('spot-cases-') and n.endswith('.json')];assert len(matches)==1,p
            name=matches[0];period,symbol=pathlib.PurePosixPath(name).stem.removeprefix('spot-cases-').rsplit('-',1)
            assert symbol in ('BTCUSDT','ETHUSDT');k=period,symbol;assert k not in bars
            m=json.loads(z.read('spot/'+symbol+'-manifest.json'));b=z.read('spot/'+symbol+'_spot_1.csv')
            assert m['market']=='SPOT' and m['instrument']==symbol[:-4]+'-USDT' and hashlib.sha256(b).hexdigest()==m['sha256']
            rows=[(int(r['timestamp']),float(r['open']),float(r['high']),float(r['low']),float(r['close'])) for r in csv.DictReader(io.StringIO(b.decode()))]
            assert len(rows)==m['rows'] and rows[0][0]==m['first'] and rows[-1][0]==m['last']
            assert all(y[0]-x[0]==M for x,y in zip(rows,rows[1:])) and all(0<l<=min(o,c)<=max(o,c)<=h for t,o,h,l,c in rows)
            bars[k]={t:(o,h,l,c) for t,o,h,l,c in rows};sources.append({'period':period,'symbol':symbol,'file':p.name,'sha256':m['sha256'],'rows':len(rows)})
            for x in json.loads(z.read(name)):
                if x['status']!='TRADE' or x['strict']:continue
                assert key(x) not in raw;raw[key(x)]=x
            if exploration is None:
                name=next(n for n in names if pathlib.PurePosixPath(n).name.startswith('context-cases-') and n.endswith('.json'))
                for x in json.loads(z.read(name)):
                    assert x['decision_authority']=='NONE' and key(x) not in cases;cases[key(x)]=x
    if exploration is not None:
        for x in json.loads(pathlib.Path(exploration).read_text()):
            assert key(x) not in cases
            cases[key(x)]={**x,'contextFeatures':{k:x['features'][v] for k,v in KEYMAP.items()}}
    assert cases.keys()==raw.keys(),(len(cases),len(raw))
    assert set(bars)=={(p,s) for p in {p for p,s in bars} for s in ('BTCUSDT','ETHUSDT')}
    for k,x in cases.items():
        y=raw[k];assert all(x[f]==y[f] for f in ('entry','target','entryAt','exitAt','grossReturn','outcome'))
        x.update({f:y[f] for f in ('exitPrice','mae','minutes')})
        assert all(v is None or type(v) is bool for v in x['contextFeatures'].values())
        b=bars[k[:2]];t=x['entryAt'];e=x['exitAt'];assert x['at']<t<e and e-t<=4320*M and t%M==e%M==0
        assert b[t][0]==x['entry'] and x['target']>x['entry'] and e in b
        if x['outcome']=='TP':assert b[e-M][1]>=x['target'] and x['exitPrice']==x['target'] and all(b[i][1]<x['target'] for i in range(t,e-M,M))
        else:assert x['outcome']=='TIME' and e-t==4320*M and x['exitPrice']==b[e][0] and all(b[i][1]<x['target'] for i in range(t,e,M))
        assert math.isclose(x['grossReturn'],x['exitPrice']/x['entry']-1,abs_tol=1e-12)
    return list(cases.values()),bars,sources
def admit(rows,fee,one=False):
    cash=INITIAL;h=[];accepted=[];skips=0;active=collections.Counter();mincash=cash;peakn=0
    def settle(t):
        nonlocal cash
        while h and h[0][0]<=t:
            _,_,x=heapq.heappop(h);cash+=LOT+x['pnl'];active[x['symbol']]-=1
    for r in sorted(rows,key=lambda x:(x['at'],x['entryAt'],x['symbol'],x['route'])):
        settle(r['at'])
        if cash<LOT or len(h)>=20 or one and active[r['symbol']]:skips+=1;continue
        cash-=LOT;mincash=min(mincash,cash);x={**r,'pnl':LOT*(r['grossReturn']-fee)};active[x['symbol']]+=1
        heapq.heappush(h,(x['exitAt'],len(accepted),x));accepted.append(x);peakn=max(peakn,len(h))
    settle(float('inf'));assert math.isclose(cash,INITIAL+sum(x['pnl'] for x in accepted),abs_tol=1e-8)
    return accepted,cash,skips,mincash,peakn
def evaluate(rows,bars,fee=.0015,one=False):
    accepted,cash,skips,mincash,peakn=admit(rows,fee,one)
    realized=0.;peak=INITIAL;bookpeak=INITIAL;dd=ddpct=bookdd=0.;minnav=INITIAL;minat=None;worstfloat=0.;maxexposure=0.;marks=0
    for p in sorted({p for p,s in bars}):
        bs={s:b for (period,s),b in bars.items() if period==p};start=max(min(b) for b in bs.values());end=min(max(b) for b in bs.values());n=(end-start)//M+1
        floating=[0.]*n;deltas=[0.]*n;positions=[0]*n
        for x in accepted:
            if x['period']!=p:continue
            b=bs[x['symbol']];f=x['entryAt'];e=x['exitAt'];assert start<=f<e<=end
            deltas[(e-start)//M]+=x['pnl']
            for t in range(f,e,M):
                i=(t-start)//M;price=x['entry'] if t==f else b[t-M][3]
                floating[i]+=LOT*(price/x['entry']-1-fee);positions[i]+=1
        for i in range(n):
            realized+=deltas[i];book=INITIAL+realized;nav=book+floating[i];marks+=1
            bookpeak=max(bookpeak,book);bookdd=max(bookdd,bookpeak-book)
            peak=max(peak,nav);dd=max(dd,peak-nav);ddpct=max(ddpct,(peak-nav)/peak)
            if nav<minnav:minnav=nav;minat=start+i*M
            worstfloat=min(worstfloat,floating[i]);maxexposure=max(maxexposure,positions[i]*LOT)
    assert math.isclose(INITIAL+realized,cash,abs_tol=1e-7)
    return {'eligible':len(rows),'accepted':len(accepted),'tp':sum(x['outcome']=='TP' for x in accepted),'skipped':skips,'pnl':cash-INITIAL,'final':cash,'closedDD':bookdd,'minuteMarkDD':dd,'minuteMarkDDPct':ddpct,'minNAV':minnav,'minNAVAt':minat,'worstOpenPnL':worstfloat,'peakReservedPositions':peakn,'maxFilledExposure':maxexposure,'minCash':mincash,'marks':marks}
def report(rows,bars,sources):
    periods=sorted({p for p,s in bars});groups={'all':periods}
    groups.update({p:[p] for p in periods})
    if len(periods)==4:groups.update({'discovery':['2026-04-06','2026-07-06'],'additional':['2026-03-02','2026-05-11']})
    out={}
    for name,ps in groups.items():
        g=[x for x in rows if x['period'] in ps];b={k:v for k,v in bars.items() if k[0] in ps};out[name]={}
        for v,flags in VARIANTS.items():
            a=[x for x in g if all(x['contextFeatures'][f] is True for f in flags)]
            out[name][v]={'fee015':evaluate(a,b),'fee030':evaluate(a,b,.003),'onePerSymbol':evaluate(a,b,one=True)}
    return {'n':len(rows),'sources':sources,'method':'Native SPOT minute-boundary marked NAV. $1000 initial, $50 fixed lot, reserve at signal, max20, no SL, TP or 72h. Full estimated flat roundtrip fee charged in marks at fill. Pending reserved lots at cost. Prior minute close, actual fill/exit at modeled boundary; no synchronized intraminute low or real slippage claim. Disjoint windows capital carried flat. Original frozen candidates, no new selection fitting.','groups':out}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--archives',required=True);p.add_argument('--output',required=True);p.add_argument('--exploration');a=p.parse_args()
    r,b,s=load(a.archives,a.exploration);result=report(r,b,s);pathlib.Path(a.output).write_text(json.dumps(result,indent=2,allow_nan=False));print('MTM_AUDIT',len(r),len(s))
