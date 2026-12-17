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

it('explains the tiers and applies one repeat reward after a small simulated order',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'orbit-tier-demo-'));
  const key=randomUUID(),sessionId=randomUUID();
  const app=await buildDemo('testnet',dir,key,'http://127.0.0.1:3100');
  try{
    const chat=async(message:string)=>(await app.inject({method:'POST',url:'/assistant/chat',
      payload:{sessionId,message:message+'\nMy public rewards wallet is '+demoAddress}})).json();
    const info=(await chat('How do rewards work?')).reply;
    for(const value of ['₦2,999','₦3,000','₦7,999','₦8,000','4 AXRWD'])expect(info).toContain(value);
    for(const [label,total,milestone,rewardAmount] of [['Small order',2500,'order_small','1'],
      ['Large order',8000,'repeat_customer','4']] as const){
      await chat(label);
      const {orderId}=await chat('Place demo order');
      const response=await app.inject({method:'POST',url:'/merchant/orders/'+orderId+'/confirm',headers:{'x-api-key':key}});
      expect(response.json()).toMatchObject({status:'confirmed',total,milestone,reward:{rewardAmount}});
    }
    expect((await app.inject('/customers/'+demoAddress+'/rewards')).json().claimable).toBe('5');
  }finally{await app.close();rmSync(dir,{recursive:true})}
});

it('keeps a simulated order pending after a budget refusal and allows approval next UTC day',async()=>{
  const {budgetSettings}=await import('../src/rewards/budget.js');
  const dir=mkdtempSync(join(tmpdir(),'orbit-limit-'));
  const headers={'x-api-key':randomUUID()};
  const app=await buildDemo('testnet',dir,headers['x-api-key'],'http://127.0.0.1:3100',
    budgetSettings.parse({REWARD_DAILY_LIMIT:'5',REWARD_DAILY_WARN_PERCENT:'40'}));
  try{
    vi.useFakeTimers({toFake:['Date']});
    vi.setSystemTime(new Date('2026-12-17T23:59:59Z'));
    const place=async()=>{
      const sessionId=randomUUID();
      const chat=async(message:string)=>(await app.inject({method:'POST',url:'/assistant/chat',
        payload:{sessionId,message:message+'\nMy public rewards wallet is '+demoAddress}})).json();
      await chat('Demo order');
      return (await chat('Place demo order')).orderId;
    };
    const confirm=(id:string)=>app.inject({method:'POST',headers,url:'/merchant/orders/'+id+'/confirm'});
    expect((await confirm(await place())).json().status).toBe('confirmed');
    const id=await place();
    const blocked=await confirm(id);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({budgetLimit:'shop',error:expect.stringContaining('3 AXRWD left')});
    expect((await app.inject({url:'/merchant/orders',headers})).json()).toContainEqual(
      expect.objectContaining({id,status:'pending_merchant'}));
    expect((await app.inject('/campaign/summary')).json()).toMatchObject({allocated:'2',budget:{remaining:'3',warning:true}});
    vi.setSystemTime(new Date('2026-12-18T00:00:00Z'));
    expect((await confirm(id)).json()).toMatchObject({status:'confirmed',reward:{rewardAmount:'4'}});
  }finally{vi.useRealTimers();await app.close();rmSync(dir,{recursive:true})}
});
