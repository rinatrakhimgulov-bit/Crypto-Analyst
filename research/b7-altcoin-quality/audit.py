"""Compare exact native candle fields; reproduce the replay tolerance, never silently repair."""
import csv,json,sys,pathlib,datetime as dt,decimal,urllib.request,urllib.parse,time
D=decimal.Decimal
u,l=map(pathlib.Path,sys.argv[1:3]);s,period=sys.argv[3:5]
start=int(dt.datetime.fromisoformat(period).replace(tzinfo=dt.timezone.utc).timestamp()*1000);end=start+28*86400000
M=60000
def load(root,k):
 with (root/(s+'_'+k+'.csv')).open() as f:
  return {int(r[0]):list(map(D,r[1:])) for r in list(csv.reader(f))[1:]}
data={1:load(l,'1'),5:load(l,'5'),15:load(l,'15'),60:load(u,'60')}
def eq(a,b):return abs(a-b)<=D('1e-8')*max(D(1),abs(a),abs(b))
out=[]
for p,c in [(5,1),(15,5),(60,15)]:
 counts=dict(open=0,high=0,low=0,close=0,volume=0,turnover=0)
 mismatches=[]
 for t in range(start,end,p*M):
  x=data[p][t];a=[data[c][t+i*M] for i in range(0,p,c)]
  y=[a[0][0],max(z[1] for z in a),min(z[2] for z in a),a[-1][3],sum(z[4] for z in a),sum(z[5] for z in a)]
  fields=[k for k,i in zip(counts,range(6)) if not eq(x[i],y[i])]
  for k in fields:counts[k]+=1
  if any(k in fields for k in ('open','high','low','close')):
   mismatches.append(dict(ts=t,utc=dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).isoformat(),fields=fields,native=list(map(str,x)),aggregate=list(map(str,y)),children=[list(map(str,z)) for z in a],delta=[str(a-b) for a,b in zip(x,y)]))
 out.append(dict(parent=p,child=c,checked=(end-start)//(p*M),fields=counts,ohlcMismatch=len(mismatches),mismatches=mismatches))
# Re-query first 3 distinct mismatches per relation, on both resolutions.
def refetch(t,k,span):
 bar={1:'1m',5:'5m',15:'15m',60:'1H'}[k]
 url='https://www.okx.com/api/v5/market/history-candles?'+urllib.parse.urlencode(dict(instId=s[:-4]+'-USDT-SWAP',bar=bar,after=str(t+span*M),limit=str(span//k+2)))
 for i in range(4):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CryptoAnalyst-research/1.0'}),timeout=30) as f:j=json.load(f)
   assert j['code']=='0'
   rows=[r for r in j['data'] if t<=int(r[0])<t+span*M]
   assert len(rows)==span//k and all(r[8]=='1' for r in rows)
   return sorted(rows,key=lambda r:int(r[0]))
  except Exception as e:
   if i==3:return {'error':str(e)}
   time.sleep(2**i)
for r in out:
 for x in r['mismatches'][:3]:
  x['refetchParent']=refetch(x['ts'],r['parent'],r['parent'])
  x['refetchChildren']=refetch(x['ts'],r['child'],r['parent'])
  time.sleep(.25)
report=dict(symbol=s,period=period,relations=out,policy='No repair, no engine changes. Native snapshots preserved.')
pathlib.Path('quality-'+period+'-'+s+'.json').write_text(json.dumps(report,indent=2))
print('QUALITY_AUDIT '+json.dumps(dict(symbol=s,period=period,relations=[{k:v for k,v in x.items() if k!='mismatches'} for x in out])))
