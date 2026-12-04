import unittest
from core import CandleCore,FRAMES,N,motion
from patterns import Bar
S='OKX:BTCUSDT'
def seed(t=0):
    return [Bar(t-(N-i)*60000,100,103,98,101,60,6060) for i in range(N)]
def b(i,o=100,h=103,l=99,c=102,v=2):
    return Bar(i*1000,o,h,l,c,v,v*c)
def run(core,rows):
    return [core.observe(x,scope=S,at=x.ts+1500,available_at=x.ts+1500) for x in rows]
class CoreTest(unittest.TestCase):
    def make(self):
        c=CandleCore(S);c.seed_minutes(seed());return c
    def test_grid(self):
        c=self.make();a=run(c,[b(i) for i in range(60)])
        for i,x in enumerate(a):
            self.assertEqual(x['minute']['elapsed'],i+1)
            self.assertEqual(x['minute']['status'],'CONFIRMED' if i==59 else 'FORMING')
            self.assertEqual(x['updatedFrames'],[s for s in FRAMES if (i+1)%s==0])
            self.assertTrue(all(f is None or f['availableAt']<=x['at'] for f in x['frames'].values()))
        self.assertEqual(a[-1]['minute']['dynamics']['volume']['totalBase'],120)
    def test_prefix(self):
        rows=[b(i,c=101+i%2) for i in range(80)]
        x=run(self.make(),rows);y=run(self.make(),rows[:35]);self.assertEqual(x[:35],y)
    def test_isolation(self):
        c=self.make();x=run(c,[b(0)])[0];x['minute']['patterns']['FAKE']=9
        y=run(c,[b(1)])[0];self.assertNotIn('FAKE',y['minute']['patterns'])
    def test_scope_and_finality(self):
        for kw in [dict(scope='ETH',at=1500,available_at=1500),dict(scope=S,at=1500,available_at=1501),dict(scope=S,at=1500,available_at=999),dict(scope=S,at=1500,available_at=1500,confirmed=False)]:
            with self.assertRaises(ValueError):self.make().observe(b(0),**kw)
    def test_gap(self):
        c=self.make();run(c,[b(0)])
        with self.assertRaises(ValueError):run(c,[b(2)])
    def test_no_trade(self):
        c=self.make();x=run(c,[b(0,100,100,100,100,0)])[0]
        self.assertEqual(x['minute']['state'],'NO_TRADES');self.assertEqual(x['minute']['patterns'],{})
        y=run(c,[b(1,101,103,101,102,2)])[0]
        self.assertEqual(y['minute']['dynamics']['net'],1)
        self.assertEqual(y['minute']['dynamics']['volume']['activeSeconds'],1)
    def test_motion_expansion_contraction_cross(self):
        a=run(self.make(),[b(0,100,103,99,102),b(1,102,104,101,103),b(2,103,104,100,101),b(3,101,102,98,99)])
        self.assertEqual([x['minute']['state'] for x in a],['INITIAL','BODY_EXPANSION','BODY_CONTRACTION','OPEN_CROSS'])
    def test_authority(self):
        x=run(self.make(),[b(0)])[0];self.assertEqual(x['decision'],'WAIT');self.assertEqual(x['decisionAuthority'],'NONE')
    def test_reset_after_minute(self):
        a=run(self.make(),[b(i) for i in range(61)])
        self.assertEqual(a[-1]['minute']['elapsed'],1)
        self.assertEqual(a[-1]['minute']['stateRunSeconds'],1)
        self.assertTrue(all(e['at']>=61500 for e in a[-1]['minute']['eventMemory']))
    def test_no_future_normalization(self):
        a=motion([b(0)],seed());self.assertEqual(a['volumeRateRelative'],2/60)
if __name__=='__main__':unittest.main()
