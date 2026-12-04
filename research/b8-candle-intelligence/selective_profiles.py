"""Fixed R8/R10c profile equations. All arrays contain closed candles only."""
import numpy as np
def profile(a,i,s):
    if i<40:return None
    b=a[i-19:i+1]
    ref=a[i-39:i-19]
    if len(b)!=20 or len(ref)!=20 or not np.all(a[i-20:i+1,4]>0):return None
    rng=b[:,1]-b[:,2]
    if np.any(rng<=0):return None
    scale=max(float(np.median(ref[:,1]-ref[:,2])),float(a[i,3])*.00005)
    if np.median(ref[:,4])<=0:return None
    prior=s*(a[i-5,3]-a[i-15,3])/scale
    if prior>-2:return None
    move=s*np.diff(a[i-20:i+1,3])/scale
    if move[5:10].sum()>=0 or move[10:15].sum()>=0:return None
    adverse=(np.minimum(b[:,0],b[:,3])-b[:,2] if s==1 else b[:,1]-np.maximum(b[:,0],b[:,3]))/rng
    favorable=(b[:,1]-np.maximum(b[:,0],b[:,3]) if s==1 else np.minimum(b[:,0],b[:,3])-b[:,2])/rng
    vol=bool(b[-5:,4].mean()>b[-10:-5,4].mean())
    wick=bool(adverse[-5:].mean()>adverse[-10:-5].mean() and adverse[-5:].mean()>favorable[-5:].mean())
    invalidation=float(b[:,2].min()-.25*scale if s==1 else b[:,1].max()+.25*scale)
    return dict(volume=vol,wick=wick,structural=invalidation,prior=float(prior))
def flags(p,trend):
    return {'CONTROL':True,'VOLUME':p['volume'],'WICK_DOWN':trend=='DOWN' and p['wick'],'BOTH_DOWN':trend=='DOWN' and p['wick'] and p['volume']}
