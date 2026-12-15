# Stellar Order Rewards

## What it does

A Fastify backend allocates a fixed campaign reward to a Stellar customer when a trusted order system confirms a milestone. Customers can claim their balance in the companion wallet app. Amounts in API responses are decimal AXRWD strings, with seven decimals on-chain.

## Who it's for

Merchants integrating order confirmations with a Stellar testnet campaign. Only the trusted backend should hold the API key and authorize orders. The API key must never be shipped to a browser.

## Architecture

1. Fastify limits each IP to 60 requests per minute. The confirmation route checks the API key and validates the payload with Zod.
2. The rewards service serializes writes for the verifier account. It uses the order ID as the contract's merchant reference and the customer as the agent.
3. An interchangeable signer signs prepared testnet XDR using a local Stellar CLI identity or an environment secret. Startup checks the signer address and the campaign's reward token.
4. Before calling the SDK submission method, the service atomically creates a per-order JSON record containing the signed transaction hash. The store lives under `data/<contract>/<campaign>/`. A confirmed receipt supplies the allocated amount. Subsequent calls return the stored result.

## What's inherited from Axionvera vs new in this repo

Axionvera provides the deployed campaign contract, campaign rules, verifier authorization, on-chain duplicate protection, typed readers and writers, transaction preparation, submission, polling and contract error codes. This repo adds HTTP endpoints, authentication, validation, signing adapters, response mapping and local replay protection.

The public npm lookup for `@axionvera/core` returned E404. The file dependency in package.json uses the unmodified MIT package from the earlier SDK probe, built from Axionvera SDK commit `85bc34badc70e682d83bcd3ec848da2e7ca348cd`. No sibling checkout or private registry is needed. To refresh it, build the core workspace in a separate SDK checkout, run `npm pack` in its packages/core directory, replace the vendor archive, update the dependency path and regenerate the lockfile with npm install.

- Archive SHA-256: `7246f742a9ec97dc532186040866df49de460d796006d53726e99b1a3047b121`
- The package requests Stellar SDK 17, which requires Node 22. This project overrides it with 15.1.0 to run on Node 20. The tested read and allocation paths work with this override. Recheck before upgrading. The older stellar-base transitive dependency emits a deprecation warning. The light-my-request override keeps its cookie dependency compatible with Node 20.

## How to run (one command)

Use Node 20.19+ within the 20.x line and npm 10. Tested on 20.20.2. On a fresh checkout, run `npm ci` once and copy `.env.example` to `.env`. Set a random API_KEY of at least 16 characters. Leave ASSISTANT_SECRET blank to use the local Stellar CLI identity named `assistant` or inject the matching secret through a server-side secret manager. The CLI must be on PATH in local mode. The example already points to testnet campaign 2. Never commit the environment file.

Start the configured service with one command:

```sh
npm start
```

The command builds TypeScript and serves on the configured PORT (3081 in this workspace, 3080 by default). This workspace already has an ignored .env with a randomly generated API key.

| Endpoint | Behavior |
| --- | --- |
| GET /health | Process liveness. Returns HTTP 200 while running. |
| GET /customers/:address/rewards | Public campaign claimable and lifetime earnings. |
| POST /orders/confirm | Requires x-api-key. See the request below. |

```json
{
  "orderId": "order-004",
  "customerAddress": "GBTXP6XICSRCHLCBSF252SWIA4YFNKW2MAVUYGJKDMVSWUGPRYKUMHP4",
  "milestone": "order_confirmed"
}
```

To replay the recorded example locally without displaying the API key, run this in a second terminal from the project directory:

```sh
node --env-file=.env --input-type=module <<'JS'
const response = await fetch('http://127.0.0.1:' + (process.env.PORT || 3080) + '/orders/confirm', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-api-key': process.env.API_KEY },
  body: JSON.stringify({orderId:'order-004', milestone:'order_confirmed',
    customerAddress:'GBTXP6XICSRCHLCBSF252SWIA4YFNKW2MAVUYGJKDMVSWUGPRYKUMHP4'})
});
console.log(response.status, await response.json());
JS
```

