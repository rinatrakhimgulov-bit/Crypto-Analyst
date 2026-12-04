// Observe exact frozen geometry of known zones; retain only observed break episodes after removal.
const check=(v,m)=>{if(!v)throw Error(m)};
const key=z=>JSON.stringify([z.zoneId,z.role,z.lower,z.upper]);
const side=(z,p)=>p<z.lower?'BELOW':p>z.upper?'ABOVE':'INSIDE';
const original=z=>z.role==='SUPPORT'?'ABOVE':'BELOW';
const beyond=z=>z.role==='SUPPORT'?'BELOW':'ABOVE';
export function createZoneMemory(step,{retainDetached=true}={}){
 check(Number.isSafeInteger(step)&&step>0,'STEP');
 let last=null,states=new Map();
 function observe({at,bar,zones}){
  check(Number.isSafeInteger(at)&&Number.isSafeInteger(bar?.closedAt)&&bar.closedAt+500<=at&&at-bar.closedAt<step+500,'TIME');
  check([bar.open,bar.high,bar.low,bar.close].every(v=>Number.isFinite(v)&&v>0)&&bar.high>=Math.max(bar.open,bar.close)&&bar.low<=Math.min(bar.open,bar.close),'BAR');
  check(!last||(at>last.at&&bar.closedAt>last.closedAt),'ORDER');
  const current=new Map(),events=[];
  for(const z of zones){
   check(typeof z.zoneId==='string'&&z.zoneId&&['SUPPORT','RESISTANCE'].includes(z.role)&&Number.isFinite(z.lower)&&Number.isFinite(z.upper)&&z.lower>0&&z.upper>=z.lower&&Number.isSafeInteger(z.firstSeenAt)&&z.firstSeenAt<=at,'ZONE');
   const k=key(z);check(!current.has(k),'DUPLICATE');current.set(k,{zoneId:z.zoneId,role:z.role,lower:z.lower,upper:z.upper});
  }
  const emit=(s,type,extra={})=>events.push({type,at,closedAt:bar.closedAt,key:key(s.z),...s.z,knownAt:s.knownAt,episodeId:s.break?.id??null,detached:!current.has(key(s.z)),...extra});
  if(last&&bar.closedAt-last.closedAt!==step){
   for(const s of states.values())if(s.break)emit(s,'CENSORED_GAP');
   states.clear();
  }
  for(const [k,s] of states){
   const z=s.z,now=side(z,bar.close),hit=bar.high>=z.lower&&bar.low<=z.upper,visible=current.has(k);
   check(s.knownAt<at,'CAUSAL_ZONE');
   if(s.visible&&!visible&&s.break)emit(s,'DETACHED');
   if(!s.visible&&visible&&s.break)emit(s,'REATTACHED');
   if(s.break){
    const b=s.break;
    if(!b.retested&&b.separated&&hit&&s.lastSide===beyond(z)){
     b.retested=true;b.retestAt=bar.closedAt;emit(s,'FIRST_RETEST',{breakAt:b.at,separationAt:b.separationAt,closeSide:now});
    }
    if(b.retested&&!b.outcome&&now!== 'INSIDE'){
     // A close on the retest bar is distinct from a later close. No intrabar order assumed.
     b.outcome=now===original(z)?'ORIGINAL':'BEYOND';
     emit(s,'FIRST_RETEST_OUTCOME',{outcome:b.outcome,sameBar:bar.closedAt===b.retestAt});
    }
    if(now===original(z)){
     emit(s,'RECLAIM',{breakAt:b.at,retested:b.retested,firstRetestOutcome:b.outcome});s.break=null;s.armed=true;
    }else if(!hit&&now===beyond(z)&&!b.separated){
     b.separated=true;b.separationAt=bar.closedAt;emit(s,'SEPARATED');
    }
   }else if(s.armed&&now===beyond(z)){
    // Only zones actually present before this candle may create new episodes.
    check(s.visible,'DETACHED_NEW_BREAK');
    s.break={id:k+'@'+bar.closedAt,at:bar.closedAt,separated:false,separationAt:null,retested:false,retestAt:null,outcome:null};
    emit(s,'OBSERVED_BREAK',{contact:hit});
    if(!visible)emit(s,'DETACHED');
   }else if(now===original(z))s.armed=true;
   s.visible=visible;s.lastSide=now;
   if(!visible&&s.break&&!retainDetached){emit(s,'CENSORED_REMOVED');states.delete(k);}
   else if(!visible&&!s.break)states.delete(k);
  }
  for(const [k,z] of current){
   if(states.has(k))continue;
   const now=side(z,bar.close),s={z,knownAt:at,visible:true,lastSide:now,armed:now===original(z),break:null};
   states.set(k,s);emit(s,'FIRST_VISIBLE',{initialSide:now});
  }
  last={at,closedAt:bar.closedAt};
  return {events,episodes:[...states.values()].filter(s=>s.break).map(s=>({key:key(s.z),...s.z,knownAt:s.knownAt,visible:s.visible,lastSide:s.lastSide,...s.break}))};
 }
 function finish(){return [...states.values()].filter(s=>s.break).map(s=>({type:'CENSORED_END',at:last.at,closedAt:last.closedAt,key:key(s.z),...s.z,knownAt:s.knownAt,episodeId:s.break.id,detached:!s.visible,retested:s.break.retested,outcome:s.break.outcome}));}
 return {observe,finish};
}
