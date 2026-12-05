import csv,json,pathlib,sys,hashlib,statistics
root,spot=map(pathlib.Path,sys.argv[1:3]);symbol,period=sys.argv[3:5];M=60000;H=4320
p=spot/(symbol+'_spot_1.csv');m=json.loads((spot/(symbol+'-manifest.json')).read_text())
assert m['instrument']==symbol[:-4]+'-USDT' and m['market']=='SPOT' and hashlib.sha256(p.read_bytes()).hexdigest()==m['sha256']
with p.open() as f:bars={int(r[0]):tuple(map(float,r[1:])) for r in list(csv.reader(f))[1:]}
parents=list(root.rglob('reaction-report-'+symbol+'.json'));assert len(parents)==4
out=[];seen=set();short=0
for f in sorted(parents):
 for c in json.loads(f.read_text())['outcomes']:
  key=(c['at'],c['side'],c['route']);assert key not in seen;seen.add(key)
  if c['side']!='LONG':short+=1;continue
  t=c['target'];start=c['fill'];e=bars[start][0];assert start>=c['at'] and t>c['entry']
  if e>=t:
   out.append(dict(symbol=symbol,period=period,at=c['at'],route=c['route'],entryAt=start,entry=e,target=t,status='SKIP_TARGET_BELOW_ENTRY'));continue
  # Price-only execution, conservative fill at target rather than price improvement.
  for strict in (False,True):
   exitAt=start+H*M;price=bars[exitAt][0];outcome='TIME';low=e
   for ts in range(start,exitAt,M):
    o,h,l,close,v,q=bars[ts];low=min(low,l)
    if (h>t if strict else h>=t):
     outcome='TP';price=t;exitAt=ts+M;break
   out.append(dict(symbol=symbol,period=period,at=c['at'],route=c['route'],entryAt=start,exitAt=exitAt,entry=e,target=t,futuresEntry=c['entry'],exitPrice=price,status='TRADE',strict=strict,outcome=outcome,minutes=(exitAt-start)//M,grossReturn=price/e-1,mae=low/e-1))
pathlib.Path('spot-cases-'+period+'-'+symbol+'.json').write_text(json.dumps(out,allow_nan=False))
a=[x for x in out if x['status']=='TRADE' and not x['strict']]
print('SPOT_SHARD '+json.dumps(dict(symbol=symbol,period=period,parents=len(seen),short=short,long=len(seen)-short,eligible=len(a),skipped=len(seen)-short-len(a),tp=sum(x['outcome']=='TP' for x in a),meanNet=statistics.mean(x['grossReturn']-.0015 for x in a) if a else None)))
