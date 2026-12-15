import {afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {GET} from '../app/api/merchant/route';

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it('sends the merchant key upstream only and disables caching',async()=>{
  vi.stubEnv('API_KEY','mock-private-value');
  vi.stubEnv('BACKEND_URL','http://localhost:3081');
  vi.stubEnv('MERCHANT_PASSWORD','test-only-password');
  const request=vi.fn().mockResolvedValueOnce(Response.json({funded:'100'})).mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch',request);
  const res=await GET(new Request('http://localhost/api/merchant',{headers:{authorization:'Basic '+Buffer.from('merchant:test-only-password').toString('base64')}}));
  expect(request.mock.calls.map(([url])=>url.pathname)).toEqual(['/campaign/summary','/rewards/recent','/merchant/orders']);
  for(const [,opts] of request.mock.calls)expect(opts.headers.get('x-api-key')).toBe('mock-private-value');
  expect(res.headers.get('Cache-Control')).toContain('no-store');
  expect(await res.json()).toEqual({summary:{funded:'100'},recent:[],orders:[]});
});
import {POST} from '../app/api/merchant/orders/[id]/[action]/route';
it('never forwards unauthorized or cross-origin decisions',async()=>{
  vi.stubEnv('MERCHANT_PASSWORD','test-only-password');
  vi.stubEnv('WEB_ORIGIN','http://127.0.0.1:3001');
  const request=vi.fn();
  vi.stubGlobal('fetch',request);
  const ctx={params:Promise.resolve({id:'shop-00000000-0000-0000-0000-000000000000',action:'confirm'})};
  const url='http://127.0.0.1:3001/api/merchant/orders';
  expect((await POST(new Request(url,{method:'POST'}),ctx)).status).toBe(401);
  const headers={authorization:'Basic '+Buffer.from('merchant:test-only-password').toString('base64'),origin:'https://example.com','content-type':'application/json'};
  expect((await POST(new Request(url,{method:'POST',headers}),ctx)).status).toBe(403);
  expect(request).not.toHaveBeenCalled();
});
