# Pulra

Live x402 and MPP agent payment analytics on Stellar, paired with an on-chain Soroban spending-guard sandbox.

**Live App:** [https://pulra.vercel.app/](https://pulra.vercel.app/)  
**Testnet Guard Contract:** [`CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2`](https://stellar.expert/explorer/testnet/contract/CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2)

## Why Pulra Exists

On Stellar, standard x402 and MPP payments settle as regular token transfers (USDC or native XLM), so generic block explorers cannot separate autonomous agent payments from ordinary account activity. On the execution side, giving an autonomous agent a funded wallet without hard spending rules creates obvious budget risk.

Pulra addresses both sides in one app:
1. It indexes verified x402 and MPP settlement rails directly from Stellar Horizon across Mainnet and Testnet, resolving both standard accounts (`G...`) and Soroban Smart Accounts (`C...`).
2. It deploys a live Soroban spending-guard contract (`pulra-agent-guard`) with a zero-setup HTTP 402 sandbox so anyone can test per-transaction and 24-hour spending limits on Testnet.

## Core Modules

### 1. Live Payments Analytics (Mainnet & Testnet)
- **Verified Rail Tracking:** Queries Horizon directly for active MPP routers, direct-settlement operators, and x402 facilitators, deduplicating multi-signer facilitators by transaction hash.
- **Clean Signal Filtering:** Filters out promotional XLM dust spam (`<= 0.0001 XLM`, toggleable in the feed) and excludes Testnet Friendbot faucet funding from agent payment volume.
- **Breakdowns & Charts:** Switch between `By Service` and `By Wallet` views, filter by asset (`USDC`, `XLM`) and time window, and inspect period volume alongside cumulative growth on a dual-axis chart, mean vs. median payment sizes, ticket size distributions, and hourly UTC activity rhythms.
- **Interactive Cross-Filtering:** Click any slice or legend row in the share donut chart, bar in the `Mean vs. Median Volume per Tx` chart, or `Rail` badge in the table to filter the live payment feed directly to that service or wallet.
- **Adaptive Horizon Window:** Automatically switches to hourly granularity when a live Horizon scan covers a short burst window (such as Testnet activity) and disables timeframe presets wider than the scanned window.
- **Feed Tools:** Search by address, label, rail, asset, or tx hash; sort columns (`Time`, `Amount`, `Rail`); copy addresses and hashes in one click; export visible rows to CSV; and paginate 20 rows per page.

### 2. Service Directory
- Browse active x402 and MPP endpoints available on Stellar with live health counts across `Verified`, `Available`, `Unavailable`, and `All` statuses.
- Click health summary cards to filter immediately, narrow by category or provider search, reset active filters in one click, and inspect pricing and documentation links.

### 3. Address Inspector
- Inspect any standard Stellar account (`G...`) or Soroban Smart Account (`C...`) on Mainnet or Testnet with real-time format validation (56 characters, `G` or `C` prefix).
- View live balances, sent/received summaries by asset, and matched x402 / MPP payments, with one-click copy, counterparty drill-down, quick sample addresses, and direct links to Stellarchain (Mainnet) or Stellar Expert (Testnet).

### 4. Agent Sandbox (HTTP 402 + Soroban Guard)
- **Zero Wallet Setup:** Spawns a fresh Testnet keypair, funds it via Friendbot, and registers your spending policy (`daily_limit` and `max_per_tx`) on-chain in one click. Quick presets (`Standard Guard`, `Tight Daily Cap`, `High Allowance`) show their effect before deployment.
- **Real HTTP 402 Handshake:** Clicking any sandbox API first triggers an actual `HTTP 402 Payment Required` invoice response with an `X-Payment-Required` header, then invokes `pay_service()` on the Soroban contract.
- **On-Chain Enforcement:** Payments within policy transfer Testnet XLM through the native SAC to the sandbox treasury and unlock live data (such as the latest Horizon Testnet ledger snapshot). Overspending attempts are blocked on-chain, recorded in the contract state with a `blocked` event, and linked to Stellar Expert.
- **Live Agents Registry & Closed Analytics Loop:** View all registered agents in a sortable table (`Agent`, `24h Budget Usage`, `Max / Tx`, `Total Spent`, `Paid / Blocked`) with a `You` badge on your active wallet. Settled sandbox payments also feed directly into **Live Payments (Testnet)** under the `Pulra Guard Sandbox` rail.

### Experience & UI
- **Dark & Light Themes:** Defaults to dark mode with a persistent Sun/Moon theme switcher in the header (`localStorage`), full light/dark surface tokens, and theme-aware Recharts styling.
- **Shareable URLs:** Syncs the active `tab`, `network`, `range`, and inspected `address` to URL query parameters with browser Back/Forward support and a one-click **Share** button.
- **Methodology Modal:** Summarizes effect-level parsing and lists every tracked rail for the active network with direct inspector links.
- **Offline-Safe Fonts & Optimized Assets:** Bundles variable `Geist` and `Geist Mono` `.woff2` fonts via `next/font/local` and optimized logo/favicon images.

## Live Soroban Deployment (Testnet)

| Component | Value |
| :--- | :--- |
| Contract Name | `pulra-agent-guard` (`PulraAgentGuard`) |
| Contract ID | [`CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2`](https://stellar.expert/explorer/testnet/contract/CCML3DSGHDUN72V3LTFX57B4KNYZKQQZQNSWFPO6BRL62RSKYW4O3DH2) |
| Sandbox Treasury | [`GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT`](https://stellar.expert/explorer/testnet/account/GBP5MYUDCVQ67SQ3HHZ3ZSAYJPKCPXUN7RGQGCP5ELF3BIQEZ4Q7DWQT) |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Source Code | `contracts/pulra-agent-guard/src/lib.rs` |

**Exported Contract Methods:**
- `init(admin, token)` initializes the contract admin and native XLM SAC address.
- `register_agent(agent, name, daily_limit, max_per_tx)` stores or updates an agent's spending caps on-chain.
- `pay_service(agent, recipient, service_id, amount) -> bool` checks per-tx and rolling 24-hour caps, transfers XLM via SAC if allowed, or records an on-chain block event and returns `false` if exceeded.
- `get_agent(agent)`, `list_agents()`, `get_stats()`, `get_token()` provide read-only state queries.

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

## Tech Stack

- **Frontend & API:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons, local `Geist` & `Geist Mono` (`next/font/local`)
- **Stellar Integration:** `@stellar/stellar-sdk`, Stellar Horizon API (Mainnet & Testnet), Soroban RPC (Testnet), Friendbot
- **Smart Contract:** Rust (`soroban-sdk` v22), compiled to `wasm32v1-none` with Stellar CLI
- **Deployment:** Vercel (`vercel.json` sets `maxDuration: 60` for `src/app/api/**/*.ts`)

## Project Structure

```text
contracts/
  pulra-agent-guard/        # Soroban spending-guard contract (Cargo.toml, src/lib.rs)
public/
  pulra-logo.jpg            # Optimized brand logo (256x256)
src/
  app/
    fonts/                  # Self-hosted Geist & Geist Mono variable .woff2 files
    icon.jpg                # Optimized app icon / favicon (192x192)
    globals.css             # Tailwind v4 setup, light/dark tokens, panel utilities
    layout.tsx              # Local fonts, metadata, flicker-free theme init script
    api/
      payments/             # Horizon multi-rail payment aggregation & caching
      catalog/              # x402 / MPP service catalog endpoint
      inspect/              # Live account/contract balances & matched payment lookup
      sandbox/
        state/              # Live Soroban contract state & agent balances
        create/             # Testnet keypair generation, Friendbot funding & register_agent()
        pay/                # HTTP 402 probe + pay_service() settlement execution
  components/
    DashboardShell.tsx      # Sticky header, network/theme toggles, URL sync, share button, methodology modal
    PaymentsOverview.tsx    # Analytics KPIs, theme-aware charts, drill-down, search, sort, CSV export, pagination
    ServiceDirectory.tsx    # Health summary cards, status/category filters & route cards
    AddressInspector.tsx    # G... and C... address explorer with validation & counterparty drill-down
    AgentSandbox.tsx        # 3-step HTTP 402 + Soroban guard bench & sortable agents registry
    CopyButton.tsx          # Reusable one-click clipboard copy button
  lib/
    registry.ts             # Verified Mainnet & Testnet rail addresses and explorer URLs
    horizon.ts              # Bounded-concurrency Horizon fetcher with 2-minute cache
    parser.ts               # Effect-level debit/credit matching, Smart Account & spam detection
    analytics.ts            # Time-series, cumulative, mean/median, and entity breakdowns
    catalog.ts              # Service directory fetcher & health classification
    sandbox.ts              # Soroban RPC client for pulra-agent-guard
    theme.ts                # External dark/light theme store synced with localStorage
vercel.json                 # Serverless function timeout config (maxDuration: 60)
```

## Run Locally

### Web App

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). No environment variables are required to run against public Horizon and Soroban Testnet endpoints.

### Build & Lint

```bash
npm run lint
npm run build
```

### Build the Soroban Contract

```bash
cd contracts/pulra-agent-guard
stellar contract build
```

### Deploy Manually to Vercel (CLI)

```bash
npx vercel --prod
```
