// Read-only account reconciliation; no storage or trading authority.
// Balances are user-confirmed exchange values, not reconstructed from old journal history.
import {calculate} from './index.mjs';
const bad=reason=>({status:'INVALID',reason,orderAuthority:false});
const num=(v,min=0)=>typeof v==='number'&&Number.isFinite(v)&&v>=min;
const id=v=>typeof v==='string'&&v.trim().length>0;
const time=v=>Number.isSafeInteger(v)&&v>=0;
const SPOT_TTL=72*3600000;
export function reconcileAccount(snapshot,now){
 if(!snapshot||!['SPOT','FUTURES'].includes(snapshot.mode)||!id(snapshot.accountId)||snapshot.confirmed!==true||!time(now)||!time(snapshot.asOf)||snapshot.asOf>now||now-snapshot.asOf>=300000)return bad('ACCOUNT_SNAPSHOT_STALE_OR_UNCONFIRMED');
 const {mode,accountId,asOf,balance,available,positions}=snapshot;
 if(!num(balance)||balance<=0||!num(available)||available>balance||!Array.isArray(positions)||snapshot.complete!==true)return bad('ACCOUNT_INCOMPLETE');
 const seen=new Set(),exposure=Object.create(null),deadlines=[];let openRisk=0;
 for(const p of positions){
  if(!p||!id(p.id)||seen.has(p.id)||p.mode!==mode||p.accountId!==accountId||!id(p.symbol))return bad('POSITION_SCOPE');
  seen.add(p.id);
  if(mode==='SPOT'){
   if(p.side!=='LONG'||!num(p.remainingCost)||p.remainingCost<=0||!num(p.remainingQuantity)||p.remainingQuantity<=0||!time(p.filledAt)||p.filledAt>asOf||!time(p.filledAt+SPOT_TTL))return bad('SPOT_POSITION_INCOMPLETE');
   exposure[p.symbol]=(exposure[p.symbol]||0)+p.remainingCost;
   const deadline=p.filledAt+SPOT_TTL;
   deadlines.push({id:p.id,symbol:p.symbol,deadline,remainingMs:Math.max(0,deadline-now),status:now>=deadline?'EXIT_DUE':'ACTIVE'});
  }else{
   if(!['LONG','SHORT'].includes(p.side)||!num(p.modeledRisk)||p.riskVerified!==true)return bad('FUTURES_RISK_UNKNOWN');
   openRisk+=p.modeledRisk;
  }
 }
 if(!Number.isFinite(openRisk)||Object.values(exposure).some(v=>!Number.isFinite(v)))return bad('PRECISION');
 return {status:'VALID',mode,accountId,asOf,balance,available,activeCount:positions.length,exposure,openRisk,deadlines,orderAuthority:false};
}
export function planWithAccount(mode,input,snapshot,now){
 const a=reconcileAccount(snapshot,now);
 if(a.status!=='VALID')return a;
 if(!input||mode!==a.mode||!id(input.symbol))return bad('ACCOUNT_SCOPE');
 // Never use caller-supplied overrides for reconciled capital or existing exposure.
 const common={...input,balance:a.balance};
 const r=mode==='SPOT'?calculate(mode,{...common,freeCash:a.available,activeCount:a.activeCount,symbolExposure:a.exposure[input.symbol]||0}):calculate(mode,{...common,freeMargin:a.available,openRisk:a.openRisk});
 return {...r,accountAsOf:a.asOf,accountId:a.accountId,symbol:input.symbol,deadlines:a.deadlines,orderAuthority:false};
}
// Existing journal records are historical observations/trades, not a balance ledger.
// Only explicitly classified actual trades can contribute to mode-specific PnL.
// Legacy / unknown scope is disclosed, not guessed from a LONG direction.
export function summarizeJournal(envelope){
 if(!envelope||!Array.isArray(envelope.actualTrades))return bad('JOURNAL_UNAVAILABLE');
 const out={SPOT:{closed:0,netPnl:0,unknownPnl:0},FUTURES:{closed:0,netPnl:0,unknownPnl:0},unclassified:0,openRecords:0,voidRecords:0};
 const ids=new Set();
 for(const r of envelope.actualTrades){
  if(!r||!id(r.id)||ids.has(r.id)||!['open','closed','void'].includes(r.status))return bad('JOURNAL_INVALID');
  ids.add(r.id);
  if(r.status==='void'){out.voidRecords++;continue;}
  if(r.status==='open'){out.openRecords++;continue;}
  if(!['SPOT','FUTURES'].includes(r.tradeMode)||!id(r.accountId)){out.unclassified++;continue;}
  const m=out[r.tradeMode];m.closed++;
  if(typeof r.netPnl==='number'&&Number.isFinite(r.netPnl)&&r.pnlCurrency==='USDT')m.netPnl+=r.netPnl;
  else m.unknownPnl++;
 }
 if(!Number.isFinite(out.SPOT.netPnl)||!Number.isFinite(out.FUTURES.netPnl))return bad('PRECISION');
 return {status:'VALID',...out,usableForBalance:false,orderAuthority:false};
}
