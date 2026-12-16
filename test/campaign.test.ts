import {afterEach,expect,it,vi} from 'vitest';
import {Account,Contract,Keypair,Networks,StrKey,TransactionBuilder,nativeToScVal} from '@stellar/stellar-sdk';
import {CampaignContractError} from '@axionvera/core';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {CampaignTransactions,inputs} from '../src/campaign.js';
import {buildDemo,demoAddress} from '../src/demo.js';
import {simulatedCampaign} from '../src/simulated-campaign.js';
import {requireTiers} from '../src/rewards/setup-tiers.js';
import {rules} from '../src/rewards/tiers.js';

const key=Keypair.random(),merchantAddress=key.publicKey(),other=Keypair.random();
const contract=StrKey.encodeContract(Buffer.alloc(32,1));
const token=StrKey.encodeContract(Buffer.alloc(32,2));
const fund={merchantAddress,campaignId:'3',amount:200};
function envelope(id=contract,source=merchantAddress,units=2000000000n,method='fund_campaign'){
  return new TransactionBuilder(new Account(source,'1'),{fee:'100',networkPassphrase:Networks.TESTNET})
    .addOperation(new Contract(id).call(method,nativeToScVal(3n,{type:'u64'}),nativeToScVal(units,{type:'i128'})))
    .setTimeout(180).build().toXDR();
}
function sign(input:string,signer=key){
  const tx=TransactionBuilder.fromXDR(input,Networks.TESTNET);
  tx.sign(signer);
  return tx.toXDR();
}
function fixture(unsignedXdr=envelope()){
  const submit=vi.fn(async(signed:string)=>({status:'success' as const,
    hash:TransactionBuilder.fromXDR(signed,Networks.TESTNET).hash().toString('hex')}));
  const prepare=vi.fn().mockResolvedValue({unsignedXdr,networkPassphrase:Networks.TESTNET,accountToSign:merchantAddress});
  const writer={prepareFundCampaign:prepare,prepareCreateCampaign:vi.fn(),prepareAddActivationRule:vi.fn(),
    prepareAddVerifier:vi.fn(),submitSignedTransaction:submit};
  const setup=new CampaignTransactions(contract,token,other.publicKey(),()=>writer,async()=>({admin:merchantAddress,rewardToken:token}));
  return {setup,submit,prepare};
}
afterEach(()=>vi.useRealTimers());
it('checks the exact source, contract, function and token units before issuing a request',async()=>{
  for(const bad of [envelope(token),envelope(contract,other.publicKey()),envelope(contract,merchantAddress,1n),
    envelope(contract,merchantAddress,2000000000n,'withdraw_unused_funds'),sign(envelope())]){
    await expect(fixture(bad).setup.prepare('fund',fund)).rejects.toThrow('Invalid');
  }
  const {setup,prepare}=fixture();
  await expect(setup.prepare('fund',{...fund,merchantAddress:other.publicKey()})).rejects.toThrow('owner');
  expect(prepare).not.toHaveBeenCalled();
});
it('rejects another signed contract, signer, amount or step and consumes an approval exactly once',async()=>{
  const {setup,prepare,submit}=fixture();
  const unsigned=await setup.prepare('fund',fund);
  expect(prepare).toHaveBeenCalledWith({campaignId:3n,amount:2000000000n});
  const signedXdr=sign(unsigned);
  for(const bad of ['invalid',unsigned,sign(envelope(token)),sign(unsigned,other),sign(envelope(contract,merchantAddress,1n))]){
    await expect(setup.submit({step:'fund',signedXdr:bad})).rejects.toThrow('Invalid');
  }
  await expect(setup.submit({step:'add-verifier',signedXdr})).rejects.toThrow('Invalid');
  expect(submit).not.toHaveBeenCalled();
  const result=await setup.submit({step:'fund',signedXdr});
  expect(result).toMatchObject({campaignId:'3',status:'success'});
  await expect(setup.submit({step:'fund',signedXdr})).rejects.toThrow('Invalid');
  expect(submit).toHaveBeenCalledTimes(1);
});
it('rejects expired requests before submission',async()=>{
  vi.useFakeTimers();
  const {setup,submit}=fixture();
  const signedXdr=sign(await setup.prepare('fund',fund));
  vi.advanceTimersByTime(181000);
  await expect(setup.submit({step:'fund',signedXdr})).rejects.toThrow('expired');
  expect(submit).not.toHaveBeenCalled();
});
it('rejects invalid campaign inputs and overrides',()=>{
  expect(inputs.create.safeParse({name:'Shop',merchantAddress,perCustomerCap:50,endTime:1}).success).toBe(false);
  for(const change of [{amount:0},{amount:0.1},{campaignId:'0'},{rewardToken:token},{merchantAddress:'invalid'}])
    expect(inputs.fund.safeParse({...fund,...change}).success).toBe(false);
  expect(inputs['add-verifier'].safeParse({merchantAddress,campaignId:'3',verifier:merchantAddress}).success).toBe(false);
});
it('lists missing, disabled and mismatched rules at startup',async()=>{
  const getActivationRule=vi.fn().mockRejectedValue(new CampaignContractError(12))
    .mockResolvedValueOnce({enabled:false}).mockResolvedValueOnce({enabled:true,rewardAmount:1n});
  await expect(requireTiers(3n,{getActivationRule})).rejects.toThrow(
    'order_small (disabled), order_medium (amount mismatch), order_large (missing), repeat_customer (missing)');
  getActivationRule.mockImplementation(async(_,m)=>({enabled:true,
    rewardAmount:BigInt(rules.find(r=>r.milestone===m)!.rewardAmount)*10000000n}));
  await expect(requireTiers(3n,{getActivationRule})).resolves.toBeUndefined();
});
it('runs all simulated steps behind merchant auth, never calls RPC or changes the active shop',async()=>{
  expect(()=>simulatedCampaign('public',demoAddress)).toThrow('testnet');
  const dir=mkdtempSync(join(tmpdir(),'setup-')),key=randomUUID();
  const app=await buildDemo('testnet',dir,key,'http://127.0.0.1:3100');
  const request=vi.fn();
  vi.stubGlobal('fetch',request);
  const root='/merchant/campaign/';
  const post=(action:string,payload:object,auth=true)=>app.inject({method:'POST',url:root+action,payload,
    headers:auth?{'x-api-key':key}:{}});
  try{
    for(const action of ['prepare-create','prepare-fund','prepare-add-rules','prepare-add-verifier','submit'])
      expect((await post(action,{},false)).statusCode).toBe(401);
    expect((await app.inject(root+'options')).statusCode).toBe(401);
    const options=(await app.inject({url:root+'options',headers:{'x-api-key':key}})).json();
    expect(options.simulated).toBe(true);
    const step=async(name:string,data:object)=>{
      const prepared=(await post('prepare-'+name,{merchantAddress:demoAddress,...data})).json();
      expect(prepared.simulated).toBe(true);
      const payload={step:name,signedXdr:'accepted-'+prepared.unsignedXdr};
      const result=await post('submit',payload);
      expect(result.statusCode).toBe(200);
      expect((await post('submit',payload)).statusCode).toBe(400);
      return result.json();
    };
    const {campaignId}=await step('create',{name:'Demo',perCustomerCap:50,endTime:Math.floor(Date.now()/1000)+86400});
    await step('fund',{campaignId,amount:200});
    for(const rule of options.rules)await step('add-rules',{campaignId,milestone:rule.milestone});
    expect(await step('add-verifier',{campaignId})).toMatchObject({simulated:true,status:'success',txHash:null,
      preview:{cap:50,funded:200,registered:true,tiers:rules.map(r=>r.milestone)}});
    expect((await app.inject('/campaign/summary')).json().funded).toBe('100');
    expect(request).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();await app.close();rmSync(dir,{recursive:true})}
});
