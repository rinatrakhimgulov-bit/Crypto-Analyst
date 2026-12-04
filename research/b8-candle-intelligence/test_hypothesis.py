import unittest
from hypothesis import B7Plan,HypothesisObserver,oriented_patterns
from patterns import Bar
S='OKX:BTCUSDT'
def p(side='LONG'):
    return B7Plan('test',S,side,-1000,0,1500,100,95 if side=='LONG' else 105,110 if side=='LONG' else 90)
def candle(i,o,c,h=None,l=None,v=1):
    return Bar(i*1000,o,max(o,c) if h is None else h,min(o,c) if l is None else l,c,v,v*c)
def snapshot(b,net=None):
    a=b.ts+1500;f=None
    if net is not None:f=dict(closedAt=b.ts+1000,availableAt=a,dynamics={'net':net,'velocity':net/5},patterns={'CDLENGULFING':100,'CDLDOJI':100},anatomy={'lowerFraction':.6,'upperFraction':.1,'closeLocation':.8})
    return dict(version='b8-core-r1',scope=S,at=a,sourceAt=a,status='VALID',decisionAuthority='NONE',frames={5:f},minute={'availableAt':a,'dynamics':{},'patterns':{}})
def observe(o,b,n=None):return o.observe(b,snapshot(b,n))
class Test(unittest.TestCase):
    def test_plan_frozen(self):
        plan=p();o=HypothesisObserver(plan);r=observe(o,candle(0,100,99));r['plan']['target']=200
        self.assertEqual(o.plan.target,110)
    def test_rr_and_mirror(self):
        a=observe(HypothesisObserver(p()),candle(0,100,99))
        b=observe(HypothesisObserver(p('SHORT')),candle(0,100,101))
        self.assertEqual(a['rrAtObservedPrice'],b['rrAtObservedPrice'])
        self.assertEqual(a['rrAtObservedPrice'],2.75)
    def test_no_retarget(self):
        r=observe(HypothesisObserver(p()),candle(0,100,101))
        self.assertFalse(r['eligibleGeometry']);self.assertEqual(r['plan']['target'],110)
    def test_terminal_dual(self):
        o=HypothesisObserver(p());r=observe(o,candle(0,100,100,110,95))
        self.assertEqual(r['terminal'],'INVALIDATED');self.assertFalse(r['researchReady']);self.assertEqual(r['firstStop'],0);self.assertEqual(r['firstTarget'],0)
    def test_post_stop_research_only(self):
        o=HypothesisObserver(p());observe(o,candle(0,100,95));r=observe(o,candle(1,95,110))
        self.assertEqual(r['terminal'],'INVALIDATED');self.assertEqual(r['firstTarget'],1000);self.assertFalse(r['researchReady'])
    def test_target_before_entry(self):
        r=observe(HypothesisObserver(p()),candle(0,100,110))
        self.assertEqual(r['terminal'],'TARGET_REACHED');self.assertFalse(r['eligibleGeometry'])
    def test_phase_sequence(self):
        o=HypothesisObserver(p());r=None
        for i in range(20):
            r=observe(o,candle(i,99,99),{4:-2,9:-1,14:1,19:1}.get(i))
            if i==9:self.assertEqual(r['phase'],'ADVERSE_WEAKENING')
        self.assertEqual(r['phase'],'RECOVERY_OBSERVED');self.assertTrue(r['researchReady']);self.assertEqual(r['decision'],'WAIT')
    def test_no_trade_carry(self):
        r=observe(HypothesisObserver(p()),candle(0,95,95,v=0));self.assertIsNone(r['terminal']);self.assertFalse(r['eligibleGeometry'])
    def test_scope_and_future(self):
        b=candle(0,100,100);s=snapshot(b);s['scope']='ETH'
        with self.assertRaises(ValueError):HypothesisObserver(p()).observe(b,s)
        s=snapshot(b,1);s['frames'][5]['availableAt']+=1
        with self.assertRaises(ValueError):HypothesisObserver(p()).observe(b,s)
    def test_gap(self):
        o=HypothesisObserver(p());observe(o,candle(0,100,100))
        with self.assertRaises(ValueError):observe(o,candle(2,100,100))
    def test_patterns(self):
        a=oriented_patterns({'CDLENGULFING':100,'CDLDOJI':100,'CDLEVENINGSTAR':-100},-1)
        self.assertEqual(a['aligned'],{'CDLEVENINGSTAR':-100});self.assertEqual(a['opposed'],{'CDLENGULFING':100});self.assertEqual(a['unclassified'],{'CDLDOJI':100})
    def test_bad_plan(self):
        with self.assertRaises(ValueError):B7Plan('x',S,'LONG',-1000,0,1500,100,95,105)
if __name__=='__main__':unittest.main()
