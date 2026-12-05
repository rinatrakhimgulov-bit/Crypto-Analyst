import csv,hashlib,json,pathlib,statistics,sys,collections,math
from bisect import bisect_left
def read(p):return json.loads(p.read_text())
def near(a,b):return math.isclose(a,b,rel_tol=1e-10,abs_tol=1e-10)
root,ref,symbol,period=sys.argv[1:];root=pathlib.Path(root);ref=pathlib.Path(ref)
manifest=read(root/(symbol+'-manifest.json'));frames={'day':('D','1Dutc',86400000),'h4':('240','4H',14400000),'h1':('60','1H',3600000)}
data={}
for k,(code,bar,step) in frames.items():
    p=root/(symbol+'_'+code+'.csv');meta=next(x for x in manifest['files'] if x['bar']==bar)
    assert hashlib.sha256(p.read_bytes()).hexdigest()==meta['sha256']
    a=list(csv.DictReader(p.open()));assert len(a)==meta['rows']
    r={int(x['timestamp']):{k:float(x[k]) for k in ('open','high','low','close')} for x in a}
    t=list(r);assert all(y-x==step for x,y in zip(t,t[1:]))
    data[k]=(r,step)
snap=read(root/('trend-upper-'+symbol+'.json'));assert len(snap)==672
byat={};counts=collections.Counter()
for row in snap:
    at=row['at'];assert at not in byat
    byat[at]={}
    for k,f in row['frames'].items():
        r,step=data[k];end=f['closedAt'];assert end==(at-500)//step*step;v=f['result']
        counts[k+':'+v['status']]+=1
        if v['status']!='VALID':
            byat[at][k]={'status':v['status'],'lines':[]};continue
        assert v['analysis_as_of_ms']<=at and v['analysis_as_of_ms']>=end+500
        close=r[end-step]['close'];current=v['current_lines'];assert len({x['line_id'] for x in current})==len(current)
        assert all(x['current_selection_status']=='SELECTED' for x in current)
        assert {x['line_id'] for x in current}=={x['line_id'] for x in v['candidate_lines'] if x['current_selection_status']=='SELECTED'}
        features=[]
        for x in current:
            assert x['state'] in ('ACTIVE','THIRD_TOUCH_CONFIRMED','RECLAIMED')
            t1,t2=x['anchor_source_times_ms'];a1,a2=x['anchor_available_times_ms'];p1,p2=x['anchor_price_1'],x['anchor_price_2']
            assert t1<t2<end and t1+step<=a1<=at and t2+step<=a2<=at and max(a1,a2)==x['available_at_ms']<=at
            side='SUPPORT' if x['type'].endswith('_SUPPORT') else 'RESISTANCE';assert x['type'].endswith('_'+side)
            price_key='low' if side=='SUPPORT' else 'high'
            assert p1==r[t1][price_key] and p2==r[t2][price_key]
            sep=(t2-t1)//step;assert (t2-t1)%step==0 and sep==x['anchor_separation_bars']==x['anchor_index_2']-x['anchor_index_1']
            slope=(p2-p1)/sep;assert near(slope,x['slope_per_bar'])
            assert all(x['available_at_ms']<=e['available_at_ms']<=at for e in x['events'])
            y=p1+slope*((end-step-t1)//step)
            atr=f['atr'];assert atr is None or math.isfinite(atr)
            features.append({'id':x['line_id'],'role':side,'state':x['state'],'priceAtClosedBar':y,'distancePct':100*(y-close)/close,'distanceAtr':(y-close)/atr if atr and atr>0 else None,'slope':slope,'touches':x['independent_touch_count'],'ageBars':(end-step-t2)//step,'availableAt':x['available_at_ms']})
            counts[k+':lines_verified']+=1
        counts[k+':no_current_lines']+=not current
        byat[at][k]={'status':'VALID','lines':features}
cases=read(ref/('avwap-cases-'+period+'-'+symbol+'.json'));out=[]
for x in cases:
    c=x['cycle'];assert c['at']<=x['at']<c['at']+3600000
    out.append({**x,'trendlines':byat[c['at']]})
pathlib.Path('trend-cases-'+period+'-'+symbol+'.json').write_text(json.dumps(out,allow_nan=False))
pathlib.Path('trend-quality-'+period+'-'+symbol+'.json').write_text(json.dumps(dict(counts),allow_nan=False))
print('TREND_SHARD '+json.dumps({'symbol':symbol,'period':period,'n':len(out),'counts':dict(counts)}))
