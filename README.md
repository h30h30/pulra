# Pulra

Live x402 and MPP agent payment analytics on Stellar, paired with an on-chain Soroban spending-guard sandbox.

Standard block explorers cannot separate x402/MPP agent transfers from regular USDC or XLM transfers, and giving autonomous agents unrestricted wallets creates budget risk. Unlike standalone agent registries or basic x402 paywalls, Pulra **measures real agent payment traffic and enforces hard spending limits on-chain** in one closed-loop app.

**Live App:** [pulra.vercel.app](https://pulra.vercel.app/)<br>
**Testnet Guard Contract:** [`CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2`](https://stellar.expert/explorer/testnet/contract/CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2)<br>
**Demo Video:** [Google Drive](https://drive.google.com/file/d/10_Dkj55X9bLsAAGzIS6M6_fxLu3jk6nc/view)

**Live Payments Dashboard (Mainnet)**

![Pulra Live Payments](./docs/payments.png)

<br />

**Guarded Agent Payment Sandbox (HTTP 402 + Soroban Testnet)**

![Pulra Agent Sandbox](./docs/sandbox.png)

## Who It's For

- **Ecosystem analysts & researchers** tracking real x402/MPP adoption, ticket sizes, and Smart Account payers (`C...`) on Stellar.
- **Agent builders & teams** testing per-transaction and rolling 24-hour spending guardrails on Testnet without wallet setup.
- **API providers & operators** inspecting settlement rails, endpoint health, and counterparty history.

## Verifiable On-Chain Snapshot & Proof

### Contract Deployment (Testnet)
| Item | Value / Explorer |
| :--- | :--- |
| Contract (`pulra-agent-guard`) | [`CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2`](https://stellar.expert/explorer/testnet/contract/CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2) |
| Sandbox Treasury | [`GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT`](https://stellar.expert/explorer/testnet/account/GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT) |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Deploy Tx | [`ca686ab1...c1235`](https://stellar.expert/explorer/testnet/tx/ca686ab17377d26eb41ee4d3addeae637fe95c39617f4fb7db1a654d64ac1235) |
| Init Tx | [`4eaba6dd...22a2a`](https://stellar.expert/explorer/testnet/tx/4eaba6ddb5e7782670dd63f15fca0f453c65a1e980570a40782d19625a822a2a) |
| Sample **Settled** Payment Tx | [`7960bcdaac4250d5267e1c38727af8b6294abc2bfb75ee8795492c3c3f49bd94`](https://stellar.expert/explorer/testnet/tx/7960bcdaac4250d5267e1c38727af8b6294abc2bfb75ee8795492c3c3f49bd94) |
| Sample **Blocked** Overspend Tx | [`4ca47beccf2ed8dacb3375d8a6a86c978156ece40b6a28d0e6efd4cdc13a45`](https://stellar.expert/explorer/testnet/tx/4ca47beccf2ed8dacb3375d8a6a86c978156ece40b6a28d0e6efd4cdc13a45) |

### Observed Live Data (as of Dec 20, 2026)
- **Testnet (last 150 txs/rail window):** **80** clean payments (22 XLM dust spam filtered), **46** tracked agents (**21** Smart Accounts), **128 XLM + 11.0565 USDC** across Dec 18–20, 2026, including live `Pulra Guard Sandbox` settlements.
- **Mainnet (last 60 txs/rail window):** **109** clean payments (73 XLM dust spam filtered), **10** tracked agents (**0** Smart Accounts), **0.7861 USDC** across 4 tracked rails (`MPP Router`: 47, `Agent402`: 46, `Mercury Data`: 15, `Creit Tech`: 1; 188 scanned txs spanning Sep 14–Dec 20, 2026 — numbers update live from Horizon on every refresh).

## Core Modules

1. **Live Payments Analytics (`/api/payments`):** Queries Horizon directly for verified MPP routers, direct-settlement operators, and x402 facilitators (deduplicating multi-signer facilitators by tx hash), filters promotional XLM dust (`<= 0.0001 XLM`, toggleable) and Testnet Friendbot funding, and provides `By Service` / `By Wallet` breakdowns, dual-axis period + cumulative volume, mean vs. median sizing, cross-filtering, search, sort, CSV export, and 20-row pagination.
2. **Service Directory (`/api/catalog`):** Browses active x402/MPP endpoints with live health classification (`Verified`, `Available`, `Unavailable`), category filters, pricing, and docs links.
3. **Address Inspector (`/api/inspect`):** Validates and inspects any `G...` account or `C...` Soroban Smart Account on Mainnet/Testnet with live balances, matched x402/MPP flows, and direct Stellarchain / Stellar Expert links.
4. **Agent Sandbox (HTTP 402 + Soroban Guard):** Zero-setup Testnet demo that spawns a keypair, funds it via Friendbot, registers `daily_limit` and `max_per_tx` on-chain, performs a real `HTTP 402 Payment Required` handshake (`X-Payment-Required` header), and settles or blocks via `pay_service()`. Settled sandbox payments automatically appear inside **Live Payments (Testnet)** under `Pulra Guard Sandbox`.

## Known Limitations

- **Curated rail allowlist:** Payment detection tracks the verified settlement addresses listed below rather than indexing every possible x402/MPP transfer across Stellar.
- **Self-hosted 402 sandbox endpoint:** `/api/sandbox/pay` simulates an HTTP 402 merchant API to demonstrate the protocol handshake and contract enforcement; it is not an external third-party x402 facilitator.
- **XLM-only guard contract:** `pulra-agent-guard` currently settles native Testnet XLM via its SAC (`CDLZ...CYSC`), not USDC.
- **Self-authorized sandbox policy updates:** In `register_agent`, updates are signed by the `agent` keypair so sandbox users can adjust caps directly. In production, cap updates should be gated by a separate owner/admin signer so an autonomous agent cannot raise its own limits.
- **Live Horizon scan depth & Testnet resets:** Mainnet scans up to 60 recent txs/rail (Testnet up to 150) with a 2-minute in-memory cache to avoid Horizon rate limits. Stellar Testnet also resets periodically, so long-range windows (`30D`/`60D`/`90D`) primarily reflect Mainnet history.
- **Browser-stored sandbox keys:** Ephemeral Testnet agent secret keys live in `localStorage` purely for the zero-setup Testnet demo; do not use them with real funds.

## Contract Security & Storage

- **Authorization:** `init` enforces `admin.require_auth()`. Both `register_agent` and `pay_service` enforce `agent.require_auth()` (note the sandbox self-update caveat under Known Limitations above).
- **Storage TTL:** Persistent records (`AgentList`, `Agent(address)`) and instance storage call `extend_ttl(TTL_THRESHOLD, TTL_BUMP)` (`17_280 * 7` threshold / `17_280 * 30` bump) on writes to keep active agent policies alive.
- **Methods:** `init(admin, token)`, `register_agent(agent, name, daily_limit, max_per_tx)`, `pay_service(agent, recipient, service_id, amount) -> bool`, `get_agent(agent)`, `list_agents()`, `get_stats()`, `get_token()`.

## Tracked Settlement Rails

| Network | Rail | Role | Address |
| :--- | :--- | :--- | :--- |
| Mainnet | MPP Router (Pooled) | Router | `GDK3AVW3YE6UL3J4WLNKBMP65KSY32YPUKIOC6PXW65XJ3LEG3YIDXXB` |
| Mainnet | Agent402 | Operator | `GDNJXCKW7ZM7GEEVP674TWPU26YJNBQ2FI4ZIPRKTPTNUEJMDHFJWWRL` |
| Mainnet | Stellar Indexer (Creit Tech) | Operator | `GDMBDCDO4E77BUX3U6MKUQLPCDOWRKREUDWB54WIATV3LFFQMI2AZ6BT` |
| Mainnet | Mercury Data | Operator | `GC5KJLF3UOKRWWWQCRGNXP4A3CFBNUD6ZQFVSJNBA4UVNICZXPBLMHC3` |
| Testnet | x402.org Facilitator (#1) | Facilitator | `GC6CSXBV4C6RL3HEDTW57KXYXSSXKAWKGYDEOSATXM3XNKXSR2VRYN3K` |
| Testnet | x402.org Facilitator (#2) | Facilitator | `GC5OLUZ4WANPN6VT7YGTK2SRMZG762KOVKJXHWIO4K57UBASO2FMNRET` |
| Testnet | Pulra Guard Sandbox | Operator | `GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT` |

## Run Locally & Tests

No environment variables are required to run against public Horizon and Soroban Testnet endpoints.

```bash
# Install & run web app (http://localhost:3000)
npm install
npm run dev

# Lint, build, and run parser unit tests
npm run lint
npm test
npm run build

# Build & test Soroban contract
cd contracts/pulra-agent-guard
cargo test
stellar contract build
```

**Built during the hackathon:** Both the Next.js analytics dashboard and the `pulra-agent-guard` Soroban contract + HTTP 402 sandbox were built from scratch during the hackathon window (see commit history).

<details>
<summary>Stack, UI Polish & Project Structure</summary>

- **Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, Recharts, `@stellar/stellar-sdk`, Rust (`soroban-sdk` v22), Vercel (`maxDuration: 60` in `vercel.json`).
- **UI Details:** Dark/light theme toggle (`localStorage`), URL-synced state with share button, methodology modal, local Geist & Geist Mono fonts (`next/font/local`).
- **Structure:** `contracts/pulra-agent-guard/` (Soroban Rust source + tests), `src/app/api/` (`payments`, `catalog`, `inspect`, `sandbox/*`), `src/components/` (`DashboardShell`, `PaymentsOverview`, `ServiceDirectory`, `AddressInspector`, `AgentSandbox`, `CopyButton`), `src/lib/` (`registry`, `horizon`, `parser`, `analytics`, `catalog`, `sandbox`, `theme`).

</details>