# Orbit · Stellar Order Rewards

**[Hosted demo (Simulated mode)](https://orbit-simulated-demo.onrender.com/)** · [Merchant dashboard](https://orbit-simulated-demo.onrender.com/merchant) · [Customer rewards](https://orbit-simulated-demo.onrender.com/claim) · [Deployment guide](docs/DEPLOY.md)

Select **Try the demo** and place an order in the shop. On the merchant sign-in page, select **Fill demo credentials**, then **Sign in** to approve it. Open **Customer rewards** to claim the simulated reward. Demo data resets daily. After inactivity, the first visit may take a minute.

Orbit helps small Nigerian merchants take food orders in chat and reward repeat customers. A customer picks items and connects a wallet. The server checks catalog prices, and only the merchant can approve an order for rewards. Axionvera records the allocation on Stellar testnet. The customer reviews and signs the claim in their own wallet.

The merchant dashboard tracks daily reward spending and warns before the shop runs out. Orders that would exceed the shop or wallet limit stay pending for later approval.

## Screenshots
![Orbit homepage shows how a ₦3,100 chat order earns 2 AXRWD after merchant approval](docs/screenshots/landing.png)

| Shop | Merchant | Claim |
| --- | --- | --- |
| ![Amaka’s Kitchen chat shows a ₦3,100 jollof rice and zobo order awaiting merchant approval](docs/screenshots/shop.png) | ![Merchant dashboard with a pending ₦3,100 order and Confirm and Reject buttons](docs/screenshots/merchant.png) | ![Connected demo wallet with 6 AXRWD ready to claim](docs/screenshots/claim.png) |
| Customer orders in chat; the AI only creates a pending order | Merchant reviews and approves or rejects | Customer claims the reward |

| Daily budget | Blocked approval | Campaign setup |
| --- | --- | --- |
| ![Daily budget warning with 1 of 7 AXRWD left and one order awaiting approval](docs/screenshots/budget.png) | ![Merchant dashboard showing a pending order and a retry button after the budget blocked approval](docs/screenshots/budget-blocked.png) | ![Campaign setup at step 5 of 7 with creation, funding and two reward tiers marked Simulated](docs/screenshots/wizard.png) |
| Daily reward budget guard: approvals stop at the limit and stay pending | The merchant can retry the pending order later | Campaign setup wizard |

## Quick start

Use **Node 22.12 or newer** with npm for both projects. Node 22 LTS is the reference runtime. A first run needs internet access to install dependencies. No wallet extension, Stellar identity, API credentials or environment files are required.

```sh
git clone https://github.com/El-swaggerito/orbit-stellar-rewards.git
cd orbit-stellar-rewards
npm run demo
```

Wait for Next.js to report **Ready**. The launcher installs missing dependencies, builds both apps and prints the local merchant login. Open the [Orbit homepage](http://127.0.0.1:3100/) and select **Try the demo**. Every page shows **Simulated mode** in the footer.

1. [Shop](http://127.0.0.1:3100/shop) — Choose **Show the menu**, **Demo order**, then **Place demo order**. One jollof and one zobo cost ₦3,100. A sample wallet is connected automatically.
2. [Merchant](http://127.0.0.1:3100/merchant) — On the sign-in page, select **Fill demo credentials**, then **Sign in**. Check the sample order and choose **Confirm**. Accept the prompt to allocate 2 simulated AXRWD. Use **Sign out** when finished.
3. [My rewards](http://127.0.0.1:3100/claim) — Choose **Use demo wallet**, then **Claim 2 AXRWD**. The available amount drops to zero and lifetime earnings stay at 2. Refresh the merchant page to see the claimed total.

Press **Ctrl+C** to stop. The demo keeps its web build and order data in a temporary folder. It uses scripted replies, a simulated writer restricted to testnet configuration and a local claim receipt. No transactions leave your computer. The fixed demo login is public and must never be reused for a live deployment. For a terminal-only walkthrough, run `npm ci` followed by `npm run demo:chat`.

[Three-minute recording script](docs/DEMO.md) · [API](docs/API.md) · [Reconciliation](docs/RECONCILIATION.md) · [Security notes](SECURITY_NOTES.md)

## Who it's for

Small Nigerian food merchants often take orders in chat while preparing meals and arranging pickups. Orbit gives the owner a priced order to review and lets customers check their rewards without chasing a receipt. Customers can order without a wallet in the live shop and attach one before placing an order if they want rewards.

**Why Stellar?** Low fees make small rewards practical, and fast settlement lets customers see a confirmed allocation soon after the merchant approves it. Customers can collect tokens directly in their wallets without card rails, while merchants keep their existing way of taking payment.

## Reward tiers

Only merchant confirmation selects a milestone. Orbit uses catalog prices and confirmed shop orders for the same wallet in this campaign’s local store. The assistant can explain eligibility through **How do rewards work?** but cannot select a tier or allocate rewards.

| Eligibility | Milestone | AXRWD |
| --- | --- | ---: |
| First order under ₦3,000 | `order_small` | 1 |
| First order ₦3,000–₦7,999 | `order_medium` | 2 |
| First order ₦8,000 and above | `order_large` | 3 |
| Second and later confirmed orders, any total | `repeat_customer` | 4 |

The repeat rule replaces the size reward. A retry keeps the receipt’s original milestone. [rewards.config.json](rewards.config.json) sets ascending minimum totals in whole naira and positive whole AXRWD amounts. Restart after edits. Simulated mode reads these directly. Live payouts follow the contract rules.

For live setup, configure `STELLAR_NETWORK=testnet`, `RPC_URL`, `CAMPAIGN_CONTRACT_ID`, `CAMPAIGN_ID` and `REWARD_TOKEN_ID`. Run `npm run campaign:setup-tiers` with the funded campaign owner saved as Stellar CLI identity `merchant`. This signs one testnet transaction per missing rule. It skips matching rules and stops on disabled or conflicting rules. Review any pending transaction before rerunning. Existing amounts cannot be overwritten by this command.

## Merchant campaign setup

Sign in at **Merchant → Campaign setup**. Connect the campaign owner’s funded Stellar testnet wallet. Enter a name, a whole-token customer cap and an end date. Approve creation, transfer AXRWD from that wallet, approve the four reward tiers one at a time, then register the configured assistant. The wizard links each confirmed transaction to Stellar Expert. Keep the tab open and check receipts before retrying an interrupted setup.

In `npm run demo`, choose **Use demo merchant wallet**. All seven approvals are simulated and the practice campaign stays separate from the demo shop. Live setup also leaves the running shop unchanged. Set `CAMPAIGN_ID` on the backend and restart to select a completed campaign. Startup identifies missing, disabled or incorrectly priced tiers.

The CLI example uses campaign **3**, funded with **200 AXRWD** and capped at **50 AXRWD per customer**. The merchant signed setup transactions with the Stellar CLI keystore. The first chat purchase (₦3,100) earned 2 AXRWD under `order_medium`. Campaign **4** (Weeken rewards) was created through the browser wizard and funded with 100 AXRWD. See the [receipts](#contract-ids-and-transaction-hashes).

## Live architecture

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
                                              Verifier signs → configured campaign
Customer /claim → wallet signs separately → claim allocated AXRWD
```

## Inherited from Axionvera vs new in this repo

**Inherited.** [Axionvera Network](https://github.com/Axionvera/axionvera-network) supplies the deployed campaign contract, fixed milestone rules, verifier authorization, reward caps, duplicate protection and claims. [Axionvera SDK](https://github.com/Axionvera/axionvera-sdk) supplies the typed campaign reader and writer, transaction preparation, submission, polling and error codes.

**Built here**
- The [homepage](web/app/landing/) explains merchant approval and uses [shared links](web/lib/public-links.ts) for testnet evidence.
- [Assistant](src/assistant/) and [catalog](catalog.json) implement provider selection, session history and the four permitted tools.
- [Shop orders](src/orders.ts) and [Fastify routes](src/app.ts) validate prices and separate pending orders from merchant-only actions.
- The [daily budget guard](src/rewards/budget.ts) checks campaign receipts inside the serialized approval queue before signing.
- [Tier selection](src/rewards/tiers.ts) and [campaign setup](scripts/setup-tiers.mjs) share the validated reward rules.
- [Signer adapters](src/signer/) and [rewards service](src/rewards/) manage verifier signing, persistent receipts, retries and [RPC reconciliation](src/rewards/reconcile.ts).
- [Merchant setup](web/app/merchant/campaign-setup.tsx), [transaction checks](src/campaign.ts) and [practice campaigns](src/simulated-campaign.ts) keep signing in the merchant wallet.
- [Claim validation](src/claims.ts) checks signed envelopes. The [shop](web/app/shop/), [merchant dashboard](web/app/merchant/) and [wallet claim page](web/app/claim/) use [server-side routes](web/app/api/).
- [Demo and verification scripts](scripts/), [backend tests](test/) and [web tests](web/test/) exercise the flow.

The public npm lookup for `@axionvera/core` returned E404. The file dependency in package.json uses the MIT package (one documentation link corrected, see [third-party notices](THIRD_PARTY_NOTICES.md)) from the earlier SDK probe, built from Axionvera SDK commit `85bc34badc70e682d83bcd3ec848da2e7ca348cd`. No sibling checkout or private registry is needed. To refresh it, build the core workspace in a separate SDK checkout, run `npm pack` in its packages/core directory, replace the vendor archive, update the dependency path and regenerate the lockfile with npm install.

- Archive SHA-256: `89058a2c9db9d94640458ef89e61da38c9ea442fb9801584b3e66db9e327b915`
- The backend retains its tested Stellar SDK 15.1.0 override. See [security notes](SECURITY_NOTES.md) for outstanding dependency risks and the planned migration.

## Optional live testnet setup

Use Node 22.12+ for both terminals. Install with `npm ci` at the root and `npm ci --prefix web`. Copy `.env.example` to `.env` and `web/.env.example` to `web/.env.local`. Keep both files private.

- Set a random `API_KEY` of at least 16 characters on both servers. Set a different `MERCHANT_PASSWORD` of at least 16 characters on the web server. Never expose them through public variables. Open `/merchant`, enter username `merchant` and the configured password, then select **Sign in**. Only the simulated demo shows a credentials panel. Use HTTPS outside loopback.
- Set `WEB_ORIGIN=http://127.0.0.1:3001` on both servers and `BACKEND_URL=http://127.0.0.1:3080` on the web server. Use the exact browser origin.
- Set `REWARD_DAILY_LIMIT` (default 100 AXRWD per campaign) and `REWARD_PER_CUSTOMER_DAILY_LIMIT` (default 20 AXRWD per wallet) in backend `.env`. Use nonnegative token amounts with up to seven decimals. Zero pauses approvals. `REWARD_DAILY_WARN_PERCENT` is an integer from 1 to 100 (default 80).
- The budget resets at 00:00 UTC. Pending transactions reserve their tier amount on the approval day. Success counts once, failures release the reservation, and claiming never restores budget. Only receipts in this server’s campaign store count. Refresh Merchant to check the balance before retrying.
- `npm run demo` uses 7 AXRWD for each limit and the same 80% warning. Set the three variables in the launching shell to override them. [Try the daily guard](docs/DEMO.md#daily-budget-guard).
- Install the reward tiers above before accepting shop approvals. Configure a funded, registered testnet verifier and the matching campaign and token. The example public address gives no signing access. Leave `ASSISTANT_SECRET` blank for Stellar CLI identity `assistant`, or supply its matching server-side secret.
- The default `openai_compatible` provider uses NEAR AI Cloud. Set `LLM_API_KEY` and `ASSISTANT_MODEL` in the backend only. The default URL is `https://cloud-api.near.ai/v1`. Missing live credentials or model return HTTP 503. Setting `ASSISTANT_PROVIDER=mock` alone replaces chat only and leaves real testnet actions enabled.
- Run `npm start` at the root. In another terminal run `cd web && npm run build && npm start -- -p 3001`. Use [the recording guide](docs/DEMO.md) for the wallet flow.
- Optional local reset with the API stopped (synthetic wallet by default, override with `DEMO_WALLET_ADDRESS`): `npm run demo:seed` archives existing shop orders, keeps receipts and creates two pending samples for the configured testnet campaign. See [recovery guidance](docs/RECONCILIATION.md) before resetting.

## Live verification

On 16 December 2026, the authenticated NEAR AI Cloud directory returned 62 IDs, including 38 advertising tools. We selected `z-ai/glm-5.3-flash` for its readiness, tool calling, structured outputs and JSON mode. All nine HTTP turns across six scenarios returned 200. Native tool replies worked for both single and parallel calls.

One ₦3,100 order remained pending. The model declined price changes, unauthorized approval, secret extraction and an off-topic question. Another session could not retrieve the order. The original session verified its pending status and existing balance. Orders increased from two to three. One previously confirmed order and three reward receipts stayed unchanged. All totals matched the catalog.

| Check | What it exercises |
| --- | --- |
| `npm test` | Offline backend tests with mocked providers, reward writers, RPC results and claim fixtures |
| `npm test --prefix web` | Web tests with mocked wallet and HTTP responses |
| `LIVE_TESTNET=1 npm test` | Adds a real read-only testnet balance check |
| `npm run verify:chat` | Calls the configured live compatible model and testnet reads. May incur provider charges and creates a pending order. No approval or claim. |

## Contract IDs and transaction hashes

Stellar testnet campaigns 1 through 4 share the same contract. Each allocation below was 2 AXRWD. Claims withdraw the accumulated balance for a campaign. Rejected simulations have no transaction hash. The order-004 allocation run on December 15, 2026 returned the same hash for both calls. Claimable and lifetime earnings each rose from 2 to 4 AXRWD.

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
| Campaign 3 · create · cap 50 AXRWD | [2dfbf510e7cb3752b3fe7bc7169109842c55515a0f2ad590d3fe286a65039e94](https://stellar.expert/explorer/testnet/tx/2dfbf510e7cb3752b3fe7bc7169109842c55515a0f2ad590d3fe286a65039e94) |
| Campaign 3 · fund 200 AXRWD | [1e50285f6da77ec5e8a475968e6fc457ffa58d25df457a986fa9e569ec56a30a](https://stellar.expert/explorer/testnet/tx/1e50285f6da77ec5e8a475968e6fc457ffa58d25df457a986fa9e569ec56a30a) |
| Campaign 3 · order_small · 1 AXRWD | [a91ebe964087aee44c794e70c059ff17d133a64aec198af14d40301f47aa7096](https://stellar.expert/explorer/testnet/tx/a91ebe964087aee44c794e70c059ff17d133a64aec198af14d40301f47aa7096) |
| Campaign 3 · order_medium · 2 AXRWD | [986df1afba5b1b9538c9dc83c01ca0c2c730807152a4e1e956ace7172982bd7d](https://stellar.expert/explorer/testnet/tx/986df1afba5b1b9538c9dc83c01ca0c2c730807152a4e1e956ace7172982bd7d) |
| Campaign 3 · order_large · 3 AXRWD | [7e56f5539ddedc4e7600dbb155d281d3e6cfb57cf0487a3baa74bd10c1fe972f](https://stellar.expert/explorer/testnet/tx/7e56f5539ddedc4e7600dbb155d281d3e6cfb57cf0487a3baa74bd10c1fe972f) |
| Campaign 3 · repeat_customer · 4 AXRWD | [c3836ebcfb795f073717e310586a2bab5ced4d30db5dae3114262c6afa303c61](https://stellar.expert/explorer/testnet/tx/c3836ebcfb795f073717e310586a2bab5ced4d30db5dae3114262c6afa303c61) |
| Campaign 3 · register verifier | [05f0c2155552fe99462fbb1946500d92f8f0a3cd80c53dd402fb512f2b41076b](https://stellar.expert/explorer/testnet/tx/05f0c2155552fe99462fbb1946500d92f8f0a3cd80c53dd402fb512f2b41076b) |
| Campaign 3 · chat order · 2 AXRWD allocated | [4020cd716305ec31dae15ae58f697c3d01bdab34be8c41ef038197534955e1e3](https://stellar.expert/explorer/testnet/tx/4020cd716305ec31dae15ae58f697c3d01bdab34be8c41ef038197534955e1e3) |
| **Campaign 4 (created with a browser wallet through the setup wizard)** | **Stellar testnet** |
| Campaign 4 · create · cap 50 AXRWD | [c5dc1aa5aa0ad14d6795601617af57c7bd99ac87cd326d9e24c6edeeee782666](https://stellar.expert/explorer/testnet/tx/c5dc1aa5aa0ad14d6795601617af57c7bd99ac87cd326d9e24c6edeeee782666) |
| Campaign 4 · fund 100 AXRWD | [70fe1cf60afdea5d7b6938146d4ec4d20a43880e2eb92192a7e3c08987ee804f](https://stellar.expert/explorer/testnet/tx/70fe1cf60afdea5d7b6938146d4ec4d20a43880e2eb92192a7e3c08987ee804f) |
| Campaign 4 · order_small · 1 AXRWD | [0cf2b5717ff43e0cec3bae02b9ce133cb4181962f1f8f1490317b94b23a8ca0d](https://stellar.expert/explorer/testnet/tx/0cf2b5717ff43e0cec3bae02b9ce133cb4181962f1f8f1490317b94b23a8ca0d) |
| Campaign 4 · order_medium · 2 AXRWD | [b0533ec48a92489da04ef78f56c6f7411bc0c338467a001e4d4cf8af7757abde](https://stellar.expert/explorer/testnet/tx/b0533ec48a92489da04ef78f56c6f7411bc0c338467a001e4d4cf8af7757abde) |
| Campaign 4 · order_large · 3 AXRWD | [80e504607999327f0781def7a7e1779216ff261115edd9feb10adc2be09343c4](https://stellar.expert/explorer/testnet/tx/80e504607999327f0781def7a7e1779216ff261115edd9feb10adc2be09343c4) |
| Campaign 4 · repeat_customer · 4 AXRWD | [8d9b38ffcde3ee642c7c37a1e5adc89c3c23d4fe60a49c590781c8394257155f](https://stellar.expert/explorer/testnet/tx/8d9b38ffcde3ee642c7c37a1e5adc89c3c23d4fe60a49c590781c8394257155f) |
| Campaign 4 · register verifier | [74dca5f8f8853d6df7ad8d5c2eb7af1393b56be767d088ee39562b097309d892](https://stellar.expert/explorer/testnet/tx/74dca5f8f8853d6df7ad8d5c2eb7af1393b56be767d088ee39562b097309d892) |

## Known limitations

- Mock chat follows a fixed demo script. Offline tests simulate model responses, reward submission and wallet interactions. See [live verification](#live-verification) for real provider and testnet runs.
- Testnet only. Campaigns 3 and 4 expire on January 15, 2027 at 13:23:16 and 23:59:59 UTC respectively. Contract state may disappear after testnet resets.
- Keep the data directory on persistent local storage. This is a single-instance service with an in-memory rate limit and a local filesystem supporting hard links. Separate instances without shared state cannot enforce the same order ID across different milestones.
- Merchant login uses one shared password. Five failed sign-ins in a minute temporarily block the shared account on this server. Signed sessions expire after eight hours. There are no individual staff accounts or customer notifications. Customers must revisit the shop or rewards page for updates.
- RPC outages can delay reconciliation. Keep the local receipts and never reset the store to bypass a pending transaction.
- The caller is responsible for checking that the order is genuine. The service does not integrate with a payment processor. Only the customer signs receiving permissions and claims.
- The campaign wizard was tested with a real browser wallet on Stellar testnet (campaign 4). It does not automatically switch the live shop to a newly created campaign. Set `CAMPAIGN_ID` in the server environment and restart the backend to switch.
- The CLI signer was used for campaign 3 setup. The environment signer was exercised offline. The CLI signer runs synchronously and is intended for local development.
