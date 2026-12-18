const repo = 'https://github.com/El-swaggerito/orbit-stellar-rewards';
const campaign = 'CBMGF4NQVMVEWO3IQRI2XEEI75QVMDVJJE7T765KBLQ2GWBYHHHVSWGD';

export const links = {
  home: 'https://orbit-simulated-demo.onrender.com',
  shop: '/shop',
  repo,
  readme: repo + '#readme',
  transactions: repo + '#contract-ids-and-transaction-hashes',
  contract: 'https://stellar.expert/explorer/testnet/contract/' + campaign,
  network: 'https://github.com/Axionvera/axionvera-network',
  sdk: 'https://github.com/Axionvera/axionvera-sdk',
  license: repo + '/blob/main/LICENSE',
  notices: repo + '/blob/main/THIRD_PARTY_NOTICES.md',
} as const;
