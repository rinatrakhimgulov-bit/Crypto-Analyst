"""Read-only zone lifecycle audit on 5m observations. Not a trading gate.
Exact geometry identity, no synthetic birth dates or retrospective role changes."""
import math
STEP=300000
ROLES={'SUPPORT','RESISTANCE'}
def identity(z):
    return (z['id'],z['role'],z['lower'],z['upper'])
def side(z,p):
    return 'BELOW' if p<z['lower'] else 'ABOVE' if p>z['upper'] else 'INSIDE'
def original(z):
    return 'ABOVE' if z['role']=='SUPPORT' else 'BELOW'
def beyond(z):
    return 'BELOW' if z['role']=='SUPPORT' else 'ABOVE'
class ZoneLife:
    def __init__(self):
        self.last=None
        self.scope=None
        self.states={}
    def observe(self,at,scope,bar,zones):
        assert isinstance(at,int) and at==bar['closedAt']+1000
        assert isinstance(scope,str) and scope
        assert all(math.isfinite(bar[k]) and bar[k]>0 for k in ('open','high','low','close'))
        assert bar['low']<=min(bar['open'],bar['close'])<=max(bar['open'],bar['close'])<=bar['high']
        assert self.last is None or at>self.last
        current={}
        for z in zones:
            assert z['role'] in ROLES and 0<z['lower']<=z['upper']
            assert z['knownAt']<=z['visibleAt']<=at
            k=identity(z)
            assert k not in current
            current[k]=z
        continuous=self.last is not None and at-self.last==STEP and scope==self.scope
        prior=self.states if continuous else {}
        new={}
        for k,z in current.items():
            now=side(z,bar['close'])
            old=prior.get(k)
            if old is None:
                # The current bar could precede first projection: never score it as a break or retest.
                s=dict(firstObservedAt=at,leftCensored=not continuous,lastSide=now,armed=now==original(z),breakAt=None,separatedAt=None,retestAt=None,retestOutcome=None,breakCount=0)
            else:
                s=dict(old)
                hit=bar['high']>=z['lower'] and bar['low']<=z['upper']
                if s['breakAt'] is not None:
                    if s['retestAt'] is None and s['separatedAt'] is not None and hit and s['lastSide']==beyond(z):
                        s['retestAt']=at
                    if s['retestAt'] is not None and s['retestOutcome'] is None and now!='INSIDE':
                        s['retestOutcome']='BEYOND' if now==beyond(z) else 'ORIGINAL'
                    if now==original(z):
                        s.update(armed=True,breakAt=None,separatedAt=None,retestAt=None,retestOutcome=None)
                    elif now==beyond(z) and not hit and s['separatedAt'] is None:
                        s['separatedAt']=at
                elif s['armed'] and now==beyond(z):
                    s.update(breakAt=at,separatedAt=None,retestAt=None,retestOutcome=None,breakCount=s['breakCount']+1)
                elif now==original(z):
                    s['armed']=True
                s['lastSide']=now
            state='RETEST_BEYOND' if s['retestOutcome']=='BEYOND' else 'BREAK_OBSERVED' if s['breakAt'] is not None else 'ORIGINAL_SIDE_OBSERVED' if s['armed'] else 'UNRESOLVED'
            s['state']=state
            new[k]=s
        self.last=at
        self.scope=scope
        self.states=new
        return [{**z,**new[k],'observedAgeHours':(at-new[k]['firstObservedAt'])/3600000,'evidenceAgeHours':(at-z['knownAt'])/3600000,'touchAgeHours':(at-z['lastTouchAt'])/3600000 if z.get('lastTouchAt') is not None else None} for k,z in current.items()]
def describe(zones,price,target):
    # Long only. Distinguish original resistance from observed retest above former resistance.
    assert 0<price<target
    res=[z for z in zones if z['role']=='RESISTANCE' and z['lower']<=target and z['upper']>=price]
    reversed_support=[z for z in zones if z['role']=='RESISTANCE' and z['state']=='RETEST_BEYOND' and z['upper']<price]
    def detail(z):
        return {k:z.get(k) for k in ('id','state','touches','observedAgeHours','evidenceAgeHours','touchAgeHours','leftCensored','breakCount')}
    return {'originalObstacleCount':len(res),'unresolvedObstacleCount':sum(z['state']=='UNRESOLVED' for z in res),'observedReclaimedSideCount':sum(z['state']=='ORIGINAL_SIDE_OBSERVED' for z in res),'retestedFormerResistanceBehind':len(reversed_support),'nearestOriginalObstacle':detail(min(res,key=lambda z:max(0,z['lower']-price))) if res else None}
