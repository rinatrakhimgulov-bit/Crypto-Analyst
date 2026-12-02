'use strict';
const {bands}=require('../../lib/indicators.cjs');module.exports=a=>{const p=a.slice(0,-1),b=bands(a),q=bands(p),c=a.at(-1).close,d=p.at(-1).close;return d<q.lo&&c>=b.lo&&c<b.mid?1:d>q.hi&&c<=b.hi&&c>b.mid?-1:0};
