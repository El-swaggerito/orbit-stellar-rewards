import {Networks} from '@stellar/stellar-sdk';
import {StellarCampaignReader,StellarCampaignWriter} from '@axionvera/core';
import {settings} from '../dist/src/config.js';
import {CliSigner} from '../dist/src/signer/index.js';
import {installRules} from '../dist/src/rewards/setup-tiers.js';
import {execFileSync} from 'node:child_process';

try{
  const c=settings.pick({STELLAR_NETWORK:true,RPC_URL:true,CAMPAIGN_ID:true,
    CAMPAIGN_CONTRACT_ID:true,REWARD_TOKEN_ID:true}).parse(process.env);
  const merchant=execFileSync('stellar',['keys','address','merchant'],
    {encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:20000}).trim();
  const signer=new CliSigner(merchant,'merchant');
  const options={sourcePublicKey:merchant,contractId:c.CAMPAIGN_CONTRACT_ID,
    rpcUrl:c.RPC_URL,networkPassphrase:Networks.TESTNET,timeoutSeconds:180};
  console.log('Testnet campaign '+c.CAMPAIGN_ID);
  await installRules(c.CAMPAIGN_ID,c.REWARD_TOKEN_ID,new StellarCampaignReader(options),
    new StellarCampaignWriter(options),signer,console.log);
}catch(error){
  console.error(/^Incompatible rule: [a-z_]+$|^Campaign owner, token or status mismatch$/.test(error.message)
    ? error.message : 'Tier setup stopped. Check testnet settings, merchant identity and rule receipts before retrying.');
  process.exitCode=1;
}
