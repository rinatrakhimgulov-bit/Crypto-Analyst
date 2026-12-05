import unittest
from matched import compare
def make(i,phase,h1,memory):
    return dict(symbol='BTCUSDT',period='2026-04-06',at=1775433600000+i*300000,entryAt=1775433600000+(i+1)*300000,exitAt=1775433600000+(i+2)*300000,route='EARLY_5M',entry=100,target=101.2,grossReturn=.012 if i%2==0 else -.01,outcome='TP' if i%2==0 else 'TIME',cycle={'variants':{'phaseOnly':phase,'phaseH1':h1,'phaseMemory':memory,'prior72Against':False}})
class MatchedTests(unittest.TestCase):
    def setUp(self):self.q=[make(i,i<8,i<4,i<2) for i in range(12)]
    def test_equal_counts_and_repeatable(self):
        a=compare(self.q,'phaseH1','phaseOnly',40)
        self.assertEqual(a['observed']['eligible'],4)
        self.assertEqual(a['pool']['eligible'],8)
        self.assertEqual(a['control']['executed']['mean'],4)
        self.assertEqual(a['selectedFromNontrivialStrata'],4)
        self.assertEqual(a,compare(list(reversed(self.q)),'phaseH1','phaseOnly',40))
    def test_empty(self):self.assertEqual(compare(self.q,'prior72Against','baseline',10)['reason'],'EMPTY_SELECTION')
    def test_no_randomizable(self):self.assertEqual(compare(self.q[:2],'phaseMemory','phaseH1',10)['reason'],'NO_RANDOMIZABLE_STRATA')
    def test_non_nested(self):
        with self.assertRaises(AssertionError):compare([make(0,False,True,True)],'phaseH1','phaseOnly',10)
if __name__=='__main__':unittest.main()
