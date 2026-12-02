'use strict';
const {bands}=require('../../lib/indicators.cjs');module.exports=a=>{const n=a.length,b=bands(a),p=bands(a.slice(0,-1)),history=[];for(let i=n-122;i<n-2;i++)history.push(bands(a.slice(0,i+1)).width);history.sort((x,y)=>x-y);if(p.width>history[Math.floor(.2*(history.length-1))]||b.width<=p.width)return 0;return a.at(-1).close>b.hi?1:a.at(-1).close<b.lo?-1:0};
