'use strict';
const {atr}=require('../../lib/indicators.cjs');function dev(a){const w=a.slice(-42),v=w.reduce((s,c)=>s+c.volume_base,0),q=w.reduce((s,c)=>s+c.volume_quote,0),r=atr(a);return v>0&&r>0?(a.at(-1).close-q/v)/r:null}module.exports=a=>{const x=dev(a),y=dev(a.slice(0,-1));return x===null||y===null?0:y<-1&&x>=-1&&x<0?1:y>1&&x<=1&&x>0?-1:0};
