import unittest
from execution import *
def b(t,o,h,l,c,v=1):return Bar(t,o,h,l,c,v,v*c)
class Test(unittest.TestCase):
    def test_fill_lag(self):
        self.assertEqual(next_second(1500),2000)
        self.assertEqual(next_second(2000),3000)
    def test_geometry(self):
        self.assertEqual(geometry('LONG',100,95,110),2)
        self.assertEqual(geometry('SHORT',100,105,90),2)
        self.assertIsNone(geometry('LONG',94,95,110))
    def test_dual(self):
        x=evaluate('LONG',100,95,110,0,{0:b(0,100,110,95,100)}, {})
        self.assertEqual(x['result'],'SL');self.assertTrue(x['ambiguous'])
    def test_resolution(self):
        sec={t:b(t,100,101,99,100) for t in range(58000,60000,1000)}
        x=evaluate('LONG',100,95,110,58000,sec,{60000:b(60000,100,110,99,109)})
        self.assertEqual(x['result'],'TP');self.assertEqual(x['exitResolution'],60000)
        self.assertAlmostEqual(x['net'],2-((100+110)*.0005+100*.0005)/5)
    def test_gap_stop(self):
        x=evaluate('SHORT',100,105,90,0,{0:b(0,107,108,106,107)}, {})
        self.assertEqual(x['exit'],107)
    def test_no_timeout(self):
        x=evaluate('LONG',100,95,110,0,{0:b(0,100,101,99,100)}, {})
        self.assertEqual(x['result'],'UNRESOLVED_DATA');self.assertNotIn('net',x)
    def test_zero_trade(self):
        self.assertEqual(touched(b(0,95,95,95,95,0),'LONG',95,110),(None,False))
    def test_selection(self):
        a=[dict(at=i,route='x',side='LONG' if i<5 else 'SHORT') for i in range(10)]
        self.assertEqual([x['at'] for x in select_cases(a,'4')],[0,1,5,6])
        self.assertEqual(len(select_cases(a,'all')),10)
if __name__=='__main__':unittest.main()
