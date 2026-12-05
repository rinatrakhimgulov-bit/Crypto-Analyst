import json,pathlib,sys,statistics,collections
root=pathlib.Path(sys.argv[1]);files=list(root.rglob('avwap-cases-*.json'));assert len(files)==8
q=[x for f in files for x in json.loads(f.read_text())];assert len(q)==625 and len({(x['symbol'],x['period'],x['at'],x['route']) for x in q})==625
quality=collections.Counter()
for f in root.rglob('avwap-quality-*.json'):quality.update(json.loads(f.read_text()))
def stat(a):return {'n':len(a),'hit':sum(x['outcome']=='TP' for x in a)/len(a) if a else None,'net':statistics.mean(x['grossReturn']-.0015 for x in a) if a else None}
def frame(rows,k):
 out={}
 types=['MAJOR_SWING_HIGH','MAJOR_SWING_LOW','VOLUME_SPIKE','STRUCTURAL_BREAK']
 for kind in types:
  yes=[];no=[];missing=[]
  for x in rows:
   a=[a for a in x['avwap'][k]['anchors'] if any(r==kind or kind=='STRUCTURAL_BREAK' and ('BOS' in r or 'CHOCH' in r or 'INITIAL_' in r) for r in a['reasons'])]
   assert len(a)<=1
   if not a:missing.append(x)
   elif a[0]['distancePct']>=0:yes.append(x)
   else:no.append(x)
  out[kind]={'above':stat(yes),'below':stat(no),'missing':len(missing)}
 return out
groups={'discovery':[x for x in q if x['period'] in ('2026-04-06','2026-07-06')],'additional':[x for x in q if x['period'] in ('2026-03-02','2026-05-11')]}
report={'n':len(q),'quality':dict(quality),'groups':{p:{k:frame(a,k) for k in ['day','h4','h1']} for p,a in groups.items()},'caveat':'Existing stateless StageBAnchoredVwap display module only, not stateful AVWAP session or volume profile. Exploratory associations; original SWAP signals and SPOT outcomes, no thresholds optimized or new trading gate.'}
pathlib.Path('avwap-summary.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print('AVWAP_SUMMARY '+json.dumps(report,allow_nan=False))
