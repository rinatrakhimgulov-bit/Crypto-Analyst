import unittest
from minute_analyst import Forecast, N
from sequence_analyst import SequenceAnalyst,PositionSequence,managed_evaluate
from patterns import Bar
S='OKX:TEST'
def bar(i,o,h,l,c,v=100):return Bar(i*60000,o,h,l,c,v,v*c)
def make(side='LONG',target=120):
    return SequenceAnalyst(Forecast(side,target),scope=S,available_at=0,history=[bar(i,100,101,99,100) for i in range(-N,0)])
def see(c,b):return c.observe(b,elapsed=60,at=b.ts+60500,scope=S)
class Test(unittest.TestCase):
    def test_single_reversal_not_entry(self):
        c=make()
        for b in [bar(0,100,101,95,96),bar(1,96,99,94,98)]:
            self.assertIsNone(see(c,b)['proposal'])
    def test_direct_and_mirror(self):
        a=make();d=make('SHORT',80)
        for i,b in enumerate([bar(0,100,102,100,101),bar(1,101,103,101,102),bar(2,102,105,102,104)]):
            x=see(a,b);y=see(d,bar(i,200-b.o,200-b.l,200-b.h,200-b.c))
            self.assertEqual(bool(x['proposal']),bool(y['proposal']))
        self.assertIsNotNone(x['proposal']);self.assertAlmostEqual(x['proposal']['rr'],2)
    def test_position_exit_delayed(self):
        p=dict(side='LONG',entry=100,stop=95,target=110,rr=2)
        bars=[bar(0,100,104,100,104),bar(1,104,104,102,103),bar(2,103,103,101,102),bar(3,102,102,100,101),bar(4,101,102,100,101),bar(5,101,102,100,101)]
        r=managed_evaluate(p,0,{b.ts:b for b in bars})
        self.assertEqual(r['result'],'EARLY_EXIT');self.assertEqual(r['exitBar'],300000)
    def test_stop_first(self):
        p=dict(side='LONG',entry=100,stop=95,target=110,rr=2)
        r=managed_evaluate(p,0,{0:bar(0,100,111,94,102)})
        self.assertEqual(r['result'],'SL');self.assertTrue(r['ambiguous'])
    def test_target_before_entry(self):
        self.assertIsNone(see(make(target=101),bar(0,100,102,99,100))['proposal'])
if __name__=='__main__':unittest.main()
