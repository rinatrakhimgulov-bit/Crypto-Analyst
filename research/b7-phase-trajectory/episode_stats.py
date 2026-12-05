"""Reproduce episode-selection and paired chronology statistics on exploratory trajectory cases.
No future filtering except original execution eligibility and descriptive paired subset.
"""
import collections,json,pathlib,statistics,sys
def ordered(a):return sorted(a,key=lambda x:(x['at'],x['entryAt'],x['symbol'],x['route']))
def first(a):
 d={}
 for x in ordered(a):d.setdefault(x['episodeId'],x)
 return list(d.values())
def stat(a):
 return {'n':len(a),'hits':sum(x['outcome']=='TP' for x in a),'episodes':len({x['episodeId'] for x in a}),'meanNetPct':100*statistics.mean(x['grossReturn']-.0015 for x in a) if a else None}
def run(rows):
 phase=[x for x in rows if x['phase']=='TRANSITION_AGAINST'];known=[x for x in phase if not x['leftCensored']]
 both=[x for x in known if x['phaseAgeHours']>=24 and x['phaseMovePct']<0]
 start={x['episodeId']:x for x in first(known)}
 pairs=[(start[x['episodeId']],x) for x in first(both)]
 assert all(a['at']<=b['at'] for a,b in pairs)
 return {'phase':stat(phase),'firstPhase':stat(first(phase)),'knownPhase':stat(known),'lateBelow':stat(both),'firstLateBelow':stat(first(both)),'paired':{'firstKnown':stat([a for a,b in pairs]),'firstLateBelow':stat([b for a,b in pairs]),'improvedNet':sum(b['grossReturn']>a['grossReturn'] for a,b in pairs),'medianDelayHours':statistics.median((b['at']-a['at'])/3600000 for a,b in pairs) if pairs else None}}
if __name__=='__main__':
 rows=json.loads(pathlib.Path(sys.argv[1]).read_text());assert len({(x['period'],x['symbol'],x['at'],x['route']) for x in rows})==len(rows)
 report={'all':run(rows),**{c:run([x for x in rows if x['cohort']==c]) for c in sorted({x['cohort'] for x in rows})}}
 print(json.dumps(report,indent=2,allow_nan=False))
