import {expect,it,vi} from 'vitest';
import {Account,Address,Contract,Keypair,Networks,TransactionBuilder,nativeToScVal,StrKey} from '@stellar/stellar-sdk';
import {Claims, type ClaimIO} from '../src/claims.js';

const customer = Keypair.random();
const address = customer.publicKey();
const contract = StrKey.encodeContract(Buffer.alloc(32, 1));
const other = StrKey.encodeContract(Buffer.alloc(32, 2));
function envelope(id=contract, agent=address) {
  return new TransactionBuilder(new Account(address,'5'),{fee:'100',networkPassphrase:Networks.TESTNET})
    .addOperation(new Contract(id).call('claim_reward',nativeToScVal(2n,{type:'u64'}),new Address(agent).toScVal()))
    .setTimeout(180).build().toXDR();
}
function sign(unsigned:string, key=customer) {
  const tx = TransactionBuilder.fromXDR(unsigned,Networks.TESTNET);
  tx.sign(key);
  return tx.toXDR();
}
function fixture(extra:Partial<ClaimIO>={}) {
  const submit = vi.fn(async (_:string,signed:string) => ({
    status:'success', hash:TransactionBuilder.fromXDR(signed,Networks.TESTNET).hash().toString('hex')
  }));
  const io:ClaimIO = {account:async()=>new Account(address,'5'),enabled:async()=>true,balance:async()=>40000000n,
    prepare:async()=>envelope(), submit, ...extra};
  return {claims:new Claims(io,contract,2n),submit};
}
it('prepares only the receiving permission first and accepts the matching signature once',async()=>{
  const {claims,submit}=fixture({enabled:async()=>false});
  const result=await claims.prepare(address);
  if(result.step==="nothing_to_claim") throw Error("Expected an envelope");
  expect(result.step).toBe('trustline');
  const signedXdr=sign(result.unsignedXdr!);
  await expect(claims.submit({step:'claim',signedXdr})).rejects.toThrow();
  expect((await claims.submit({step:'trustline',signedXdr})).status).toBe('success');
  await expect(claims.submit({step:'trustline',signedXdr})).rejects.toThrow();
  expect(submit).toHaveBeenCalledTimes(1);
});
it('does not build a zero claim',async()=>{
  const {claims}=fixture({balance:async()=>0n});
  expect(await claims.prepare(address)).toEqual({step:'nothing_to_claim'});
});
it('rejects a signed transaction for another contract, wrong signer, invalid XDR and missing signature',async()=>{
  const {claims,submit}=fixture();
  const result=await claims.prepare(address);
  if(result.step==="nothing_to_claim") throw Error("Expected an envelope");
  expect(result).toMatchObject({step:'claim',amount:'4'});
  for(const signedXdr of [sign(envelope(other)),sign(result.unsignedXdr!,Keypair.random()),'bad',result.unsignedXdr!])
    await expect(claims.submit({step:'claim',signedXdr})).rejects.toThrow('Invalid');
  expect(submit).not.toHaveBeenCalled();
  expect((await claims.submit({step:'claim',signedXdr:sign(result.unsignedXdr!)})).status).toBe('success');
});
it('rejects a mismatched contract or beneficiary during preparation',async()=>{
  for (const xdr of [envelope(other),envelope(contract,Keypair.random().publicKey())]) {
    const {claims}=fixture({prepare:async()=>xdr});
    await expect(claims.prepare(address)).rejects.toThrow('Invalid');
  }
});
