// Offline walkthrough. Never construct a signer or load live orders.
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildApp} from '../dist/src/app.js';
import {selectModel} from '../dist/src/assistant/model.js';
import {ShopStore} from '../dist/src/orders.js';

const dir=mkdtempSync(join(tmpdir(),'orbit-demo-'));
const disabled=async()=>{throw Error('Unavailable in the offline demo')};
const sessionId=randomUUID();
const store=new ShopStore(dir);
const app=await buildApp({confirmOrder:disabled,getCustomerRewards:disabled,summary:disabled,recent:disabled},
  randomUUID(),undefined,undefined,store,selectModel({ASSISTANT_PROVIDER:'mock'}));
async function send(message){
  const response=await app.inject({method:'POST',url:'/assistant/chat',payload:{sessionId,message}});
  if(response.statusCode!==200)throw Error('Demo failed');
  const {reply,orderId}=response.json();
  console.log('Customer:',message,'\nAssistant:',reply,'\n');
  return orderId;
}
try{
  await send('Show the menu');
  await send('Demo order');
  const id=await send('Place demo order');
  if(!id || store.status(sessionId,id).status!=='pending_merchant')throw Error('Expected a pending order');
  await send('Status '+id);
  await send('How do rewards work?');
}finally{
  await app.close();
  rmSync(dir,{recursive:true,force:true});
}
