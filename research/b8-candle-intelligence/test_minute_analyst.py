import unittest
from dataclasses import FrozenInstanceError
from minute_analyst import Forecast,MinuteAnalyst,trade_plan,N
from patterns import Bar
S='OKX:TEST'
def bar(i,o,h,l,c,v=100):return Bar(i*60000,o,h,l,c,v,v*c)
def hist():return [bar(i,100,101,99,100) for i in range(-N,0)]
def make(side='LONG',target=120):return MinuteAnalyst(Forecast(side,target),scope=S,available_at=0,history=hist())
def see(c,b,k=60):return c.observe(b,elapsed=k,at=b.ts+k*1000+500,scope=S)
class Test(unittest.TestCase):
    def test_contract(self):
        f=Forecast('LONG',120)
        with self.assertRaises(TypeError):Forecast('LONG',120,90)
        with self.assertRaises(FrozenInstanceError):f.target=130
    def test_exact_rr(self):
        a=trade_plan(Forecast('LONG',120),100,95);b=trade_plan(Forecast('SHORT',80),100,105)
        self.assertEqual(a['rr'],2);self.assertEqual(b['rr'],2);self.assertEqual(a['stop'],90);self.assertEqual(b['stop'],110)
        self.assertIsNone(trade_plan(Forecast('LONG',104),100,95))
    def test_rejection_sequence(self):
        c=make()
        a=see(c,bar(0,100,101,96,97))
        b=see(c,bar(1,97,100,94,99))
        z=see(c,bar(2,99,103,98,102))
        self.assertIsNone(a['proposal']);self.assertIsNone(b['proposal']);self.assertIsNotNone(b['localSetup'])
        self.assertIsNotNone(z['proposal']);self.assertEqual(z['proposal']['target'],120)
    def test_prefix_no_confirmed_anchor(self):
        c=make();see(c,bar(0,100,101,96,97))
        a=see(c,bar(1,97,100,94,99,50),30)
        self.assertIsNone(a['localSetup']);self.assertIsNone(a['proposal'])
        z=see(c,bar(1,97,100,94,99,100))
        self.assertIsNotNone(z['localSetup'])
    def test_target_terminal(self):
        c=make(target=101);a=see(c,bar(0,100,102,99,100))
        self.assertEqual(a['terminal'],'TARGET_REACHED');self.assertIsNone(a['proposal'])
    def test_gap(self):
        with self.assertRaises(ValueError):see(make(),bar(1,100,101,99,100))
    def test_prefix_reject(self):
        c=make();see(c,bar(0,100,101,99,100,50),30)
        with self.assertRaises(ValueError):see(c,bar(0,100,100,99,100,100))
    def test_future(self):
        with self.assertRaises(ValueError):make().observe(bar(0,100,101,99,100),elapsed=60,at=59000,scope=S)
    def test_determinism(self):
        a=[bar(0,100,101,96,97),bar(1,97,100,94,99),bar(2,99,103,98,102)]
        c=make();d=make();self.assertEqual([see(c,b) for b in a],[see(d,b) for b in a])
if __name__=='__main__':unittest.main()
