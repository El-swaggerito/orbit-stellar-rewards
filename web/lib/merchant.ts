import {createHash,timingSafeEqual} from 'node:crypto';
const digest=(v:string)=>createHash('sha256').update(v).digest();
export function merchantGate(req:Request){
  const password=process.env.MERCHANT_PASSWORD;
  if(!password || password.length<16)return new Response('Merchant access is not configured.',{status:503});
  const expected='Basic '+Buffer.from('merchant:'+password).toString('base64');
  if(!timingSafeEqual(digest(req.headers.get('authorization')||''),digest(expected)))
    return new Response('Merchant sign-in required.',{status:401,headers:{'WWW-Authenticate':'Basic realm="Orbit merchant"','Cache-Control':'no-store'}});
  if(req.method==='POST' && (req.headers.get('origin')!==process.env.WEB_ORIGIN ||
    req.headers.get('content-type')!=='application/json'))
    return new Response('Invalid request origin',{status:403});
}
