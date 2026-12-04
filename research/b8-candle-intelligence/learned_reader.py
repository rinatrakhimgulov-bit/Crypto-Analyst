"""R5: causal features on the existing native 1m candle stream."""
import numpy as np
from patterns import CATALOG,catalog,validate
M=60000
WINDOWS=(1,5,15,60,240)
def signed_features(a,pat,i,start,side,target):
    # a columns o,h,l,c,v,q. No future rows are read.
    s=1 if side=='LONG' else -1
    o,h,l,c,v,q=a[i]
    r=max(float(np.median(a[i-20:i,1]-a[i-20:i,2])),c*1e-8)
    basev=max(float(np.median(a[i-20:i,4])),1e-12)
    z=[s*(target-c)/r, (i-start)/240, r/c]
    for w in WINDOWS:
        b=a[i-w+1:i+1]
        d=s*np.diff(a[i-w:i+1,3])/r
        ranges=np.maximum(b[:,1]-b[:,2],r*1e-6)
        body=s*(b[:,3]-b[:,0])/ranges
        loc=s*(2*b[:,3]-b[:,1]-b[:,2])/ranges
        aw=(np.minimum(b[:,0],b[:,3])-b[:,2] if s==1 else b[:,1]-np.maximum(b[:,0],b[:,3]))/ranges
        fw=(b[:,1]-np.maximum(b[:,0],b[:,3]) if s==1 else np.minimum(b[:,0],b[:,3])-b[:,2])/ranges
        vol=np.clip(b[:,4]/basev,0,100)
        adv=np.maximum(-d,0);fav=np.maximum(d,0)
        z.extend([d.sum(),d.sum()/max(np.abs(d).sum(),1e-9),np.mean(d>0),np.mean(body),np.mean(loc),
                  np.mean(aw),np.mean(fw),np.mean(vol),np.mean(ranges/r),
                  adv.sum()/max(vol[d<0].sum(),.1),fav.sum()/max(vol[d>0].sum(),.1),
                  np.mean(vol[d<0]) if np.any(d<0) else 0,np.mean(vol[d>0]) if np.any(d>0) else 0])
    life=a[start:i+1];fav=s*(life[:,1] if s==1 else life[:,2]);adv=s*(life[:,2] if s==1 else life[:,1])
    startprice=s*life[0,0];now=s*c
    j=int(np.argmin(adv))
    z.extend([(now-startprice)/r,(fav.max()-now)/r,(now-adv.min())/r,
              (adv.min()-startprice)/r,(fav.max()-startprice)/r,(len(life)-1-j)/240,
              (now-startprice)/max(np.abs(np.diff(np.r_[life[0,0],life[:,3]])).sum(),r*1e-6)])
    # Full pattern vocabulary, not hard-coded entry triggers; current code and recent presence.
    for k in CATALOG:
        z.extend([s*pat[k][i]/100,float(np.mean(pat[k][i-4:i+1]!=0)),float(np.mean(pat[k][i-14:i+1]!=0))])
    return np.array(z,dtype=np.float32)
def structural(a,i,side):
    r=float(np.median(a[i-20:i,1]-a[i-20:i,2]))
    return float(a[i-4:i+1,2].min()-.25*r if side=='LONG' else a[i-4:i+1,1].max()+.25*r)
def feature_matrix(bars):
    validate(bars,M)
    a=np.array([[b.o,b.h,b.l,b.c,b.v,b.q] for b in bars],dtype=np.float64)
    return a,catalog(bars,M)
