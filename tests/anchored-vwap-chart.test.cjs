'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
function chartTest(html,A){
 const start=html.indexOf("class CandleChart"),end=html.indexOf("\n    // =========================================================================",start),source=html.slice(start,end);
 const paths=[];let current=[],style;
 const ctx=new Proxy({beginPath(){current=[]},moveTo(x,y){current.push([x,y])},lineTo(x,y){current.push([x,y])},stroke(){paths.push({color:style,points:current.slice()})},set strokeStyle(s){style=s},get strokeStyle(){return style},measureText(s){return {width:String(s).length*6}}},{get(t,k){return k in t?t[k]:(()=>{})}});
 const canvas={clientWidth:800,clientHeight:400,getContext(){return ctx},addEventListener(){},getBoundingClientRect(){return {left:0,top:0,width:800,height:400}}};
 const Chart=new Function("window","fmtPrice",source+"\nreturn CandleChart;")({devicePixelRatio:1,addEventListener(){}},x=>String(x));
 const chart=new Chart(canvas),step=3600000,lag=500;
 const bars=Array.from({length:60},(_,i)=>({ts:i*step,closeTs:(i+1)*step,open:100,high:103,low:97,close:101,volume:10,turnover:1000,confirmed:true}));
 const anchor={anchorId:'test',direction:'BULLISH'};
 const result={status:'VALID',display:['test'],active:[anchor],series:{test:[{at:40*step+lag,vwap:100},{at:41*step+lag,vwap:100.2},{at:42*step+lag,vwap:100.3}]}};
 const count=()=>paths.filter(p=>p.color==='#34d399'&&p.points.length>=2).length;
 let n=0;const eq=(a,b)=>{A.equal(a,b);n++};
 chart.setData(bars,60,null,101);chart.setAvwapStructure(result);eq(count(),0);paths.length=0;chart.setDisplayLayer('avwap',true);eq(count(),1);
 const path=paths.find(p=>p.color==='#34d399'&&p.points.length>=2);
 const expected=10+(40+lag/step)*(800-10-68)/60;eq(Math.abs(path.points[0][0]-expected)<1e-8,true);
 paths.length=0;chart.offsetFromEnd=21;chart.render();eq(count(),0);
 paths.length=0;chart.offsetFromEnd=0;chart.setDisplayMode('clean');eq(count(),0);
 paths.length=0;chart.setDisplayLayer('avwap',true);chart.setData(bars,60,null,101);eq(chart.avwapStructure,null);
 paths.length=0;chart.setAvwapStructure({status:'BLOCKED'});eq(count(),0);
 eq(html.includes('data-chart-layer="avwap" aria-pressed="false"'),true);eq(html.includes("moveTo('#avwapCard', structurePanel)"),true);
 return n;
}
const html=fs.readFileSync(path.join(__dirname,'../CryptoAnalyst_StageA_S6_updated.html'),'utf8');console.log(chartTest(html,A)+' chart projection checks PASS');
