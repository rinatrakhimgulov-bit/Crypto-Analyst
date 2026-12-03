// Research-only synchronous dependency dispatcher. No trading authority.
// One immutable input frame per cache: no reuse across snapshot, policy registry or symbol.
const need=(x,m)=>{if(!x)throw Error(m)};
const name=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(x);
function freeze(x){if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x}
function copy(x){return freeze(JSON.parse(JSON.stringify(x)))}
export function createDispatcher(descriptors){
 need(Array.isArray(descriptors)&&descriptors.length>0,'registry required');
 const registry=new Map();
 for(const d of descriptors){
  need(d&&name(d.id)&&name(d.version)&&typeof d.run==='function'&&Array.isArray(d.dependencies)&&d.dependencies.every(name)&&new Set(d.dependencies).size===d.dependencies.length,'invalid descriptor');
  need(!registry.has(d.id),'duplicate module');
  registry.set(d.id,Object.freeze({id:d.id,version:d.version,dependencies:Object.freeze([...d.dependencies]),run:d.run}));
 }
 const active=new Set(),done=new Set();
 function validate(id){
  need(registry.has(id),'unknown dependency '+id);need(!active.has(id),'dependency cycle '+id);
  if(done.has(id))return;
  active.add(id);for(const dep of registry.get(id).dependencies)validate(dep);active.delete(id);done.add(id);
 }
 for(const id of registry.keys())validate(id);
 function openFrame(raw){
  const frame=copy(raw);
  need(frame&&typeof frame.snapshotId==='string'&&frame.snapshotId.length&&typeof frame.symbol==='string'&&frame.symbol.length&&typeof frame.timeframe==='string'&&frame.timeframe.length&&Number.isSafeInteger(frame.asOf)&&frame.asOf>0&&typeof frame.qualityValid==='boolean','invalid frame');
  const cache=new Map(),trace=[];
  const emit=(id,action,reason=null)=>trace.push(Object.freeze({id,action,reason,asOf:frame.asOf}));
  function request(id){
   need(registry.has(id),'unknown module '+id);
   if(cache.has(id)){emit(id,'CACHE_HIT');return cache.get(id)}
   const d=registry.get(id);
   const finish=(status,value,reason,action)=>{
    const out=Object.freeze({id,version:d.version,snapshotId:frame.snapshotId,symbol:frame.symbol,timeframe:frame.timeframe,asOf:frame.asOf,status,value,reason});
    cache.set(id,out);emit(id,action,reason);return out;
   };
   if(!frame.qualityValid)return finish('BLOCKED',null,'QUALITY_GATE','SKIP');
   const deps=Object.create(null);
   for(const dep of d.dependencies){
    const v=request(dep);if(v.status!=='VALID')return finish('BLOCKED',null,'DEPENDENCY:'+dep,'SKIP');
    deps[dep]=v.value;
   }
   emit(id,'RUN');
   try{
    const r=d.run(frame,Object.freeze(deps));
    need(r&&['VALID','BLOCKED'].includes(r.status),'invalid module result');
    if(r.status==='BLOCKED')return finish('BLOCKED',null,String(r.reason||'MODULE_BLOCKED'),'RESULT');
    need(r.snapshotId===frame.snapshotId&&r.symbol===frame.symbol&&r.timeframe===frame.timeframe&&r.asOf===frame.asOf,'result scope/cutoff mismatch');
    need(r.value!==undefined&&r.value!==null,'missing module value');
    return finish('VALID',copy(r.value),null,'RESULT');
   }catch(e){return finish('BLOCKED',null,'MODULE_ERROR:'+String(e?.message||e),'RESULT')}
  }
  return Object.freeze({request,trace:()=>Object.freeze([...trace]),decisionAuthority:false});
 }
 return Object.freeze({openFrame,modules:()=>Object.freeze([...registry.values()].map(({id,version,dependencies})=>Object.freeze({id,version,dependencies})))});
}
