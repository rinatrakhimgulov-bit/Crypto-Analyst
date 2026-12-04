import unittest
from decision_hypotheses import Reader
class Test(unittest.TestCase):
    def test_confirm_and_failure(self):
        for close,expected in [(103,'CORR_CONFIRM'),(99,'FAIL')]:
            a=[(100,101,99,100,1)]*41
            # directly seed state to isolate confirmation chronology
            r=Reader();r.corr={'start':40,'extreme':95,'controlLevel':101,'control':True,'reject':40,'level':101,'break':None}
            a.append((100,104,99,103,1))
            self.assertEqual([x.kind for x in r.step(41,a,1)],['CORR_BREAK'])
            a.append((103,104,98,close,1))
            self.assertEqual([x.kind for x in r.step(42,a,1) if x.kind!='CONT'],[expected])
    def test_no_future_read(self):
        a=[(100,101,99,100,1)]*45
        r=Reader();q=Reader()
        for i in range(40,45):self.assertEqual(r.step(i,a,1),q.step(i,a[:i+1],1))
    def test_continuation(self):
        r=Reader();a=[(100,101,99,100,1)]*41
        r.pause={'end':40,'floor':98,'range':3}
        a += [(100,101,99.5,100,1)]*3+[(100,103,99.8,102,1)]
        self.assertIn('CONT',[x.kind for x in r.step(44,a,1)])
if __name__=='__main__':unittest.main()
