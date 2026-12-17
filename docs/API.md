# Orbit API

[Overview](../README.md) · [Transaction recovery](RECONCILIATION.md)

These paths are relative to the configured Fastify service (default `http://127.0.0.1:3080`). Send JSON for POST requests. The web app proxies merchant requests through Next.js after validating a signed merchant session. The server holds `API_KEY`. Never give it to a browser. Merchant changes also require a matching web origin and JSON content type.

## Web sign-in

Unauthenticated visits to `/merchant` redirect to `/sign-in`. On the Next.js origin, POST `/api/session` with JSON `{username,password}` to sign in as `merchant`. DELETE the same route to clear the cookie. Both requests require the configured Origin and JSON content type. The eight-hour cookie uses HttpOnly and SameSite Strict, with Secure required outside loopback. Rotating the server password or API key invalidates sessions.

The single server limits the shared account to five failed attempts per rolling minute. A 429 includes Retry-After in seconds. Merchant API routes return 401 for missing or expired sessions and 403 for cross-origin decisions.

## Endpoints

| Method and route | Access | Behavior |
| --- | --- | --- |
| GET /health | Public | Liveness check |
| POST /assistant/chat | Public | Send `{sessionId,message}`. Returns a reply and an optional order ID. Missing live model settings return 503. |
| GET /campaign/summary | Public | Campaign name, status, Unix start and end times, cap, funded, allocated, claimed and unused balances. Includes a `budget` object with UTC day, limit, used, remaining, warnPercent and warning. Also available at /campaigns/summary. |
| GET /customers/:address/rewards | Public | Claimable and lifetime earned as decimal AXRWD strings |
| GET /merchant/orders | x-api-key | Shop orders, newest first |
| POST /merchant/orders/:id/confirm | x-api-key | Approve a saved order with a wallet. Uses the order ID as the merchant reference. A budget refusal returns HTTP 409 with `error` and `budgetLimit` (shop or customer). The order remains pending. |
| POST /merchant/orders/:id/reject | x-api-key | Reject an undecided order without allocating a reward |
| GET /rewards/recent | x-api-key | Up to 50 recent reward records, with timestamps and transaction hashes when available |
| GET /orders/:orderId | x-api-key | Reward attempt, customer, milestone, status, hash and amount. Returns 404 before an attempt exists. |
| POST /orders/confirm | x-api-key | Trusted non-chat integration. The reserved shop- prefix is rejected. |
| POST /claims/prepare | Public | Send `{customerAddress}`. Returns `nothing_to_claim`, `trustline` with unsigned XDR, or `claim` with unsigned XDR and amount. |
| POST /claims/submit | Public | Send `{step,signedXdr}`. Returns transaction hash and status. |

## Trusted order example

This request can allocate testnet rewards. Use an authorized purchase and a unique order ID in your own campaign.

```json
{
  "orderId": "order-004",
  "customerAddress": "GBTXP6XICSRCHLCBSF252SWIA4YFNKW2MAVUYGJKDMVSWUGPRYKUMHP4",
  "milestone": "order_confirmed"
}
```

Fastify limits each IP to 60 requests per minute. Validation, authentication and rate-limit errors return 400, 401 and 429. Conflicting payloads and contract errors such as a paused campaign return 409. Pending submissions return 202. Contract error 17 maps to `already_rewarded`. A failed merchant allocation can return 502. Check the stored result before retrying.

## Chat and safeguards

- POST /assistant/chat accepts JSON with sessionId (16–96 URL-safe letters, digits, underscores or hyphens) and message (1–1,000 characters). Use a random UUID per session. A public address supplied in the message is validated and remembered for future orders. The UI includes the connected public address automatically.
- The server keeps the latest 10 user/reply pairs per session in memory, expires idle sessions after 30 minutes, permits 12 messages per minute per session and bounds the tool loop. Session IDs are bearer identifiers. Do not share them. Order status tools check session ownership.
- GET /merchant/orders and POST /merchant/orders/:id/confirm or /reject require x-api-key. The server gets the wallet from the saved order and selects a [reward tier](../README.md#reward-tiers) using the stored catalog total and confirmed wallet history. The legacy integration route still accepts `order_confirmed`. Unknown milestones return 400 before signing. A repeated confirmation returns the saved result. Pending transactions are checked automatically. Only failed attempts are retryable.
- The catalog uses whole naira. Tools accept catalog IDs and positive integer quantities. Unknown items, supplied prices and supplied totals are rejected. The service computes and stores line prices and the total. The model cannot supply the order status or reward amount.
- Chat goes to the configured model provider in live mode. Use fictitious details for testing. Order contact data and wallet addresses persist in local JSON files under data/orders. There is no automatic deletion or encryption at rest. Wallet addresses are unverified until the customer signs a claim. This is a single-process demo.

## Customer claims

In testnet mode, preparation checks AXRWD receiving permission and the claimable balance. The customer reviews and signs each step independently. Only the exact prepared envelope and one matching account signature can be relayed. Preparations expire after three minutes and are lost on restart. Fee bumps and multisig are unsupported. Check Stellar Expert before retrying uncertain submissions.

Simulated mode uses an isolated account and a single-use local receipt. Its claim payload cannot be submitted to Stellar.

## Merchant campaign setup

Fastify requires `x-api-key` for every route below. The web app uses the corresponding `/api/merchant/campaign/` routes with a merchant session and same-origin JSON for writes. The assistant has no setup tool.

| Route under `/merchant/campaign/` | Input or result |
| --- | --- |
| GET options | Server-selected verifier, tier names and amounts, simulated flag |
| POST prepare-create | `merchantAddress`, `name`, `perCustomerCap`, future Unix `endTime` in seconds |
| POST prepare-fund | `merchantAddress`, `campaignId`, `amount` |
| POST prepare-add-rules | `merchantAddress`, `campaignId`, one configured `milestone` |
| POST prepare-add-verifier | `merchantAddress`, `campaignId` |
| POST submit | Original `step` and wallet-signed `signedXdr`. Returns status, campaign ID and transaction hash. |

Use decimal strings for IDs and positive whole AXRWD numbers for amounts. Preparation returns `step`, `unsignedXdr` and `simulated`. The server checks campaign ownership and token, fixes the tier amounts and verifier, and accepts only a single matching operation on the configured contract. Sign with the source account on testnet within 180 seconds. A valid submission consumes its request before RPC submission. If confirmation is uncertain, check Stellar Expert before repeating any transfer. A restart clears unsigned requests. Simulated receipts use local tickets and have no transaction hash.
