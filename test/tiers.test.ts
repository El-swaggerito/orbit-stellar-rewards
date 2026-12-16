import {afterEach,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Networks} from '@stellar/stellar-sdk';
import {CampaignContractError} from '@axionvera/core';
import {config,selectTier,tierSchema,rules} from '../src/rewards/tiers.js';
import {installRules} from '../src/rewards/setup-tiers.js';
import {ShopStore} from '../src/orders.js';
import {demoAddress,simulatedRewards} from '../src/demo.js';

const dirs:string[]=[];
function temp(){
  const dir=mkdtempSync(join(tmpdir(),'orbit-tiers-'));
  dirs.push(dir);
  return dir;
}
afterEach(()=>{for(const dir of dirs.splice(0))rmSync(dir,{recursive:true})});

it.each([[0,'order_small'],[2999,'order_small'],[3000,'order_medium'],[7999,'order_medium'],
  [8000,'order_large'],[99999,'order_large']] as const)('selects the tier for ₦%i', (total,name)=>{
  expect(selectTier(total,false).milestone).toBe(name);
  expect(selectTier(total,true).milestone).toBe('repeat_customer');
});
it('rejects broken ranges, unknown milestones and nonpositive amounts at startup',()=>{
  const [small,medium,large]=config.tiers;
  expect(tierSchema.safeParse({...config,tiers:[small,medium,{...large,minNaira:3000}]}).success).toBe(false);
  for(const change of [{milestone:'invented'},{rewardAmount:0},{rewardAmount:1.2}])
    expect(tierSchema.safeParse({...config,repeat:{...config.repeat,...change}}).success).toBe(false);
});
it('counts only confirmed orders for the same wallet and protects concurrent approvals',async()=>{
  const dir=temp(),store=new ShopStore(dir);
  const create=(wallet=demoAddress)=>store.create('demo',{customerName:'Ada',customerContact:'a@b.test',
    items:[{id:'zobo',quantity:1}]},wallet).id;
  const service={confirmOrder:vi.fn().mockResolvedValue({status:'rewarded',rewardAmount:'1',txHash:null})};
  await store.decide(create('different-wallet'),'confirm',service);
  await store.decide(create(),'reject',service);
  const first=create(),second=create();
  const job=store.decide(first,'confirm',service);
  await expect(store.decide(second,'confirm',service)).rejects.toThrow('in progress');
  expect((await job).milestone).toBe('order_small');
  expect((await new ShopStore(dir).decide(second,'confirm',service)).milestone).toBe('repeat_customer');
  expect((await store.decide(first,'confirm',service)).milestone).toBe('order_small');
  expect(service.confirmOrder).toHaveBeenCalledTimes(3);
});
it('does not count a failed order or change its milestone on replay',async()=>{
  const store=new ShopStore(temp());
  const create=()=>store.create('demo',{customerName:'Ada',customerContact:'a@b.test',
    items:[{id:'chicken',quantity:4}]},demoAddress).id;
  const service={confirmOrder:vi.fn().mockResolvedValueOnce({status:'failed',txHash:null,rewardAmount:null})
    .mockResolvedValue({status:'rewarded',txHash:null,rewardAmount:'3'})};
  const first=create();
  await store.decide(first,'confirm',service);
  expect((await store.decide(create(),'confirm',service)).milestone).toBe('order_large');
  expect((await store.decide(first,'confirm',service)).milestone).toBe('order_large');
});
it('simulates each configured reward once, refusing unknown milestones',async()=>{
  const {service}=simulatedRewards('testnet',temp());
  const confirm=(milestone:string)=>service.confirmOrder({orderId:milestone,milestone,customerAddress:demoAddress});
  await expect(confirm('unknown')).rejects.toThrow('Unknown milestone');
  for(const {milestone,rewardAmount} of rules){
    const result=await confirm(milestone);
    expect(result.rewardAmount).toBe(String(rewardAmount));
    expect(await confirm(milestone)).toEqual(result);
  }
  expect((await service.summary()).allocated).toBe('10');
});

function setup(){
  const reader={getCampaign:vi.fn().mockResolvedValue({admin:'merchant',rewardToken:'token',status:'Active'}),
    getActivationRule:vi.fn().mockRejectedValue(new CampaignContractError(12))};
  const writer={prepareAddActivationRule:vi.fn().mockResolvedValue({accountToSign:'merchant',
    method:'add_activation_rule',networkPassphrase:Networks.TESTNET,unsignedXdr:'unsigned'}),
    submitSignedTransaction:vi.fn().mockResolvedValue({status:'success',hash:'mock'})};
  const signer={address:'merchant',sign:vi.fn().mockResolvedValue('signed')};
  return {reader,writer,signer,run:()=>installRules(2n,'token',reader,writer,signer,vi.fn())};
}
it('installs missing SDK rules sequentially in seven-decimal units, skipping matches',async()=>{
  const {reader,writer,signer,run}=setup();
  reader.getActivationRule.mockResolvedValueOnce({enabled:true,rewardAmount:10000000n});
  await run();
  expect(writer.prepareAddActivationRule.mock.calls.map(([x])=>x)).toEqual([
    {campaignId:2n,milestone:'order_medium',rewardAmount:20000000n},
    {campaignId:2n,milestone:'order_large',rewardAmount:30000000n},
    {campaignId:2n,milestone:'repeat_customer',rewardAmount:40000000n}]);
  expect(signer.sign).toHaveBeenCalledWith('unsigned',Networks.TESTNET);
  expect(writer.submitSignedTransaction).toHaveBeenCalledTimes(3);
});
it('stops before signing if an existing rule conflicts',async()=>{
  const {reader,signer,run}=setup();
  reader.getActivationRule.mockRejectedValueOnce(new CampaignContractError(12))
    .mockResolvedValueOnce({enabled:true,rewardAmount:1n});
  await expect(run()).rejects.toThrow('Incompatible rule');
  expect(signer.sign).not.toHaveBeenCalled();
});
