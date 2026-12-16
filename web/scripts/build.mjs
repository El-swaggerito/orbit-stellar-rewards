import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd(),false);
// Even key-free CI builds get unique canaries. Keep them out of the runtime.
const env={...process.env};
const secrets=['API_KEY','MERCHANT_PASSWORD'].map(name=>env[name] ||= randomUUID());
execFileSync(process.execPath,['node_modules/next/dist/bin/next','build','--webpack'],{env,stdio:'inherit'});
const root='.next-shop/static';
const files=readdirSync(root,{recursive:true,encoding:'utf8'}).filter(path=>/\.(js|map)$/.test(path));
if(!files.length)throw Error('No browser bundles found.');
for(const path of files){
  const bytes=readFileSync(join(root,path));
  if(secrets.some(value=>bytes.includes(value)))throw Error('Server credential detected in browser assets.');
}
console.log('Browser credential scan passed for '+files.length+' files.');
