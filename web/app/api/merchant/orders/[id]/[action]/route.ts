import {backend,json} from '../../../../../../lib/backend';
import {merchantGate} from '../../../../../../lib/merchant';
export async function POST(req:Request,ctx:{params:Promise<{id:string;action:string}>}){
  const denied=merchantGate(req);
  if(denied)return denied;
  const {id,action}=await ctx.params;
  if(!/^shop-[a-f0-9-]{36}$/.test(id)||!['confirm','reject'].includes(action))return json({error:'Unknown order action'},400);
  try{
    const response=await backend('/merchant/orders/'+id+'/'+action,{},true);
    return json(await response.json(),response.status);
  }catch{return json({error:'Could not verify the decision. Refresh the order list.'},502)}
}
