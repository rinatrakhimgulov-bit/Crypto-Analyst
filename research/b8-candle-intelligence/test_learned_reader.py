import unittest,numpy as np
from patterns import Bar
from learned_reader import feature_matrix,signed_features,structural
class Test(unittest.TestCase):
    def test_future_invariance(self):
        bars=[Bar(i*60000,100+i*.01,101+i*.01,99+i*.01,100.1+i*.01,100+i,10000+i) for i in range(310)]
        a,p=feature_matrix(bars)
        x=signed_features(a,p,260,250,'LONG',120)
        b,q=feature_matrix(bars[:261])
        np.testing.assert_array_equal(x,signed_features(b,q,260,250,'LONG',120))
        self.assertEqual(structural(a,260,'LONG'),structural(b,260,'LONG'))
    def test_finite(self):
        b=[Bar(i*60000,100,100,100,100,0,0) for i in range(270)]
        a,p=feature_matrix(b);self.assertTrue(np.all(np.isfinite(signed_features(a,p,260,250,'SHORT',90))))
if __name__=='__main__':unittest.main()
