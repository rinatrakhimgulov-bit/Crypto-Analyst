import unittest
from mtm import evaluate,admit,M
P='test';S='BTCUSDT'
def case(at=1000,fill=M,end=3*M,entry=100,exitprice=110):
 return dict(period=P,symbol=S,at=at,route='EARLY_5M',entryAt=fill,exitAt=end,entry=entry,grossReturn=exitprice/entry-1,outcome='TP')
class RiskTests(unittest.TestCase):
 def test_floating_loss_not_hidden(self):
  b={(P,S):{0:(100,100,100,100),M:(100,100,90,90),2*M:(90,110,90,109),3*M:(109,109,109,109)}}
  x=evaluate([case()],b)
  self.assertAlmostEqual(x['closedDD'],0)
  self.assertAlmostEqual(x['minuteMarkDD'],5.075)
  self.assertAlmostEqual(x['pnl'],4.925)
  self.assertAlmostEqual(x['minNAV'],994.925)
 def test_fee_at_fill(self):
  b={(P,S):{0:(100,100,100,100),M:(100,110,100,110),2*M:(110,110,110,110)}}
  x=evaluate([case(end=2*M)],b)
  self.assertAlmostEqual(x['minuteMarkDD'],.075)
 def test_reserve_at_signal(self):
  a=case();b=case(at=2000,fill=2*M,end=3*M)
  self.assertEqual(len(admit([a,b],.0015,True)[0]),1)
  self.assertEqual(len(admit([a,b],.0015,False)[0]),2)
 def test_cash_limit(self):
  x=admit([case(at=1000+i) for i in range(21)],.0015)
  self.assertEqual(len(x[0]),20);self.assertEqual(x[2],1);self.assertEqual(x[3],0)
 def test_empty(self):
  x=evaluate([],{(P,S):{0:(100,100,100,100),M:(100,100,100,100)}})
  self.assertEqual(x['minuteMarkDD'],0);self.assertEqual(x['final'],1000)
if __name__=='__main__':unittest.main()
