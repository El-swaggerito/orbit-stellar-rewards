import {backend,json} from '../../../../lib/backend';
export async function POST(req:Request){
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Expected JSON'},415);
  if(Number(req.headers.get('content-length'))>8192)return json({error:'Message too long'},413);
  try{
    const response=await backend('/assistant/chat',await req.json());
    if(response.status===503)return json({error:'The ordering assistant is offline. Please try again later.'},503);
    if(!response.ok)return json({error:response.status===429?'Please wait a minute before sending more messages.':'Could not send your message. Please try again.'},response.status);
    const {reply,orderId}=await response.json();
    return json({reply,orderId});
  }catch{return json({error:'The shop is temporarily unavailable.'},502)}
}
