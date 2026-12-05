import {planSpot} from './spot-planner.mjs';
import {planRisk} from '../manual-risk-planner.mjs';
const fail=reason=>({status:'INVALID',reason,orderAuthority:false});
export function planFutures(x){
 if(!x||!['balance','freeMargin','openRisk','maxPortfolioRiskPct','minNetRR'].every(k=>typeof x[k]==='number'&&Number.isFinite(x[k])))return fail('INPUT_REQUIRED');
 if(!(x.balance>0&&x.freeMargin>=0&&x.openRisk>=0&&x.maxPortfolioRiskPct>0&&x.maxPortfolioRiskPct<=100&&x.minNetRR>=0))return fail('PORTFOLIO_RANGE');
 if(!['riskPct','maxRiskPct','marginPct'].every(k=>typeof x[k]==='number'&&Number.isFinite(x[k])))return fail('INPUT_REQUIRED');
 const residual=x.balance*x.maxPortfolioRiskPct/100-x.openRisk;
 if(residual<=0||x.balance*x.riskPct/100>residual)return fail('PORTFOLIO_RISK_LIMIT');
 if(x.freeMargin<=0)return fail('FREE_MARGIN');
 // Existing calculator preserves user risk/leverage policy; additionally constrain to free margin.
 const adjusted={...x,marginPct:Math.min(x.marginPct,x.freeMargin/x.balance*100)};
 const r=planRisk(adjusted);
 if(r.status!=='VALID')return r;
 if(r.marginWithReserve>x.freeMargin||r.modeledLoss+x.openRisk>x.balance*x.maxPortfolioRiskPct/100)return fail('PORTFOLIO_LIMIT');
 if(!r.targetNetPositive||r.netRR<x.minNetRR)return fail('TARGET_AFTER_COSTS');
 return {...r,mode:'FUTURES',portfolioRiskAfter:x.openRisk+r.modeledLoss,freeMarginAfter:x.freeMargin-r.marginWithReserve,requiresContractSpec:true,requiresLiquidationCheck:true,orderAuthority:false};
}
export function calculate(mode,input){
 if(mode==='SPOT')return planSpot(input);
 if(mode==='FUTURES')return planFutures(input);
 return fail('MODE');
}
