// Causal observation of already visible projected levels; not a new zone generator.
const side=(z,p)=>p<z.lower?'BELOW':p>z.upper?'ABOVE':'INSIDE';
const original=z=>z.role==='SUPPORT'?'ABOVE':'BELOW';
const adverse=z=>z.role==='SUPPORT'?'BELOW':'ABOVE';
function check(ok,msg){if(!ok)throw Error(msg)}
export function createZoneObserver(step){
 check(Number.isSafeInteger(step)&&step>0,'STEP');
 let last=null,active=new Map();
 function observe({at,bar,zones}){
  check(Number.isSafeInteger(at)&&bar&&Number.isSafeInteger(bar.closedAt)&&bar.closedAt+500<=at&&at-bar.closedAt<step+500,'TIME');
  check([bar.open,bar.high,bar.low,bar.close].every(v=>Number.isFinite(v)&&v>0)&&bar.high>=Math.max(bar.open,bar.close)&&bar.low<=Math.min(bar.open,bar.close),'BAR');
  check(Array.isArray(zones),'ZONES');
  const next=new Map(),events=[];
  for(const z of zones){
   check(z&&typeof z.id==='string'&&z.id&&['SUPPORT','RESISTANCE'].includes(z.role)&&Number.isFinite(z.lower)&&Number.isFinite(z.upper)&&z.lower>0&&z.upper>=z.lower&&Number.isSafeInteger(z.availableAt)&&z.availableAt<=at,'ZONE');
   check(!next.has(z.id),'DUPLICATE_ZONE');next.set(z.id,{...z});
  }
  check(!last||at>last.at&&bar.closedAt>last.closedAt,'ORDER');
  const emit=(s,type,extra={})=>events.push({type,at,closedAt:bar.closedAt,zoneId:s.z.id,role:s.z.role,lower:s.z.lower,upper:s.z.upper,firstSeenAt:s.firstSeenAt,touchEpisodes:s.touches,...extra});
  if(last&&bar.closedAt-last.closedAt!==step){
   for(const s of active.values())emit(s,'CENSORED_GAP');
   active=new Map();
  }
  // Old geometry only: the bar happened AFTER the zone became visible.
  for(const [id,s] of active){
   check(s.firstSeenAt<at&&last.closedAt+step===bar.closedAt,'CAUSAL_ZONE');
   const z=s.z,oldSide=s.lastSide,newSide=side(z,bar.close),hit=bar.high>=z.lower&&bar.low<=z.upper;
   if(hit&&!s.inContact){s.touches++;emit(s,'TOUCH',{previousSide:oldSide,closeSide:newSide});}
   if(s.state==='RETEST_PENDING'&&bar.closedAt>s.retestAt){
    if(newSide===adverse(z)){emit(s,'RETEST_CLOSE_BEYOND');s.state='BROKEN';}
    else if(newSide===original(z)){emit(s,'RECLAIM_AFTER_RETEST');s.state='ORIGINAL_SIDE';}
   }
   if(s.state==='BROKEN'&&hit&&oldSide===adverse(z)&&bar.closedAt>s.breakAt&&bar.closedAt!==s.retestAt){
    s.state='RETEST_PENDING';s.retestAt=bar.closedAt;emit(s,'RETEST_TOUCH',{closeSide:newSide});
   }
   if((s.state==='BROKEN'||s.state==='RETEST_PENDING'||s.state==='ALREADY_BEYOND')&&newSide===original(z)){
    emit(s,'CLOSE_BACK_ORIGINAL',{priorState:s.state});s.state='ORIGINAL_SIDE';
   }else if(s.state==='ORIGINAL_SIDE'&&newSide===adverse(z)){
    s.state='BROKEN';s.breakAt=bar.closedAt;emit(s,'CLOSE_THROUGH',{contact:hit,previousSide:oldSide});
   }else if(s.state==='ORIGINAL_SIDE'&&s.inContact&&newSide===original(z)&&!hit){
    emit(s,'CONTACT_ENDED_ORIGINAL');
   }
   if(hit&&newSide===original(z)&&!s.inContact&&s.state==='ORIGINAL_SIDE')emit(s,'TOUCH_CLOSE_ORIGINAL');
   s.inContact=hit;s.lastSide=newSide;
   const nz=next.get(id);
   if(!nz||nz.lower!==z.lower||nz.upper!==z.upper||nz.role!==z.role){
    emit(s,nz?'CENSORED_GEOMETRY_CHANGE':'CENSORED_REMOVED',{state:s.state});active.delete(id);
   }
  }
  for(const [id,z] of next){
   if(active.has(id))continue;
   const current=side(z,bar.close),s={z,firstSeenAt:at,lastSide:current,touches:0,inContact:false,state:current===adverse(z)?'ALREADY_BEYOND':'ORIGINAL_SIDE',breakAt:null,retestAt:null};
   active.set(id,s);emit(s,'FIRST_VISIBLE',{initialSide:current,state:s.state});
  }
  last={at,closedAt:bar.closedAt};
  return {at,closedAt:bar.closedAt,events,active:[...active.values()].map(s=>({zoneId:s.z.id,role:s.z.role,lower:s.z.lower,upper:s.z.upper,state:s.state,touches:s.touches,firstSeenAt:s.firstSeenAt,side:s.lastSide,ageBars:(at-s.firstSeenAt)/step}))};
 }
 function finish(){return [...active.values()].map(s=>({type:'CENSORED_END',at:last.at,closedAt:last.closedAt,zoneId:s.z.id,role:s.z.role,lower:s.z.lower,upper:s.z.upper,firstSeenAt:s.firstSeenAt,touchEpisodes:s.touches,state:s.state}));}
 return {observe,finish};
}
