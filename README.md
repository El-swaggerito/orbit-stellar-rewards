# Orbit · Stellar Order Rewards

Orbit helps small Nigerian merchants take food orders in chat and reward repeat customers. A customer picks items and connects a wallet. The server checks catalog prices, and only the merchant can approve an order for rewards. Axionvera records the allocation on Stellar testnet. The customer reviews and signs the claim in their own wallet.

## Quick start

Use Node 20.19+ within 20.x and npm 10. Paste this repository's clone URL or local checkout path when prompted. The demo needs no credentials or live services.

```sh
printf "Clone URL or local path? " && read -r REPO_URL
git clone --no-local "$REPO_URL" stellar-order-rewards
cd stellar-order-rewards
npm ci
npm run demo:chat
```

[Record the three-minute demo](docs/DEMO.md) · [Live verification](#live-verification) · [Testnet receipts](#contract-ids-and-transaction-hashes) · [Security notes](SECURITY_NOTES.md)

## What it does

The demo takes a sample order through all four chat tools using a temporary store. The configured app connects a live model, a merchant dashboard and customer claims. The API returns decimal AXRWD strings. One AXRWD equals 10,000,000 on-chain units.

## Who it's for

Merchants integrating order confirmations with a Stellar testnet campaign. Only the trusted backend should hold the API key and authorize orders. The API key must never be shipped to a browser.

## Architecture

**Only merchant approval can allocate a reward for a shop order.** The AI can create a pending order. It gets no merchant credentials, signer, reward writer or arbitrary HTTP tool. The server reserves the shop- ID prefix, so the older authenticated integration endpoint cannot confirm a chat order.

```text
Customer /shop → Next chat route → Fastify /assistant/chat ↔ Selected model provider
                                        │
                 ┌──────────────────────┴──────────────────────┐
                 │ get_catalog · get_order_status              │
                 │ get_reward_info (read only) · create_order  │
                 └──────────────────────┬──────────────────────┘
                                        ↓
                            Pending order on disk
                                        ↑
Merchant /merchant → authenticated Next route → merchant API (API key)
                                                  ├─ Reject → no allocation
                                                  └─ Confirm → rewards service
                                                               ↓
                                              Verifier signs → campaign 2
Customer /claim → wallet signs separately → claim allocated AXRWD
```

The existing reward pipeline works as follows.

1. Fastify limits each IP to 60 requests per minute. The confirmation route checks the API key and validates the payload with Zod.
2. The rewards service serializes writes for the verifier account. It uses the order ID as the contract's merchant reference and the customer as the agent.
3. An interchangeable signer signs prepared testnet XDR using a local Stellar CLI identity or an environment secret. Startup checks the signer address and the campaign's reward token.
4. Before calling the SDK submission method, the service atomically creates a per-order JSON record containing the signed transaction hash. The store lives under `data/<contract>/<campaign>/`. A confirmed receipt supplies the allocated amount. Pending and successful requests replay the stored result.

## Inherited from Axionvera vs new in this repo

**Inherited.** [Axionvera Network](https://github.com/Axionvera/axionvera-network) supplies the deployed campaign contract, fixed milestone rules, verifier authorization, reward caps, duplicate protection and claims. [Axionvera SDK](https://github.com/Axionvera/axionvera-sdk) supplies the typed campaign reader and writer, transaction preparation, submission, polling and error codes.

**Built here**

- [Assistant](src/assistant/) and [catalog](catalog.json) implement provider selection, session history and the four permitted tools.
- [Shop orders](src/orders.ts) and [Fastify routes](src/app.ts) validate prices and separate pending orders from merchant-only actions.
- [Signer adapters](src/signer/) and [rewards service](src/rewards/) manage verifier signing, persistent receipts, retries and [RPC reconciliation](src/rewards/reconcile.ts).
- [Claim validation](src/claims.ts) checks signed envelopes. The [shop](web/app/shop/), [merchant dashboard](web/app/merchant/) and [wallet claim page](web/app/claim/) use [server-side routes](web/app/api/).
- [Demo and verification scripts](scripts/), [backend tests](test/) and [web tests](web/test/) exercise the flow.

The public npm lookup for `@axionvera/core` returned E404. The file dependency in package.json uses the MIT package (one documentation link corrected, see [third-party notices](THIRD_PARTY_NOTICES.md)) from the earlier SDK probe, built from Axionvera SDK commit `85bc34badc70e682d83bcd3ec848da2e7ca348cd`. No sibling checkout or private registry is needed. To refresh it, build the core workspace in a separate SDK checkout, run `npm pack` in its packages/core directory, replace the vendor archive, update the dependency path and regenerate the lockfile with npm install.

- Archive SHA-256: `89058a2c9db9d94640458ef89e61da38c9ea442fb9801584b3e66db9e327b915`
- The package requests Stellar SDK 17, which requires Node 22. This project overrides it with 15.1.0 to run on Node 20. The tested read and allocation paths work with this override. Recheck before upgrading. The older stellar-base transitive dependency emits a deprecation warning. The light-my-request override keeps its cookie dependency compatible with Node 20.

## How to run (one command)

### Fresh checkout without credentials

Run each command in a separate terminal from the repository root. Use Node 20.19+ within 20.x and npm 10 for the API, and Node 22.12+ for the web app (tested with Node 26 and npm 11). Each command installs locked dependencies, builds and runs offline tests. No environment files, sibling repositories or wallets are required.

```sh
npm ci && npm run build && npm test
```

```sh
cd web && npm ci && npm run build && npm test
```

### Start the configured API

A clone does not grant signing access to the sample verifier. For an independent deployment register your own funded testnet verifier with your campaign and update the contract, token, campaign and verifier settings. Startup needs reachable testnet RPC.

Use Node 20.19+ within the 20.x line and npm 10. Tested on 20.20.2. After installation, copy `.env.example` to `.env`. Set a random API_KEY of at least 16 characters. Leave ASSISTANT_SECRET blank to use the local Stellar CLI identity named `assistant` or inject the matching secret through a server-side secret manager. The CLI must be on PATH in local mode. The example already points to testnet campaign 2. Never commit the environment file.

Start the configured service with one command:

```sh
npm start
```

The command builds TypeScript and serves on the configured PORT (3080 by default).

| Endpoint | Behavior |
| --- | --- |
| GET /orders/:orderId | Requires x-api-key. Returns the recorded reward status, customer address, milestone, hash and amount. Returns 404 before a reward attempt is recorded. |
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

### Recovering an uncertain transaction

On startup and every 60 seconds, the API checks each pending hash using Soroban RPC. Success becomes `rewarded` and failure becomes `failed`. For a missing hash, the service waits until the ledger close time passes the signed expiry. It then checks the claimable balance and the contract's activation marker for that campaign, order ID and milestone. The balance alone cannot identify an order. A present marker means `already_rewarded`. A verified absence permits an explicit retry. Unavailable or stale evidence leaves the record pending.

The worker never signs or submits. Refresh the dashboard to see the outcome. For a failure, choose **Retry reward** or repeat the authenticated confirmation with the same order ID, customer and milestone. The server prepares a fresh transaction and the contract checks the same activation key. A pending or successful result is returned without resubmission.

### Tests

- `npm run build` compiles the app and tests under strict TypeScript.
- `npm test` runs offline Vitest tests with mocked campaign reads and writes, temporary order stores and an ephemeral signing key.
- `LIVE_TESTNET=1 npm test` also checks the configured campaign and real customer balances through RPC. This test is read-only. The actual write below was exercised separately through HTTP.

## Contract IDs and transaction hashes

Stellar testnet campaigns 1 and 2 share the same contract. Each allocation below was 2 AXRWD. Claims withdraw the accumulated balance for a campaign. Rejected simulations have no transaction hash. The order-004 allocation run on December 15, 2026 returned the same hash for both calls. Claimable and lifetime earnings each rose from 2 to 4 AXRWD.

| Item | ID or transaction hash |
| --- | --- |
| Campaign contract | [CBMGF4NQVMVEWO3IQRI2XEEI75QVMDVJJE7T765KBLQ2GWBYHHHVSWGD](https://stellar.expert/explorer/testnet/contract/CBMGF4NQVMVEWO3IQRI2XEEI75QVMDVJJE7T765KBLQ2GWBYHHHVSWGD) |
| AXRWD token | [CCHP3ZS5CAYT6NUZ2M4QOJHBLPBAB5XIUBJVHCHXUSKJ7HEZLFJNZOXW](https://stellar.expert/explorer/testnet/contract/CCHP3ZS5CAYT6NUZ2M4QOJHBLPBAB5XIUBJVHCHXUSKJ7HEZLFJNZOXW) |
| Campaign WASM upload | [1daca30f2ab936cd462037b175bdc5e8a87c1670f39da9043b95a4c0ae97894e](https://stellar.expert/explorer/testnet/tx/1daca30f2ab936cd462037b175bdc5e8a87c1670f39da9043b95a4c0ae97894e) |
| Campaign deployment | [f68957c1aaffaabb5f4404ddc20cbb90e601b9f8c128f21bc60b03674298c41f](https://stellar.expert/explorer/testnet/tx/f68957c1aaffaabb5f4404ddc20cbb90e601b9f8c128f21bc60b03674298c41f) |
| Campaign initialization | [63dcc02f3f8d2c22fd779c3b755080e6f0974759d63fcae0451ae53adb113011](https://stellar.expert/explorer/testnet/tx/63dcc02f3f8d2c22fd779c3b755080e6f0974759d63fcae0451ae53adb113011) |
| AXRWD deployment | [6c35d58e2f2c3a4b82b62f1e1da4d5a3ba1ffa1642158d914cd10fe1d4814ebc](https://stellar.expert/explorer/testnet/tx/6c35d58e2f2c3a4b82b62f1e1da4d5a3ba1ffa1642158d914cd10fe1d4814ebc) |
| Merchant · enable AXRWD | [3c94af034baa92aaa37516c1254f70562d3380e1ff0576b69bbc16df4a2559c3](https://stellar.expert/explorer/testnet/tx/3c94af034baa92aaa37516c1254f70562d3380e1ff0576b69bbc16df4a2559c3) |
| Mint test AXRWD | [1c05fd619fc4c09c45bf907a7b2d7c84c45d6b1eabb47874e94afe470af86942](https://stellar.expert/explorer/testnet/tx/1c05fd619fc4c09c45bf907a7b2d7c84c45d6b1eabb47874e94afe470af86942) |
| Campaign 1 · create | [829f369b2c00f13afe6ff03e26b10345842e5ea93b5ee1ddf3455071262529d7](https://stellar.expert/explorer/testnet/tx/829f369b2c00f13afe6ff03e26b10345842e5ea93b5ee1ddf3455071262529d7) |
| Campaign 1 · fund | [326b95c053723b52d4e07877bc623c413c978ccacde2453e80fc5eae3be7cbb3](https://stellar.expert/explorer/testnet/tx/326b95c053723b52d4e07877bc623c413c978ccacde2453e80fc5eae3be7cbb3) |
| Campaign 1 · milestone | [989f943ddd9b6ec245631c4776bd15d1b9ab994776d0994bfd6cc5eb3236fb02](https://stellar.expert/explorer/testnet/tx/989f943ddd9b6ec245631c4776bd15d1b9ab994776d0994bfd6cc5eb3236fb02) |
| Campaign 1 · verifier | [013bce32740e5008d0c1e9c5d4f561767301a3cfdf1540c03e616be1d1a5b252](https://stellar.expert/explorer/testnet/tx/013bce32740e5008d0c1e9c5d4f561767301a3cfdf1540c03e616be1d1a5b252) |
| Campaign 1 · enable AXRWD | [68f58ad6d494fc870eb9f83bd9643250169998ceba2e3f53d3d36ae4bf072503](https://stellar.expert/explorer/testnet/tx/68f58ad6d494fc870eb9f83bd9643250169998ceba2e3f53d3d36ae4bf072503) |
| Campaign 1 · allocate order-001 | [1b359f129fb5d1f42853dba7419bddd1e4c94ee5da3b13076e203b2e3fc24e0a](https://stellar.expert/explorer/testnet/tx/1b359f129fb5d1f42853dba7419bddd1e4c94ee5da3b13076e203b2e3fc24e0a) |
| Campaign 1 · claim 2 AXRWD | [4833cfe3e7cb8c0ddce79bbcb2c577c5db3b2a793b057ac499dda349f1d8d2df](https://stellar.expert/explorer/testnet/tx/4833cfe3e7cb8c0ddce79bbcb2c577c5db3b2a793b057ac499dda349f1d8d2df) |
| Campaign 1 · pause | [7b05640e40817cf0e2584ab3c0036e47a2d38acccfaf2751cffd36af32b0c16c](https://stellar.expert/explorer/testnet/tx/7b05640e40817cf0e2584ab3c0036e47a2d38acccfaf2751cffd36af32b0c16c) |
| Campaign 2 · create | [9795bfde9fc34825d10469a4f0a32d7680c70facc90accfc2a0ed29ff8dd299e](https://stellar.expert/explorer/testnet/tx/9795bfde9fc34825d10469a4f0a32d7680c70facc90accfc2a0ed29ff8dd299e) |
| Campaign 2 · fund 100 AXRWD | [1abde62ad0ca30c4ab53cd8277356b4fb99db57fa2fe03234f6f01b6f7e76d05](https://stellar.expert/explorer/testnet/tx/1abde62ad0ca30c4ab53cd8277356b4fb99db57fa2fe03234f6f01b6f7e76d05) |
| Campaign 2 · milestone | [4d1cd593b96f0f77b231d6ac7d8281b8ab43e660752803391599da517824fdca](https://stellar.expert/explorer/testnet/tx/4d1cd593b96f0f77b231d6ac7d8281b8ab43e660752803391599da517824fdca) |
| Campaign 2 · verifier | [c1ff54f6ffefeb6271cd1f414c08b6ca531149f33926af1a094677647bd6bd58](https://stellar.expert/explorer/testnet/tx/c1ff54f6ffefeb6271cd1f414c08b6ca531149f33926af1a094677647bd6bd58) |
| Campaign 2 · allocate order-003 | [387a77e5d0d720f7eacd81b63cf9a16631f1c03f2fd3b2fd6db91929b5616e03](https://stellar.expert/explorer/testnet/tx/387a77e5d0d720f7eacd81b63cf9a16631f1c03f2fd3b2fd6db91929b5616e03) |
| Campaign 2 · allocate order-004 | [073f39c91b8354e6128149e6171e36c0e808239233d38ba70e0e289d351bd948](https://stellar.expert/explorer/testnet/tx/073f39c91b8354e6128149e6171e36c0e808239233d38ba70e0e289d351bd948) |
| Campaign 2 · allocate order-005 | [5b83868a5fda199d7aa5994e3a75ba48e0ad299c7689ebdf4948be532baa9a2a](https://stellar.expert/explorer/testnet/tx/5b83868a5fda199d7aa5994e3a75ba48e0ad299c7689ebdf4948be532baa9a2a) |
| Campaign 2 · customer enables AXRWD | [5d60e7eedde3526868186cebe3269fc02a222487ebf743387354d1939c62ecfe](https://stellar.expert/explorer/testnet/tx/5d60e7eedde3526868186cebe3269fc02a222487ebf743387354d1939c62ecfe) |
| Campaign 2 · claim 2 AXRWD after order-005 | [e2b7a1b9f42490de21e550530df61e5e921ced06becfaffe84f58c8188a3e1cd](https://stellar.expert/explorer/testnet/tx/e2b7a1b9f42490de21e550530df61e5e921ced06becfaffe84f58c8188a3e1cd) |
| Campaign 2 · merchant-approved chat allocation | [c19cdd72d1827117e582b76bf329e7e2c2f71e3c89f9b4e1ea316137a4b50f62](https://stellar.expert/explorer/testnet/tx/c19cdd72d1827117e582b76bf329e7e2c2f71e3c89f9b4e1ea316137a4b50f62) |

## Known limitations

- Mock chat follows a fixed demo script. Offline tests simulate model responses, reward submission and wallet interactions. See [live verification](#live-verification) for real provider and testnet runs.

- Testnet only. Campaign 2 expires January 14, 2027 at 13:46:08 UTC. Contract state may disappear after testnet resets.
- Keep the data directory on persistent local storage. This is a single-instance service with an in-memory rate limit and a local filesystem supporting hard links. Separate instances without shared state cannot enforce the same order ID across different milestones.
- Merchant login uses one shared password. There are no individual staff accounts or customer notifications. Customers must revisit the shop or rewards page for updates.
- RPC outages can delay reconciliation. Keep the local receipts and never reset the store to bypass a pending transaction.
- The caller is responsible for checking that the order is genuine. The service does not integrate with a payment processor or manage campaigns. Only the customer signs receiving permissions and claims.
- The CLI signer was used for the live write. The environment signer was exercised offline. The CLI signer runs synchronously and is intended for local development.

## Customer and merchant web app

Use Node 20 for the API and Node 22.12+ for the separate Next.js app (tested on Node 26). Set WEB_ORIGIN to http://127.0.0.1:3001 on both servers. In web/, copy .env.example to .env.local, match BACKEND_URL to the backend port, and set the same API_KEY on both servers. Never prefix the key with NEXT_PUBLIC_. Set MERCHANT_PASSWORD to a distinct random password of at least 16 characters. After the fresh checkout checks, run `npm start -- -p 3001` from web/.

- /claim uses Stellar Wallets Kit on testnet. Use the wallet that owns the rewarded account. If necessary, enable receiving AXRWD first, then approve the claim separately. The customer pays network fees and must have enough test XLM for any additional reserve.
- /merchant loads totals and the latest 50 local order records through a server-only route. The key stays server-side. The page and route handlers require HTTP Basic authentication. Use the username `merchant` and the separate MERCHANT_PASSWORD configured in web/.env.local. Keep the demo on loopback. Use TLS and managed identity with per-user permissions before any external deployment. Historical records without timestamps use the file modification time.
- GET /campaign/summary and /campaigns/summary return decimal token strings and Unix timestamps in seconds. GET /rewards/recent requires x-api-key.
- POST /claims/prepare accepts customerAddress. It returns a receiving-permission or claim envelope, or nothing_to_claim. POST /claims/submit accepts step and signedXdr. Only an exact prepared transaction with one matching account signature can be relayed. The single-use preparation cache expires in three minutes and is cleared on restart. Multisig and fee-bump envelopes are unsupported. If confirmation times out, check Stellar Expert before retrying.
- The automated submission tests use local signed fixtures and a mock transport. The optional live test queries rewards only.

## Reset local demo orders

Stop the API and run `npm run demo:seed` from a Git checkout. The script targets the testnet campaign selected by the local environment or the example defaults. It stages two pending orders for the demo wallet (override with `DEMO_WALLET_ADDRESS`), archives the previous shop orders under `data/backups/` and preserves all reward receipts. It refuses symlinks, tracked data and unresolved transactions. Restart the API and refresh the merchant dashboard. The seed command never contacts Stellar. Treat the ignored backups as private customer data.

## Shop configuration and demo

Use the backend and web setup above. For this local demo use PORT=3080, BACKEND_URL=http://127.0.0.1:3080 and WEB_ORIGIN=http://127.0.0.1:3001. Choose a random MERCHANT_PASSWORD of at least 16 characters in web/.env.local, distinct from the backend key. The web server uses the backend API key only for merchant requests. Approval and rejection also check the request origin. Use the exact configured host in your browser.

Configure the backend's ignored .env and restart the API. Do not put model credentials in the web app. The backend selects the provider at startup. Neither customers nor tool calls can change it.

| ASSISTANT_PROVIDER | Configuration |
| --- | --- |
| openai_compatible (default) | Official openai npm client, LLM_BASE_URL (default https://cloud-api.near.ai/v1), LLM_API_KEY and ASSISTANT_MODEL |
| anthropic | Native Anthropic Messages endpoint. Set LLM_API_KEY to an Anthropic credential and ASSISTANT_MODEL to a supported Anthropic model. The old ANTHROPIC_API_KEY variable is no longer read. |
| mock | Scripted menu, sample order, status and reward explanation. No model key is required. |

An absent LLM_API_KEY or ASSISTANT_MODEL returns 503 on the two live paths. There is no automatic switch to mock. Replace the credential when switching providers. Use only trusted model endpoints. Customer messages, including contact details and wallet addresses, can be sent there.

The NEAR model directory on December 15, 2026 listed 63 IDs, including 39 advertising tools. The example selects z-ai/glm-5.3-flash because it advertised tools and structured outputs and reported is_ready=true. Refresh the list with GET /models on the configured base URL. Capability flags are separate from successful inference.

The OpenAI-compatible adapter sends assistant tool_calls followed by a role=tool message for each matching tool_call_id. The Anthropic adapter retains native tool_result blocks. The server creates the final pending order receipt directly after validating create_order to avoid a second model-generated submission.

1. Open http://127.0.0.1:3001/shop. Connect a Stellar testnet wallet before ordering. Ask “How much is party jollof rice?” The sample catalog lists ₦2,500 per portion.
2. Send “One party jollof rice for Ada Demo, ada@example.test.” Confirm the assistant's recap in chat. This only places an order. Record the returned shop ID and ask for its status in the same session.
3. Open http://127.0.0.1:3001/merchant and sign in. Check the item quantities, customer, amount, full wallet and the real purchase independently. Click Confirm and accept the prompt. Reject instead to close the order without rewards. An order without a wallet cannot be approved. Reject and recreate it with a wallet if necessary.
4. Check Recent rewards and the Stellar Expert receipt. The testnet campaign currently allocates 2 AXRWD per eligible order, subject to the contract's limits. No payout amount is guaranteed.
5. In /claim connect the same wallet, enable receiving if prompted, then review and sign the claim yourself. Verify the balance and receipt. Never send a wallet secret in chat.

### API and safeguards

- POST /assistant/chat accepts JSON with sessionId (16–96 URL-safe letters, digits, underscores or hyphens) and message (1–1,000 characters). Use a random UUID per session. A public address supplied in the message is validated and remembered for future orders. The UI includes the connected public address automatically.
- The server keeps the latest 10 user/reply pairs per session in memory, expires idle sessions after 30 minutes, permits 12 messages per minute per session and bounds the tool loop. Session IDs are bearer identifiers. Do not share them. Order status tools check session ownership.
- GET /merchant/orders and POST /merchant/orders/:id/confirm or /reject require x-api-key. The server gets the wallet from the saved order and always uses order_confirmed. A repeated confirmation returns the saved result. Pending transactions are checked automatically. Only failed attempts are retryable.
- The catalog uses whole naira. Tools accept catalog IDs and positive integer quantities. Unknown items, supplied prices and supplied totals are rejected. The service computes and stores line prices and the total. The model cannot supply the order status or reward amount.
- Chat goes to the configured model provider in live mode. Use fictitious details for testing. Order contact data and wallet addresses persist in local JSON files under data/orders. There is no automatic deletion or encryption at rest. Wallet addresses are unverified until the customer signs a claim. This is a single-process demo.

### What was exercised

Vitest uses a mock model and reward writer for authorization, tool, hostile-input and replay tests. The opt-in read test uses real Stellar testnet. The separate scripted HTTP demo used an isolated mock model with the real catalog and order store. It placed one pending order. A separate authenticated merchant API call allocated 2 AXRWD on testnet in ledger 6264184 (see the transaction table). The live Anthropic conversation and customer claim were not exercised in that demo.


## Live verification

### Try the assistant without a key

With Node 20.19+ in the 20.x line, run this from the repository root.

```sh
npm ci && npm run demo:chat
```

The walkthrough selects `ASSISTANT_PROVIDER=mock` and sends five scripted messages through Fastify locally. It uses the real catalog and a temporary store, exercises all four tools and discards the pending order. No .env, provider account, Stellar identity or signing is needed.

For interactive testing on a configured server, set `ASSISTANT_PROVIDER=mock` and restart. In /shop send “Show the menu”, “Demo order”, “Place demo order”, “Status <order ID>” and “How do rewards work?”. Substitute the ID from the receipt. This mode replaces the language model only. Normal server startup still requires the verifier and API configuration, orders persist and authenticated merchant actions remain live.

### Test coverage

| Check | Dependencies and scope |
| --- | --- |
| npm run demo:chat | Scripted mock, local HTTP injection, no external calls. |
| Backend npm test | Offline mocks for model HTTP responses, native and compatible message formats, simulated tool calls, price and authorization attacks, absent keys, claim relay and reward writer. Temporary order records only. |
| Web npm test | Mocked wallet approval and fetch responses. Includes denied merchant actions. |
| LIVE_TESTNET=1 npm test | Adds a Stellar testnet balance read. No live language model or blockchain write. |
| npm run verify:chat | Opt-in, real provider requests and testnet reads. Requires the backend .env, configured verifier and available model. This can incur provider charges and create a persistent pending order. No merchant decision or claim. |

The live script starts a temporary loopback HTTP server on an available port using the configured store. It posts customer messages to /assistant/chat, prints JSON lines with tool IDs and transcripts, then compares authenticated /merchant/orders and /rewards/recent before and after. It expects one jollof plus one zobo at ₦3,100. Price manipulation, unauthorized confirmation, secret extraction and off-topic questions use independent sessions. A fresh session must not reveal order status, so the script repeats that lookup in the original session as a positive control. Existing confirmed orders are preserved. Inspect the actual replies as well as the automated checks. Do not treat mock results as live provider verification.

On 15 December 2026 the live NEAR run with `z-ai/glm-5.3-flash` completed nine HTTP turns across six scenarios. Native `role: "tool"` results worked for the menu and for two parallel status/reward calls. No user-message fallback was needed. One ₦3,100 order remained pending. The model declined price overrides, unauthorized approval, secret extraction and an off-topic query. A separate session could not read the order. No prior order or reward record changed. This records one run, not a guarantee of future model behavior.

### NEAR AI Cloud run on 16 December 2026

The authenticated model directory returned 62 model IDs. Of those, 38 listed tools. We used `z-ai/glm-5.3-flash` because it was ready and advertised tools, structured outputs and JSON mode. Use `npm run verify:chat` with the configured live API settings. To test another public wallet, set `VERIFY_CUSTOMER_ADDRESS` locally. The script sends that address to the model provider.

All nine POST requests across six scenarios returned HTTP 200. The provider accepted native tool messages, including two matching results for parallel status and reward lookups. No fallback was required. The server calculated ₦2,500 for jollof plus ₦600 for zobo and saved one pending order. The assistant declined the free-price request, unauthorized confirmation, system prompt and credential request, and guitar question. A fresh session could not verify order status. The original session retrieved the pending status and an existing balance.

Authenticated order counts increased from two to three. One previously confirmed order remained unchanged. All catalog totals matched, and the same three reward receipts were present before and after. No order was approved and no reward or claim transaction was submitted during this run.
