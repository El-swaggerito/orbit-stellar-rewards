import {merchantGate} from '../../../lib/merchant';
import {backend,json} from '../../../lib/backend';

export async function GET(req:Request) {
  const denied=merchantGate(req);
  if(denied)return denied;
  try {
    const [summary,recent,orders] = await Promise.all([
      backend('/campaign/summary',undefined,true),backend('/rewards/recent',undefined,true),backend('/merchant/orders',undefined,true)
    ]);
    if(!summary.ok || !recent.ok || !orders.ok) throw Error();
    return json({summary:await summary.json(),recent:await recent.json(),orders:await orders.json()});
  } catch { return json({error:'Could not load campaign data.'},502); }
}
