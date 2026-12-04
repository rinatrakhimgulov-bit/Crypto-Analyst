import csv,json,sys,statistics,collections,math,pathlib
root=pathlib.Path(sys.argv[1]); artifacts=pathlib.Path(sys.argv[2])
step=300000
def median(vals):
    return statistics.median(vals) if vals else None
def close(a,b):
    return math.isclose(a,b,rel_tol=1e-10,abs_tol=1e-8)
cases=[]
for symbol in ('BTCUSDT','ETHUSDT'):
    report=json.loads((artifacts/symbol/('reaction-report-'+symbol+'.json')).read_text())
    rows={}
    with (root/(symbol+'_5.csv')).open() as f:
        for x in csv.DictReader(f):
            t=int(x['ts']); o,h,l,c=map(float,(x['open'],x['high'],x['low'],x['close']))
            assert t%step==0 and t not in rows and all(math.isfinite(v) and v>0 for v in (o,h,l,c)) and l<=min(o,c)<=max(o,c)<=h
            rows[t]=(o,h,l,c)
    trace={x['at']:x for x in map(json.loads,(artifacts/symbol/('reaction-'+symbol+'.jsonl')).read_text().splitlines())}
    for c in report['outcomes']:
        assert c['result'] in ('SL','TP')
        s=1 if c['side']=='LONG' else -1
        direction='UP' if s==1 else 'DOWN'
        entry,stop,target,risk=c['entry'],c['stop'],c['target'],c['risk']
        fill,end=c['fill'],c['exitBar']
        assert fill==((c['at']+step-1)//step)*step and close(rows[fill][0],entry)
        assert risk>0 and close(s*(entry-stop),risk) and close(s*(target-entry),2*risk)
        pre=[]; first_half=None; first_fav_half=None; first_close_against=None
        for t in range(fill,end+step,step):
            o,h,l,cl=rows[t]
            hit_stop=l<=stop if s==1 else h>=stop
            hit_tp=h>=target if s==1 else l<=target
            fav=(h-entry)/risk if s==1 else (entry-l)/risk
            adv=(entry-l)/risk if s==1 else (h-entry)/risk
            if t==end:
                assert hit_stop or hit_tp
                result='SL' if hit_stop else 'TP'
                price=(min(stop,o) if s==1 else max(stop,o)) if hit_stop else target
                assert result==c['result'] and close(price,c['exit'])
                break
            assert not(hit_stop or hit_tp)
            pre.append({'t':t,'open':o,'high':h,'low':l,'close':cl,'favR':fav,'advR':adv})
            if first_half is None and adv>=.5:first_half=t
            if first_fav_half is None and fav>=.5:first_fav_half=t
            if first_close_against is None and s*(cl-entry)<0:first_close_against=t
        keys=list(range(c['at']+step,end+1001,step))
        seq=[trace[k] for k in keys if k in trace]
        full=len(seq)==len(keys)
        loss5=next((x['at'] for x in seq if x['s5']!=direction),None)
        confirm15=next((x['at'] for x in seq if x['s15']==direction),None)
        post=[]
        for t in range(end+step,end+step+86400000,step):
            if t not in rows:break
            o,h,l,cl=rows[t]
            post.append({'t':t,'open':o,'high':h,'low':l,'close':cl})
        def touches(x,p):
            return x['high']>=p if s==1 else x['low']<=p
        def adverse_touches(x,p):
            return x['low']<=p if s==1 else x['high']>=p
        cases.append({**c,'symbol':symbol,'preExitBars':len(pre),'preExitMFE_R':max([0]+[x['favR'] for x in pre]),'preExitMAE_R':max([0]+[x['advR'] for x in pre]),'firstHalfRAdverseBar':first_half,'firstHalfRFavorableBar':first_fav_half,'firstCloseAgainstBar':first_close_against,'structureTraceComplete':full,'first5MLoss':loss5,'first15MAligned':confirm15,'post24hComplete':len(post)==288,'post24hEntryTouch':next((x['t'] for x in post if touches(x,entry)),None),'post24hTargetTouch':next((x['t'] for x in post if touches(x,target)),None),'post24hFurther1RAdverse':next((x['t'] for x in post if adverse_touches(x,stop-s*risk)),None),'preExitPath':pre,'postExitPath':post,'structureTrace':seq})
assert len(cases)==115
summary={}
for route in ('EARLY_5M','CONTROL_15M'):
    for result in ('SL','TP'):
        a=[x for x in cases if x['route']==route and x['result']==result]
        b=[x for x in a if x['post24hComplete']]
        d=[x for x in a if x['structureTraceComplete']]
        summary[route+'_'+result]={'count':len(a),'medianPreExitMFE_R':median([x['preExitMFE_R'] for x in a]),'medianPreExitMAE_R':median([x['preExitMAE_R'] for x in a]),'noHalfRBeforeExitBar':sum(x['preExitMFE_R']<.5 for x in a),'firstHalfRAdverseBeforeFavorable':sum(x['firstHalfRAdverseBar'] is not None and (x['firstHalfRFavorableBar'] is None or x['firstHalfRAdverseBar']<x['firstHalfRFavorableBar']) for x in a),'completeStructure':len(d),'lost5M':sum(x['first5MLoss'] is not None for x in d),'aligned15M':sum(x['first15MAligned'] is not None for x in d),'post24hComplete':len(b),'post24hEntryTouch':sum(x['post24hEntryTouch'] is not None for x in b),'post24hTargetTouch':sum(x['post24hTargetTouch'] is not None for x in b),'post24hFurther1RAdverse':sum(x['post24hFurther1RAdverse'] is not None for x in b)}
pathlib.Path('failure-audit.json').write_text(json.dumps({'summary':summary,'cases':cases},separators=(',',':')))
print('FAILURE_AUDIT '+json.dumps(summary))
