import {Address, nativeToScVal, rpc, scValToNative, xdr} from '@stellar/stellar-sdk';
import type {Order} from '../config.js';
import type {OrderStore, Result} from './store.js';

export type Lookup = {
  getTransaction(hash:string): Promise<{
    status:string; txHash:string; latestLedgerCloseTime:number; latestLedger:number; returnValue?:xdr.ScVal;
  }>;
  processed(order:Order, minLedger:number):Promise<boolean>;
};

export function sorobanLookup(url:string, contract:string, campaign:bigint):Lookup {
  const server=new rpc.Server(url,{timeout:15000});
  return {
    getTransaction:hash=>server.getTransaction(hash),
    async processed(order,minLedger){
      // Matches the Rust DataKey::ActivationProcessed(u64, String, String).
      const key=xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
        contract:new Address(contract).toScAddress(),
        durability:xdr.ContractDataDurability.persistent(),
        key:xdr.ScVal.scvVec([
          xdr.ScVal.scvSymbol('ActivationProcessed'),nativeToScVal(campaign,{type:'u64'}),
          xdr.ScVal.scvString(order.orderId),xdr.ScVal.scvString(order.milestone)
        ])
      }));
      const {entries,latestLedger}=await server.getLedgerEntries(key);
      if(!(latestLedger>=minLedger))throw Error('Stale activation lookup');
      if(!entries.length)return false;
      const entry=entries[0]!;
      if(!entry.key.toXDR().equals(key.toXDR()) || scValToNative(entry.val.contractData().val())!==true)
        throw Error('Unexpected activation state');
      return true;
    }
  };
}

export async function reconcile(store:OrderStore, lookup:Lookup, claimable:(customer:string)=>Promise<bigint>,
  format:(units:bigint)=>string) {
  for(const {order,result,expiresAt} of store.pending()){
    const hash=result.txHash;
    if(!hash)continue;
    try{
      const tx=await lookup.getTransaction(hash);
      if(tx.txHash!==hash)continue;
      let next:Result;
      if(tx.status==='SUCCESS'){
        const units=tx.returnValue && scValToNative(tx.returnValue);
        next={...result,status:'rewarded',rewardAmount:typeof units==='bigint' && units>0n?format(units):null};
      }else if(tx.status==='FAILED'){
        next={...result,status:'failed'};
      }else if(tx.status==='NOT_FOUND' && expiresAt && tx.latestLedgerCloseTime>expiresAt){
        // A claim may already have emptied the balance. Only the per-order marker proves activation.
        const balance=await claimable(order.customerAddress);
        if(typeof balance!=='bigint' || balance<0n)continue;
        const used=await lookup.processed(order,tx.latestLedger);
        next={...result,status:used?'already_rewarded':'failed'};
      }else continue;
      const current=store.get(order);
      if(current?.status==='pending' && current.txHash===hash)store.complete(order,next);
    }catch{
      console.warn('Reward lookup unavailable. Leaving pending for the next check.');
    }
  }
}

export function scheduleReconciliation(run:()=>Promise<void>){
  let running=false;
  async function tick(){
    if(running)return;
    running=true;
    try{await run()}catch{console.warn('Reward reconciliation could not finish. Will retry.')}
    finally{running=false}
  }
  void tick();
  const timer=setInterval(tick,60000);
  timer.unref();
  return ()=>clearInterval(timer);
}
