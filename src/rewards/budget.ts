import {z} from 'zod';
import type {Order} from '../config.js';
import {OrderStore,ServiceError} from './store.js';
import {ruleFor} from './tiers.js';

function units(tokens:string){
  const [whole='',fraction='']=tokens.split('.');
  return BigInt(whole)*10_000_000n+BigInt(fraction.padEnd(7,'0'));
}
export function amount(value:bigint){
  const s=value.toString().padStart(8,'0');
  return (s.slice(0,-7)+'.'+s.slice(-7)).replace(/\.?0+$/,'');
}
const limit=z.string().regex(/^\d{1,32}(\.\d{1,7})?$/).transform(units);
export const budgetSettings=z.object({
  REWARD_DAILY_LIMIT:limit.prefault('100'),
  REWARD_PER_CUSTOMER_DAILY_LIMIT:limit.prefault('20'),
  REWARD_DAILY_WARN_PERCENT:z.coerce.number().int().min(1).max(100).default(80)
});
export type Limits=z.infer<typeof budgetSettings>;

function expected(milestone:string){
  // Historical order_confirmed receipts on campaigns 1 and 2 used a fixed two tokens.
  return milestone==='order_confirmed'?'2':String(ruleFor(milestone).rewardAmount);
}
export class BudgetError extends ServiceError {
  constructor(readonly scope:'shop'|'customer',remaining:bigint,requested:string){
    super((scope==='shop'?'Shop':'Customer')+' daily reward limit would be exceeded. '+
      amount(remaining)+' AXRWD left, '+requested+' needed. Order still pending. Retry after 00:00 UTC.');
  }
}
export class DailyBudget {
  constructor(private store:OrderStore,private limits:Limits){}
  private totals(day:string,wallet?:string){
    let used=0n,customer=0n;
    for(const row of this.store.forDay(day)){
      if(row.result.status!=='pending' && row.result.status!=='rewarded')continue;
      const value=units(row.result.rewardAmount??row.reservedAmount??expected(row.order.milestone));
      used+=value;
      if(wallet===row.order.customerAddress)customer+=value;
    }
    return {used,customer};
  }
  check(order:Order,requested=expected(order.milestone)){
    const timestamp=new Date().toISOString();
    const {used,customer}=this.totals(timestamp.slice(0,10),order.customerAddress);
    const check=(scope:'shop'|'customer',left:bigint)=>{
      if(units(requested)>left)throw new BudgetError(scope,left>0n?left:0n,requested);
    };
    check('shop',this.limits.REWARD_DAILY_LIMIT-used);
    check('customer',this.limits.REWARD_PER_CUSTOMER_DAILY_LIMIT-customer);
    return {timestamp,reservedAmount:requested};
  }
  summary(){
    const day=new Date().toISOString().slice(0,10);
    const {used}=this.totals(day);
    const {REWARD_DAILY_LIMIT:limit,REWARD_DAILY_WARN_PERCENT:warnPercent}=this.limits;
    return {day,limit:amount(limit),used:amount(used),remaining:amount(used<limit?limit-used:0n),
      warnPercent,warning:used*100n>=limit*BigInt(warnPercent)};
  }
}
