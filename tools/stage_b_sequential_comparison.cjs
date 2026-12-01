'use strict';
// Frozen comparison: no tuning, probabilities, trade execution or production decision changes.
const assert=require('node:assert/strict');
const VARIANTS=Object.freeze(['STRICT_CONTEXT','ANCHOR_CONTEXT','ANCHOR_DEVELOPING']);
const HORIZONS=Object.freeze([5,10,20]);
const PERIODS=Object.freeze([
  {id:'2025_H1',start:Date.UTC(2025,0,1),end:Date.UTC(2025,6,1)},
  {id:'2025_H2',start:Date.UTC(2025,6,1),end:Date.UTC(2026,0,1)}
]);
function structuralDirection(state){
  return state==='UP'?'LONG':state==='DOWN'?'SHORT':'WAIT';
}
function hypothesisDirection(rows,requireDeveloping=false){
  const active=rows.filter(h=>!['INVALIDATED','EXPIRED'].includes(h.state));
  const directions=new Set(active.map(h=>h.direction));
  if(directions.size!==1||active.some(h=>h.state==='CHALLENGED'))return 'WAIT';
  if(requireDeveloping&&!active.some(h=>h.state==='DEVELOPING'))return 'WAIT';
  return directions.has('BULLISH')?'LONG':directions.has('BEARISH')?'SHORT':'WAIT';
}
function directionsAt(structure,strict,anchor){
  return {control:structuralDirection(structure.structure_state),
    STRICT_CONTEXT:hypothesisDirection(strict),
    ANCHOR_CONTEXT:hypothesisDirection(anchor),
    ANCHOR_DEVELOPING:hypothesisDirection(anchor,true)};
}
function createComparison(step){
  assert(Number.isSafeInteger(step)&&step>0,'COMPARE_STEP');
  return {step,last:null,periods:Object.fromEntries(PERIODS.map(p=>[p.id,{cutoffs:0,first_cutoff:null,last_cutoff:null,
    directions:{},horizons:Object.fromEntries(HORIZONS.map(h=>[h,{eligible:0,excluded:0,control:[],variants:Object.fromEntries(VARIANTS.map(v=>[v,{pairs:{},own:[],controlCommon:[],variantCommon:[],controlOnly:[],variantOnly:[],differences:[]}]))}]))}]))};
}
function increment(o,k){o[k]=(o[k]||0)+1;}
function directionReturn(direction,delta){return direction==='LONG'?delta:-delta;}
function recordComparison(a,t,close,atr,directions,futures){
  assert(Number.isSafeInteger(t)&&(a.last===null||t===a.last+a.step),'COMPARE_ORDER');
  assert(Number.isFinite(close)&&close>0&&Number.isFinite(atr)&&atr>0,'COMPARE_PRICE');
  for(const key of ['control',...VARIANTS])assert(['LONG','SHORT','WAIT'].includes(directions[key]),'COMPARE_DIRECTION');
  a.last=t;
  const period=PERIODS.find(p=>t>=p.start&&t<p.end);
  if(!period)return;
  const p=a.periods[period.id];p.cutoffs++;p.first_cutoff??=t;p.last_cutoff=t;
  for(const key of ['control',...VARIANTS])increment(p.directions,key+'|'+directions[key]);
  for(const h of HORIZONS){
    const x=p.horizons[h],future=futures[h];
    if(t+h*a.step>=period.end||!Number.isFinite(future)){x.excluded++;continue;}
    x.eligible++;
    const delta=(future-close)/atr,control=directions.control!=='WAIT';
    if(control)x.control.push(directionReturn(directions.control,delta));
    for(const id of VARIANTS){
      const v=x.variants[id],active=directions[id]!=='WAIT';
      const pair=control&&active?(directions.control===directions[id]?'BOTH_SAME':'BOTH_OPPOSITE'):control?'CONTROL_ONLY':active?'VARIANT_ONLY':'NEITHER';
      increment(v.pairs,pair);
      const c=control?directionReturn(directions.control,delta):null, b=active?directionReturn(directions[id],delta):null;
      if(active)v.own.push(b);
      if(control&&active){v.controlCommon.push(c);v.variantCommon.push(b);v.differences.push(b-c);}
      else if(control)v.controlOnly.push(c);
      else if(active)v.variantOnly.push(b);
    }
  }
}
function summarize(values){
  if(!values.length)return {n:0,positive_rate:null,median_atr:null,mean_atr:null};
  const sorted=values.slice().sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return {n:values.length,positive_rate:values.filter(x=>x>0).length/values.length,
    median_atr:sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2,
    mean_atr:values.reduce((n,x)=>n+x,0)/values.length};
}
function finishComparison(a){
  return Object.fromEntries(PERIODS.map(period=>{
    const p=a.periods[period.id];
    return [period.id,{cutoffs:p.cutoffs,first_cutoff:p.first_cutoff,last_cutoff:p.last_cutoff,directions:p.directions,
      horizons:Object.fromEntries(HORIZONS.map(h=>{
        const x=p.horizons[h];
        return [h,{eligible:x.eligible,excluded:x.excluded,control:summarize(x.control),variants:Object.fromEntries(VARIANTS.map(id=>{
          const v=x.variants[id];return [id,{pairs:v.pairs,own:summarize(v.own),control_common:summarize(v.controlCommon),variant_common:summarize(v.variantCommon),control_only:summarize(v.controlOnly),variant_only:summarize(v.variantOnly),paired_difference:summarize(v.differences)}];
        }))}];
      }))}];
  }));
}
module.exports={VARIANTS,PERIODS,HORIZONS,directionsAt,createComparison,recordComparison,finishComparison};
