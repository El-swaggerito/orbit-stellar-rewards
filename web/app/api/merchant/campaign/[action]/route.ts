import {merchantGate} from '../../../../../lib/merchant';
import {backend,json} from '../../../../../lib/backend';

type Context={params:Promise<{action:string}>};
async function handle(req:Request,ctx:Context){
  const denied=merchantGate(req);
  if(denied)return denied;
  const {action}=await ctx.params;
  const valid=req.method==='GET'?action==='options':
    ['prepare-create','prepare-fund','prepare-add-rules','prepare-add-verifier','submit'].includes(action);
  if(!valid)return json({error:'Unknown setup step.'},404);
  try{
    const body=req.method==='POST'?await req.json():undefined;
    const response=await backend('/merchant/campaign/'+action,body,true);
    return json(await response.json(),response.status);
  }catch{
    return json({error:'Could not reach campaign setup. Check your wallet history before retrying.'},502);
  }
}
export {handle as GET,handle as POST};
