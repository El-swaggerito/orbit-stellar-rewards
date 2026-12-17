import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,readdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {z} from 'zod';
import {ServiceError,type Result} from './rewards/store.js';
import type {RewardsService} from './rewards/index.js';

import {rules,selectTier} from './rewards/tiers.js';

export const catalog=z.array(z.object({id:z.string(),name:z.string(),price:z.number().int().positive()}))
  .parse(JSON.parse(readFileSync('catalog.json','utf8')));
export const draft=z.strictObject({
  customerName:z.string().trim().min(1).max(80),
  customerContact:z.string().trim().min(5).max(120),
  items:z.array(z.strictObject({id:z.string().max(40),quantity:z.number().int().min(1).max(20)})).min(1).max(12)
});
export const shopId=z.string().regex(/^shop-[a-f0-9-]{36}$/);
type ShopOrder={
  id:string;customerName:string;customerContact:string;customerWalletAddress?:string;
  items:Array<{id:string;name:string;price:number;quantity:number}>;total:number;
  status:'pending_merchant'|'confirmed'|'rejected';createdAt:string;reward?:Result;milestone?:string;
};
type Row={owner:string;order:ShopOrder};
const owner=(session:string)=>createHash('sha256').update(session).digest('hex');

export class ShopStore {
  private readonly wallets=new Set<string>();
  private readonly active=new Set<string>();
  constructor(private dir:string,private readonly capacity=Infinity){mkdirSync(dir,{recursive:true,mode:0o700})}
  private write(row:Row){
    const tmp=join(this.dir,randomUUID()+'.tmp');
    writeFileSync(tmp,JSON.stringify(row),{mode:0o600,flag:'wx',flush:true});
    renameSync(tmp,join(this.dir,row.order.id+'.json'));
  }
  private read(id:string):Row{
    if(shopId.safeParse(id).success){
      try{return JSON.parse(readFileSync(join(this.dir,id+'.json'),'utf8'))}
      catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
    }
    throw new ServiceError('Order not found',404);
  }
  list(){
    return readdirSync(this.dir).filter(f=>f.endsWith('.json')).map(f=>this.read(f.slice(0,-5)).order)
      .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  }
  create(session:string,input:unknown,wallet?:string){
    const data=draft.parse(input);
    const items=data.items.map(({id,quantity})=>{
      const item=catalog.find(i=>i.id===id);
      if(!item)throw new ServiceError('Unknown catalog item',400);
      return {...item,quantity};
    });
    const order:ShopOrder={...data,items,id:'shop-'+randomUUID(),createdAt:new Date().toISOString(),
      status:'pending_merchant',customerWalletAddress:wallet,total:items.reduce((sum,i)=>sum+i.price*i.quantity,0)};
    if(Number.isFinite(this.capacity)){
      const rows=this.list();
      const count=rows.length-this.capacity+1;
      if(count>0){
        const expired=rows.reverse().filter(o=>!this.active.has(o.id)).slice(0,count);
        if(expired.length<count)throw new ServiceError('Shop busy. Try again shortly.',503);
        for(const o of expired)unlinkSync(join(this.dir,o.id+'.json'));
      }
    }
    this.write({owner:owner(session),order});
    return order;
  }
  status(session:string,id:string){
    const row=this.read(id);
    if(row.owner!==owner(session))throw new ServiceError('Order not found',404);
    return {id,status:row.order.status,total:row.order.total};
  }
  syncRewards(service:Pick<RewardsService,'orderStatus'>){
    for(const order of this.list()){
      if(order.status!=='pending_merchant'||this.active.has(order.id))continue;
      const record=service.orderStatus(order.id);
      if(!record || record.customerAddress!==order.customerWalletAddress ||
        (order.milestone ? order.milestone!==record.milestone :
          record.milestone!=='order_confirmed' && !rules.some(r=>r.milestone===record.milestone)))continue;
      const {status,txHash,rewardAmount}=record;
      if(order.reward?.status===status && order.reward.txHash===txHash)continue;
      const row=this.read(order.id);
      row.order.milestone=record.milestone;
      row.order.reward={status,txHash,rewardAmount};
      if(status==='rewarded'||status==='already_rewarded')row.order.status='confirmed';
      this.write(row);
    }
  }
  async decide(id:string,action:'confirm'|'reject',rewards:Pick<RewardsService,'confirmOrder'> & Partial<Pick<RewardsService,'orderStatus'>>){
    const row=this.read(id), order=row.order;
    if(this.active.has(id))throw new ServiceError('Decision already in progress');
    if(order.status==='confirmed' && action==='confirm')return order;
    if(order.status!=='pending_merchant')throw new ServiceError('Order already decided');
    if(action==='reject'){
      if(order.reward?.status==='pending')throw new ServiceError('Reward submission awaiting verification');
      order.status='rejected';
      this.write(row);
      return order;
    }
    if(!order.customerWalletAddress)throw new ServiceError('A customer wallet is required');
    const wallet=order.customerWalletAddress;
    if(this.wallets.has(wallet))throw new ServiceError('Another approval for this wallet is in progress');
    const history=this.list().filter(o=>o.id!==id && o.customerWalletAddress===wallet);
    if(history.some(o=>o.reward?.status==='pending'))
      throw new ServiceError('Wait for the previous reward for this wallet to settle');
    // Duplicate protection on chain includes the milestone. Keep the original
    // selection on retry, including legacy receipts from before tiers.
    const milestone=rewards.orderStatus?.(id)?.milestone ?? (order.reward?(order.milestone??'order_confirmed'):
      selectTier(order.total,history.some(o=>o.status==='confirmed')).milestone);
    this.wallets.add(wallet);
    this.active.add(id);
    try{
      order.reward=await rewards.confirmOrder({orderId:id,customerAddress:wallet,milestone});
      order.milestone=milestone;
      if(['rewarded','already_rewarded'].includes(order.reward.status))order.status='confirmed';
      this.write(row);
      return order;
    }finally{this.active.delete(id);this.wallets.delete(wallet)}
  }
}
