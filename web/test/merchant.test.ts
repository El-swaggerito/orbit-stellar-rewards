import {afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {GET} from '../app/api/merchant/route';

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it('sends the merchant key upstream only and disables caching',async()=>{
  vi.stubEnv('API_KEY','mock-private-value');
  vi.stubEnv('BACKEND_URL','http://localhost:3081');
  const request=vi.fn().mockResolvedValueOnce(Response.json({funded:'100'})).mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch',request);
  const res=await GET();
  expect(request.mock.calls.map(([url])=>url.pathname)).toEqual(['/campaign/summary','/rewards/recent']);
  for(const [,opts] of request.mock.calls)expect(opts.headers.get('x-api-key')).toBe('mock-private-value');
  expect(res.headers.get('Cache-Control')).toContain('no-store');
  expect(await res.json()).toEqual({summary:{funded:'100'},recent:[]});
});
