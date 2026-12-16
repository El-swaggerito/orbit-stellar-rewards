import {expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {buildDemo,demoAddress,simulatedRewards} from '../src/demo.js';

it.each(['public','mainnet','TESTNET','','futurenet'])('refuses a simulated writer on network %s',network=>{
  expect(()=>simulatedRewards(network,'')).toThrow('require testnet');
});
it('takes a scripted order, requires approval and claims exactly once without external calls',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'orbit-test-'));
  const key=randomUUID(),sessionId=randomUUID();
  const app=await buildDemo('testnet',dir,key,'http://127.0.0.1:3100');
  const http=vi.fn();
  vi.stubGlobal('fetch',http);
  try{
    const chat=async(message:string)=>(await app.inject({method:'POST',url:'/assistant/chat',
      payload:{sessionId,message:message+'\nMy public rewards wallet is '+demoAddress}})).json();
    const balance=async()=>(await app.inject('/customers/'+demoAddress+'/rewards')).json();
    await chat('Demo order');
    const {orderId}=await chat('Place demo order');
    expect(orderId).toMatch(/^shop-/);
    const url='/merchant/orders/'+orderId+'/confirm';
    expect((await app.inject({method:'POST',url})).statusCode).toBe(401);
    expect((await balance()).claimable).toBe('0');
    for(let i=0;i<2;i++)expect((await app.inject({method:'POST',url,headers:{'x-api-key':key}})).json())
      .toMatchObject({status:'confirmed',total:3100,reward:{rewardAmount:'2',txHash:null}});
    expect((await balance()).claimable).toBe('2');
    const prepared=(await app.inject({method:'POST',url:'/claims/prepare',payload:{customerAddress:demoAddress}})).json();
    const submit=(signedXdr:string)=>app.inject({method:'POST',url:'/claims/submit',payload:{step:'claim',signedXdr}});
    expect((await submit('invalid')).statusCode).toBe(400);
    expect((await submit('accepted-'+prepared.unsignedXdr)).json().status).toBe('success');
    expect((await submit('accepted-'+prepared.unsignedXdr)).statusCode).toBe(400);
    expect(await balance()).toEqual({claimable:'0',lifetimeEarned:'2'});
    expect((await app.inject('/campaign/summary')).json()).toMatchObject({claimed:'2',allocated:'2',availableUnusedFunds:'98'});
    expect(http).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();await app.close();rmSync(dir,{recursive:true})}
});
