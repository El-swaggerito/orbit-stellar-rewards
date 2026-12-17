import {randomUUID} from 'node:crypto';
import {StrKey} from '@stellar/stellar-sdk';
import {inputs,type CampaignSetup,type RequestData,type Step} from './campaign.js';
import {rules,ruleFor} from './rewards/tiers.js';
import {ServiceError} from './rewards/store.js';
import {invalid} from './envelope.js';

type Draft={owner:string;name:string;endTime:number;cap:number;funded:number;tiers:Set<string>;registered:boolean};

// Like testnet, newly created campaigns are independent of the running store.
export function simulatedCampaign(network:string,merchant:string):CampaignSetup{
  if(network!=='testnet')throw Error('Simulated campaign setup requires testnet');
  const campaigns=new Map<string,Draft>();
  const tickets=new Map<string,{step:Step;data:RequestData;expires:number}>();
  function get(id:string){
    const row=campaigns.get(id);
    if(!row || row.owner!==merchant)throw new ServiceError('Unknown simulated campaign',404);
    if(row.endTime*1000<=Date.now())throw new ServiceError('This campaign has ended.');
    return row;
  }
  return {
    simulated:true,verifier:StrKey.encodeEd25519PublicKey(Buffer.alloc(32,43)),
    async prepare(step,data){
      if(data.merchantAddress!==merchant)throw new ServiceError('Use the demo wallet.',403);
      if('campaignId' in data)get(data.campaignId);
      if('milestone' in data)ruleFor(data.milestone);
      for(const [key,item] of tickets)if(item.expires<=Date.now())tickets.delete(key);
      if(tickets.size>=500)throw new ServiceError('Try again shortly.',503);
      const ticket='demo-'+randomUUID();
      tickets.set(ticket,{step,data,expires:Date.now()+180000});
      return ticket;
    },
    async submit({step,signedXdr}){
      if(!signedXdr.startsWith('accepted-'))invalid();
      const ticket=signedXdr.slice('accepted-'.length);
      const issued=tickets.get(ticket);
      if(!issued || issued.step!==step || issued.expires<=Date.now())invalid();
      tickets.delete(ticket);
      const {data}=issued;
      const campaignId='campaignId' in data?data.campaignId:String(campaigns.size+3);
      if(step==='create'){
        if(campaigns.size>=200)throw new ServiceError('Demo campaigns full. Try after the daily reset.',429);
        const {name,endTime,perCustomerCap}=inputs.create.parse(data);
        campaigns.set(campaignId,{owner:merchant,name,endTime,cap:perCustomerCap,funded:0,tiers:new Set(),registered:false});
      }else{
        const campaign=get(campaignId);
        if(step==='fund')campaign.funded+=inputs.fund.parse(data).amount;
        if(step==='add-rules'){
          const {milestone}=inputs[step].parse(data);
          if(campaign.tiers.has(milestone))throw new ServiceError('Rule already exists.');
          campaign.tiers.add(milestone);
        }
        if(step==='add-verifier'){
          if(!campaign.funded || campaign.tiers.size!==rules.length)
            throw new ServiceError('Fund the campaign and apply all reward tiers first.');
          if(campaign.registered)throw new ServiceError('Verifier already registered.');
          campaign.registered=true;
        }
      }
      const row=get(campaignId);
      return {status:'success',txHash:null,campaignId,preview:{name:row.name,cap:row.cap,
        funded:row.funded,tiers:[...row.tiers],registered:row.registered}};
    }
  };
}
