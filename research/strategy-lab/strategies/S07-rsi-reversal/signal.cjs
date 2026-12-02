'use strict';
const {rsi}=require('../../lib/indicators.cjs');module.exports=a=>{const x=rsi(a),y=rsi(a.slice(0,-1));return y<=30&&x>30?1:y>=70&&x<70?-1:0};
