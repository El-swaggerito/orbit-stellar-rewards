import { StellarCampaignReader, StellarCampaignWriter } from '@axionvera/core';
import { Account, Asset, BASE_FEE, Keypair, Networks, Operation, Transaction,
  TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { address, type Config } from './config.js';
import { amount } from './rewards/index.js';
import { ServiceError } from './rewards/store.js';

export const prepareBody = z.object({customerAddress:address}).strict();
export const submitBody = z.object({signedXdr:z.string().min(1).max(60000),
  step:z.enum(['claim','trustline'])}).strict();
type Submission = z.infer<typeof submitBody>;
export const asset = new Asset('AXRWD','GBQOXQPCWHS3YDM4TKDTSKWLOGIECJN7XS756MGS4F67RG45WQE4VB55');
const network = Networks.TESTNET;
const lifetime = 180;

export interface ClaimIO {
  enabled(customer: string): Promise<boolean>;
  account(customer: string): Promise<Account>;
  balance(customer: string): Promise<bigint>;
  prepare(customer: string): Promise<string>;
  submit(customer: string, signed: string): Promise<{hash:string; status:string}>;
}
function invalid(): never { throw new ServiceError('Invalid, expired or changed transaction. Prepare again.',400); }
function decode(envelope: string) {
  try {
    const tx = TransactionBuilder.fromXDR(envelope, network);
    if (!(tx instanceof Transaction) || tx.toXDR() !== envelope) return invalid();
    return tx;
  } catch { return invalid(); }
}

export class Claims {
  private readonly issued = new Map<string,{customer:string; step:Submission['step']; expires:number}>();
  constructor(private readonly io: ClaimIO, private readonly contractId:string, private readonly campaignId:bigint) {}
  async prepare(customer:string) {
    let step:Submission['step'], unsignedXdr:string, units:bigint | undefined;
    if (!await this.io.enabled(customer)) {
      step = 'trustline';
      unsignedXdr = new TransactionBuilder(await this.io.account(customer), {fee:BASE_FEE,networkPassphrase:network})
        .addOperation(Operation.changeTrust({asset})).setTimeout(lifetime).build().toXDR();
    } else {
      units = await this.io.balance(customer);
      if (units === 0n) return {step:'nothing_to_claim' as const};
      step = 'claim';
      unsignedXdr = await this.io.prepare(customer);
    }
    const tx = decode(unsignedXdr);
    const op = tx.operations[0];
    if (tx.source !== customer || tx.operations.length !== 1 || !op || op.source || tx.signatures.length) invalid();
    if (step === 'claim') {
      if (op.type !== 'invokeHostFunction' || op.func.switch().name !== 'hostFunctionTypeInvokeContract') invalid();
      const call = op.func.invokeContract();
      const {Address, scValToNative} = await import('@stellar/stellar-sdk');
      const [id, agent] = call.args();
      if (Address.fromScAddress(call.contractAddress()).toString() !== this.contractId ||
        call.functionName().toString() !== 'claim_reward' || call.args().length !== 2 ||
        !id || !agent || id.switch().name !== 'scvU64' || agent.switch().name !== 'scvAddress' ||
        scValToNative(id) !== this.campaignId || scValToNative(agent) !== customer) invalid();
    } else if (op.type !== 'changeTrust' || !('equals' in op.line) || !asset.equals(op.line as Asset)) invalid();
    for (const [key,entry] of this.issued) if (entry.expires <= Date.now()) this.issued.delete(key);
    if (this.issued.size >= 2000) throw new ServiceError('Please try again shortly',503);
    this.issued.set(tx.hash().toString('hex'),{customer,step,expires:Date.now()+lifetime*1000});
    return {step,unsignedXdr,...(units === undefined ? {} : {amount:amount(units)})};
  }
  async submit({signedXdr,step}:Submission) {
    const tx = decode(signedXdr);
    // The Stellar hash covers the complete network-specific transaction body, excluding signatures.
    const hash = tx.hash().toString('hex');
    const issued = this.issued.get(hash);
    if (!issued || issued.expires <= Date.now() || issued.step !== step || tx.source !== issued.customer ||
      tx.signatures.length !== 1) invalid();
    const key = Keypair.fromPublicKey(issued.customer);
    const sig = tx.signatures[0]!;
    if (!key.signatureHint().equals(sig.hint()) || sig.signature().length !== 64 ||
        !key.verify(tx.hash(),sig.signature())) invalid();
    this.issued.delete(hash);
    const receipt = await this.io.submit(issued.customer,signedXdr);
    if (receipt.hash !== hash) throw new ServiceError('Unexpected transaction receipt',502);
    return {txHash:hash,status:receipt.status};
  }
}

export function liveClaims(c:Config) {
  if (asset.contractId(network) !== c.REWARD_TOKEN_ID) throw new Error('Campaign reward token mismatch');
  const server = new rpc.Server(c.RPC_URL);
  const options = {rpcUrl:c.RPC_URL,contractId:c.CAMPAIGN_CONTRACT_ID,networkPassphrase:network,timeoutSeconds:lifetime};
  const writer = (sourcePublicKey:string) => new StellarCampaignWriter({...options,sourcePublicKey});
  return new Claims({
    async enabled(customer) {
      const key = xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({
        accountId:Keypair.fromPublicKey(customer).xdrAccountId(),asset:asset.toTrustLineXDRObject()
      }));
      const {entries} = await server.getLedgerEntries(key);
      return entries.length > 0;
    },
    account:customer => server.getAccount(customer),
    balance:customer => new StellarCampaignReader({...options,sourcePublicKey:customer}).claimableReward(c.CAMPAIGN_ID,customer),
    prepare:async customer => (await writer(customer).prepareClaimReward({campaignId:c.CAMPAIGN_ID,agent:customer})).unsignedXdr,
    submit:(customer,signed) => writer(customer).submitSignedTransaction(signed)
  },c.CAMPAIGN_CONTRACT_ID,c.CAMPAIGN_ID);
}
