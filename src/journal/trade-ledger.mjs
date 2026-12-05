// Independent, append-only manual fill ledger. No market predictions or order authority.
const fail=reason=>({status:'INVALID',reason,orderAuthority:false});
const num=v=>typeof v==='number'&&Number.isFinite(v);
const pos=v=>num(v)&&v>0;
const str=v=>typeof v==='string'&&v.trim().length>0;
const ts=v=>Number.isSafeInteger(v)&&v>=0;
const ttl=259200000;
export function projectTradeLedger(events,now){
 if(!Array.isArray(events)||!ts(now))return fail('INPUT');
 const ids=new Set(),lots=new Map(),realized=[],balances=new Map();
 let previous=-1;
 for(const e of events){
  if(!e||!str(e.id)||ids.has(e.id)||e.confirmed!==true||!ts(e.at)||e.at>now||e.at<previous||!['SPOT','FUTURES'].includes(e.mode)||!str(e.accountId)||!str(e.symbol)||!['OPEN_FILL','CLOSE_FILL'].includes(e.type)||!pos(e.quantity)||!pos(e.price)||!num(e.fee)||e.fee<0||e.currency!=='USDT')return fail('EVENT_INVALID');
  if(e.mode==='SPOT'&&!/^[A-Z0-9]+-USDT$/.test(e.symbol)||e.mode==='FUTURES'&&!/^[A-Z0-9]+-USDT-SWAP$/.test(e.symbol))return fail('SYMBOL_SCOPE');
  ids.add(e.id);previous=e.at;
  if(e.type==='OPEN_FILL'){
   if(!['LONG','SHORT'].includes(e.side)||(e.mode==='SPOT'&&e.side!=='LONG')||(e.observationId!=null&&!str(e.observationId))||(e.mode==='SPOT'&&!ts(e.at+ttl)))return fail('OPEN_INVALID');
   const cost=e.quantity*e.price+e.fee;if(!pos(cost))return fail('PRECISION');
   lots.set(e.id,{id:e.id,mode:e.mode,accountId:e.accountId,symbol:e.symbol,side:e.side,filledAt:e.at,entryPrice:e.price,remainingQuantity:e.quantity,remainingCost:cost,remainingEntryFee:e.fee,observationId:e.observationId??null,deadline:e.mode==='SPOT'?e.at+ttl:null});
  }else{
   const l=lots.get(e.openId);
   if(!l||l.remainingQuantity<=0||l.mode!==e.mode||l.accountId!==e.accountId||l.symbol!==e.symbol||e.at<l.filledAt||!num(e.funding)||e.mode==='SPOT'&&e.funding!==0)return fail('CLOSE_SCOPE');
   const diff=l.remainingQuantity-e.quantity,tolerance=Math.max(l.remainingQuantity,e.quantity)*Number.EPSILON*8;
   if(diff< -tolerance)return fail('OVER_CLOSE');
   const qty=Math.abs(diff)<=tolerance?l.remainingQuantity:e.quantity;
   const ratio=qty/l.remainingQuantity,entryFee=l.remainingEntryFee*ratio,cost=l.remainingCost*ratio;
   const gross=(l.side==='LONG'?1:-1)*(e.price-l.entryPrice)*qty,net=gross-entryFee-e.fee-e.funding;
   if(![gross,net,cost].every(num))return fail('PRECISION');
   l.remainingQuantity-=qty;l.remainingCost-=cost;l.remainingEntryFee-=entryFee;
   if(Math.abs(l.remainingQuantity)<=tolerance){l.remainingQuantity=0;l.remainingCost=0;l.remainingEntryFee=0;}
   realized.push({id:e.id,openId:e.openId,mode:e.mode,accountId:e.accountId,symbol:e.symbol,side:l.side,at:e.at,quantity:qty,netPnl:net,pnlCurrency:'USDT',observationId:l.observationId,fullyClosed:l.remainingQuantity===0});
   const key=JSON.stringify([e.mode,e.accountId]),total=(balances.get(key)||0)+net;if(!num(total))return fail('PRECISION');balances.set(key,total);
  }
 }
 const positions=[...lots.values()].filter(l=>l.remainingQuantity>0).map(l=>({...l,remainingMs:l.deadline===null?null:Math.max(0,l.deadline-now),status:l.deadline!==null&&now>=l.deadline?'EXIT_DUE':'OPEN'}));
 return {status:'VALID',positions,realized,realizedByAccount:[...balances].map(([key,netPnl])=>{const [mode,accountId]=JSON.parse(key);return {mode,accountId,netPnl}}),balanceVerified:false,orderAuthority:false};
}
// Only a separately confirmed, complete exchange/account snapshot may supply free cash.
// A future position requires independently confirmed current risk, not the historical fill risk.
export function accountFromLedger(events,confirmation,now){
 const p=projectTradeLedger(events,now);if(p.status!=='VALID')return p;
 const c=confirmation;
 if(!c||!['SPOT','FUTURES'].includes(c.mode)||!str(c.accountId)||c.confirmed!==true||c.complete!==true||!ts(c.asOf)||!ts(now)||c.asOf>now||now-c.asOf>=300000||!pos(c.balance)||!num(c.available)||c.available<0||c.available>c.balance)return fail('ACCOUNT_CONFIRMATION');
 if(events.some(e=>e.mode===c.mode&&e.accountId===c.accountId&&e.at>c.asOf))return fail('ACCOUNT_PRECEDES_FILL');
 const positions=p.positions.filter(l=>l.mode===c.mode&&l.accountId===c.accountId).map(l=>({...l}));
 if(c.mode==='FUTURES'){
  if(!Array.isArray(c.risks))return fail('RISK_UNKNOWN');
  const risks=new Map();
  for(const r of c.risks){if(!r||!str(r.id)||risks.has(r.id)||r.confirmed!==true||!num(r.modeledRisk)||r.modeledRisk<0)return fail('RISK_UNKNOWN');risks.set(r.id,r.modeledRisk);}
  if(risks.size!==positions.length||positions.some(l=>!risks.has(l.id)))return fail('RISK_UNKNOWN');
  for(const l of positions){l.modeledRisk=risks.get(l.id);l.riskVerified=true;}
 }
 return {status:'VALID',snapshot:{mode:c.mode,accountId:c.accountId,confirmed:true,complete:true,asOf:c.asOf,balance:c.balance,available:c.available,positions},orderAuthority:false};
}
