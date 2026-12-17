import {budgetSettings} from '../src/rewards/budget.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Account, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal } from '@stellar/stellar-sdk';
import { CampaignContractError } from '@axionvera/core';
import { RewardsService, type Writer } from '../src/rewards/index.js';
import { OrderStore } from '../src/rewards/store.js';
import { EnvSecretSigner } from '../src/signer/index.js';
import { buildApp } from '../src/app.js';

const key = Keypair.random();
const signer = new EnvSecretSigner(key.publicKey(), key.secret());
const order = {orderId:'o-1', customerAddress:Keypair.random().publicKey(), milestone:'order_confirmed'};
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, {recursive:true}); });
function fixture(daily="100",customer="20") {
  const dir = mkdtempSync(join(tmpdir(), 'rewards-'));
  dirs.push(dir);
  const tx = new TransactionBuilder(new Account(signer.address,'1'), {fee:'100',networkPassphrase:Networks.TESTNET})
    .addOperation(Operation.manageData({name:'unit',value:'test'})).setTimeout(60).build();
  const prepare = vi.fn<Writer['prepareVerifyAndAllocateReward']>().mockResolvedValue({
    accountToSign:signer.address, signerPublicKey:signer.address, networkPassphrase:Networks.TESTNET,
    unsignedXdr:tx.toXDR(), contractId:'mock', method:'verify_and_allocate_reward', args:[]
  });
  const submit = vi.fn<Writer['submitSignedTransaction']>().mockResolvedValue({
    hash:Buffer.from(tx.hash()).toString('hex'),status:'success',raw:{returnValue:nativeToScVal(20000000n,{type:'i128'})}
  });
  const make = () => new RewardsService(2n, {getCampaign:vi.fn(),availableUnusedFunds:vi.fn(),claimableReward:async()=>100000000n,agentTotalEarned:async()=>100000001n},
    {prepareVerifyAndAllocateReward:prepare,submitSignedTransaction:submit}, signer, new OrderStore(dir),undefined,
      budgetSettings.parse({REWARD_DAILY_LIMIT:daily,REWARD_PER_CUSTOMER_DAILY_LIMIT:customer}));
  return {service:make(), make, prepare, submit,store:new OrderStore(dir)};
}
describe('order rewards', () => {
  it('serializes duplicates, persists the response and rejects changed payloads', async () => {
    const {service,make,submit,prepare} = fixture();
    const [a,b] = await Promise.all([service.confirmOrder(order),service.confirmOrder(order)]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({status:'rewarded',rewardAmount:'2'});
    expect(await make().confirmOrder(order)).toEqual(a);
    expect(prepare).toHaveBeenCalledWith({campaignId:2n,agent:order.customerAddress,verifier:signer.address,
      merchantRef:'o-1',milestone:order.milestone});
    await expect(service.confirmOrder({...order,milestone:'other'})).rejects.toThrow('already belongs');
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('preserves uncertain submissions across restart', async () => {
    const {service,make,submit} = fixture();
    submit.mockRejectedValueOnce(new Error('connection lost'));
    const pending = await service.confirmOrder(order);
    expect(pending.status).toBe('pending');
    expect(await make().confirmOrder(order)).toEqual(pending);
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('recognizes a duplicate from contract simulation and caches it', async () => {
    const {service,prepare,submit} = fixture();
    prepare.mockRejectedValueOnce(new Error('HostError: Error(Contract, #17)'));
    for (let i=0;i<2;i++) expect(await service.confirmOrder(order)).toEqual({
      status:'already_rewarded',rewardAmount:null,txHash:null});
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
  });
  it.each([[8,'not active'],[15,'authorized verifier'],[18,'Insufficient'],[19,'cap exceeded'],[27,'ended']] as const)
    ('maps contract error %i', async (code, message) => {
      const {service,prepare,submit} = fixture();
      prepare.mockRejectedValueOnce(new CampaignContractError(code));
      await expect(service.confirmOrder(order)).rejects.toThrow(message);
      expect(submit).not.toHaveBeenCalled();
    });
  it('retries a failed record only for the original payload and serializes replays',async()=>{
    const {service,submit}=fixture();
    submit.mockImplementationOnce(async signed=>({hash:TransactionBuilder.fromXDR(signed,Networks.TESTNET).hash().toString('hex'),status:'failed',error:'failed'}));
    expect((await service.confirmOrder(order)).status).toBe('failed');
    await expect(service.confirmOrder({...order,milestone:'changed'})).rejects.toThrow('already belongs');
    const [a,b]=await Promise.all([service.confirmOrder(order),service.confirmOrder(order)]);
    expect(a.status).toBe('rewarded');expect(b).toEqual(a);expect(submit).toHaveBeenCalledTimes(2);
  });
  it('checks the signing address', () => {
    expect(()=>new EnvSecretSigner(order.customerAddress,key.secret())).toThrow('mismatch');
  });
  it('authenticates, validates, reads and rate limits HTTP requests', async () => {
    const {service,submit} = fixture();
    const app = await buildApp(service,'local-test-key-only');
    try {
      const post = {method:'POST',url:'/orders/confirm',payload:order} as const;
      expect((await app.inject('/rewards/recent')).statusCode).toBe(401);
      expect((await app.inject(post)).statusCode).toBe(401);
      const headers = {'x-api-key':'local-test-key-only'};
      expect((await app.inject({...post,headers,payload:{...order,customerAddress:'bad'}})).statusCode).toBe(400);
      expect(submit).not.toHaveBeenCalled();
      expect((await app.inject({...post,headers})).json().status).toBe('rewarded');
      expect((await app.inject('/orders/o-1')).statusCode).toBe(401);
      expect((await app.inject({url:'/orders/missing',headers})).statusCode).toBe(404);
      expect((await app.inject({url:'/orders/o-1',headers})).json()).toMatchObject({...order,status:'rewarded'});
      const recent = await app.inject({url:'/rewards/recent', headers});
      expect(recent.json()[0]).toMatchObject({orderId:'o-1',customer:order.customerAddress,status:'rewarded',timestamp:expect.any(String)});
      for (const origin of ['http://127.0.0.1:3000','https://example.org']) {
        const response = await app.inject({url:'/health',headers:{origin}});
        expect(response.headers['access-control-allow-origin']).toBe(origin.includes('127.0.0.1') ? origin : undefined);
      }
      expect((await app.inject('/customers/'+order.customerAddress+'/rewards')).json()).toEqual({
        claimable:'10',lifetimeEarned:'10.0000001'});
      for(let i=0;i<60;i++) await app.inject('/health');
      expect((await app.inject('/health')).statusCode).toBe(429);
    } finally { await app.close(); }
  });
});

it('refuses unknown milestones before preparation or signing',async()=>{
  const {service,prepare,submit}=fixture();
  await expect(service.confirmOrder({...order,milestone:'unknown'})).rejects.toThrow('Unknown milestone');
  expect(prepare).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});

describe('daily reward budget',()=>{
  afterEach(()=>vi.useRealTimers());
  const medium={...order,milestone:'order_medium'};
  const other={...medium,orderId:'other',customerAddress:Keypair.random().publicKey()};
  it('allows under and exactly at limit, counts a replay once and blocks before preparation',async()=>{
    const {service,prepare}=fixture('4');
    await service.confirmOrder(medium);
    expect(service.budget.summary()).toMatchObject({used:'2',remaining:'2',warning:false});
    await service.confirmOrder(other);
    await service.confirmOrder(medium);
    expect(service.budget.summary()).toMatchObject({used:'4',remaining:'0',warning:true});
    await expect(service.confirmOrder({...medium,orderId:'third'})).rejects.toThrow('Shop daily');
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(service.orderStatus('third')).toBeUndefined();
  });
  it('checks wallet limits independently with seven decimal places',async()=>{
    const {service}=fixture('10','3.9999999');
    await service.confirmOrder(medium);
    await expect(service.confirmOrder({...medium,orderId:'second'})).rejects.toThrow('Customer daily');
    expect((await service.confirmOrder(other)).status).toBe('rewarded');
  });
  it('serializes concurrent wallets, persists pending usage and releases a failed reservation',async()=>{
    const {service,make,submit,store,prepare}=fixture('2');
    submit.mockRejectedValueOnce(new Error('timeout'));
    const [first,second]=await Promise.allSettled([service.confirmOrder(medium),service.confirmOrder(other)]);
    expect(first).toMatchObject({status:'fulfilled',value:{status:'pending'}});
    expect(second.status).toBe('rejected');
    expect(prepare).toHaveBeenCalledTimes(1);
    const restarted=make();
    await expect(restarted.confirmOrder(other)).rejects.toThrow('Shop daily');
    store.complete(medium,{...store.get(medium)!,status:'failed'});
    expect((await restarted.confirmOrder(other)).status).toBe('rewarded');
  });
  it('resets at UTC midnight even when a pending receipt settles the next day',async()=>{
    vi.useFakeTimers({toFake:['Date']});
    vi.setSystemTime(new Date('2026-12-18T23:59:59Z'));
    const {service,store,submit}=fixture('2');
    submit.mockRejectedValueOnce(new Error('timeout'));
    const pending=await service.confirmOrder(medium);
    expect(service.budget.summary().remaining).toBe('0');
    vi.setSystemTime(new Date('2026-12-19T00:00:00Z'));
    store.complete(medium,{...pending,status:'rewarded'});
    expect(service.budget.summary().remaining).toBe('2');
    await service.confirmOrder(other);
    expect(service.budget.summary().remaining).toBe('0');
  });
  it('includes more than 50 receipts, warns at 80% and excludes duplicates',()=>{
    const {store,service}=fixture('65');
    for(let i=0;i<53;i++)store.reserve({...medium,orderId:String(i)},
      {status:i===52?'already_rewarded':'rewarded',rewardAmount:'1',txHash:null});
    expect(service.budget.summary()).toMatchObject({used:'52',remaining:'13',warning:true,warnPercent:80});
  });
  it('rejects invalid precision, negative limits and invalid warnings',()=>{
    for(const input of [{REWARD_DAILY_LIMIT:'0.00000001'},{REWARD_PER_CUSTOMER_DAILY_LIMIT:'-1'},
      {REWARD_DAILY_WARN_PERCENT:'101'}])expect(budgetSettings.safeParse(input).success).toBe(false);
  });
});
