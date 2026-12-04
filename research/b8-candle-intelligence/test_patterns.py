import unittest
from patterns import *
def data(n=180,step=1000):
    return [Bar(i*step,100+i%7,103+i%7,99+i%7,101+i%7,2,200) for i in range(n)]
class Tests(unittest.TestCase):
    def test_catalog(self):
        self.assertEqual(len(CATALOG),61)
        a=data()
        x=catalog(a,1000)
        self.assertTrue(all(len(y)==len(a) for y in x.values()))
        self.assertIn('CDLENGULFING',x)
    def test_causal(self):
        a=data();x=catalog(a,1000);y=catalog(a[:100],1000)
        for k in CATALOG:np.testing.assert_array_equal(x[k][:100],y[k])
    def test_geometry(self):
        x=measure(Bar(0,100,105,95,103,10,1000),data())
        self.assertEqual(x['body'],3);self.assertEqual(x['upper'],2);self.assertEqual(x['lower'],5)
        self.assertAlmostEqual(x['bodyFraction']+x['upperFraction']+x['lowerFraction'],1)
        self.assertEqual(x['volumeRelative'],5)
    def test_flat(self):
        x=measure(Bar(0,100,100,100,100,0,0),data())
        self.assertIsNone(x['bodyFraction'])
    def test_aggregate(self):
        a=data(60)
        for step in (5000,15000,30000,60000):
            x=aggregate(a,step)
            self.assertEqual(combine(x),combine(a))
    def test_no_trade_aggregation(self):
        a=[Bar(0,100,100,100,100,0,0),Bar(1000,101,103,101,102,2,204),Bar(2000,102,102,102,102,0,0)]
        self.assertEqual(combine(a),Bar(0,101,103,101,102,2,204))
        self.assertEqual(combine(a[:1]),Bar(0,100,100,100,100,0,0))
        with self.assertRaises(ValueError):combine([Bar(0,100,101,100,101,0,0)])
    def test_gap(self):
        with self.assertRaises(ValueError):aggregate(data()[:5]+data()[6:],5000)
    def test_early(self):
        h=data(100,60000);t=6000000
        a=[Bar(t+b.ts,b.o,b.h,b.l,b.c,b.v,b.q) for b in data(60)]
        x=read_prefix(h,a,t,15,t+15500)
        self.assertEqual(x,read_prefix(h,a[:15],t,15,t+15500))
        self.assertEqual(x['state'],'FORMING')
        self.assertEqual(read_prefix(h,a,t,60,t+60500)['state'],'CONFIRMED')
        with self.assertRaises(ValueError):read_prefix(h,a,t,15,t+15499)
    def test_no_authority(self):
        self.assertEqual(measure(data()[0],data())['decisionAuthority'],'NONE')
if __name__=='__main__':unittest.main()
