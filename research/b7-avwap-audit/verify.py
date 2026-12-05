import csv,hashlib,json,pathlib,statistics,sys,collections,datetime as dt,math
from bisect import bisect_left
def read(p):return json.loads(p.read_text())
def near(a,b):return math.isclose(a,b,rel_tol=1e-10,abs_tol=1e-10)
root,ref,symbol,period=map(str,sys.argv[1:]);root=pathlib.Path(root);ref=pathlib.Path(ref)
manifest=read(root/(symbol+'-manifest.json'));old=read(ref/'mtf_data'/(symbol+'-manifest.json'))
assert manifest['instrument']==old['instrument']
assert {x['bar']:x['sha256'] for x in manifest['files']}=={x['bar']:x['sha256'] for x in old['files']},'SOURCE_REVISION'
frames={'day':('D','1Dutc',86400000),'h4':('240','4H',14400000),'h1':('60','1H',3600000)}
data={}
for k,(code,bar,step) in frames.items():
 p=root/(symbol+'_'+code+'.csv');meta=next(x for x in manifest['files'] if x['bar']==bar);assert hashlib.sha256(p.read_bytes()).hexdigest()==meta['sha256']
 a=list(csv.DictReader(p.open()));assert len(a)==meta['rows']
 r=[{k:float(x[k]) for k in ('open','high','low','close','volume','turnover')}|{'timestamp':int(x['timestamp'])} for x in a]
 assert all(y['timestamp']-x['timestamp']==step for x,y in zip(r,r[1:]))
 data[k]=(r,[x['timestamp'] for x in r],step)
snap=read(root/('avwap-upper-'+symbol+'.json'));assert len(snap)==672
byat={};counts=collections.Counter()
for row in snap:
 assert row['at'] not in byat
 byat[row['at']]=row
 for k,f in row['frames'].items():
  r,t,step=data[k];at=row['at'];end=f['closedAt'];assert end==(at-500)//step*step
  v=f['result'];assert v['status'] in ('VALID','BLOCKED')
  counts[k+':'+v['status']]+=1
  if v['status']!='VALID':continue
  assert v['analysis_as_of_ms']==at and v['authority']=='DISPLAY_ONLY'
  for e in v['excluded']:counts[k+':excluded:'+e['reason']]+=1
  j=bisect_left(t,end);assert j and t[j-1]+step==end
  for a in v['anchors']:
   assert a['visible_at_ms']==at and a['anchor_known_at_ms']<=at and all(x['known_at_ms']<=at for x in a['reasons'])
   i=bisect_left(t,a['anchor_open_time_ms']);assert i<j and t[i]==a['anchor_open_time_ms']
   q=r[i:j];assert len(q)==a['bar_count'] and len(q)-1==a['age_bars']
   for x in q:
    assert x['volume']>=0 and x['turnover']>=0
    if x['volume']:assert x['low']-1e-6*max(x['high'],1)<=x['turnover']/x['volume']<=x['high']+1e-6*max(x['high'],1)
    else:assert x['turnover']==0
   base=sum(x['volume'] for x in q);assert base>0
   val=sum(x['turnover'] for x in q)/base
   assert near(val,a['value']) and near(base,a['total_base_volume']) and near((q[-1]['close']/val-1)*100,a['close_distance_pct'])
   counts[k+':anchors_verified']+=1
cases=read(ref/('cycle-cases-'+period+'-'+symbol+'.json'));out=[]
for x in cases:
 c=x['cycle'];v=byat[c['at']];assert v['scope']==c['scope'] and v['global']==c['global'] and v['phase']==c['phase']
 assert v['at']<=x['at']<v['at']+3600000
 features={}
 for k,f in v['frames'].items():
  a=f['result'];features[k]={'status':a['status'],'anchors':[{'kind':z['kind'],'reasons':[q['kind'] for q in z['reasons']],'ageBars':z['age_bars'],'distancePct':z['close_distance_pct'],'knownAt':z['anchor_known_at_ms']} for z in a['anchors']]}
 out.append({**x,'avwap':features})
pathlib.Path('avwap-cases-'+period+'-'+symbol+'.json').write_text(json.dumps(out,allow_nan=False))
pathlib.Path('avwap-quality-'+period+'-'+symbol+'.json').write_text(json.dumps(dict(counts),allow_nan=False))
print('AVWAP_SHARD '+json.dumps({'symbol':symbol,'period':period,'n':len(out),'counts':dict(counts)}))
