// Single active research episode. Selection is explicit, never based on PnL.
// Routes remain independent; controller owns admission and lifecycle, not technical calculations.
import {createContinuation,STEP} from './continuation-ablation.mjs';
import {createReversal} from './reversal-route.mjs';
export const VERSION='route-controller-v1';
export const REGISTRY=Object.freeze([
 Object.freeze({id:'continuation',trigger:'BOS',preemptsOpposite:false,create:s=>createContinuation(s,'EXACT_ORDERED')}),
 Object.freeze({id:'reversal',trigger:'CHOCH',preemptsOpposite:true,create:createReversal})
]);
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const dir=s=>s==='UP'?1:s==='DOWN'?-1:0;
export function createRouteController(symbol,registry=REGISTRY){
 need(Array.isArray(registry)&&registry.length>0&&registry.every(d=>d&&typeof d.id==='string'&&typeof d.trigger==='string'&&typeof d.preemptsOpposite==='boolean'&&typeof d.create==='function'),'registry');
 need(new Set(registry.map(d=>d.id)).size===registry.length&&new Set(registry.map(d=>d.trigger)).size===registry.length,'duplicate route descriptor');
 const descriptors=registry.map(d=>Object.freeze({...d}));
 let current=null,last=null;
 function step(f,ask){
  need(f.symbol===symbol&&Number.isSafeInteger(f.asOf)&&f.asOf>0&&typeof f.valid==='boolean','invalid frame');
  need(last===null||f.asOf===last+STEP,'noncontiguous frame');
  if(f.valid){
   need(['UP','DOWN','UNESTABLISHED'].includes(f.structure)&&Number.isFinite(f.close)&&Number.isFinite(f.low)&&Number.isFinite(f.high)&&f.low>0&&f.low<=f.close&&f.close<=f.high,'invalid market facts');
   need(Array.isArray(f.events)&&f.events.every(e=>e.scope.symbol===symbol&&e.scope.timeframe==='4h'&&e.availableAt===f.asOf)&&new Set(f.events.map(e=>e.eventId)).size===f.events.length,'event scope/cutoff/identity');
  }
  const structural=f.valid?f.events.filter(e=>descriptors.some(d=>d.trigger===e.type)&&dir(e.direction)!==0):[];
  const conflict=f.valid&&(f.ambiguous===true||new Set(structural.map(e=>e.direction)).size>1);
  const candidates=conflict?[]:structural.filter(e=>e.direction===f.structure).map(e=>({event:e,descriptor:descriptors.find(d=>d.trigger===e.type)}));
  const trace=[],results=[];let switchCount=0;
  function advance(frame){
   const c=current,rec=c.instance.step(frame,ask);
   need(rec.asOf===f.asOf&&rec.decisionAuthority===false&&rec.decision==='WAIT','route result contract');
   results.push({route:c.descriptor.id,...rec});
   if(rec.active){need(rec.active.dir===c.dir&&rec.active.id===c.seed,'route identity changed');}
   else{trace.push({action:'END',route:c.descriptor.id,seed:c.seed,reason:rec.transitions.at(-1)?.reason??'NO_ACTIVE_ROUTE'});current=null;}
  }
  function start(c){
   current={descriptor:c.descriptor,seed:c.event.eventId,dir:dir(c.event.direction),instance:c.descriptor.create(symbol)};
   trace.push({action:'START',route:c.descriptor.id,seed:c.event.eventId});
   advance({...f,events:[c.event]});
   need(current!==null,'seed not accepted by route');
  }
  if(!f.valid||conflict){
   if(current)advance({...f,valid:false,events:[]});
   trace.push({action:'WAIT',reason:conflict?'CONTRADICTORY_STRUCTURE_EVENTS':'BASE_DATA_BLOCKED'});
  }else if(current){
   const preempt=candidates.filter(c=>c.descriptor.preemptsOpposite&&dir(c.event.direction)===-current.dir);
   if(preempt.length===1&&candidates.length===1){
    const previous=current.descriptor.id,old=current.seed;
    advance(f);
    need(!current,'opposite event did not terminate active route');
    start(preempt[0]);switchCount++;
    trace.push({action:'SWITCH',from:previous,to:current.descriptor.id,fromSeed:old,toSeed:current.seed});
   }else{
    if(candidates.length)trace.push({action:'DEFER_SEEDS',count:candidates.length,reason:'ACTIVE_EPISODE'});
    advance(f);
   }
  }else if(candidates.length===1)start(candidates[0]);
  else if(candidates.length>1)trace.push({action:'WAIT',reason:'AMBIGUOUS_SEEDS',count:candidates.length});
  last=f.asOf;
  return {version:VERSION,asOf:f.asOf,active:current?{route:current.descriptor.id,seed:current.seed,dir:current.dir}:null,results,trace,switchCount,decision:'WAIT',decisionAuthority:false};
 }
 return Object.freeze({step});
}
