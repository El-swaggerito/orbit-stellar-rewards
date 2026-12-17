// Both demo launchers use this adapter. The live server always uses connect().
import {simulatedCampaign} from './simulated-campaign.js';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {StrKey} from '@stellar/stellar-sdk';
import {buildApp} from './app.js';
import {selectModel} from './assistant/model.js';
import type {Claims} from './claims.js';
import type {Order} from './config.js';
import {budgetSettings,DailyBudget} from './rewards/budget.js';
import {ruleFor} from './rewards/tiers.js';
import {ShopStore} from './orders.js';
import {OrderStore, ServiceError, type Result} from './rewards/store.js';

// Synthetic public account identifier. No signer or secret exists in the demo.
export const demoAddress=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,42));

export function simulatedRewards(network:string, dir:string, limits=budgetSettings.parse({})) {
  if(network!=='testnet')throw Error('Simulated rewards require testnet');
  const store=new OrderStore(join(dir,'receipts'));
  const budget=new DailyBudget(store,limits);
  const startTime=Math.floor(Date.now()/1000);
  let allocated=0, claimed=0;
  let ticket:string|undefined;
  const check=(address:string)=>{
    if(address!==demoAddress)throw new ServiceError('Use the simulated wallet',400);
  };
  const service={
    recent:()=>store.recent(),
    orderStatus(orderId:string){
      const row=store.lookup(orderId);
      return row && {...row.order,...row.result};
    },
    async confirmOrder(order:Order):Promise<Result>{
      check(order.customerAddress);
      const {rewardAmount}=ruleFor(order.milestone);
      const saved=store.get(order);
      if(saved)return saved;
      // No await between checking and reserving, so concurrent approvals cannot interleave.
      const reservation=budget.check(order);
      if(rewardAmount>100-allocated)throw new ServiceError('Demo funds exhausted');
      const result:Result={status:'rewarded',rewardAmount:String(rewardAmount),txHash:null};
      if(!store.reserve(order,result,undefined,reservation))return store.get(order)!;
      allocated+=rewardAmount;
      ticket=undefined;
      return result;
    },
    async getCustomerRewards(address:string){
      check(address);
      return {claimable:String(allocated-claimed),lifetimeEarned:String(allocated)};
    },
    async summary(){
      return {budget:budget.summary(),name:'Amaka’s Kitchen · Demo',status:'Active' as const,startTime,endTime:startTime+30*86400,
        perAgentCap:'100',funded:'100',allocated:String(allocated),claimed:String(claimed),availableUnusedFunds:String(100-allocated)};
    }
  };
  const claims:Pick<Claims,'prepare'|'submit'>={
    async prepare(address){
      check(address);
      if(allocated===claimed)return {step:'nothing_to_claim'};
      ticket='demo-'+randomUUID();
      return {step:'claim',amount:String(allocated-claimed),unsignedXdr:ticket};
    },
    async submit({step,signedXdr}){
      if(!ticket||step!=='claim'||signedXdr!=='accepted-'+ticket)
        throw new ServiceError('Refresh the simulated balance and try again',400);
      ticket=undefined;
      claimed=allocated;
      return {status:'success',txHash:'simulated'};
    }
  };
  return {service,claims};
}

export function buildDemo(network:string,dir:string,internalKey:string,origin:string, limits=budgetSettings.parse({}), hosted=false){
  const {service,claims}=simulatedRewards(network,dir,limits);
  return buildApp(service,internalKey,origin,claims,new ShopStore(join(dir,'orders'),hosted?200:Infinity),selectModel({ASSISTANT_PROVIDER:'mock'}),
    simulatedCampaign(network,demoAddress),hosted?demoAddress:undefined);
}
