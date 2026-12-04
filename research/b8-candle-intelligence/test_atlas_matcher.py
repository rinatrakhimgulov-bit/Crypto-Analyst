import unittest
from patterns import Bar
from atlas_matcher import Atlas,Observer,features,M
def b(i,o,h,l,c,v=100):return Bar(i*M,o,h,l,c,v,v*c)
def hist():return [b(i,100,103,97,100) for i in range(-21,0)]
class Test(unittest.TestCase):
    def test_profiles(self):
        a=Atlas();self.assertEqual(len(a.data['profiles']),25)
        self.assertEqual(len({x['id'] for x in a.data['profiles']}),25)
    def test_every_illustration_matches(self):
        a=Atlas()
        for p in a.data['profiles']:
            bars=p['illustration'];start=bars[0][0]
            h=[b(i,start,start+3,start-3,start) for i in range(-21,0)]
            h += [b(i,*r) for i,r in enumerate(bars)]
            self.assertIn(p['id'],[m['id'] for m in a.match(h,'LONG')['matches']],p['id'])
    def test_mirror(self):
        h=hist()+[b(0,100,111,99,110,150)]
        q=[b(x.ts//M,220-x.o,220-x.l,220-x.h,220-x.c,x.v) for x in h]
        a=Atlas();x=a.match(h,'LONG');y=a.match(q,'SHORT')
        self.assertEqual([m['id'] for m in x['matches']],[m['id'] for m in y['matches']])
        self.assertIn('A01',[m['id'] for m in x['matches']])
    def test_causal(self):
        a=Observer(hist(),'LONG',0)
        with self.assertRaises(ValueError):a.observe(b(0,100,111,99,110),60000)
        x=a.observe(b(0,100,111,99,110),60500)
        self.assertIn('A01',x['activated'])
        y=a.observe(b(1,110,111,99,100),120500)
        self.assertIn('A01',y['deactivated'])
        self.assertEqual(x['decisionAuthority'],'NONE')
    def test_zero_range(self):
        self.assertEqual(Atlas().match(hist()+[b(0,100,100,100,100,0)],'LONG')['status'],'UNKNOWN')
    def test_shift(self):
        h=hist()+[b(i,100-i*2,101-i*2,97-i*2,98-i*2) for i in range(5)]
        h += [b(i,90+(i-5)*2,93+(i-5)*2,89+(i-5)*2,92+(i-5)*2) for i in range(5,10)]
        self.assertIn('H04',[m['id'] for m in Atlas().match(h,'LONG')['matches']])
if __name__=='__main__':unittest.main()
