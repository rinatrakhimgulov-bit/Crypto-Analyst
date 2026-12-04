import unittest,numpy as np
from selective_profiles import profile,flags
class Test(unittest.TestCase):
    def test_flags(self):
        p={'volume':True,'wick':True}
        self.assertEqual(flags(p,'DOWN'),{'CONTROL':True,'VOLUME':True,'WICK_DOWN':True,'BOTH_DOWN':True})
        self.assertFalse(flags(p,'UP')['WICK_DOWN'])
    def test_causal_mirror(self):
        close=np.array([100.]*25+[100.-i for i in range(15)]+[85.]*8)
        o=np.r_[close[0],close[:-1]]
        a=np.column_stack([o,np.maximum(o,close)+.2,np.minimum(o,close)-.4,close,np.ones(len(o))])
        i=40
        p=profile(a,i,1);self.assertIsNotNone(p)
        self.assertEqual(p,profile(a[:i+1],i,1))
        b=a.copy();b[:,0]=200-a[:,0];b[:,1]=200-a[:,2];b[:,2]=200-a[:,1];b[:,3]=200-a[:,3]
        q=profile(b,i,-1);self.assertIsNotNone(q)
        self.assertEqual(p['volume'],q['volume']);self.assertEqual(p['wick'],q['wick'])
        self.assertAlmostEqual(p['structural']+q['structural'],200,places=3)
if __name__=='__main__':unittest.main()
