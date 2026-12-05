import unittest
from lifecycle import ZoneLife,describe,STEP
Z={'id':'r','role':'RESISTANCE','lower':100,'upper':101,'knownAt':0,'visibleAt':1000,'touches':2,'lastTouchAt':0}
def bar(i,lo,hi,c):return dict(closedAt=i*STEP,open=c,low=lo,high=hi,close=c)
def obs(m,i,lo,hi,c,zones=None,scope='BTC'):
    return m.observe(i*STEP+1000,scope,bar(i,lo,hi,c),[Z] if zones is None else zones)
class TestLife(unittest.TestCase):
    def test_no_retroactive_break(self):
        m=ZoneLife();a=obs(m,0,98,104,103)[0]
        self.assertEqual(a['state'],'UNRESOLVED');self.assertTrue(a['leftCensored'])
        self.assertIsNone(a['breakAt'])
    def test_observed_break_separation_retest_reclaim(self):
        m=ZoneLife();obs(m,0,98,99,99)
        a=obs(m,1,99,103,102)[0];self.assertEqual(a['state'],'BREAK_OBSERVED')
        a=obs(m,2,102,104,103)[0];self.assertIsNotNone(a['separatedAt'])
        a=obs(m,3,100.5,104,103)[0];self.assertEqual(a['state'],'RETEST_BEYOND')
        self.assertEqual(describe([a],103,105)['retestedFormerResistanceBehind'],1)
        a=obs(m,4,98,103,99)[0];self.assertEqual(a['state'],'ORIGINAL_SIDE_OBSERVED');self.assertEqual(a['breakCount'],1)
    def test_gap_removal_and_geometry_change(self):
        m=ZoneLife();obs(m,0,98,99,99);obs(m,1,99,103,102)
        a=obs(m,3,102,104,103)[0];self.assertIsNone(a['breakAt']);self.assertTrue(a['leftCensored'])
        obs(m,4,102,104,103,[])
        a=obs(m,5,102,104,103)[0];self.assertEqual(a['observedAgeHours'],0)
        a=obs(m,6,102,104,103,[dict(Z,upper=101.2)])[0];self.assertEqual(a['observedAgeHours'],0)
    def test_scope_and_future(self):
        m=ZoneLife();obs(m,0,98,99,99);a=obs(m,1,99,103,102,scope='ETH')[0]
        self.assertIsNone(a['breakAt'])
        with self.assertRaises(AssertionError):obs(m,2,102,104,103,[dict(Z,visibleAt=99999999)])
    def test_prefix_stability(self):
        m=ZoneLife();a=obs(m,0,98,99,99)[0];obs(m,1,99,103,102);self.assertEqual(a['breakCount'],0)
if __name__=='__main__':unittest.main()
