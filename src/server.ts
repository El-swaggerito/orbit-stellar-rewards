import {liveCampaign} from './campaign.js';
import {scheduleReconciliation} from './rewards/reconcile.js';
import {selectModel} from './assistant/model.js';
import {ShopStore} from './orders.js';
import { liveClaims } from './claims.js';
import { buildApp } from './app.js';
import { config } from './config.js';
import { connect } from './rewards/index.js';

async function start() {
  const c = config();
  const service = await connect(c);
  const shop=new ShopStore('data/orders/'+c.CAMPAIGN_CONTRACT_ID+'/'+c.CAMPAIGN_ID);
  const app = await buildApp(service,c.API_KEY,c.WEB_ORIGIN,liveClaims(c),shop,selectModel(process.env),liveCampaign(c));
  shop.syncRewards(service);
  const stop=scheduleReconciliation(async()=>{
    await service.reconcile();
    shop.syncRewards(service);
  });
  app.addHook('onClose',async()=>stop());
  console.log('Listening at', await app.listen({host:'127.0.0.1', port:c.PORT}));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => void app.close());
}
start().catch((e: Error) => {
  console.error(/^(Campaign tier check failed|Invalid settings:|Invalid ASSISTANT_SECRET|Signer address mismatch|Stellar CLI keystore|Campaign reward token mismatch)/.test(e.message)
    ? e.message : 'Startup failed. Check RPC, campaign configuration and port.');
  process.exitCode = 1;
});
