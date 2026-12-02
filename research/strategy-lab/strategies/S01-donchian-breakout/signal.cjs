'use strict';
const side=(a,i)=>{if(i<20)return 0;const w=a.slice(i-20,i),c=a[i].close;return c>Math.max(...w.map(x=>x.high))?1:c<Math.min(...w.map(x=>x.low))?-1:0};module.exports=a=>{const i=a.length-1,d=side(a,i);return d&&d!==side(a,i-1)?d:0};
