import {z} from 'zod';
import {address} from '../config.js';
import {catalog,type ShopStore} from '../orders.js';
import {ServiceError} from '../rewards/store.js';
import type {Message,Model} from './model.js';

export const chatBody=z.strictObject({
  sessionId:z.string().regex(/^[a-zA-Z0-9_-]{16,96}$/),
  message:z.string().trim().min(1).max(1000)
});
type Session={history:Message[];wallet?:string;last:number;hits:number[];busy:boolean};
type OrderAccess=Pick<ShopStore,'create'|'status'>;
type Balance=(wallet:string)=>Promise<{claimable:string}>;
export class Chat {
  private sessions=new Map<string,Session>();
  constructor(private readonly model:Model|undefined,private readonly store:OrderAccess,private readonly read:Balance){}
  async send({sessionId,message}:z.infer<typeof chatBody>){
    if(!this.model)throw new ServiceError('Chat is unavailable. Configure the model provider key and model.',503);
    if(/\bS[A-Z2-7]{55}\b|sk-(?:ant-)?[a-zA-Z0-9_-]{12,}/i.test(message))throw new ServiceError('Never send a private key in chat.',400);
    const now=Date.now();
    for(const [id,s] of this.sessions)if(!s.busy && now-s.last>1800000)this.sessions.delete(id);
    if(!this.sessions.has(sessionId) && this.sessions.size>=1000)throw new ServiceError('Chat is busy',503);
    const s:Session=this.sessions.get(sessionId)??{history:[],last:now,hits:[],busy:false};
    s.hits=s.hits.filter(t=>now-t<60000);
    if(s.hits.length>=12)throw new ServiceError('Too many messages. Wait a minute.',429);
    if(s.busy)throw new ServiceError('Please wait for the previous reply');
    s.hits.push(now);s.last=now;s.busy=true;this.sessions.set(sessionId,s);
    try{
      const wallet=message.match(/\bG[A-Z2-7]{55}\b/g);
      if(wallet){
        if(wallet.length!==1 || !address.safeParse(wallet[0]).success)throw new ServiceError('Send one valid Stellar public address.',400);
        s.wallet=wallet[0];
      }
      const messages:Message[]=[...s.history,{role:'user',content:message}];
      const finish=(reply:string,orderId?:string)=>{
        // Keep whole user/reply pairs only. Never orphan a provider tool_result.
        s.history=[...s.history,{role:'user' as const,content:message},{role:'assistant' as const,content:reply}].slice(-20);
        return {reply,orderId};
      };
      for(let turn=0;turn<5;turn++){
        const blocks=await this.model(messages);
        const calls=blocks.filter(b=>b.type==='tool_use');
        if(!calls.length){
          const text=blocks.filter(b=>b.type==='text').map(b=>b.text).join(' ').trim().slice(0,3000);
          return finish(text||'Please rephrase your order.');
        }
        messages.push({role:'assistant',content:blocks});
        const results=[];
        for(const call of calls){
          let value:unknown, failed=false;
          try{
            switch(call.name){
              case 'get_catalog':value={currency:'NGN',items:catalog};break;
              case 'get_order_status':value=this.store.status(sessionId,z.object({id:z.string()}).parse(call.input).id);break;
              case 'get_reward_info':
                value={program:'A merchant-approved eligible order may earn testnet AXRWD. Claim separately in My rewards.',
                  claimable:s.wallet?(await this.read(s.wallet)).claimable:undefined};break;
              case 'create_order':{
                const order=this.store.create(sessionId,call.input,s.wallet);
                return finish('Order '+order.id+' saved for ₦'+order.total.toLocaleString('en-NG')+
                  '. Awaiting merchant approval. '+(s.wallet?'No reward has been issued yet.':'No wallet was attached.'),order.id);
              }
              default:throw Error('Tool not allowed');
            }
          }catch{value='Request rejected. Check the tool name, catalog item IDs, quantities and customer details.';failed=true}
          results.push({type:'tool_result' as const,tool_use_id:call.id,content:JSON.stringify(value),is_error:failed});
        }
        messages.push({role:'user',content:results});
      }
      throw new ServiceError('Please simplify your request.',422);
    }finally{s.busy=false}
  }
}
