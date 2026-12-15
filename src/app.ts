import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { createHash, timingSafeEqual } from 'node:crypto';
import { address, order } from './config.js';
import type { RewardsService } from './rewards/index.js';
import { ServiceError } from './rewards/store.js';

const digest = (s: string) => createHash('sha256').update(s).digest();
export async function buildApp(service: Pick<RewardsService,'confirmOrder'|'getCustomerRewards'>, apiKey: string) {
  const app = Fastify({bodyLimit: 4096});
  await app.register(rateLimit, {max: 60, timeWindow: '1 minute'});
  app.setErrorHandler((error: Error & {statusCode?: number}, _request, reply) => {
    if (error instanceof ServiceError) return reply.code(error.httpStatus).send({error:error.message});
    const status = error.statusCode ?? 502;
    if (status === 429) return reply.code(429).send({error:'Rate limit exceeded'});
    if (status >= 400 && status < 500) return reply.code(status).send({error:'Invalid request'});
    return reply.code(502).send({error:'Reward service unavailable'});
  });
  app.get('/health', async () => ({status:'ok'}));
  app.get<{Params:{address:string}}>('/customers/:address/rewards', async (req, reply) => {
    const parsed = address.safeParse(req.params.address);
    if (!parsed.success) return reply.code(400).send({error:'Invalid Stellar customer address'});
    return service.getCustomerRewards(parsed.data);
  });
  app.post('/orders/confirm', {
    onRequest: async (req, reply) => {
      const key = req.headers['x-api-key'];
      if (typeof key !== 'string' || !timingSafeEqual(digest(key), digest(apiKey)))
        return reply.code(401).send({error:'Unauthorized'});
    }
  }, async (req, reply) => {
    const parsed = order.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({error:'Invalid orderId, customerAddress or milestone'});
    const result = await service.confirmOrder(parsed.data);
    return reply.code(result.status === 'pending' ? 202 : result.status === 'failed' ? 409 : 200).send(result);
  });
  return app;
}
