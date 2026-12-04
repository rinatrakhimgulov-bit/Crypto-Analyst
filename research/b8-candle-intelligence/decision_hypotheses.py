"""R10b causal candidate state machines; research only. Signed price makes both sides symmetric."""
from statistics import median
from dataclasses import dataclass
@dataclass(frozen=True)
class Event:
    kind:str
    structural:float # signed adverse extremum
    level:float
    i:int
class Reader:
    def __init__(self):
        self.corr=None;self.pause=None;self.cooldown=-1
    def step(self,i,a,scale):
        # a consists of signed (open, high, low, close, volume). Only a[:i+1] is read.
        b=a[i];o,h,l,c,v=b;events=[]
        if i<40 or v<=0 or scale<=0:return events
        # A prior correction can be identified before the rejection, not in retrospect.
        prior=any(a[i-1][3]-a[i-1-n][3]<=-2*scale for n in (5,10,20))
        if self.corr:
            q=self.corr
            if i-q['start']>20 or (q['reject'] is not None and l<q['extreme']):
                if q['break'] is not None:events.append(Event('FAIL',q['extreme'],q['level'],i))
                self.corr=None;self.cooldown=i+3
            elif q['break'] is not None:
                if i==q['break']+1:
                    if c>q['level']:events.append(Event('CORR_CONFIRM',q['extreme'],q['level'],i))
                    else:events.append(Event('FAIL',q['extreme'],q['level'],i))
                    self.corr=None;self.cooldown=i+3
            else:
                q['extreme']=min(q['extreme'],l)
                # Control: a simple return through the level set at correction onset.
                if not q['control'] and c>q['controlLevel']:
                    events.append(Event('CONTROL',q['extreme'],q['controlLevel'],i));q['control']=True
                if q['reject'] is not None and i>q['reject'] and c>q['level']:
                    q['break']=i;events.append(Event('CORR_BREAK',q['extreme'],q['level'],i))
                elif q['reject'] is None:
                    prev=min(x[2] for x in a[i-5:i])
                    if l<prev:
                        q['attempt']=(i,prev,max(x[1] for x in a[i-3:i]))
                    p=q.get('attempt')
                    if p and i-p[0]<=1 and c>p[1]:
                        q['reject']=i;q['level']=p[2]
        if self.corr is None and prior and i>self.cooldown:
            self.corr=dict(start=i,extreme=l,controlLevel=max(x[1] for x in a[i-3:i]),control=False,reject=None,break_=None)
            self.corr['break']=None
            prev=min(x[2] for x in a[i-5:i])
            if l<prev:
                self.corr['attempt']=(i,prev,max(x[1] for x in a[i-3:i]))
                if c>prev:self.corr.update(reject=i,level=self.corr['attempt'][2])
        # Five-bar impulse, followed by 3–5 bars of compression; observe break only after pause.
        if self.pause:
            q=self.pause;n=i-q['end']-1
            if n>5 or l<q['floor']:
                self.pause=None
            elif n>=3:
                pause=a[q['end']+1:i]
                level=max(x[1] for x in pause)
                if c>level and sum(x[1]-x[2] for x in pause)/n<q['range']:
                    events.append(Event('CONT',min(x[2] for x in pause),level,i));self.pause=None
        if self.pause is None:
            impulse=a[i-4:i+1];move=c-a[i-5][3]
            if move>=2*scale:
                self.pause=dict(end=i,floor=c-move/2,range=sum(x[1]-x[2] for x in impulse)/5)
        return events
