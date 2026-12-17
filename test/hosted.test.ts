import {it,expect,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {hostedConfig,clientIp,DemoLimiter} from '../src/hosted.js';
import {dayMs,hostedState} from '../src/hosted-state.js';
import {demoAddress} from '../src/demo.js';
import {ShopStore} from '../src/orders.js';

const origin='https://shop.example.test';
it('boots with a Render origin, no credentials and only simulated defaults',()=>{
  expect(hostedConfig({RENDER_EXTERNAL_URL:origin})).toEqual({port:10000,origin,proxy:false});
  expect(hostedConfig({WEB_ORIGIN:origin,ASSISTANT_PROVIDER:'mock',STELLAR_NETWORK:'testnet',
    TRUST_PROXY_HOPS:'1',PORT:'8080'})).toEqual({port:8080,origin,proxy:true});
});
it.each([
  ['STELLAR_NETWORK','public'],['STELLAR_NETWORK','futurenet'],['ASSISTANT_PROVIDER','anthropic'],
  ['ASSISTANT_PROVIDER','openai_compatible'],['ASSISTANT_PROVIDER','unknown'],['ORBIT_SIMULATED','0'],
  ['PORT','65536'],['WEB_ORIGIN','http://public.example.test'],['WEB_ORIGIN','https://example.test/path'],
  ['TRUST_PROXY_HOPS','2']
])('rejects an unsafe hosted %s setting',(field,value)=>{
  expect(()=>hostedConfig({WEB_ORIGIN:origin,[field]:value})).toThrow();
});
it.each(['API_KEY','MERCHANT_PASSWORD','ASSISTANT_SECRET','LLM_API_KEY','ANTHROPIC_API_KEY','BACKEND_URL'])(
  'rejects injected %s without printing its value',field=>{
    expect(()=>hostedConfig({WEB_ORIGIN:origin,[field]:randomUUID()})).toThrow(/^Remove credentials and backend overrides from the hosted demo environment\.$/);
  });
it('ignores spoofed prefixes and trusts only an explicitly configured edge',()=>{
  expect(clientIp('127.0.0.1','1.1.1.1',false)).toBe('127.0.0.1');
  expect(clientIp('127.0.0.1','1.1.1.1, 192.0.2.1',true)).toBe('192.0.2.1');
  expect(clientIp('127.0.0.1','invalid',true)).toBe('unknown');
});
it.each([['/api/assistant/chat',18],['/api/merchant/orders/shop-x/confirm',12],
  ['/api/merchant/orders/shop-y/reject',12],['/api/merchant/campaign/submit',28]] as const)(
  'limits %s by IP and expires the window',(path,n)=>{
    const limit=new DemoLimiter();
    for(let i=0;i<n;i++)expect(limit.allow('a',path,0)).toBe(true);
    expect(limit.allow('a',path,59999)).toBe(false);
    expect(limit.allow('b',path,59999)).toBe(true);
    expect(limit.allow('a',path,60000)).toBe(true);
  });
it('evicts the oldest saved order first',()=>{
  const dir=mkdtempSync(join(tmpdir(),'orders-cap-'));
  try{
    vi.useFakeTimers({toFake:['Date']});
    const store=new ShopStore(dir,2);
    function order(i:number){
      vi.setSystemTime(new Date(i*1000));
      return store.create('session',{customerName:'Sample',customerContact:'Sample',items:[{id:'jollof',quantity:1}]}).id;
    }
    const one=order(1),two=order(2),three=order(3);
    expect(store.list().map(o=>o.id)).toEqual([three,two]);
    expect(()=>store.status('session',one)).toThrow('Order not found');
  }finally{vi.useRealTimers();rmSync(dir,{recursive:true})}
});
it('resets the hosted shop, receipts and wallet while keeping the internal address stable',async()=>{
  expect(dayMs).toBe(86400000);
  const key=randomUUID();
  const state=await hostedState(key,origin);
  try{
    const sessionId=randomUUID();
    const headers={'content-type':'application/json','x-api-key':key};
    const post=async(path:string,body:object)=>(await fetch(state.url+path,{method:'POST',headers,body:JSON.stringify(body)})).json();
    const get=async(path:string)=>(await fetch(state.url+path,{headers})).json();
    const chat=(message:string)=>post('/assistant/chat',{sessionId,message});
    await chat('Demo order');
    const {orderId}=await chat('Place demo order');
    expect(await get('/merchant/orders')).toMatchObject([{customerWalletAddress:demoAddress,customerContact:'Sample contact'}]);
    expect(await post('/merchant/orders/'+orderId+'/confirm',{})).toMatchObject({status:'confirmed'});
    expect(await get('/campaign/summary')).toMatchObject({allocated:'2'});
    await state.reset();
    expect(await get('/merchant/orders')).toEqual([]);
    expect(await get('/rewards/recent')).toEqual([]);
    expect(await get('/campaign/summary')).toMatchObject({allocated:'0'});
  }finally{await state.close()}
});
