import {backend,json} from '../../../lib/backend';

export async function GET() {
  try {
    const [summary,recent] = await Promise.all([
      backend('/campaign/summary',undefined,true),backend('/rewards/recent',undefined,true)
    ]);
    if(!summary.ok || !recent.ok) throw Error();
    return json({summary:await summary.json(),recent:await recent.json()});
  } catch { return json({error:'Could not load campaign data.'},502); }
}
