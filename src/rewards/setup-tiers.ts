import {CampaignContractError,type StellarCampaignReader,type StellarCampaignWriter} from '@axionvera/core';
import {Networks} from '@stellar/stellar-sdk';
import type {Signer} from '../signer/index.js';
import {rules} from './tiers.js';

export async function installRules(campaignId:bigint,token:string,
  reader:Pick<StellarCampaignReader,'getCampaign'|'getActivationRule'>,
  writer:Pick<StellarCampaignWriter,'prepareAddActivationRule'|'submitSignedTransaction'>,
  signer:Signer,report:(line:string)=>void){
  const campaign=await reader.getCampaign(campaignId);
  if(campaign.admin!==signer.address || campaign.rewardToken!==token || campaign.status!=='Active')
    throw Error('Campaign owner, token or status mismatch');
  const missing=[];
  // Check for incompatible, immutable rules before submitting any transactions.
  for(const rule of rules){
    const {milestone}=rule;
    const rewardAmount=BigInt(rule.rewardAmount)*10_000_000n;
    try{
      const existing=await reader.getActivationRule(campaignId,milestone);
      if(!existing.enabled || existing.rewardAmount!==rewardAmount)
        throw Error('Incompatible rule: '+milestone);
      report(milestone+' already configured');
    }catch(error){
      if(!(error instanceof CampaignContractError && error.contractCode===12))throw error;
      missing.push({campaignId,milestone,rewardAmount});
    }
  }
  for(const input of missing){
    const tx=await writer.prepareAddActivationRule(input);
    if(tx.accountToSign!==signer.address || tx.networkPassphrase!==Networks.TESTNET || tx.method!=='add_activation_rule')
      throw Error('Unexpected signing request');
    const signed=await signer.sign(tx.unsignedXdr,Networks.TESTNET);
    const receipt=await writer.submitSignedTransaction(signed,{poll:true});
    report(input.milestone+' '+receipt.status+' '+receipt.hash);
    if(receipt.status!=='success')throw Error('Rule not confirmed');
  }
}

export async function requireTiers(id:bigint, reader:Pick<StellarCampaignReader,'getActivationRule'>){
  const issues=await Promise.all(rules.map(async ({milestone,rewardAmount})=>{
    try{
      const rule=await reader.getActivationRule(id,milestone);
      if(!rule.enabled)return milestone+' (disabled)';
      if(rule.rewardAmount!==BigInt(rewardAmount)*10_000_000n)return milestone+' (amount mismatch)';
    }catch(error){
      if(error instanceof CampaignContractError && error.contractCode===12)return milestone+' (missing)';
      throw error;
    }
  }));
  if(issues.some(Boolean))throw Error('Campaign tier check failed for '+id+': '+issues.filter(Boolean).join(', ')+
    '. Check rewards.config.json and run npm run campaign:setup-tiers for missing rules.');
}
