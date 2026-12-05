// Manual cash spot planning only. Rates are fractions, quantities are base units.
const invalid=reason=>({status:'INVALID',reason,orderAuthority:false});
const finite=(x,keys)=>keys.every(k=>typeof x[k]==='number'&&Number.isFinite(x[k]));
export function planSpot(x){
 if(!x||x.side!=='LONG')return invalid('SIDE');
 if(!finite(x,['balance','freeCash','allocationPct','entry','target','buyFee','sellFee','entrySlip','qtyStep','minNotional','tickSize','activeCount','maxPositions','symbolExposure','maxSymbolPct']))return invalid('INPUT_REQUIRED');
 const {balance,freeCash,allocationPct,entry,target,buyFee,sellFee,entrySlip,qtyStep,minNotional,tickSize,activeCount,maxPositions,symbolExposure,maxSymbolPct}=x;
 if(!(balance>0&&freeCash>=0&&allocationPct>0&&allocationPct<=100&&entry>0&&target>entry&&qtyStep>0&&tickSize>0&&minNotional>=0&&symbolExposure>=0&&maxSymbolPct>0&&maxSymbolPct<=100))return invalid('RANGE');
 if(![buyFee,sellFee,entrySlip].every(v=>v>=0&&v<1))return invalid('COST_RANGE');
 if(!Number.isSafeInteger(activeCount)||!Number.isSafeInteger(maxPositions)||activeCount<0||maxPositions<1)return invalid('POSITION_COUNT');
 if(activeCount>=maxPositions)return invalid('POSITION_LIMIT');
 const budget=balance*allocationPct/100;
 // Do not silently resize the approved lot or assume available cash from unrealized gains.
 if(freeCash<budget)return invalid('CASH_LIMIT');
 if(symbolExposure+budget>balance*maxSymbolPct/100)return invalid('SYMBOL_LIMIT');
 const modeledEntry=entry*(1+entrySlip),unitCost=modeledEntry*(1+buyFee);
 const ticks=Math.ceil(target/tickSize);
 if(!Number.isSafeInteger(ticks)||ticks<1)return invalid('PRECISION');
 // Round the sell limit upward, never lower the original TP.
 let limitPrice=ticks*tickSize;
 if(limitPrice<target)limitPrice=(ticks+1)*tickSize;
 let steps=Math.floor(budget/unitCost/qtyStep);
 if(!Number.isSafeInteger(steps)||steps<1)return invalid('SIZE');
 let quantity=steps*qtyStep;
 if(quantity*unitCost>budget)quantity=(--steps)*qtyStep;
 const cost=quantity*unitCost,notional=quantity*modeledEntry;
 if(!(quantity>0&&cost<=budget&&notional>=minNotional&&quantity*limitPrice>=minNotional))return invalid('MIN_ORDER_OR_SIZE');
 const proceeds=quantity*limitPrice*(1-sellFee),netProfit=proceeds-cost;
 if(!(netProfit>0))return invalid('TARGET_AFTER_COSTS');
 const breakeven=unitCost/(1-sellFee);
 let timeoutAt=null;
 if(x.filledAt!==undefined&&x.filledAt!==null){
  if(!Number.isSafeInteger(x.filledAt)||x.filledAt<0||!Number.isSafeInteger(x.filledAt+259200000))return invalid('FILL_TIME');
  timeoutAt=x.filledAt+259200000;
 }
 let stress=null;
 if(x.stressExitPrice!==undefined&&x.stressExitPrice!==null){
  if(!Number.isFinite(x.stressExitPrice)||x.stressExitPrice<0)return invalid('STRESS_PRICE');
  stress=quantity*x.stressExitPrice*(1-sellFee)-cost;
 }
 const result={status:'VALID',mode:'SPOT',side:'LONG',budget,quantity,limitPrice,originalTarget:target,modeledEntry,notional,cost,remainingCash:freeCash-cost,proceeds,netProfit,netReturnPct:netProfit/cost*100,bankReturnPct:netProfit/balance*100,breakeven,stressPnl:stress,maxCapitalAtRisk:cost,timeoutHours:72,timeoutAt,orderAuthority:false,priceStop:false,fillVerified:false};
 if(Object.values(result).some(v=>typeof v==='number'&&!Number.isFinite(v)))return invalid('PRECISION');
 return result;
}
