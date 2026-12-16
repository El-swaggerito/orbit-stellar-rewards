import {afterEach,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Keypair,nativeToScVal} from '@stellar/stellar-sdk';
import {amount} from '../src/rewards/index.js';
import {OrderStore} from '../src/rewards/store.js';
import {reconcile,scheduleReconciliation,type Lookup} from '../src/rewards/reconcile.js';
const dirs:string[]=[];
afterEach(()=>{vi.useRealTimers(); for(const dir of dirs.splice(0))rmSync(dir,{recursive:true})});
const order={orderId:'sample',milestone:'order_confirmed',customerAddress:Keypair.random().publicKey()};
const pending={status:'pending' as const,txHash:'a'.repeat(64),rewardAmount:null};
function fixture(status:string,clock=101){
  const dir=mkdtempSync(join(tmpdir(),'orbit-'));dirs.push(dir);
  const store=new OrderStore(dir);
  store.reserve(order,pending,100);
  const response={status,txHash:pending.txHash,latestLedger:25,latestLedgerCloseTime:clock};
  const getTransaction=vi.fn<Lookup['getTransaction']>().mockResolvedValue(response);
  const processed=vi.fn<Lookup['processed']>().mockResolvedValue(false);
  const balance=vi.fn().mockResolvedValue(0n);
  const run=()=>reconcile(store,{getTransaction,processed},balance,amount);
  return {store,run,getTransaction,processed,balance,response};
}
it('recovers a successful hash and amount outside the recent 50',async()=>{
  const f=fixture('SUCCESS');
  for(let i=0;i<55;i++)f.store.reserve({...order,orderId:'other'+i},{...pending,status:'rewarded'});
  f.getTransaction.mockResolvedValue({...f.response,returnValue:nativeToScVal(20000000n,{type:'i128'})});
  await f.run();await f.run();
  expect(f.store.get(order)).toEqual({...pending,status:'rewarded',rewardAmount:'2'});
  expect(f.getTransaction).toHaveBeenCalledExactlyOnceWith(pending.txHash);
});
it('records a failed transaction without resubmitting',async()=>{
  const f=fixture('FAILED');await f.run();
  expect(f.store.get(order)).toEqual({...pending,status:'failed'});
  expect(f.processed).not.toHaveBeenCalled();
});
it('keeps an unexpired missing transaction pending until the next lookup succeeds',async()=>{
  const f=fixture('NOT_FOUND',100);await f.run();
  expect(f.balance).not.toHaveBeenCalled();
  expect(f.store.get(order)).toEqual(pending);
  f.getTransaction.mockResolvedValue({...f.response,status:'SUCCESS'});
  await f.run();expect(f.store.get(order)?.status).toBe('rewarded');
});
it.each([['PENDING'],['UNKNOWN']])('leaves %s alone',async status=>{
  const f=fixture(status!);await f.run();expect(f.store.get(order)).toEqual(pending);
});
it.each([[true,0n,'already_rewarded'],[false,20000000n,'failed']] as const)(
  'uses the activation marker (%s), not the aggregate balance (%s)',async (used,balance,status)=>{
    const f=fixture('NOT_FOUND');f.balance.mockResolvedValue(balance);f.processed.mockResolvedValue(used);
    await f.run();
    expect(f.balance).toHaveBeenCalledWith(order.customerAddress);
    expect(f.processed).toHaveBeenCalledWith(order,25);
    expect(f.store.get(order)?.status).toBe(status);
  });
it('fails closed on lookup errors or mismatched hashes',async()=>{
  const f=fixture('NOT_FOUND');
  f.processed.mockRejectedValueOnce(Error('unavailable'));await f.run();
  f.getTransaction.mockResolvedValue({...f.response,status:'FAILED',txHash:'other'});await f.run();
  expect(f.store.get(order)).toEqual(pending);
});
it('starts immediately, skips overlap, repeats every minute and stops',async()=>{
  vi.useFakeTimers();
  let done!:()=>void;
  const run=vi.fn<()=>Promise<void>>().mockResolvedValue(undefined).mockReturnValueOnce(new Promise(resolve=>{done=resolve}));
  const stop=scheduleReconciliation(run);
  expect(run).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60000);expect(run).toHaveBeenCalledTimes(1);
  done();await vi.advanceTimersByTimeAsync(60000);expect(run).toHaveBeenCalledTimes(2);
  stop();await vi.advanceTimersByTimeAsync(60000);expect(run).toHaveBeenCalledTimes(2);
});
