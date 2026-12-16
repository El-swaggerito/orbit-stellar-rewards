# Reward reconciliation

[Overview](../README.md) · [API reference](API.md)

## Before submitting

The live service serializes writes for the verifier. Before submission it saves the signed transaction hash, expiry and original order under `data/<contract>/<campaign>/`. Keep the directory on persistent storage. Only one backend instance should write it.

## Recovering an uncertain transaction

On startup and every 60 seconds, the API checks each pending hash using Soroban RPC. Success becomes `rewarded` and failure becomes `failed`. For a missing hash, the service waits until the ledger close time passes the signed expiry. It then checks the claimable balance and the contract's activation marker for that campaign, order ID and milestone. The balance alone cannot identify an order. A present marker means `already_rewarded`. A verified absence permits an explicit retry. Unavailable or stale evidence leaves the record pending.

The worker never signs or submits. Refresh the dashboard to see the outcome. For a failure, choose **Retry reward** or repeat the authenticated confirmation with the same order ID, customer and milestone. The server prepares a fresh transaction and the contract checks the same activation key. A pending or successful result is returned without resubmission.

## Checking an order

Use the authenticated `GET /orders/:orderId` route or refresh the merchant dashboard. A 404 means there is no local reward attempt for that ID. Check the shop order separately. Never delete a receipt to force a retry.

The worker scans all pending entries, including orders outside the recent 50. It checks the stored hash again before writing a result. Older entries without a recorded expiry use the original 180-second timeout. Failed lookups remain pending for the next cycle. The local simulated demo never submits transactions and requires no recovery worker.

See [reconciliation code](../src/rewards/reconcile.ts) and [tests](../test/reconcile.test.ts).
