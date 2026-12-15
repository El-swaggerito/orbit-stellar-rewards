import {backend,json} from '../../../../lib/backend';
type Context = {params:Promise<{action:string}>};
export async function GET(_:Request,ctx:Context){
  const {action} = await ctx.params;
  if(!/^G[A-Z2-7]{55}$/.test(action)) return json({error:'Invalid account'},400);
  try {
    const response=await backend('/customers/'+action+'/rewards');
    return json(await response.json(),response.status);
  } catch { return json({error:'Could not read rewards.'},502); }
}
export async function POST(req:Request,ctx:Context){
  const {action}=await ctx.params;
  if(action!=='prepare' && action!=='submit') return json({error:'Unknown action'},404);
  if(!req.headers.get('content-type')?.startsWith('application/json')) return json({error:'Expected JSON'},415);
  try {
    const response=await backend('/claims/'+action,await req.json());
    return json(await response.json(),response.status);
  } catch { return json({error:'Could not reach the rewards service.'},502); }
}
