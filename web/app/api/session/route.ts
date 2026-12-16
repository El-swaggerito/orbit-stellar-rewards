import {configured,sameOriginJson,sessionResponse,validLogin} from '../../../lib/merchant';
import {json} from '../../../lib/backend';

// One shared account on one server. Do not trust forwarded IPs from clients.
let failures:number[]=[];
export async function POST(req:Request){
  if(!sameOriginJson(req))return json({error:'Invalid request origin.'},403);
  if(!configured())return json({error:'Merchant access is not configured.'},503);
  const body=await req.json().catch(()=>null);
  const now=Date.now();
  failures=failures.filter(time=>now-time<60000);
  if(failures.length>=5){
    const res=json({error:'Too many attempts. Try again in a minute.'},429);
    res.headers.set('Retry-After',String(Math.ceil((failures[0]+60000-now)/1000)));
    return res;
  }
  if(typeof body?.username!=='string'||typeof body?.password!=='string'||!validLogin(body.username,body.password)){
    failures.push(now);
    return json({error:'Incorrect username or password.'},401);
  }
  failures=[];
  return sessionResponse(true);
}

export function DELETE(req:Request){
  if(!sameOriginJson(req))return json({error:'Invalid request origin.'},403);
  return sessionResponse(false);
}
