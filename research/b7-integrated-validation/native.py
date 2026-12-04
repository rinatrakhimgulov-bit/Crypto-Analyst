import csv,datetime as dt,hashlib,json,pathlib,sys,time,urllib.request,urllib.parse,decimal
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
symbol=sys.argv[2];assert symbol in ['BTCUSDT','ETHUSDT']
inst=symbol[:-4]+'-USDT-SWAP'
def ms(s):return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
start,observation_end,followup_end=ms('2026-10-05'),ms('2026-11-02'),ms('2026-11-30')
end=observation_end
manifest={'source':'https://www.okx.com/api/v5/market/history-candles','instrument':inst,'start':start,'end_exclusive':observation_end,'followup_end_exclusive':followup_end,'files':[]}
def get(q):
 url=manifest['source']+'?'+urllib.parse.urlencode(q)
 for i in range(5):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CryptoAnalyst-research/1.0','Accept':'application/json'}),timeout=30) as f:j=json.load(f)
   assert j['code']=='0' and isinstance(j['data'],list),j
   return j['data']
  except Exception as e:
   if i==4:raise
   time.sleep(2**i)
for bar,code,step in [('15m','15',900000),('5m','5',300000),('1m','1',60000)]:
 end=followup_end if code=='1' else observation_end
 begin=start//step*step-265*step;cursor=end;rows={};pages=0
 while cursor>begin:
  data=get({'instId':inst,'bar':bar,'after':str(cursor),'limit':'100'})
  assert data,('empty page',bar,cursor)
  ts=[int(r[0]) for r in data];assert all(t<cursor for t in ts) and all(a>b for a,b in zip(ts,ts[1:])),('pagination',bar)
  for r in data:
   assert len(r)==9 and r[8]=='1' and int(r[0])%step==0,('unconfirmed/grid',r)
   t=int(r[0])
   if begin<=t<end:
    assert t not in rows
    o,h,l,c,contracts,v,q=map(decimal.Decimal,r[1:8])
    assert all(x.is_finite() for x in [o,h,l,c,contracts,v,q]) and 0<l<=min(o,c)<=max(o,c)<=h and min(contracts,v,q)>=0
    rows[t]=[t,r[1],r[2],r[3],r[4],r[6],r[7]]
  cursor=min(ts);pages+=1;time.sleep(.25)
 assert sorted(rows)==list(range(begin,end,step)),('incomplete history',bar,len(rows),begin,end)
 p=root/f'{symbol}_{code}.csv'
 with p.open('w',newline='') as f:
  w=csv.writer(f);w.writerow(['timestamp','open','high','low','close','volume','turnover']);w.writerows(rows[t] for t in sorted(rows))
 manifest['files'].append({'bar':bar,'rows':len(rows),'first':begin,'last':end-step,'pages':pages,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
(root/f'{symbol}-manifest.json').write_text(json.dumps(manifest,indent=2))
print('OKX_ARCHIVE '+json.dumps(manifest))
