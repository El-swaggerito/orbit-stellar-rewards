import { expect, it } from 'vitest';
import { config } from '../src/config.js';
import { connect } from '../src/rewards/index.js';

it.runIf(process.env.LIVE_TESTNET === '1')('reads actual testnet customer rewards without a payout', async () => {
  const service = await connect(config());
  const result = await service.getCustomerRewards('GBTXP6XICSRCHLCBSF252SWIA4YFNKW2MAVUYGJKDMVSWUGPRYKUMHP4');
  expect(Number(result.claimable)).toBeGreaterThanOrEqual(0);
  expect(Number(result.lifetimeEarned)).toBeGreaterThanOrEqual(Number(result.claimable));
}, 120000);
