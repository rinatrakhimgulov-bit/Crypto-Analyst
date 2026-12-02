'use strict';
module.exports=a=>{const i=a.length-1,x=a[i].close-a[i-42].close,y=a[i-1].close-a[i-43].close;return x>0&&y<=0?1:x<0&&y>=0?-1:0};
