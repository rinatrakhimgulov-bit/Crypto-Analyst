// Manual model of linear quote-margined instruments. No order authority.
export function planRisk(x){
 const fail=reason=>({status:'INVALID',reason});
 if(!x||!['LONG','SHORT'].includes(x.side))return fail('SIDE');
 const keys=['balance','riskPct','maxRiskPct','entry','stop','target','leverage','maxLeverage','marginPct','feeBps','slippageBps','fundingBps','qtyStep'];
 if(keys.some(k=>typeof x[k]!=='number'||!Number.isFinite(x[k])))return fail('INPUT_REQUIRED');
 const {balance,riskPct,maxRiskPct,entry,stop,target,leverage,maxLeverage,marginPct,feeBps,slippageBps,fundingBps,qtyStep}=x;
 if(Math.min(balance,entry,stop,target,qtyStep)<=0)return fail('POSITIVE_INPUT');
 if(!(riskPct>0&&riskPct<=maxRiskPct&&maxRiskPct<=100))return fail('RISK_LIMIT');
 if(!(leverage>=1&&leverage<=maxLeverage&&maxLeverage<=1000))return fail('LEVERAGE_LIMIT');
 if(!(marginPct>0&&marginPct<=100))return fail('MARGIN_LIMIT');
 if([feeBps,slippageBps,fundingBps].some(n=>n<0||n>=10000))return fail('COST_RANGE');
 const d=x.side==='LONG'?1:-1;
 if(d*(entry-stop)<=0||d*(target-entry)<=0)return fail('PRICE_ORDER');
 const s=slippageBps/10000,f=feeBps/10000,open=entry*(1+d*s),lossExit=stop*(1-d*s),winExit=target*(1-d*s);
 const reserve=Math.max(open,lossExit,winExit)*fundingBps/10000;
 const unitLoss=d*(open-lossExit)+(open+lossExit)*f+reserve;
 const unitWin=d*(winExit-open)-(open+winExit)*f-reserve;
 const unitMargin=open/leverage+(open+Math.max(lossExit,winExit))*f+reserve;
 const riskBudget=balance*riskPct/100,marginBudget=balance*marginPct/100;
 const limit=Math.min(riskBudget/unitLoss,marginBudget/unitMargin),steps=Math.floor(limit/qtyStep);
 if(!Number.isSafeInteger(steps)||steps<1||![open,lossExit,winExit,unitLoss,unitWin,unitMargin,riskBudget,marginBudget].every(Number.isFinite)||unitLoss<=0||unitMargin<=0)return fail('SIZE_OR_PRECISION');
 let quantity=steps*qtyStep;
 if(quantity*unitLoss>riskBudget||quantity*unitMargin>marginBudget)quantity=(steps-1)*qtyStep;
 if(!(quantity>0&&quantity*unitLoss<=riskBudget&&quantity*unitMargin<=marginBudget))return fail('SIZE_OR_PRECISION');
 const modeledLoss=quantity*unitLoss,modeledReward=quantity*unitWin;
 const result={status:'VALID',side:x.side,quantity,notional:quantity*open,initialMargin:quantity*open/leverage,marginWithReserve:quantity*unitMargin,riskBudget,marginBudget,modeledLoss,modeledReward,netRR:unitWin/unitLoss,riskPctUsed:100*modeledLoss/balance,limitingFactor:riskBudget/unitLoss<=marginBudget/unitMargin?'RISK':'MARGIN',targetNetPositive:unitWin>0,orderAuthority:false,liquidationVerified:false};
 return Object.values(result).some(v=>typeof v==='number'&&!Number.isFinite(v))?fail('SIZE_OR_PRECISION'):result;
}
