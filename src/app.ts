import {inputs,submission,tierList,type CampaignSetup,type Step} from './campaign.js';
import {Chat,chatBody} from './assistant/chat.js';
import type {Model} from './assistant/model.js';
import type {ShopStore} from './orders.js';
import {prepareBody,submitBody,type Claims} from './claims.js';
import Fastify, {type FastifyRequest, type FastifyReply} from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { createHash, timingSafeEqual } from 'node:crypto';
import { address, order } from './config.js';
import type { RewardsService } from './rewards/index.js';
import {BudgetError} from './rewards/budget.js';
import { ServiceError } from './rewards/store.js';

const digest = (s: string) => createHash('sha256').update(s).digest();
export async function buildApp(service: Pick<RewardsService,'confirmOrder'|'getCustomerRewards'|'summary'|'recent'> & Partial<Pick<RewardsService,'orderStatus'>>, apiKey: string, origin = 'http://127.0.0.1:3000', claims?:Pick<Claims,'prepare'|'submit'>, shop?:ShopStore, model?:Model, setup?:CampaignSetup, hostedWallet?:string) {
  const app = Fastify({bodyLimit: 65536});
  await app.register(cors, {origin:[origin], methods:['GET','POST'], allowedHeaders:['Content-Type','x-api-key']});
  await app.register(rateLimit, {max: hostedWallet?600:60, timeWindow: '1 minute'});
  app.setErrorHandler((error: Error & {statusCode?: number}, _request, reply) => {
    if (error instanceof BudgetError) return reply.code(409).send({error:error.message,budgetLimit:error.scope});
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
  async function authorize(req: FastifyRequest, reply: FastifyReply) {
    const key = req.headers['x-api-key'];
    if (typeof key !== 'string' || !timingSafeEqual(digest(key), digest(apiKey)))
      return reply.code(401).send({error:'Unauthorized'});
  }
  for (const url of ['/campaign/summary','/campaigns/summary'])
    app.get(url, () => service.summary());
  app.get('/rewards/recent', {onRequest:authorize}, async () => service.recent());
  app.get<{Params:{orderId:string}}>('/orders/:orderId',{onRequest:authorize},async(req,reply)=>{
    const id=order.shape.orderId.safeParse(req.params.orderId);
    if(!id.success)return reply.code(400).send({error:'Invalid order ID'});
    const result=service.orderStatus?.(id.data);
    if(!result)return reply.code(404).send({error:'Reward record not found'});
    return reply.header('Cache-Control','no-store').send(result);
  });
  if(setup){
    const root='/merchant/campaign/';
    app.get(root+'options',{onRequest:authorize},async()=>({
      simulated:setup.simulated,verifier:setup.verifier,rules:tierList
    }));
    for(const step of Object.keys(inputs) as Step[]){
      app.post(root+'prepare-'+step,{onRequest:authorize},async(req,reply)=>{
        const parsed=inputs[step].safeParse(req.body);
        if(!parsed.success)return reply.code(400).send({error:'Check the wallet, amounts, campaign details and end date.'});
        const unsignedXdr=await setup.prepare(step,parsed.data);
        return {step,unsignedXdr,simulated:setup.simulated};
      });
    }
    app.post(root+'submit',{onRequest:authorize},async(req,reply)=>{
      const parsed=submission.safeParse(req.body);
      if(!parsed.success)return reply.code(400).send({error:'Invalid signed transaction.'});
      return {...await setup.submit(parsed.data),simulated:setup.simulated};
    });
  }
  if(shop){
    const chat=new Chat(model,{create:(session,input,wallet)=>shop.create(session,input,hostedWallet??wallet),status:shop.status.bind(shop)},
      async wallet=>({claimable:(await service.getCustomerRewards(wallet)).claimable}));
    app.post('/assistant/chat',async(req,reply)=>{
      const body=chatBody.safeParse(req.body);
      if(!body.success)return reply.code(400).send({error:'Provide a session ID (16–96 characters) and a message of up to 1,000 characters.'});
      return chat.send(body.data);
    });
    app.get('/merchant/orders',{onRequest:authorize},async()=>shop.list());
    for(const action of ['confirm','reject'] as const){
      app.post<{Params:{id:string}}>('/merchant/orders/:id/'+action,{onRequest:authorize},async(req,reply)=>{
        const result=await shop.decide(req.params.id,action,service);
        return reply.code(result.reward?.status==='pending'?202:result.reward?.status==='failed'?409:200).send(result);
      });
    }
  }
  app.post('/orders/confirm', {onRequest:authorize}, async (req, reply) => {
    const parsed = order.safeParse(req.body);
    if (!parsed.success || parsed.data.orderId.startsWith("shop-")) return reply.code(400).send({error:'Invalid orderId, customerAddress or milestone'});
    const result = await service.confirmOrder(parsed.data);
    return reply.code(result.status === 'pending' ? 202 : result.status === 'failed' ? 409 : 200).send(result);
  });
  if (claims) {
    app.post('/claims/prepare', async (req,reply) => {
      const parsed = prepareBody.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({error:'Invalid customer address'});
      return claims.prepare(parsed.data.customerAddress);
    });
    app.post('/claims/submit', async (req,reply) => {
      const parsed = submitBody.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({error:'Invalid step or signed transaction'});
      return claims.submit(parsed.data);
    });
  }
  return app;
}
