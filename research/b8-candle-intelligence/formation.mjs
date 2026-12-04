// B8.1: causal intrabar reconstruction from confirmed native child candles.
// No trade authority, no dependence on B7, no assumed tick path within a child bar.
const check=(x,m)=>{if(!x)throw Error(m)};
const ratio=(a,b)=>b>0?a/b:null;
const same=(a,b)=>Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const sign=x=>x>0?'UP':x<0?'DOWN':'FLAT';
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x};
function valid(b,step,scope){
 return b&&b.scope===scope&&Number.isSafeInteger(b.ts)&&b.ts%step===0&&b.confirmed===true&&Number.isSafeInteger(b.availableAt)&&b.availableAt>=b.ts+step&&[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)&&Number.isFinite(b.volume)&&b.volume>=0&&Number.isFinite(b.turnover)&&b.turnover>=0;
}
export function readFormation({scope,parentStart,parentStep,childStep,at,children,parent=null}){
 check(typeof scope==='string'&&scope.length>0,'SCOPE');
 check([parentStart,parentStep,childStep,at].every(Number.isSafeInteger)&&childStep>0&&parentStep>childStep&&parentStep%childStep===0&&parentStart%parentStep===0&&at>=parentStart,'GRID');
 check(Array.isArray(children),'CHILDREN');
 const end=parentStart+parentStep,total=parentStep/childStep;
 // Ignore the unobserved suffix; a not-yet-available bar contributes no value.
 const visible=children.filter(b=>b.ts>=parentStart&&b.ts<end&&b.ts+childStep<=at&&b.availableAt<=at);
 const expected=Math.min(total,Math.max(0,Math.floor((at-parentStart)/childStep)));
 const bad=reason=>freeze({status:'BLOCKED',reason,scope,parentStart,parentStep,childStep,at,decision_authority:'NONE'});
 if(visible.some(b=>!valid(b,childStep,scope)))return bad('CHILD_QUALITY');
 if(visible.length===0)return bad('NO_CONFIRMED_CHILD');
 if(visible.some((b,i)=>b.ts!==parentStart+i*childStep))return bad('CHILD_GAP_OR_ORDER');
 // Allow finality lag on the most recent child only. Older missing bars block.
 if(visible.length<expected-1)return bad('STALE_CHILD');
 const n=visible.length,a=visible[0],z=visible.at(-1),open=a.open,close=z.close,high=Math.max(...visible.map(b=>b.high)),low=Math.min(...visible.map(b=>b.low)),range=high-low;
 const highIndex=visible.findIndex(b=>b.high===high),lowIndex=visible.findIndex(b=>b.low===low);
 const extremeOrder=highIndex===lowIndex?'UNRESOLVED_WITHIN_CHILD':highIndex<lowIndex?'HIGH_FIRST':'LOW_FIRST';
 let travel=0,upTravel=0,downTravel=0,reversals=0,previousSign=0,last=open,positiveBodies=0,negativeBodies=0;
 const path=[];
 for(const b of visible){
  const d=b.close-last,s=Math.sign(d);travel+=Math.abs(d);upTravel+=Math.max(d,0);downTravel+=Math.max(-d,0);
  if(s&&previousSign&&s!==previousSign)reversals++;if(s)previousSign=s;
  positiveBodies+=Math.max(b.close-b.open,0);negativeBodies+=Math.max(b.open-b.close,0);
  path.push({closedAt:b.ts+childStep,availableAt:b.availableAt,close:b.close,fromOpen:b.close-open,volume:b.volume});last=b.close;
 }
 const volume=visible.reduce((s,b)=>s+b.volume,0),turnover=visible.reduce((s,b)=>s+b.turnover,0);
 const complete=n===total;
 // Parent OHLC is optional and usable only after its own availability. Never use it to describe a partial path.
 let parity='NOT_CHECKED';
 if(parent&&parent.availableAt<=at){
  if(!complete||!valid(parent,parentStep,scope)||parent.ts!==parentStart)return bad('PARENT_QUALITY');
  if(![ [open,parent.open],[high,parent.high],[low,parent.low],[close,parent.close],[volume,parent.volume],[turnover,parent.turnover] ].every(([x,y])=>same(x,y)))return bad('PARENT_AGGREGATE_MISMATCH');
  parity='MATCH';
 }
 return freeze({version:'b8-formation-r1',status:complete?'COMPLETE':'FORMING_PREFIX',scope,parentStart,parentEnd:end,parentStep,childStep,at,availableAt:Math.max(...visible.map(b=>b.availableAt)),observedChildren:n,totalChildren:total,progress:n/total,parity,
  anatomy:{open,high,low,close,range,direction:sign(close-open),bodyFraction:ratio(Math.abs(close-open),range),upperWickFraction:ratio(high-Math.max(open,close),range),lowerWickFraction:ratio(Math.min(open,close)-low,range),closeLocation:ratio(close-low,range),volume,turnover},
  dynamics:{extremeOrder,firstHighChild:highIndex,firstLowChild:lowIndex,highTouches:visible.filter(b=>b.high===high).length,lowTouches:visible.filter(b=>b.low===low).length,closeTravel:travel,upCloseTravel:upTravel,downCloseTravel:downTravel,efficiency:ratio(Math.abs(close-open),travel),closeDirectionReversals:reversals,positiveBodies,negativeBodies,bodyBalance:ratio(positiveBodies-negativeBodies,positiveBodies+negativeBodies),retracementFromHigh:ratio(high-close,range),recoveryFromLow:ratio(close-low,range)},
  path,decision_authority:'NONE'});
}
