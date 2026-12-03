import assert from 'node:assert/strict';
import {planRisk} from '../src/core/manual-risk-planner.mjs';
const base={side:'LONG',balance:1000,riskPct:1,maxRiskPct:1,entry:100,stop:95,target:110,leverage:2,maxLeverage:3,marginPct:100,feeBps:0,slippageBps:0,fundingBps:0,qtyStep:.01};
const x=planRisk(base);assert.equal(x.status,'VALID');assert.equal(x.quantity,2);assert.equal(x.modeledLoss,10);assert.equal(x.modeledReward,20);assert.equal(x.netRR,2);assert.equal(x.initialMargin,100);assert.equal(x.orderAuthority,false);
const sh=planRisk({...base,side:'SHORT',stop:105,target:90});assert.equal(sh.quantity,2);assert.equal(sh.netRR,2);
const fee=planRisk({...base,feeBps:5,slippageBps:5,fundingBps:10});assert.ok(fee.quantity<x.quantity&&fee.netRR<2&&fee.modeledLoss<=10);
const margin=planRisk({...base,marginPct:1});assert.equal(margin.limitingFactor,'MARGIN');assert.equal(margin.quantity,.2);assert.ok(margin.marginWithReserve<=10);
for(const patch of [{riskPct:2},{leverage:4},{stop:105},{target:99},{qtyStep:3},{feeBps:NaN},{balance:0},{fundingBps:-1},{side:'SHORT'},{entry:Infinity}])assert.equal(planRisk({...base,...patch}).status,'INVALID',JSON.stringify(patch));
for(const side of ['LONG','SHORT'])for(let i=1;i<=100;i++){const p=planRisk({...base,side,stop:100+(side==='LONG'?-i/10:i/10),target:100+(side==='LONG'?i/5:-i/5),feeBps:7,slippageBps:11,fundingBps:9,marginPct:17,qtyStep:.003});if(p.status==='VALID'){assert.ok(p.modeledLoss<=p.riskBudget&&p.marginWithReserve<=p.marginBudget);assert.equal(p.liquidationVerified,false);}}
console.log('PASS linear long/short sizing, costs, margin/risk limits, precision, invalid inputs, 200 deterministic boundary scenarios');
