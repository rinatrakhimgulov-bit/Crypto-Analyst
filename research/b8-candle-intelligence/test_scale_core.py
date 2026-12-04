import unittest
from scale_core import ScaleCore,ARMS
from target_core import Target
from patterns import Bar
S='OKX:TEST'
def rows():
    for i in range(150):
        o,c=(100,99) if i<30 else (99,97) if i<60 else (98,99) if i<90 else (99,101)
        yield Bar(i*1000,o,max(o,c),min(o,c),c,1,c)
def run(mode,opposed=(),n=150):
    c=ScaleCore(Target('LONG',120),scope=S,available_at=0,mode=mode)
    out=[]
    for b in list(rows())[:n]:
        at=b.ts+1500
        f={k:dict(closedAt=b.ts+1000,availableAt=at,status='VALID',dynamics={'net':-1 if k in opposed else 1,'volume':{'volumeBodyBalance':-1 if k in opposed else 1}},anatomy={'closeLocation':.8}) for k in (30,15,5,1)}
        out.append(c.observe(b,dict(at=at,sourceAt=at,scope=S,version='b8-core-r1',decisionAuthority='NONE',frames=f)))
    return out
class Test(unittest.TestCase):
    def test_equal(self):
        z=[run(m) for m in ARMS];self.assertTrue(any(x['proposal'] for x in z[0]))
        for a in z:self.assertEqual([(i,x['proposal']['stop']) for i,x in enumerate(a) if x['proposal']],[(i,x['proposal']['stop']) for i,x in enumerate(z[0]) if x['proposal']])
    def test_selected(self):
        self.assertTrue(any(x['proposal'] for x in run('30S',(15,5,1))))
        self.assertFalse(any(x['proposal'] for x in run('30S_15S',(15,5,1))))
        self.assertTrue(any(x['proposal'] for x in run('30S_15S',(5,1))))
        self.assertFalse(any(x['proposal'] for x in run('ALL',(1,))))
    def test_prefix(self):self.assertEqual(run('ALL',n=120),run('ALL')[:120])
    def test_causal(self):self.assertFalse(any(x['proposal'] for x in run('30S')[:119]))
if __name__=='__main__':unittest.main()