An identical local replay returns the original HTTP 200 result. A conflicting payload for a stored order returns 409. If simulation detects an existing on-chain activation (#17) without a local result, the response is HTTP 200 with status `already_rewarded` and null amount and hash. Campaign errors such as #8 return 409. Uncertain submissions stay pending (202) with the hash. Invalid requests, authentication failures and rate limiting return 400, 401 and 429 respectively.

### Tests

- `npm run build` compiles the app and tests under strict TypeScript.
- `npm test` runs offline Vitest tests with mocked campaign reads and writes, temporary order stores and an ephemeral signing key.
- `LIVE_TESTNET=1 npm test` also checks the configured campaign and real customer balances through RPC. This test is read-only. The actual write below was exercised separately through HTTP.

## Contract IDs and transaction hashes

Stellar testnet, campaign 2. The verified allocation run on December 15, 2026 returned the same hash for both calls. Claimable and lifetime earnings each rose from 2 to 4 AXRWD.

| Item | ID or transaction hash |
| --- | --- |
| Campaign contract | `CBMGF4NQVMVEWO3IQRI2XEEI75QVMDVJJE7T765KBLQ2GWBYHHHVSWGD` |
| AXRWD token | `CCHP3ZS5CAYT6NUZ2M4QOJHBLPBAB5XIUBJVHCHXUSKJ7HEZLFJNZOXW` |
| Create campaign | `9795bfde9fc34825d10469a4f0a32d7680c70facc90accfc2a0ed29ff8dd299e` |
| Fund 100 AXRWD | `1abde62ad0ca30c4ab53cd8277356b4fb99db57fa2fe03234f6f01b6f7e76d05` |
| Add milestone | `4d1cd593b96f0f77b231d6ac7d8281b8ab43e660752803391599da517824fdca` |
| Add verifier | `c1ff54f6ffefeb6271cd1f414c08b6ca531149f33926af1a094677647bd6bd58` |
| Earlier order-003 | `387a77e5d0d720f7eacd81b63cf9a16631f1c03f2fd3b2fd6db91929b5616e03` |
| HTTP order-004 | [073f39c91b8354e6128149e6171e36c0e808239233d38ba70e0e289d351bd948](https://stellar.expert/explorer/testnet/tx/073f39c91b8354e6128149e6171e36c0e808239233d38ba70e0e289d351bd948) |

## Known limitations

- Testnet only. Campaign 2 expires January 14, 2027 at 13:46:08 UTC. Contract state may disappear after testnet resets.
- Keep the data directory on persistent local storage. This is a single-instance service with an in-memory rate limit and a local filesystem supporting hard links. Separate instances without shared state cannot enforce the same order ID across different milestones.
- There is no automatic reconciliation of pending transactions. Check the stored hash on testnet before any manual recovery. Retrying an identical request will never resubmit a pending transaction.
- The caller is responsible for checking that the order is genuine. The service does not integrate with a payment processor or manage campaigns. Only the customer signs receiving permissions and claims.
- The CLI signer was used for the live write. The environment signer was exercised offline. The CLI signer runs synchronously and is intended for local development.

## Customer and merchant web app

Use Node 20 for the API and Node 22.12+ for the separate Next.js app (tested on Node 26). Set WEB_ORIGIN to http://127.0.0.1:3000 on the backend. In web/, copy .env.example to .env.local, match BACKEND_URL to the backend port, and set the same API_KEY on both servers. Never prefix the key with NEXT_PUBLIC_. Run `npm ci`, `npm test`, `npm run build`, then `npm start` from web/.

- /claim uses Stellar Wallets Kit on testnet. Use the wallet that owns the rewarded account. If necessary, enable receiving AXRWD first, then approve the claim separately. The customer pays network fees and must have enough test XLM for any additional reserve.
- /merchant loads totals and the latest 50 local order records through a server-only route. The key stays server-side. There is no merchant login. Keep this app on loopback until you protect the merchant page and its API with authentication. Historical records without timestamps use the file modification time.
- GET /campaign/summary and /campaigns/summary return decimal token strings and Unix timestamps in seconds. GET /rewards/recent requires x-api-key.
- POST /claims/prepare accepts customerAddress. It returns a receiving-permission or claim envelope, or nothing_to_claim. POST /claims/submit accepts step and signedXdr. Only an exact prepared transaction with one matching account signature can be relayed. The single-use preparation cache expires in three minutes and is cleared on restart. Multisig and fee-bump envelopes are unsupported. If confirmation times out, check Stellar Expert before retrying.
- The automated submission tests use local signed fixtures and a mock transport. The optional live test queries rewards only.
