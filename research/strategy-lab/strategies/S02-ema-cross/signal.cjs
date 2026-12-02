'use strict';
const {ema}=require('../../lib/indicators.cjs');module.exports=a=>{const p=a.slice(0,-1),x=ema(a,20)-ema(a,50),y=ema(p,20)-ema(p,50);return x>0&&y<=0?1:x<0&&y>=0?-1:0};
