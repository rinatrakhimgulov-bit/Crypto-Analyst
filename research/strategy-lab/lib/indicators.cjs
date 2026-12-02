'use strict';
function ema(a,n){let e=a[0].close;for(const c of a.slice(1))e+=(c.close-e)*2/(n+1);return e}
function atr(a,n=14){const w=a.slice(-n-1);return w.slice(1).reduce((s,c,i)=>s+Math.max(c.high-c.low,Math.abs(c.high-w[i].close),Math.abs(c.low-w[i].close)),0)/n}
function bands(a,n=20){const w=a.slice(-n),mid=w.reduce((s,c)=>s+c.close,0)/n,sd=Math.sqrt(w.reduce((s,c)=>s+(c.close-mid)**2,0)/n),lo=mid-2*sd,hi=mid+2*sd;return {mid,lo,hi,width:(hi-lo)/mid}}
function rsi(a,n=14){let up=0,down=0;for(let i=1;i<=n;i++){const d=a[i].close-a[i-1].close;up+=Math.max(d,0)/n;down+=Math.max(-d,0)/n}for(let i=n+1;i<a.length;i++){const d=a[i].close-a[i-1].close;up=(up*(n-1)+Math.max(d,0))/n;down=(down*(n-1)+Math.max(-d,0))/n}return down===0?(up===0?50:100):100-100/(1+up/down)}
module.exports={ema,atr,bands,rsi};
