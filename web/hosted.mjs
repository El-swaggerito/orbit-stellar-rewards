// Docker-only entry point. Never invoke the live server or read local dotenv files.
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {clientIp,DemoLimiter,hostedConfig} from '../dist/src/hosted.js';

for(const dir of ['.','web']){
  if(readdirSync(dir).some(name=>/^\.env($|\.)/.test(name)&&name!=='.env.example'))
    throw Error('Hosted mode requires a clean directory without local environment files.');
}
const building=process.argv[2]==='build';
const config=hostedConfig(building?{...process.env,WEB_ORIGIN:'http://localhost'}:process.env);
const {demoAddress}=await import('../dist/src/demo.js');
const mode={NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',ASSISTANT_PROVIDER:'mock',
  STELLAR_NETWORK:'testnet',ORBIT_SIMULATED:'1',NEXT_PUBLIC_HOSTED_DEMO:'1',
  NEXT_PUBLIC_ORBIT_DEMO_WALLET:demoAddress};
const buildId=()=>readFileSync('web/.next-shop/BUILD_ID','utf8');
const marker='web/.next-shop/hosted-build';
if(building){
  execFileSync(process.execPath,['scripts/build.mjs'],{cwd:'web',stdio:'inherit',
    env:{PATH:process.env.PATH,HOME:process.env.HOME,...mode}});
  writeFileSync(marker,buildId());
  process.exit(0);
}
if(readFileSync(marker,'utf8')!==buildId())throw Error('Expected hosted web build');
const {hostedState}=await import('../dist/src/hosted-state.js');
const key=randomUUID();
const backend=await hostedState(key,config.origin);
Object.assign(process.env,mode,{API_KEY:key,BACKEND_URL:backend.url,WEB_ORIGIN:config.origin,
  MERCHANT_PASSWORD:'orbit-judge-demo'});
const {default:next}=await import('next');
const web=next({dir:resolve('web'),dev:false,hostname:'0.0.0.0',port:config.port});
await web.prepare();
const handle=web.getRequestHandler();
const limits=new DemoLimiter();
const server=createServer(async(req,res)=>{
  function fail(status,error){
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({error}));
  }
  try{
    if(req.method==='GET' && req.url==='/health'){
      const check=await fetch(backend.url+'/health',{signal:AbortSignal.timeout(3000)});
      if(!check.ok)return fail(503,'Demo unavailable');
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      return res.end('{"status":"ok","simulated":true}');
    }
    if(!['GET','HEAD'].includes(req.method)){
      const ip=clientIp(req.socket.remoteAddress,req.headers['x-forwarded-for'],config.proxy);
      const path=new URL(req.url,config.origin).pathname;
      if(!limits.allow(ip,path)){
        res.setHeader('Retry-After','60');
        return fail(429,'Too many requests. Try again in one minute.');
      }
      if(req.headers.origin!==config.origin)return fail(403,'Invalid request origin.');
      if(req.headers['transfer-encoding'] || Number(req.headers['content-length'])>65536)
        return fail(413,'Send a smaller request with a known length.');
    }
    await handle(req,res);
  }catch{
    if(!res.headersSent)fail(503,'Demo unavailable');
    else res.destroy();
  }
});
server.listen(config.port,'0.0.0.0',()=>console.log('Simulated demo ready on port '+config.port));
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{
  server.close(async()=>{await backend.close();await web.close();process.exit(0)});
});
