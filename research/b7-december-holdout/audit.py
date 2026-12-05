import csv,json,pathlib,sys,datetime,collections,statistics
root,lower=map(pathlib.Path,sys.argv[1:3]);symbol=sys.argv[3]
M=60000
def ms(d):return int(datetime.datetime.fromisoformat(d).replace(tzinfo=datetime.timezone.utc).timestamp()*1000)
start,cut=ms('2026-12-01'),ms('2026-12-05')
with (lower/(symbol+'_1.csv')).open() as f:
    rows={int(r[0]):tuple(map(float,r[1:7])) for r in list(csv.reader(f))[1:]}
a=[]
p=root/'2026-11-30'/('reaction-report-'+symbol+'.json')
report=json.loads(p.read_text())
for x in report['outcomes']:
    if not start<=x['at']<cut:continue
    t=x['fill'];e=x['entry'];s=1 if x['side']=='LONG' else -1
    assert start<=t<cut and t>=x['at'] and rows[t][0]==e
    risk=s*(e-x['stop']);assert risk>0 and abs(s*(x['target']-e)/risk-2)<1e-8
    end=min(t+4320*M,cut);mature=end==t+4320*M
    sl=tp=None;first='NO_TOUCH';dual=False;mae=0.;mfe=0.;before=0.
    for k in range(t,end,M):
        o,h,l,c,v,q=rows[k]
        if v<=0:continue
        hi=s*((h if s==1 else l)-e);lo=s*((l if s==1 else h)-e)
        mae=min(mae,lo);mfe=max(mfe,hi)
        if tp is None:before=min(before,lo)
        hit_sl=l<=x['stop'] if s==1 else h>=x['stop']
        hit_tp=h>=x['target'] if s==1 else l<=x['target']
        if first=='NO_TOUCH' and (hit_sl or hit_tp):
            first='SL' if hit_sl else 'TP';dual=hit_sl and hit_tp
        if hit_sl and sl is None:sl=k
        if hit_tp and tp is None:tp=k
    status='HIT' if tp is not None else 'MISS_72H' if mature else 'PENDING'
    a.append(dict(symbol=symbol,at=x['at'],route=x['route'],side=x['side'],fill=t,entry=e,stop=x['stop'],target=x['target'],first=first,dual=dual,sl=sl,tp=tp,mature=mature,status=status,observedMinutes=(end-t)//M,maePct=100*mae/e,mfePct=100*mfe/e,maeBeforeTPPct=100*before/e if tp is not None else None))
assert len(a)==len({(x['at'],x['side'],x['route']) for x in a})
pathlib.Path('b7-december-'+symbol+'.json').write_text(json.dumps(dict(cutoffUTC='2026-12-05T00:00:00Z',cases=a,rejectedDecember=[x for x in report['rejected'] if start<=x['at']<cut])))
print('DECEMBER_CASES '+json.dumps(dict(symbol=symbol,n=len(a),status=dict(collections.Counter(x['status'] for x in a)))))
