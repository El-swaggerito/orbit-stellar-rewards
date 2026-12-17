# Host the simulated Orbit demo

This deployment is a shared, disposable sandbox. Anyone can sign in as the demo merchant, review everyone's sample orders, approve or reject them, and claim from the shared sample wallet. Use fictional data only. No external AI, Stellar account, testnet payment, wallet extension or secret is required.

One Node 22 container serves Next.js on `0.0.0.0:$PORT`. The server-side routes call Fastify on a random loopback port. Do not publish a second port. The Docker build uses an allowlist, excludes dotenv files and local data, and builds a simulated web bundle. The launcher generates a fresh internal session and API credential on each start. The sign-in page provides the public demo login. Never attach the live service's environment group, a Stellar keystore or a volume.

## Settings

| Variable | Value |
| --- | --- |
| `WEB_ORIGIN` | Required outside Render. Exact public HTTPS origin without a path or trailing slash. On Render the default is its supplied `RENDER_EXTERNAL_URL`. Set this explicitly for a custom domain and use that domain for all actions. HTTP is allowed only for loopback testing. |
| `PORT` | Public listener, default `10000`. Accept the host's assigned value. |
| `ASSISTANT_PROVIDER` | Only `mock` is accepted. The image sets it. |
| `STELLAR_NETWORK` | Only `testnet` is accepted. The image sets it. No RPC calls are made. |
| `TRUST_PROXY_HOPS` | Default `0` uses the socket IP. Set `1` only behind an ingress that replaces or appends the visitor IP at the right of X-Forwarded-For and prevents direct connections. Render blueprint and the Caddy example use one trusted edge. |

No other settings are required. Credential variables, a backend URL override, a live provider or a non-testnet network cause startup to fail. Use a separate service for anything live.

## Render Free

1. When ready, publish the commit containing [render.yaml](../render.yaml) and [Dockerfile](../Dockerfile) to a branch Render can read. The local commit alone is invisible to Render.
2. In the [Render dashboard](https://dashboard.render.com/), select **New → Blueprint**, connect the repository, select that branch and use `render.yaml` in the repository root.
3. Review the single Docker web service, Free plan, health check `/health` and settings above. Leave the root directory empty. Do not add secrets or a disk. Apply the Blueprint and wait for the health check to pass.
4. Open the service's assigned HTTPS URL plus `/shop`. Use the checklist below. Replace the placeholder at the top of [README](../README.md) with the verified shop link. Automatic deploys are off. Use **Manual Deploy → Deploy latest commit** for updates.

[Render Free](https://render.com/docs/free) can spin down after 15 minutes of inactivity. A cold start may take a while and restarts clear the demo. See the [Blueprint reference](https://render.com/docs/blueprint-spec) and [service variables](https://render.com/docs/environment-variables).

## Alternative — Docker on a Linux VM behind Caddy

Use a VM with Docker and [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy) installed on the host. Point a DNS record at the VM and allow TCP 80 and 443. Replace `demo.example.org` in both places below. In a clean checkout at the repository root, run

```sh
docker build -t orbit-demo .
docker run -d --name orbit-demo --restart unless-stopped \
  -p 127.0.0.1:10000:10000 -e TRUST_PROXY_HOPS=1 \
  -e WEB_ORIGIN=https://demo.example.org orbit-demo
```

Add this site to the host's Caddyfile and run `sudo systemctl reload caddy`. [Caddy forwards the visitor IP](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy). Keep port 10000 private.

```caddyfile
demo.example.org {
    reverse_proxy 127.0.0.1:10000
}
```

For a local production smoke test use `docker build -t orbit-demo .`, then `docker run --rm -p 127.0.0.1:8080:8080 -e PORT=8080 -e WEB_ORIGIN=http://127.0.0.1:8080 orbit-demo`. Visit `http://127.0.0.1:8080/shop`.

## Verification checklist

- [ ] `/health` returns HTTP 200 and `{"status":"ok","simulated":true}`. Pages show **Simulated demo, resets daily**.
- [ ] In a private window, `/merchant` redirects to sign-in. Choose **Fill demo credentials** and **Sign in**.
- [ ] In `/shop` choose **Demo order** and **Place demo order**. Refresh Merchant and confirm its matching pending order. Place another and reject it. Only the approval should increase allocation.
- [ ] In `/claim` choose **Use demo wallet**. A first medium approval in a clean shop gives 2 AXRWD. Try a simulated claim. No extension should open.
- [ ] Under **Campaign setup** use the demo merchant wallet. Create, fund, apply four tiers and register the assistant. Each receipt says **Simulated**. The practice campaign stays separate.
- [ ] Verify the edge's IP handling with two independent networks. From one IP, 19 chat POSTs within a minute using distinct sessions should trigger HTTP 429. The second IP should still work. Do not enable proxy trust on a directly accessible listener.
- [ ] Restart this demo service and sign in again. Orders, receipts and balances should be empty.

## Limits and reset behavior

The shared shop starts empty with 100 simulated AXRWD. The daily shop and wallet limits are each 100, with an 80% warning. The local `npm run demo` walkthrough uses smaller limits. All visitors share the budget. Once funds run out, wait for the reset or restart the service.

Each IP gets 18 chat requests, 12 combined approvals/rejections and 28 wizard writes per minute, with a 60-write overall ceiling. A wizard step uses two writes. There are also per-session chat limits and a shared backend ceiling. Use one instance only. The newest 200 orders are retained, oldest first out. Reward receipts remain for budget accounting. Every restart and every 24 hours from startup starts a new shop, including fresh chat history, receipts, claim tickets and wizard state. Refresh open tabs after resets. No persistence or isolation between visitors is promised.
