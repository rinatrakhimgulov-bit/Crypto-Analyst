import unittest
from dataclasses import FrozenInstanceError
from target_core import Target,TargetCore
from patterns import Bar
S='OKX:BTCUSDT'
def bar(i,o,c,h=None,l=None):
    return Bar(i*1000,o,max(o,c) if h is None else h,min(o,c) if l is None else l,c,1,c)
def snap(b):
    at=b.ts+1500
    f=dict(closedAt=b.ts+1000,availableAt=at,dynamics={'net':b.c-b.o,'volume':{'volumeBodyBalance':1},'volumeRateRelative':1},anatomy={'closeLocation':.9},patterns={})
    return dict(scope=S,version='b8-core-r1',decisionAuthority='NONE',sourceAt=at,at=at,status='VALID',frames={1:f,5:f,30:f},minute={'patterns':{}})
def feed(c,rows):
    return [c.observe(b,snap(b)) for b in rows]
def sequence():
    # 15s left adverse, mid lower, right recovery, then breakout after confirmation.
    out=[]
    for i in range(60):
        o,c=(100,99) if i<15 else (99,97) if i<30 else (98,99) if i<45 else (99,102)
        out.append(bar(i,o,c))
    return out
class Test(unittest.TestCase):
    def make(self,side='LONG',target=120,mode='STRUCTURE'):
        return TargetCore(Target(side,target),scope=S,available_at=0,mode=mode)
    def test_contract(self):
        with self.assertRaises(TypeError):Target('LONG',120,95)
        t=Target('LONG',120)
        with self.assertRaises(FrozenInstanceError):t.target=130
    def test_causal_pivot(self):
        a=feed(self.make(),sequence())
        self.assertTrue(all(x['localSetup'] is None for x in a[:44]))
        self.assertIsNotNone(a[44]['localSetup'])
        self.assertTrue(all(x['proposal'] is None for x in a[:54]))
        self.assertIsNotNone(a[54]['proposal'])
        self.assertLess(a[54]['proposal']['stop'],97)
        self.assertEqual(a[54]['proposal']['target'],120)
    def test_mirror(self):
        a=feed(self.make(),sequence())
        rows=[bar(i,200-b.o,200-b.c,200-b.l,200-b.h) for i,b in enumerate(sequence())]
        z=feed(self.make('SHORT',80),rows)
        self.assertAlmostEqual(a[54]['proposal']['rr'],z[54]['proposal']['rr'])
        self.assertEqual(z[54]['proposal']['side'],'SHORT')
    def test_prefix(self):
        a=feed(self.make(),sequence());z=feed(self.make(),sequence()[:45]);self.assertEqual(a[:45],z)
    def test_target_terminal(self):
        c=self.make(target=101)
        a=feed(c,[bar(0,100,102),bar(1,102,99)])
        self.assertEqual(a[1]['terminal'],'TARGET_REACHED');self.assertIsNone(a[1]['proposal'])
    def test_local_break_not_target(self):
        c=self.make();feed(c,sequence()[:45])
        z=feed(c,[bar(45,99,95)])[0]
        self.assertIsNone(z['localSetup']);self.assertIsNone(z['terminal'])
    def test_scope_and_gap(self):
        c=self.make();feed(c,[bar(0,100,99)])
        with self.assertRaises(ValueError):feed(c,[bar(2,99,98)])
        b=bar(1,99,98);s=snap(b);s['scope']='ETH'
        with self.assertRaises(ValueError):c.observe(b,s)
    def test_rr_gate(self):
        a=feed(self.make(target=104),sequence())
        self.assertTrue(all(x['proposal'] is None for x in a))
    def test_no_live_authority(self):
        a=feed(self.make(),sequence())
        self.assertTrue(all(x['decision']=='WAIT' and x['decisionAuthority']=='NONE' for x in a))
if __name__=='__main__':unittest.main()
