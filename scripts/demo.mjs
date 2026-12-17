import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {cpSync,existsSync,mkdtempSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const [major,minor]=process.versions.node.split('.').map(Number);
if(major<22 || (major===22 && minor<12))throw Error('Use Node 22.12 or newer.');
const webOrigin='http://127.0.0.1:3100';
const password='orbit-judge-demo';
const npm=(cwd,...args)=>execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd,stdio:'inherit'});
for(const [dir,bin] of [['.','typescript/bin/tsc'],['web','next/dist/bin/next']]){
  if(!existsSync(join(dir,'node_modules',bin))){
    console.log('Installing locked dependencies for',dir);
    npm(dir,'ci','--prefer-offline','--no-audit','--no-fund');
  }
}
npm('.','run','build');
process.env.ASSISTANT_PROVIDER='mock';
const {budgetSettings}=await import('../dist/src/rewards/budget.js');
const limits=budgetSettings.parse({
  REWARD_DAILY_LIMIT:process.env.REWARD_DAILY_LIMIT??'7',
  REWARD_PER_CUSTOMER_DAILY_LIMIT:process.env.REWARD_PER_CUSTOMER_DAILY_LIMIT??'7',
  REWARD_DAILY_WARN_PERCENT:process.env.REWARD_DAILY_WARN_PERCENT
});
const {buildDemo,demoAddress}=await import('../dist/src/demo.js');
const tmp=mkdtempSync(join(tmpdir(),'orbit-demo-'));
const web=join(tmp,'web');
const internalKey=randomUUID();
let api,child;
try{
  // Never load a developer's web/.env.local or overwrite their live Next build.
  for(const file of ['app','lib','scripts','package.json','tsconfig.json','next-env.d.ts','next.config.mjs','postcss.config.mjs','proxy.ts']){
    cpSync(join('web',file),join(web,file),{recursive:true});
  }
  symlinkSync(resolve('web/node_modules'),join(web,'node_modules'),'junction');
  api=await buildDemo(process.env.STELLAR_NETWORK??'testnet',tmp,internalKey,webOrigin,limits);
  const backend=await api.listen({host:'127.0.0.1',port:0});
  const env=Object.fromEntries(['PATH','HOME','TMPDIR','TEMP','TMP','SystemRoot','USERPROFILE','LOCALAPPDATA'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  const options={
    cwd:web,stdio:'inherit',env:{...env,NEXT_TELEMETRY_DISABLED:'1',ORBIT_SIMULATED:'1',NEXT_PUBLIC_ORBIT_DEMO_WALLET:demoAddress,
      WEB_ORIGIN:webOrigin,BACKEND_URL:backend,API_KEY:internalKey,MERCHANT_PASSWORD:password}
  };
  const next='node_modules/next/dist/bin/next';
  console.log('Building the isolated demo web app…');
  execFileSync(process.execPath,['scripts/build.mjs'],options);
  child=spawn(process.execPath,[next,'start','-H','127.0.0.1','-p','3100'],options);
  console.log('\nSimulated mode · temporary data · no external transactions');
  console.log('Shop',webOrigin+'/shop','\nMerchant',webOrigin+'/merchant','\nClaim',webOrigin+'/claim');
  console.log('Demo login only — username merchant, password '+password+'\nPress Ctrl+C to stop.');
  let stopping=false;
  function stop(){stopping=true;child.kill('SIGTERM')}
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  const code=await new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('exit',resolve);
  });
  if(!stopping && code!==0)process.exitCode=1;
}finally{
  await api?.close();
  rmSync(tmp,{recursive:true,force:true,maxRetries:3});
}
