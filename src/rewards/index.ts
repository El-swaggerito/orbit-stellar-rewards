import {requireTiers} from './setup-tiers.js';
import { StellarCampaignReader, StellarCampaignWriter, CampaignContractError,
  extractCampaignContractErrorCode, CAMPAIGN_CONTRACT_ERRORS } from '@axionvera/core';
import { Networks, TransactionBuilder, scValToNative, type xdr } from '@stellar/stellar-sdk';
import type { Config, Order } from '../config.js';
import { CliSigner, EnvSecretSigner, type Signer } from '../signer/index.js';
import { reconcile, sorobanLookup, type Lookup } from './reconcile.js';
import {amount,budgetSettings,DailyBudget,type Limits} from './budget.js';
export {amount};
import { OrderStore, ServiceError, type Result } from './store.js';

export type Writer = Pick<StellarCampaignWriter, 'prepareVerifyAndAllocateReward' | 'submitSignedTransaction'>;
export type Reader = Pick<StellarCampaignReader, 'claimableReward' | 'agentTotalEarned' | 'getCampaign' | 'availableUnusedFunds'> & Partial<Pick<StellarCampaignReader,'getActivationRule'>>;
const messages: Record<number, string> = {
  5: 'Campaign does not exist', 8: 'Campaign is not active (paused or closed)',
  12: 'No rule for this milestone', 15: 'Assistant is not an authorized verifier',
  16: 'Milestone rule is disabled', 18: 'Insufficient campaign funds',
  19: 'Customer reward cap exceeded', 26: 'Campaign has not started', 27: 'Campaign has ended'
};
function codeOf(e: unknown) {
  return e instanceof CampaignContractError ? e.contractCode : extractCampaignContractErrorCode(e);
}
export class RewardsService {
  private queue = Promise.resolve();
  constructor(private readonly id: bigint, private readonly reader: Reader,
    private readonly writer: Writer, private readonly signer: Signer,
    private readonly store: OrderStore, private readonly lookup?: Lookup, limits:Limits=budgetSettings.parse({})) {
      this.budget=new DailyBudget(store,limits);
    }
  readonly budget:DailyBudget;

  orderStatus(orderId:string){
    const row=this.store.lookup(orderId);
    return row && {...row.order,...row.result};
  }
  async reconcile(){
    if(this.lookup)await reconcile(this.store,this.lookup,customer=>this.reader.claimableReward(this.id,customer),amount);
  }

