import {anthropic} from './assistant/model.js';
import {ShopStore} from './orders.js';
import { liveClaims } from './claims.js';
import { buildApp } from './app.js';
import { config } from './config.js';
import { connect } from './rewards/index.js';

async function start() {
  const c = config();
  const service = await connect(c);
  const app = await buildApp(service, c.API_KEY, c.WEB_ORIGIN, liveClaims(c), new ShopStore('data/orders/'+c.CAMPAIGN_CONTRACT_ID+'/'+c.CAMPAIGN_ID),
    anthropic(process.env.ANTHROPIC_API_KEY,process.env.ASSISTANT_MODEL));
  console.log('Listening at', await app.listen({host:'127.0.0.1', port:c.PORT}));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => void app.close());
}
start().catch((e: Error) => {
  console.error(/^(Invalid settings:|Invalid ASSISTANT_SECRET|Signer address mismatch|Stellar CLI keystore|Campaign reward token mismatch)/.test(e.message)
    ? e.message : 'Startup failed. Check RPC, campaign configuration and port.');
  process.exitCode = 1;
});
