import {StellarCampaignReader,StellarCampaignWriter} from '@axionvera/core';
import {Address,Networks,nativeToScVal,scValToNative,type xdr} from '@stellar/stellar-sdk';
import {z} from 'zod';
import {address,type Config} from './config.js';
import {decode,invalid,verifySignature} from './envelope.js';
import {ServiceError} from './rewards/store.js';
import {ruleFor,rules} from './rewards/tiers.js';

const tokens=z.number().int().positive();
const target={merchantAddress:address,campaignId:z.string().regex(/^[1-9]\d{0,19}$/).refine(s=>BigInt(s)<2n**64n)};
export const inputs={
  create:z.strictObject({merchantAddress:address,name:z.string().trim().min(1).max(80),
    perCustomerCap:tokens,endTime:z.number().int().positive().refine(t=>t>Math.floor(Date.now()/1000))}),
  fund:z.strictObject({...target,amount:tokens}),
  'add-rules':z.strictObject({...target,milestone:z.string().max(64)}),
  'add-verifier':z.strictObject(target)
};
export const submission=z.strictObject({step:z.enum(['create','fund','add-rules','add-verifier']),
  signedXdr:z.string().min(1).max(60000)});
export type Submission=z.infer<typeof submission>;
export type Step=Submission['step'];
export type RequestData=z.infer<(typeof inputs)[Step]>;
export interface CampaignSetup {
  simulated:boolean;
  verifier:string;
  prepare(step:Step,data:RequestData):Promise<string>;
  submit(data:Submission):Promise<{status:string;txHash:string|null;campaignId?:string}>;
}
type Writer=Pick<StellarCampaignWriter,'prepareCreateCampaign'|'prepareFundCampaign'|
  'prepareAddActivationRule'|'prepareAddVerifier'|'submitSignedTransaction'>;
const units=(n:number)=>BigInt(n)*10_000_000n;
const u64=(n:bigint)=>nativeToScVal(n,{type:'u64'});
const i128=(n:bigint)=>nativeToScVal(n,{type:'i128'});
const account=(s:string)=>new Address(s).toScVal();
const lifetime=180;

export class CampaignTransactions implements CampaignSetup {
  readonly simulated=false;
  private issued=new Map<string,{source:string;step:Step;expires:number;campaignId?:string}>();
  constructor(private contract:string,private token:string,readonly verifier:string,
    private writer:(source:string)=>Writer,
    private owner:(source:string,id:bigint)=>Promise<{admin:string;rewardToken:string}>){}
  async prepare(step:Step,data:RequestData){
    const source=data.merchantAddress;
    const writer=this.writer(source);
    let method:string,args:xdr.ScVal[],prepared;
    if(step==='create'){
      const {name,endTime,perCustomerCap}=inputs.create.parse(data);
      const start=BigInt(Math.floor(Date.now()/1000));
      const cap=units(perCustomerCap);
      method='create_campaign';
      args=[account(source),account(this.token),nativeToScVal(name),u64(start),u64(BigInt(endTime)),i128(cap)];
      prepared=await writer.prepareCreateCampaign({admin:source,rewardToken:this.token,name,
        startTime:start,endTime:BigInt(endTime),perAgentCap:cap});
    }else{
      if(!('campaignId' in data))invalid();
      const campaignId=BigInt(data.campaignId);
      const campaign=await this.owner(source,campaignId);
      if(campaign.admin!==source || campaign.rewardToken!==this.token)
        throw new ServiceError('Use the campaign owner wallet and an AXRWD campaign.',403);
      if(step==='fund'){
        const amount=units(inputs.fund.parse(data).amount);
        method='fund_campaign';
        args=[u64(campaignId),i128(amount)];
        prepared=await writer.prepareFundCampaign({campaignId,amount});
      }else if(step==='add-rules'){
        const {milestone,rewardAmount}=ruleFor(inputs[step].parse(data).milestone);
        method='add_activation_rule';
        args=[u64(campaignId),nativeToScVal(milestone),i128(units(rewardAmount))];
        prepared=await writer.prepareAddActivationRule({campaignId,milestone,rewardAmount:units(rewardAmount)});
      }else{
        method='add_verifier';
        args=[u64(campaignId),account(this.verifier)];
        prepared=await writer.prepareAddVerifier({campaignId,verifier:this.verifier});
      }
    }
    const tx=decode(prepared.unsignedXdr);
    const op=tx.operations[0];
    const expires=Number(tx.timeBounds?.maxTime)*1000;
    if(prepared.networkPassphrase!==Networks.TESTNET || prepared.accountToSign!==source ||
       tx.source!==source || tx.signatures.length || tx.operations.length!==1 || !op || op.source ||
       op.type!=='invokeHostFunction' || op.func.switch().name!=='hostFunctionTypeInvokeContract' ||
       !Number.isSafeInteger(expires) || expires<=Date.now() || expires>Date.now()+lifetime*1000+1000)invalid();
    const call=op.func.invokeContract();
    if(Address.fromScAddress(call.contractAddress()).toString()!==this.contract ||
      call.functionName().toString()!==method || call.args().length!==args.length ||
      !args.every((arg,i)=>arg.toXDR().equals(call.args()[i]!.toXDR())))invalid();
    for(const [key,item] of this.issued)if(item.expires<=Date.now())this.issued.delete(key);
    if(this.issued.size>=500)throw new ServiceError('Try again shortly.',503);
    this.issued.set(tx.hash().toString('hex'),{source,step,expires,campaignId:'campaignId' in data?data.campaignId:undefined});
    return prepared.unsignedXdr;
  }
  async submit({step,signedXdr}:Submission){
    const tx=decode(signedXdr);
    // The testnet hash commits to every operation, argument, source and time bound.
    const hash=tx.hash().toString('hex');
    const item=this.issued.get(hash);
    if(!item || item.step!==step || item.expires<=Date.now())invalid();
    verifySignature(tx,item.source);
    this.issued.delete(hash);
    const result=await this.writer(item.source).submitSignedTransaction(signedXdr,{poll:true});
    if(result.hash!==hash)throw new ServiceError('Unexpected receipt. Check the wallet history.',502);
    let campaignId=item.campaignId;
    if(step==='create' && result.status==='success'){
      const value=(result.raw as {returnValue?:xdr.ScVal})?.returnValue;
      const id=value && scValToNative(value);
      if(typeof id!=='bigint'||id<=0n)throw new ServiceError('Check the creation receipt for the campaign ID.',502);
      campaignId=id.toString();
    }
    return {txHash:hash,status:result.status,campaignId};
  }
}

export function liveCampaign(c:Config){
  const options=(sourcePublicKey:string)=>({sourcePublicKey,contractId:c.CAMPAIGN_CONTRACT_ID,
    rpcUrl:c.RPC_URL,networkPassphrase:Networks.TESTNET,timeoutSeconds:lifetime});
  return new CampaignTransactions(c.CAMPAIGN_CONTRACT_ID,c.REWARD_TOKEN_ID,c.ASSISTANT_ADDRESS,
    source=>new StellarCampaignWriter(options(source)),(source,id)=>new StellarCampaignReader(options(source)).getCampaign(id));
}

export const tierList=rules.map(({milestone,rewardAmount})=>({milestone,rewardAmount}));
