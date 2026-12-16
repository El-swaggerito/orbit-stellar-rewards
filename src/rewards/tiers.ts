import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {ServiceError} from './store.js';

const rewardAmount=z.number().int().positive();
const tier=<T extends string>(name:T)=>z.strictObject({
  milestone:z.literal(name),minNaira:z.number().int().nonnegative(),rewardAmount
});
export const tierSchema=z.strictObject({
  tiers:z.tuple([tier('order_small'),tier('order_medium'),tier('order_large')]),
  repeat:z.strictObject({milestone:z.literal('repeat_customer'),rewardAmount})
}).refine(({tiers:[small,medium,large]})=>small.minNaira===0 &&
  small.minNaira<medium.minNaira && medium.minNaira<large.minNaira,
  'Tier minimums must start at zero and strictly increase');

export const config=tierSchema.parse(JSON.parse(readFileSync('rewards.config.json','utf8')));
export const rules=[...config.tiers,config.repeat];

export function selectTier(total:number,repeat:boolean){
  if(!Number.isSafeInteger(total)||total<0)throw new ServiceError('Invalid order total',400);
  if(repeat)return config.repeat;
  const [small,medium,large]=config.tiers;
  return total>=large.minNaira?large:total>=medium.minNaira?medium:small;
}
export function ruleFor(milestone:string){
  const rule=rules.find(r=>r.milestone===milestone);
  if(!rule)throw new ServiceError('Unknown milestone',400);
  return rule;
}

export function describeTiers(){
  const money=(n:number)=>'₦'+n.toLocaleString('en-NG');
  const sizes=config.tiers.map(({minNaira,rewardAmount},i)=>{
    const next=config.tiers[i+1];
    const range=next?money(minNaira)+'–'+money(next.minNaira-1):money(minNaira)+' and above';
    return range+' → '+rewardAmount+' AXRWD';
  });
  return 'First merchant-approved order for a wallet: '+sizes.join(', ')+'. From the second confirmed order, '+
    config.repeat.rewardAmount+' AXRWD replaces the size reward. Merchant approval, campaign limits and available funds apply. Claim separately in My rewards.';
}
