// Run with the API stopped. This script has no RPC client or signing capability.
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {parse} from 'dotenv';
import {StrKey} from '@stellar/stellar-sdk';
import {ShopStore} from '../dist/src/orders.js';

const settings={...parse(readFileSync('.env.example')),...(existsSync('.env')?parse(readFileSync('.env')):{}),...process.env};
const {CAMPAIGN_CONTRACT_ID:contract,CAMPAIGN_ID:id}=settings;
const wallet=settings.DEMO_WALLET_ADDRESS||'GBXE7P5XYJEI555XT272N35VXIROLNSCEXQ3EEAGNVCAHWJT6ADVAELC';
if(settings.STELLAR_NETWORK!=='testnet'||!StrKey.isValidContract(contract)||!(/^[1-9][0-9]*$/).test(id)||
   !StrKey.isValidEd25519PublicKey(wallet))throw Error('Invalid testnet demo settings');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
if(git('rev-parse','--show-prefix').trim() || git('ls-files','--','data/').trim())throw Error('Expected an untracked data directory at the repository root');
git('check-ignore','-q','data/check.json');

function directory(...parts){
  let path='data';
  for(const part of ['',...parts]){
    path=join(path,part);
    if(!existsSync(path))mkdirSync(path,{mode:0o700});
    if(!lstatSync(path).isDirectory())throw Error('Refusing non-directory or symlink in data path');
  }
  return path;
}
const orders=directory('orders',contract,id);
const receipts=directory(contract,id);
for(const dir of [orders,receipts]){
  for(const name of readdirSync(dir)){
    const file=join(dir,name);
    if(!lstatSync(file).isFile()||!name.endsWith('.json'))throw Error('Unexpected file. Stop the server and inspect data first.');
    const row=JSON.parse(readFileSync(file,'utf8'));
    if(row.result?.status==='pending'||row.order?.reward?.status==='pending')
      throw Error('Resolve pending reward transactions before seeding.');
  }
}
const staging=mkdtempSync(join('data','seed-'));
const store=new ShopStore(staging);
for(const [name,item,quantity] of [['Ada','jollof',1],['Tunde','chicken',2]]){
  store.create(randomUUID(),{customerName:name+' Demo',customerContact:name.toLowerCase()+'@example.test',
    items:[{id:item,quantity},{id:'zobo',quantity:1}]},wallet);
}
const archive=join(directory('backups'),randomUUID());
renameSync(orders,archive);
try{renameSync(staging,orders)}catch(error){renameSync(archive,orders);throw error}
console.log('Created two pending orders. Previous shop orders saved in',archive);
console.log('Reward receipts were preserved. No network requests were made.');
