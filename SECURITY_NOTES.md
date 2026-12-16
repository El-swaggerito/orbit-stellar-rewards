**Backend production scope** — remaining advisories come from the Axionvera SDK dependency tree and are tracked here.

The web wallet dependencies and development tools have separate findings below.

# Dependency security notes

Reviewed 16 December 2026. The original audits used Node 20 with npm 10 at the root and Node 26 with npm 11 in `web/`. Use Node 22.12+ for both projects now. Run `npm audit` and `npm audit --omit=dev` in each directory. Counts are affected packages, including parents that inherit advisories. Multiple rows can describe one underlying issue. Advisory data changes over time.

| Production scope | Critical | High | Moderate | Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Backend before and after | 0 | 4 | 0 | 0 | 4 |
| Web before | 1 | 8 | 9 | 12 | 30 |
| Web after | 0 | 9 | 6 | 12 | 27 |

Next.js 16.5.2 was the newest stable 16.x release in the npm registry. It clears both critical advisories [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw) and [GHSA-673q-mjm6-r5xr](https://github.com/advisories/GHSA-673q-mjm6-r5xr). Two scoped overrides resolve Freighter and Reown's semver 7 pins to [7.8.6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6). Remove each override when its parent adopts a patched release.

The web wallet kit moved from moderate to high in npm's report. Its version stayed at 2.7.1. The Freighter path cleared and the existing high Reown path remains. No new high-severity leaf package appeared. An unforced web `npm audit fix` trial downgraded NEAR packages and introduced vulnerable base-x copies, producing 32 production findings including 21 high. We discarded that resolution. The backend command left both manifests unchanged. Neither project used force.

## Production inventory

Patch targets below come from the audit ranges and registry metadata. A parent marked “upstream” has no verified compatible fixed release in this tree. Its row identifies the dependency to address. Major versions are migration candidates only. A dash in the last column means the finding cleared.

### Backend

| Package | Before version | Severity before | Patch target or dependency | Severity after |
| --- | --- | --- | --- | --- |
| `@axionvera/core` | 2.0.0 | high | Upstream integration · use its supported Stellar SDK 17 line after migration | high |
| `@stellar/stellar-sdk` | 15.1.0 | high | 16.4.1 or 17.1.0 resolves these paths · target 17.1.0+ on Node 22.12+ | high |
| `axios` | 1.15.0 | high | 1.20.0 | high |
| `toml` | 3.0.0 | high | 5.0.1 or remove via Stellar SDK migration | high |

### Web

| Package | Before version | Severity before | Patch target or dependency | Severity after |
| --- | --- | --- | --- | --- |
| `@creit.tech/stellar-wallets-kit` | 2.7.1 | moderate | Upstream · Reown and HOT Wallet | high |
| `@hot-wallet/sdk` | 1.0.11 | moderate | Upstream · Solana and NEAR | moderate |
| `@near-js/accounts` | 1.4.1 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/crypto` | 1.4.2 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/keystores` | 0.2.2 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/keystores-browser` | 0.2.2 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/keystores-node` | 0.1.2 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/providers` | 1.0.3 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/signers` | 0.2.2 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/transactions` | 1.3.3 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@near-js/wallet-account` | 1.3.3 | low | Upstream · NEAR crypto needs a replacement for the elliptic path | low |
| `@reown/appkit` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@reown/appkit-controllers` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@reown/appkit-pay` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@reown/appkit-scaffold-ui` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@reown/appkit-ui` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@reown/appkit-utils` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@reown/appkit-wallet` | 1.8.21 | high | Upstream · AppKit Wallet needs Zod 4.6.6+ | high |
| `@solana/wallet-adapter-base` | 0.9.28 | moderate | Upstream · Solana web3.js | moderate |
| `@solana/web3.js` | 1.99.0 | moderate | Upstream on 1.x · migrate off jayson 4 | moderate |
| `@stellar/freighter-api` | 6.0.0 | moderate | Patched via semver 7.8.6, API stays at 6.0.0 | — |
| `elliptic` | 6.6.1 | low | No patched release found through 6.6.1 | low |
| `jayson` | 4.3.0 | moderate | 5.0.0 drops both affected dependencies | moderate |
| `near-api-js` | 5.1.1 | low | Upstream on 5.x · migrate away from affected NEAR crypto chain | low |
| `next` | 16.3.8 | critical | 16.4.5 on 16.x · installed 16.5.2 | — |
| `secp256k1` | 5.0.1 | low | Upstream · replace elliptic | low |
| `semver` | 7.7.1, 7.7.2 | moderate | 7.8.6 installed | — |
| `stream-json` | 1.9.1 | moderate | 3.6.0 | moderate |
| `uuid` | 8.3.2 | moderate | 11.1.1 | moderate |
| `zod` | 3.22.4 | high | 4.6.6 | high |

## Exposure and planned work

### Backend SDK chain · high

The Node 20 compatibility override selects Stellar SDK 15.1.0 for the application and vendored Axionvera core. That SDK requires axios 1.15.0 exactly and toml 3.x. No compatible automatic fix exists. The application uses the operator's HTTPS RPC URL and does not accept arbitrary RPC URLs or TOML documents through its order API. These constraints reduce exposure to [axios proxy handling](https://github.com/advisories/GHSA-44g4-m2mj-wpvx) and [TOML parsing](https://github.com/advisories/GHSA-h895-cgqg-jf52). The HTTP client is used at runtime, so residual risk remains.

With Node 22.12+ now supported, plan a separate upgrade to a patched Stellar SDK 17 release compatible with the vendored manifest. Remove the 15.1.0 override, verify the resolved axios and smol-toml versions, then test simulation, signing, submission, duplicate handling and wallet claims on testnet before rollout. Avoid replacing the SDK's exact dependencies in isolation.

### Web wallet chain · high, moderate and low

Orbit registers Freighter, xBull and Lobstr. It does not initialize Reown, HOT Wallet, Solana or NEAR wallet modules. NEAR AI chat uses a separate server-side HTTP client. These facts limit exposure but do not prove the packages are unreachable in every build.

- **High** — Reown AppKit Wallet pins Zod 3.22.4. The [collection validation fix](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) requires Zod 4.6.6. A forced major could break schema validation. Adopt a wallet kit with an updated Reown tree or isolate the three supported adapters.
- **Moderate** — Solana web3.js requires jayson 4.x, which brings old [stream-json](https://github.com/advisories/GHSA-mjw6-4jj6) and [uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq). Move to an adapter that removes this chain or supports jayson 5. Verify browser transport and wallet signing before rollout.
- **Low** — The NEAR wallet dependencies reach [elliptic](https://github.com/advisories/GHSA-848j-6mx2-7j84) through secp256k1. Track upstream replacement and avoid the vulnerable downgrades described above. Retest connection, disconnection and signature verification after changing adapters.

npm proposed downgrading the wallet kit to 1.9.2 for several findings. That crosses a major version and would require rechecking the 2.x module imports, authentication modal and signing interface.

## Development-only findings

Both projects report Vitest and tinypool as critical and @vitest/mocker as moderate. They are test dependencies excluded by the production audit. Run tests only on trusted code in isolated environments and keep test servers private. Plan a separate Vitest major migration with patched mocker and tinypool (4.1.12+ and 2.1.2+ respectively), checking Node and Vite compatibility and rerunning both test suites. Full audit totals after remediation are 7 backend and 30 web.

## Verification scope

Both builds, 25 offline backend tests and 8 web tests passed after each change. The opt-in testnet test was skipped. Loopback production servers returned HTTP 200 for health, claim, shop, authenticated merchant and authenticated merchant data. Anonymous merchant access returned 401. These checks did not exercise a browser wallet signature or submit a transaction.