  recent() { return this.store.recent(); }
  async summary() {
    const [c, unused] = await Promise.all([this.reader.getCampaign(this.id), this.reader.availableUnusedFunds(this.id)]);
    return {name:c.name, status:c.status, startTime:Number(c.startTime), endTime:Number(c.endTime),
      budget:this.budget.summary(),perAgentCap:amount(c.perAgentCap), funded:amount(c.fundedAmount), allocated:amount(c.allocatedAmount),
      claimed:amount(c.claimedAmount), availableUnusedFunds:amount(unused)};
  }
  async getCustomerRewards(address: string) {
    const [claimable, earned] = await Promise.all([this.reader.claimableReward(this.id, address),
      this.reader.agentTotalEarned(this.id, address)]);
    return {claimable: amount(claimable), lifetimeEarned: amount(earned)};
  }
  confirmOrder(order: Order): Promise<Result> {
    // One account sequence at a time, including concurrent requests for different orders.
    const job = this.queue.then(() => this.process(order));
    this.queue = job.then(() => {}, () => {});
    return job;
  }
  private async process(order: Order): Promise<Result> {
    const saved = this.store.get(order);
    if (saved && saved.status!=='failed') return saved;
    // Inside the writer queue, after idempotency and before any signing or submission.
    // Tier amounts are verified at startup. Legacy integrations have no configured tier.
    let hash: string | null = null;
    try {
      const legacy=order.milestone==='order_confirmed' && this.reader.getActivationRule
        ? await this.reader.getActivationRule(this.id,order.milestone) : undefined;
      const reservation=this.budget.check(order,legacy?amount(legacy.rewardAmount):undefined);
      const prepared = await this.writer.prepareVerifyAndAllocateReward({
        campaignId: this.id, verifier: this.signer.address, agent: order.customerAddress,
        merchantRef: order.orderId, milestone: order.milestone
      });
      if (prepared.networkPassphrase !== Networks.TESTNET || prepared.accountToSign !== this.signer.address)
        throw new ServiceError('Unexpected network or signing account', 500);
      const signed = await this.signer.sign(prepared.unsignedXdr, prepared.networkPassphrase);
      const tx=TransactionBuilder.fromXDR(signed,Networks.TESTNET);
      const txHash = Buffer.from(tx.hash()).toString('hex');
      const expiresAt=Number('timeBounds' in tx && tx.timeBounds?.maxTime);
      if(!Number.isSafeInteger(expiresAt) || expiresAt<=0)throw new ServiceError('Transaction requires an expiry',500);
      const pending: Result = {status: 'pending', txHash, rewardAmount: null};
      if (!this.store.reserve(order, pending, expiresAt,reservation)) return this.store.get(order)!;
      hash = txHash;
      const receipt = await this.writer.submitSignedTransaction(signed);
      if (receipt.hash !== hash) return pending;
      if (receipt.status === 'failed') {
        const code = codeOf(receipt.error);
        if (code) throw new CampaignContractError(code);
        return this.store.complete(order, {...pending, status: 'failed'});
      }
      if (receipt.status !== 'success') return pending;
      const value = (receipt.raw as {returnValue?: xdr.ScVal})?.returnValue;
      const units = value && scValToNative(value);
      if (typeof units !== 'bigint' || units <= 0n) return pending;
      return this.store.complete(order, {status: 'rewarded', txHash, rewardAmount: amount(units)});
    } catch (e) {
      if(e instanceof ServiceError)throw e;
      const code = codeOf(e);
      if (code === 17) {
        const duplicate: Result = {status:'already_rewarded', txHash: hash, rewardAmount:null};
        if (hash) return this.store.complete(order, duplicate);
        this.store.reserve(order, duplicate);
        return this.store.get(order)!;
      }
      if (code) {
        if (hash) this.store.complete(order, {status:'failed', txHash:hash, rewardAmount:null});
        throw new ServiceError((messages[code] ?? CAMPAIGN_CONTRACT_ERRORS[code]) + ' (#' + code + ')');
      }
      if (hash) return this.store.get(order)!; // Outcome uncertain. Never auto-resubmit.
      throw e;
    }
  }
}
export async function connect(c: Config, dir = 'data') {
  const signer = c.ASSISTANT_SECRET ? new EnvSecretSigner(c.ASSISTANT_ADDRESS, c.ASSISTANT_SECRET)
    : new CliSigner(c.ASSISTANT_ADDRESS);
  const options = {sourcePublicKey:signer.address, contractId:c.CAMPAIGN_CONTRACT_ID,
    rpcUrl:c.RPC_URL, networkPassphrase:Networks.TESTNET, timeoutSeconds:180};
  const reader = new StellarCampaignReader(options);
  if ((await reader.getCampaign(c.CAMPAIGN_ID)).rewardToken !== c.REWARD_TOKEN_ID)
    throw new Error('Campaign reward token mismatch');
  await requireTiers(c.CAMPAIGN_ID,reader);
  return new RewardsService(c.CAMPAIGN_ID, reader, new StellarCampaignWriter(options), signer,
    new OrderStore(dir + '/' + c.CAMPAIGN_CONTRACT_ID + '/' + c.CAMPAIGN_ID),
    sorobanLookup(c.RPC_URL,c.CAMPAIGN_CONTRACT_ID,c.CAMPAIGN_ID),{
      REWARD_DAILY_LIMIT:c.REWARD_DAILY_LIMIT,
      REWARD_PER_CUSTOMER_DAILY_LIMIT:c.REWARD_PER_CUSTOMER_DAILY_LIMIT,
      REWARD_DAILY_WARN_PERCENT:c.REWARD_DAILY_WARN_PERCENT
    });
}
