import 'dotenv/config';
import {budgetSettings} from './rewards/budget.js';
import { StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';

export const address = z.string().refine(v => StrKey.isValidEd25519PublicKey(v));
const contract = z.string().refine(v => StrKey.isValidContract(v));
export const order = z.object({
  orderId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
  customerAddress: address,
  milestone: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/)
}).strict();
export type Order = z.infer<typeof order>;
export const settings = z.object({
  ...budgetSettings.shape,
  STELLAR_NETWORK: z.literal('testnet'),
  WEB_ORIGIN: z.url().refine(v => new URL(v).origin === v).default('http://127.0.0.1:3000'),
  RPC_URL: z.url().refine(v => new URL(v).protocol === 'https:'),
  CAMPAIGN_CONTRACT_ID: contract, REWARD_TOKEN_ID: contract,
  CAMPAIGN_ID: z.string().regex(/^[0-9]+$/).transform(BigInt).pipe(z.bigint().positive().max(2n**64n-1n)),
  ASSISTANT_ADDRESS: address, ASSISTANT_SECRET: z.string().optional(),
  API_KEY: z.string().min(16), PORT: z.coerce.number().int().min(1).max(65535).default(3080)
});
export type Config = z.infer<typeof settings>;
export function config() {
  const result = settings.safeParse(process.env);
  if (!result.success) throw new Error('Invalid settings: ' + result.error.issues.map(i => i.path.join('.')).join(', '));
  return result.data;
}
