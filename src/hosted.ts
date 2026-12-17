import {isIP} from 'node:net';
import {z} from 'zod';

// Run before importing the application (which normally reads dotenv).
export function hostedConfig(env:NodeJS.ProcessEnv){
  const settings=z.object({
    ASSISTANT_PROVIDER:z.literal('mock').default('mock'),
    STELLAR_NETWORK:z.literal('testnet').default('testnet'),
    ORBIT_SIMULATED:z.literal('1').default('1'),
    PORT:z.coerce.number().int().min(1).max(65535).default(10000),
    TRUST_PROXY_HOPS:z.enum(['0','1']).default('0')
  }).safeParse(env);
  if(!settings.success)throw Error('Hosted demo requires mock, testnet, simulated mode, a valid PORT and 0 or 1 trusted proxy hops.');
  const forbidden=['API_KEY','MERCHANT_PASSWORD','ASSISTANT_SECRET','STELLAR_SECRET','LLM_API_KEY',
    'ANTHROPIC_API_KEY','OPENAI_API_KEY','SESSION_SECRET','BACKEND_URL','NEXT_PUBLIC_ORBIT_DEMO_WALLET'];
  if(forbidden.some(key=>env[key]))throw Error('Remove credentials and backend overrides from the hosted demo environment.');
  const origin=env.WEB_ORIGIN||env.RENDER_EXTERNAL_URL;
  if(!origin||!URL.canParse(origin))throw Error('Set WEB_ORIGIN to the public HTTPS origin.');
  const url=new URL(origin);
  if(url.origin!==origin || !(url.protocol==='https:' ||
      (url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname))))
    throw Error('Expected an HTTPS origin without a path, or HTTP on loopback.');
  return {port:settings.data.PORT,origin,proxy:settings.data.TRUST_PROXY_HOPS==='1'};
}

// A trusted edge appends the peer address. Never use the caller-controlled first entry.
export function clientIp(peer:string,forwarded:string|undefined,proxy:boolean){
  const ip=proxy?forwarded?.split(',').at(-1)?.trim():peer;
  if(!ip||!isIP(ip))return 'unknown';
  return isIP(ip)===6?new URL('http://['+ip+']/').hostname:ip;
}

export class DemoLimiter {
  private buckets=new Map<string,{expires:number;count:number}>();
  allow(ip:string,path:string,now=Date.now()){
    // All writes also share a ceiling, including encoded or rewritten URLs.
    const action=path.startsWith('/api/assistant/')?'chat':
      path.startsWith('/api/merchant/orders/')?'decision':
      path.startsWith('/api/merchant/campaign/')?'wizard':'other';
    const hit=(name:string,max:number)=>{
      const key=ip+'|'+name;
      let bucket=this.buckets.get(key);
      if(!bucket||bucket.expires<=now){
        if(this.buckets.size>=10000){
          for(const [id,b] of this.buckets)if(b.expires<=now)this.buckets.delete(id);
          if(this.buckets.size>=10000)return false;
        }
        bucket={expires:now+60000,count:0};
        this.buckets.set(key,bucket);
      }
      return ++bucket.count<=max;
    };
    return hit('all',60)&&hit(action,{chat:18,decision:12,wizard:28,other:18}[action]);
  }
}
