// Research-only v1. Source versions define independent replay namespaces.
export const CONTRACT_VERSION = 1;
export const EVENT_TYPES = Object.freeze(['INITIAL_BREAK','BOS','CHOCH','SWING_HIGH','SWING_LOW','ZONE_OBSERVED','ZONE_TOUCH','ZONE_DEPARTURE','ZONE_BREAK','ZONE_RECLAIM','STRUCTURE_CHANGED']);
const need=(ok,msg)=>{if(!ok)throw new TypeError(msg)};
const str=(s)=>typeof s==='string'&&s.length>0&&s.length<=512&&s===s.trim();
const ts=(n)=>Number.isSafeInteger(n)&&n>0;
const validScope=s=>s&&['venue','symbol','timeframe','stream'].every(k=>str(s[k]));
export function scopeKey(scope){
 need(validScope(scope),'scope: venue/symbol/timeframe/stream required');
 return JSON.stringify([scope.venue,scope.symbol,scope.timeframe,scope.stream]);
}
// Only explicitly named scalar fields. No implicit probabilities or arbitrary nested payload.
export function eventV1(x){
 need(x&&x.schemaVersion===CONTRACT_VERSION,'event schema version');
 const scope=scopeKey(x.scope);
 need(EVENT_TYPES.includes(x.type),'event type');
 need(str(x.sourceModule)&&str(x.sourceVersion)&&str(x.subjectRef),'source and subject identity');
 need(ts(x.occurredAt)&&ts(x.availableAt)&&x.occurredAt<=x.availableAt,'event chronology');
 need(x.price===null||Number.isFinite(x.price)&&x.price>0,'price');
 need(['UP','DOWN','NONE'].includes(x.direction),'direction');
 need(Array.isArray(x.parentIds)&&x.parentIds.every(str)&&new Set(x.parentIds).size===x.parentIds.length,'parentIds');
 // Identity is a canonical tuple, not a sequence counter or rounded price.
 // Separate versions/streams are deliberately not merged. Same physical event across modules needs explicit reconciliation later.
 const id=JSON.stringify([scope,x.sourceModule,x.sourceVersion,x.type,x.subjectRef,x.occurredAt]);
 // Parent ids can exceed ordinary identifier length; cap total canonical id length to protect v1.
 need(id.length<=512,'event identity too long');
 need(x.eventId===undefined||x.eventId===id,'event id mismatch');
 return Object.freeze({schemaVersion:1,eventId:id,scope:Object.freeze({venue:x.scope.venue,symbol:x.scope.symbol,timeframe:x.scope.timeframe,stream:x.scope.stream}),type:x.type,sourceModule:x.sourceModule,sourceVersion:x.sourceVersion,subjectRef:x.subjectRef,occurredAt:x.occurredAt,availableAt:x.availableAt,price:x.price,direction:x.direction,parentIds:Object.freeze([...x.parentIds].sort())});
}
export function cutoffV1(c){need(ts(c),'invalid cutoff');return c;}
