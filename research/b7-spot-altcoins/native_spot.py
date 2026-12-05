import csv,datetime as dt,hashlib,json,pathlib,sys,time,urllib.request,urllib.parse,decimal
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
symbol,start= sys.argv[2:4];assert symbol in ["SOLUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","LINKUSDT","AVAXUSDT"]
inst=symbol[:-4]+'-USDT'
begin=int(dt.datetime.fromisoformat(start).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
M=60000;end=begin+31*1440*M+M
source='https://www.okx.com/api/v5/market/history-candles'
def get(q):
 for i in range(5):
  try:
   with urllib.request.urlopen(urllib.request.Request(source+'?'+urllib.parse.urlencode(q),headers={'User-Agent':'CryptoAnalyst-research/1.0','Accept':'application/json'}),timeout=30) as f:j=json.load(f)
   assert j['code']=='0' and isinstance(j['data'],list),j
   return j['data']
  except Exception:
   if i==4:raise
   time.sleep(2**i)
rows={};cursor=end;pages=0
while cursor>begin:
 data=get({'instId':inst,'bar':'1m','after':str(cursor),'limit':'100'})
 assert data,('empty page',inst,cursor)
 ts=[int(r[0]) for r in data];assert all(t<cursor for t in ts) and all(a>b for a,b in zip(ts,ts[1:]))
 for r in data:
  assert len(r)==9 and r[8]=='1' and int(r[0])%M==0
  t=int(r[0])
  if begin<=t<end:
   assert t not in rows
   o,h,l,c,v,vc,q=map(decimal.Decimal,r[1:8])
   assert all(x.is_finite() for x in (o,h,l,c,v,vc,q)) and 0<l<=min(o,c)<=max(o,c)<=h and min(v,vc,q)>=0
   rows[t]=[t,r[1],r[2],r[3],r[4],r[5],r[7]]
 cursor=min(ts);pages+=1;time.sleep(.25)
assert sorted(rows)==list(range(begin,end,M)),('incomplete spot history',inst,len(rows),begin,end)
p=root/(symbol+'_spot_1.csv')
with p.open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['timestamp','open','high','low','close','volume','turnover']);w.writerows(rows[t] for t in sorted(rows))
m=dict(source=source,instrument=inst,market='SPOT',bar='1m',rows=len(rows),first=begin,last=end-M,pages=pages,sha256=hashlib.sha256(p.read_bytes()).hexdigest())
(root/(symbol+'-manifest.json')).write_text(json.dumps(m,indent=2))
print('SPOT_ARCHIVE '+json.dumps(m))
