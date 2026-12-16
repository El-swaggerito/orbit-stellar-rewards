import 'server-only';
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';

const cookieName='orbit_merchant';
const lifetime=8*60*60;
const digest=(value:string)=>createHash('sha256').update(value).digest();
const equal=(a:string,b:string)=>timingSafeEqual(digest(a),digest(b));

export function configured(){
  return !!process.env.API_KEY && (process.env.MERCHANT_PASSWORD?.length??0)>=16 && !!process.env.WEB_ORIGIN;
}

export function validLogin(username:string,password:string){
  const matches=equal(password,process.env.MERCHANT_PASSWORD??'');
  return matches && username==='merchant';
}

// Bind the signature to both server credentials. Even in the public demo,
// the launcher supplies an independent, unpredictable internal API key.
function sign(payload:string){
  return createHmac('sha256',process.env.API_KEY!)
    .update('orbit-session-v1\0').update(process.env.MERCHANT_PASSWORD!)
    .update('\0').update(payload).digest('base64url');
}

export function sessionResponse(login:boolean){
  const payload=[Date.now()+lifetime*1000,randomUUID()].join('.');
  const response=NextResponse.json({signedIn:login},{headers:{'Cache-Control':'private, no-store'}});
  const origin=new URL(process.env.WEB_ORIGIN!);
  response.cookies.set(cookieName,login?payload+'.'+sign(payload):'',{
    path:'/',httpOnly:true,sameSite:'strict',maxAge:login?lifetime:0,
    secure:origin.protocol==='https:' || !['localhost','127.0.0.1','[::1]'].includes(origin.hostname)
  });
  return response;
}

export function authenticated(req:Request){
  if(!configured())return false;
  const cookie=new NextRequest(req.url,{headers:req.headers}).cookies.get(cookieName)?.value;
  if(!cookie)return false;
  const parts=cookie.split('.');
  if(parts.length!==3)return false;
  const [expiry,id,signature]=parts;
  return Number(expiry)>Date.now() && equal(signature,sign(expiry+'.'+id));
}

export function sameOriginJson(req:Request){
  return req.headers.get('origin')===process.env.WEB_ORIGIN &&
    req.headers.get('content-type')==='application/json';
}

export function merchantGate(req:Request){
  if(!authenticated(req))return Response.json({error:'Please sign in again.'},{status:401,headers:{'Cache-Control':'no-store'}});
  if(req.method==='POST' && !sameOriginJson(req))
    return new Response('Invalid request origin',{status:403});
}
