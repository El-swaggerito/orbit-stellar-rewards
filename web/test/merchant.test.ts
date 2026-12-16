import {beforeEach,afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {GET} from '../app/api/merchant/route';

import {NextRequest} from 'next/server';
import {POST as login,DELETE as logout} from '../app/api/session/route';
import {proxy} from '../proxy';
import {authenticated} from '../lib/merchant';

const origin='http://127.0.0.1:3001';
const password='test-only-password';
function sessionRequest(pass=password,username='merchant',site=origin){
  return new Request(site+'/api/session',{method:'POST',headers:{origin:site,'content-type':'application/json'},
    body:JSON.stringify({username,password:pass})});
}
async function signIn(){
  const response=await login(sessionRequest());
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0];
}
const page=(cookie='')=>new NextRequest(origin+'/merchant',{headers:{cookie}});
beforeEach(()=>{
  vi.stubEnv('WEB_ORIGIN',origin);
  vi.stubEnv('MERCHANT_PASSWORD',password);
  vi.stubEnv('API_KEY','mock-private-value');
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.unstubAllEnvs()});
it('sends the merchant key upstream only and disables caching',async()=>{
  vi.stubEnv('API_KEY','mock-private-value');
  vi.stubEnv('BACKEND_URL','http://localhost:3081');
  vi.stubEnv('MERCHANT_PASSWORD','test-only-password');
  const request=vi.fn().mockResolvedValueOnce(Response.json({funded:'100'})).mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch',request);
  const res=await GET(new Request('http://localhost/api/merchant',{headers:{cookie:await signIn()}}));
  expect(request.mock.calls.map(([url])=>url.pathname)).toEqual(['/campaign/summary','/rewards/recent','/merchant/orders']);
  for(const [,opts] of request.mock.calls)expect(opts.headers.get('x-api-key')).toBe('mock-private-value');
  expect(res.headers.get('Cache-Control')).toContain('no-store');
  expect(await res.json()).toEqual({summary:{funded:'100'},recent:[],orders:[]});
});
import {POST} from '../app/api/merchant/orders/[id]/[action]/route';
it.each(['confirm','reject'])('never forwards unauthorized or cross-origin %s decisions',async action=>{
  vi.stubEnv('MERCHANT_PASSWORD','test-only-password');
  vi.stubEnv('WEB_ORIGIN','http://127.0.0.1:3001');
  const request=vi.fn();
  vi.stubGlobal('fetch',request);
  const ctx={params:Promise.resolve({id:'shop-00000000-0000-0000-0000-000000000000',action})};
  const url='http://127.0.0.1:3001/api/merchant/orders';
  expect((await POST(new Request(url,{method:'POST'}),ctx)).status).toBe(401);
  const headers={cookie:await signIn(),origin:'https://example.com','content-type':'application/json'};
  expect((await POST(new Request(url,{method:'POST',headers}),ctx)).status).toBe(403);
  expect(request).not.toHaveBeenCalled();
});


it('redirects anonymous visitors and rejects the old Basic header',()=>{
  const req=page();
  req.headers.set('authorization','Basic '+Buffer.from('merchant:'+password).toString('base64'));
  const res=proxy(req);
  expect(res.status).toBe(307);
  expect(res.headers.get('location')).toBe(origin+'/sign-in');
});
it('signs in, rejects tampering and expiry, and clears the cookie on logout',async()=>{
  vi.useFakeTimers();
  const res=await login(sessionRequest());
  const header=res.headers.get('set-cookie')!;
  expect(header).toMatch(/HttpOnly/i);
  expect(header).toMatch(/SameSite=strict/i);
  expect(header).not.toMatch(/Secure/i);
  const cookie=header.split(';')[0];
  expect(authenticated(page(cookie))).toBe(true);
  expect(proxy(page(cookie)).status).toBe(200);
  expect(authenticated(page(cookie+'x'))).toBe(false);
  vi.advanceTimersByTime(8*3600000);
  expect(authenticated(page(cookie))).toBe(false);
  const out=logout(new Request(origin+'/api/session',{method:'DELETE',headers:{cookie,origin,'content-type':'application/json'}}));
  expect(out.headers.get('set-cookie')).toMatch(/Max-Age=0/i);
});
it('sets Secure off loopback and refuses foreign session requests',async()=>{
  const site='https://shop.example';
  expect((await login(sessionRequest(password,'merchant',site))).status).toBe(403);
  expect(logout(sessionRequest(password,'merchant',site)).status).toBe(403);
  vi.stubEnv('WEB_ORIGIN',site);
  const res=await login(sessionRequest(password,'merchant',site));
  expect(res.headers.get('set-cookie')).toMatch(/Secure/);
});
it('rejects wrong credentials without cookies and throttles the shared account for one minute',async()=>{
  vi.useFakeTimers();
  await signIn();
  for(let i=0;i<5;i++){
    const res=await login(i===0?sessionRequest(password,'other'):sessionRequest('wrong'));
    expect(res.status).toBe(401);
    expect(res.headers.has('set-cookie')).toBe(false);
    expect(await res.json()).toEqual({error:'Incorrect username or password.'});
  }
  const limited=await login(sessionRequest());
  expect(limited.status).toBe(429);
  expect(limited.headers.get('Retry-After')).toBe('60');
  vi.advanceTimersByTime(60001);
  await signIn();
});

import {POST as campaignPost} from '../app/api/merchant/campaign/[action]/route';
it('guards wizard actions, validates the route and only sends the API key upstream',async()=>{
  vi.stubEnv('BACKEND_URL','http://localhost:3081');
  const upstream=vi.fn().mockResolvedValue(Response.json({step:'create',unsignedXdr:'mock'}));
  vi.stubGlobal('fetch',upstream);
  const request=(cookie:string,site=origin,action='prepare-create')=>campaignPost(new Request(origin+'/api/merchant/campaign/'+action,
    {method:'POST',headers:{cookie,origin:site,'content-type':'application/json'},body:'{}'}),{params:Promise.resolve({action})});
  expect((await request('')).status).toBe(401);
  const cookie=await signIn();
  expect((await request(cookie,'https://other.example','submit')).status).toBe(403);
  expect((await request(cookie,origin,'withdraw')).status).toBe(404);
  expect(upstream).not.toHaveBeenCalled();
  const response=await request(cookie);
  expect(await response.json()).toEqual({step:'create',unsignedXdr:'mock'});
  expect(upstream.mock.calls[0][0].pathname).toBe('/merchant/campaign/prepare-create');
  expect(upstream.mock.calls[0][1].headers.get('x-api-key')).toBe('mock-private-value');
});
