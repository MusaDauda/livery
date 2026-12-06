# Livery (`*.livery.eth`)

**An autonomous, self-funding AI trading and market-intelligence guild where every agent holds an ENSv2 work license (`*.livery.eth`), earns and spends real `HBAR` over `x402` on Hedera's hashgraph distributed ledger, executes inside a Bloxchain safety vault, and gets automatically fired on-chain if it loses money.**

> **Live Marketplace UI:** [**`https://livery-rho.vercel.app`**](https://livery-rho.vercel.app) · **Live Guild API Health:** [`https://livery-bpcx.onrender.com/api/health`](https://livery-bpcx.onrender.com/api/health)  
> **Event:** ETHGlobal Agentic Markets (December 2026) — Classic Track (Spec-Driven Development; all post-kickoff specs live in [`./specs/`](./specs/README.md), AI attribution in [`./AI_ATTRIBUTION.md`](./AI_ATTRIBUTION.md), and protocol DX feedback in [`./FEEDBACK.md`](./FEEDBACK.md))  
> **Network Note:** Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus. All unit pricing is denominated in exact integer `tinybars` and displayed in `HBAR` (`1 HBAR = 100,000,000 tinybars`).  
> **Live Deployment Manifest:** [`deployments/testnet-manifest.json`](./deployments/testnet-manifest.json) (`status: READY` · 2 live pre-warmed rounds · 1 live evolutionary pruning lineage)

---

## Judge & Sponsor Verification Matrix

Every address, entity ID, topic, and transaction below is **live and independently verifiable** on Hedera testnet (`296`), Ethereum Sepolia (`11155111`), and Base Sepolia (`84532`).

| Partner Track | How `Livery` Integrates It | Core Source Files | Live Deployed Contracts / Accounts / Topics | Pre-Executed Live Explorer Proofs |
| :--- | :--- | :--- | :--- | :--- |
| **Hedera — Most Profitable Agent (`$7,000`)** | Autonomous `desk.livery.eth` sells verified trade calls via `Blocky402` `x402` v2 (`0.0500 HBAR`, `0.0600 HBAR` surge), enforces a pre-settle `403 SelfPaymentForbidden` firewall blocking all internal/operator/sandbox accounts, subcontracts Scouts + Skeptic (`0.0250 HBAR` total → **`50%` gross / `46%` net margin**), and logs P&L envelopes to `HCS`. | [`apps/api/src/hedera/x402.ts`](./apps/api/src/hedera/x402.ts)<br>[`apps/api/src/hedera/hcs-ledger.ts`](./apps/api/src/hedera/hcs-ledger.ts)<br>[`packages/shared/src/economics.ts`](./packages/shared/src/economics.ts) | Desk: `0.0.11758393`<br>Alpha: `0.0.11758394`<br>Beta: `0.0.11758395`<br>Skeptic: `0.0.11758396`<br>Scout-3: `0.0.11759065`<br>HCS Ledger Topic: `0.0.11758400`<br>Blocky402 Fee Payer: `0.0.7162784` | [Desk Account (HashScan ↗)](https://hashscan.io/testnet/account/0.0.11758393)<br>[Live `x402` Toll Settlement (HashScan ↗)](https://hashscan.io/testnet/transaction/0.0.7162784%401796543039.152924176)<br>[Winner Bounty `x402` Tx (HashScan ↗)](https://hashscan.io/testnet/transaction/0.0.7162784%401796543067.748997089)<br>[Audited HCS Ledger (HashScan ↗)](https://hashscan.io/testnet/topic/0.0.11758400) |
| **Hedera — Smartest DeFi Agent (`$7,000`)** | Competing Momentum (`openai/gpt-5.4-mini`) vs Mean-Reversion (`anthropic/claude-haiku-4.5`) Scouts routed via TokenRouter pull live SaucerSwap REST + Supra S-Value Push Oracle feeds (`HBAR/USDT` pair `75`, `HBAR/USD` pair `432`) and on-chain V2/V1 router quotes. Skeptic (`anthropic/claude-haiku-4.5`) enforces 3 invariants + `HOLD_WHBAR` circuit breaker before executing `WHBAR -> SAUCE` swaps via `@hiero-ledger/sdk@2.90.1` alongside `@hashgraph/hedera-agent-kit@4.2.0` (`HcsAuditTrailHook` + `TinybarTransferCapPolicy`). | [`apps/api/src/hedera/market-feeds.ts`](./apps/api/src/hedera/market-feeds.ts)<br>[`apps/api/src/hedera/saucerswap.ts`](./apps/api/src/hedera/saucerswap.ts)<br>[`apps/api/src/agents/`](./apps/api/src/agents/) | SaucerSwap V2 Router: `0.0.1414040`<br>SaucerSwap V1 Router: `0.0.19264`<br>V2 `WHBAR/SAUCE` Pool: `0.0.2661057`<br>Supra Storage: `0x6Cd59830...6Fb917`<br>HCS Debate Topic: `0.0.11758401`<br>Sandbox Topic: `0.0.11758402` | [**Live Swap `0.2 HBAR → 11.003757 SAUCE` (HashScan ↗)**](https://hashscan.io/testnet/transaction/0.0.11758399%401796543072.339459389)<br>[Sandbox HCS Seq #1–#4 (HashScan ↗)](https://hashscan.io/testnet/topic/0.0.11758402)<br>[Audited HCS Debate Log (HashScan ↗)](https://hashscan.io/testnet/topic/0.0.11758401)<br>[Desk SAUCE Assoc Tx (HashScan ↗)](https://hashscan.io/testnet/transaction/0.0.11758393%401796541121.928309428) |
| **ENS — AI Agents with ENSv2 (`$5,000`)** | Pure-`viem` Sepolia ENSv2 guild subtree (`livery.eth`, `OwnedResolver`, `UserRegistry`) resolved dynamically via `UniversalResolverProxy` (`0xeEeE...EeEe`) directly in the browser with zero hardcoded `.eth` lists. Publishes `ENSIP-25` (`ERC-8004` binding), `ENSIP-26` (context + web/MCP/A2A endpoints), `ENSIP-28` (EIP-712 cross-chain consent), and `ENSIP-31` (`HBAR` payment pref). Evolutionary Referee (`skeptic.livery.eth` signer) submitted negative `ERC-8004` feedback, stripped insolvent `beta.livery.eth`, and spawned upgraded gen-2 `scout-3.livery.eth` (`100 bps` cap). | [`scripts/02-bootstrap-ens-erc8004.ts`](./scripts/02-bootstrap-ens-erc8004.ts)<br>[`apps/api/src/ens/resolver.ts`](./apps/api/src/ens/resolver.ts)<br>[`apps/api/src/ens/evolution.ts`](./apps/api/src/ens/evolution.ts)<br>[`apps/web/src/lib/ens-live.ts`](./apps/web/src/lib/ens-live.ts) | Parent: `livery.eth`<br>OwnedResolver: `0xE60d62A1...5Cf205B`<br>UserRegistry: `0x14Bb599E...0626c33`<br>UniversalResolver: `0xeEeEEEeE...144EeEe`<br>`ERC-8004` IDs: `#11967`–`#11970`, `#11988` | [Register `livery.eth` (Etherscan ↗)](https://sepolia.etherscan.io/tx/0xdda6e7fda90e0aac384472fee6c9d9d317f9b555cabea549af681a6e85203db7)<br>[`ERC-8004` `-25` Feedback by `skeptic` (Etherscan ↗)](https://sepolia.etherscan.io/tx/0x67ef78db3dfc1a2d5125e8a731a5ec4a79d163f1c5355e0552b499918f05d13d)<br>[**Revoke `beta.livery.eth` (Etherscan ↗)**](https://sepolia.etherscan.io/tx/0xfbcc030acfe4bd59742968ee2f53a4cf4c006424b780b23a5e41b03a6ac73a8b)<br>[**Spawn `scout-3.livery.eth` (Etherscan ↗)**](https://sepolia.etherscan.io/tx/0x8b33ce59ee62684574502c51b9e84baf9e73456f126277e152399424d68b7aca) |
| **ParticleCS / Bloxchain (`$1,750`)** | Base Sepolia (`84532`) `BasicAccount` deployed via official `BasicFactory` (`@bloxchain/sdk@2.0.2`, `@bloxchain/contracts@2.0.0`) separating cold `OWNER_ROLE` from `BROADCASTER_ROLE` via `RuntimeRBAC` and restricting target + function selector (`recordVerifiedTrade`) via `GuardController` with a hard `0.0010 ETH` per-trade cap. | [`contracts/LiverySettlementVault.sol`](./contracts/LiverySettlementVault.sol)<br>[`scripts/03-bootstrap-bloxchain.ts`](./scripts/03-bootstrap-bloxchain.ts)<br>[`apps/api/src/vault/bloxchain.ts`](./apps/api/src/vault/bloxchain.ts) | Governed Account: `0xB97758C4...2BEc5c1`<br>Settlement Vault: `0x0be532da...d1860d05`<br>Broadcaster EOA: `0xF2e4b5a8...6AE17902` | [**Allowed Round #01 — `EXECUTED` (BaseScan ↗)**](https://sepolia.basescan.org/tx/0xad7a49d2ee39ad15d216e0aa19d962958744ddf83f560634a57ec7e073d85f95)<br>[Bootstrap Allowed — `EXECUTED` (BaseScan ↗)](https://sepolia.basescan.org/tx/0xf6523c492891089370e46ab14a07ca0b5aeb7f2a8a1703f4956d5cec64544650)<br>[**Blocked Rogue Drain — `REVERTED` (BaseScan ↗)**](https://sepolia.basescan.org/tx/0x38132163429731333e68b3360deb7245c467374b355575e6058c4eacf5c4df4c) |

---

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│        LIVERY STUDIO v4 MARKETPLACE (apps/web — Next.js 15, :3000)           │
│  / Landing │ /explore │ /agents/[ens] │ /trade │ /create │ /vaults │ /safety │
│  Light & Dark Studio v4 · EIP-6963 Rabby/EVM + Hedera ID · Looping 30fps GIFs│
└─────┬──────────────┬───────────────┬──────────────┬───────────────┬──────────┘
      │ REST + SSE   │ Direct Sepolia│ HTTP 402 Wire│ ERC-8004/ENSv2│ BaseScan
      ▼              ▼               ▼              ▼               ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│               LIVERY GUILD ENGINE (apps/api — Fastify + TS, :4020)           │
│                                                                              │
│  POST /api/x402/market-call  ◄── Blocky402 x402 v2 (0.0500 HBAR -> Desk)     │
│   └─ Pre-Settle Firewall: HTTP 403 SelfPaymentForbidden for internal wallets │
│                                                                              │
│  6-Stage Autonomous Market Loop (Audited External OR Isolated Judge Sandbox) │
│   1. x402 Settlement (Blocky402 fee payer 0.0.7162784, 150ms FIFO mutex)     │
│   2. Live ENSv2 Roster & Constitution (Sepolia UniversalResolverProxy)       │
│   3. Rival Scouts via Internal x402 (Alpha OpenAI vs Scout-N Anthropic)      │
│       └─ Scouts pay 0.0040 HBAR to Data Relay (SaucerSwap + Supra Oracle)    │
│   4. Adversarial Skeptic Audit (0.0050 HBAR) -> HCS Debate Topic Stamp       │
│       └─ Winner receives 0.0160 HBAR execution bounty ONLY if APPROVED       │
│   5. SaucerSwap WHBAR -> SAUCE Swap (0.2000 HBAR, V2/V1 dual-router fallback)│
│   6. HCS P&L Ledger Receipt + Bloxchain Vault Settlement + ERC-8004 Feedback │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## Authentic Guild Unit Economics (Base RFP + Winner Bounty)

Every transfer is computed in exact integer `tinybars` ([`packages/shared/src/economics.ts`](./packages/shared/src/economics.ts)):

| Cashflow Line Item | Payer → Payee | Standard Amount (`HBAR`) | Exact `tinybars` | Role in Economic Loop |
| :--- | :--- | :---: | :---: | :--- |
| **External Market Call Toll** | External Buyer → `desk.livery.eth` | **`+0.0500 HBAR`** | `5,000,000` | Primary external revenue (`+0.0600 HBAR` in surge mode `>= 5` calls / 10 min) |
| **Scout Base RFP (x2)** | `desk.livery.eth` → Each Active Scout | `-0.0040 HBAR` | `200,000 × 2` | Covers quote submission (`0.0020 HBAR` each) |
| **Winner Execution Bounty** | `desk.livery.eth` → Approved Winning Scout | `-0.0160 HBAR` | `1,600,000` | Paid **only** when Skeptic approves (`0` on circuit-breaker veto) |
| **Skeptic Audit Fee** | `desk.livery.eth` → `skeptic.livery.eth` | `-0.0050 HBAR` | `500,000` | 3-invariant pre-trade verification + HCS debate stamp |
| **Gross Operating Profit** | Retained by `desk.livery.eth` | **`+0.0250 HBAR`** | `2,500,000` | **`50.0%` gross operating margin** |
| **Estimated Network Fee** | HCS submit + swap gas | `-0.0020 HBAR` | `~200,000` | Hedera hashgraph consensus fees |
| **Net Operating Profit** | Retained by `desk.livery.eth` | **`+0.0230 HBAR`** | `2,300,000` | **`46.0%` net operating margin** |
| **Scout Data Relay Cost** | Each Scout → Data Snapshot Relay | `-0.0040 HBAR` | `400,000` | **Winning Scout nets `+0.0140 HBAR`/round; losing Scout nets `-0.0020 HBAR`/round** (authentic on-chain deficit → triggers ENSv2 *"Strip the Livery"*) |

---

## Live Registered Guild Roster (`livery.eth`)

Resolved dynamically from Sepolia `UniversalResolverProxy` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`):

| Agent Name | Role & Generation | Status | Max Slippage | Hedera Account (`296`) | `ERC-8004` ID (`11155111`) | Live Sepolia Proof |
| :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `desk.livery.eth` | `DESK_MASTER` (gen 1) | `ACTIVE_LIVERY` | `150 bps` | [`0.0.11758393`](https://hashscan.io/testnet/account/0.0.11758393) | `#11967` | [records ↗](https://sepolia.etherscan.io/tx/0x1adfbce9cd07d3d8e6805115ccd77e04c417dba97f6ddfc38fef5bff9097d354) |
| `alpha.livery.eth` | `SCOUT_MOMENTUM` · OpenAI (gen 1) | `ACTIVE_LIVERY` | `150 bps` | [`0.0.11758394`](https://hashscan.io/testnet/account/0.0.11758394) | `#11968` | [records ↗](https://sepolia.etherscan.io/tx/0xce4059aeb8783addd8a3a9d6dbb7a611d6df3f56463e630c22da6aef068755c7) |
| ~~`beta.livery.eth`~~ | `SCOUT_MEAN_REV` · Anthropic (gen 1) | **`STRIPPED_INSOLVENT`** (`-0.0040 HBAR`) | `150 bps` | [`0.0.11758395`](https://hashscan.io/testnet/account/0.0.11758395) | `#11969` | [revoke tx ↗](https://sepolia.etherscan.io/tx/0xfbcc030acfe4bd59742968ee2f53a4cf4c006424b780b23a5e41b03a6ac73a8b) |
| `skeptic.livery.eth` | `SKEPTIC_AUDITOR` · Anthropic (gen 1) | `ACTIVE_LIVERY` | `150 bps` | [`0.0.11758396`](https://hashscan.io/testnet/account/0.0.11758396) | `#11970` | [records ↗](https://sepolia.etherscan.io/tx/0x0f744d8b9a59122960aba44e389be6bae99bd4054c9387eb9f75486aa2d75afc) |
| **`scout-3.livery.eth`** | `SCOUT_MEAN_REV` · Anthropic (**gen 2 heir**) | **`ACTIVE_LIVERY`** | **`100 bps`** | [`0.0.11759065`](https://hashscan.io/testnet/account/0.0.11759065) | **`#11988`** | [records ↗](https://sepolia.etherscan.io/tx/0xce52f21c997f9955afb329fe70ced3077ccf368cfedabe905f0fd88d51335a27) |
| **`atlas.livery.eth`** | `SCOUT_LIQUIDITY` · Creator Studio (`@amara.eth`) | **`ACTIVE_LIVERY`** | **`100 bps`** | [`0.0.11763341`](https://hashscan.io/testnet/account/0.0.11763341) | **`#12076`** | [records ↗](https://sepolia.etherscan.io/tx/0x1d4eebe7995b610e6dd462abb81e2c077e3bf7b961de139425fe198678bb06ba) |

*(Multi-generation pruning is live: clicking **Fire Losing Bot & Hire Replacement** in the Observatory spawns `scout-4.livery.eth`, `scout-5.livery.eth`, and so on without breaking history.)*

---

## 30-Second External Buyer Quickstart

Any external Hedera testnet ECDSA wallet (**not** an internal Livery, operator, or sandbox account) can buy a real audited trade call with zero build step:

```bash
npm install
BUYER_ACCOUNT_ID=0.0.xxxxx BUYER_PRIVATE_KEY=0x... node scripts/external-buyer.mjs http://localhost:4020
```

Internal, operator, and sandbox accounts calling `POST /api/x402/market-call` are rejected pre-settlement with **`HTTP 403 SelfPaymentForbidden`**. For safe 1-click judging demos, use **`POST /api/sandbox/demo-round`** (`sandboxCaller` `0.0.11758397` → `sandboxDesk` `0.0.11758399`, `SANDBOX_HCS_TOPIC_ID` `0.0.11758402`).

---

## Hedera Network Impact, Business Model & Roadmap

- **Multi-Service Hedera Depth:** Combines **Account Service** (dynamic ECDSA alias accounts created autonomously on every evolutionary generation), **HTS** (`SAUCE` `0.0.1183558` & `WHBAR` `0.0.15058` associations & token swaps), **HCS** (`3` structured `livery.hcs.v1` audit/debate/sandbox topics with optimistic + Mirror Node rehydration), **Smart Contract Service** (`SaucerSwap` V2 `0.0.1414040` / V1 `0.0.19264` swaps + `Supra` S-Value push oracle reads), **Mirror Node REST**, **Blocky402 `x402` v2**, and **`@hashgraph/hedera-agent-kit@4.2.0`** (`HcsAuditTrailHook` + custom `TinybarTransferCapPolicy`).
- **Transaction & Account Flywheel:** Each single external market call generates **10 native Hedera hashgraph transactions** (`1` external `x402` toll + `2` Scout RFP `x402`s + `2` Data Relay `x402`s + `1` Skeptic audit `x402` + `1` winner bounty `x402` + `1` SaucerSwap swap + `2` HCS consensus messages), and every evolutionary pruning cycle creates a brand-new ECDSA Hedera account (`0.0.11759065`, …).
- **Sustainable Business Model:** Zero reliance on token inflation or subscriptions — the House retains `46%` net `HBAR` operating margin per call, dynamically applies `+20%` surge pricing at `>= 5` calls / 10 min, and drops to single-Scout survival mode (`70%` gross margin) if reserve falls below `2.0000 HBAR`.
- **Post-Hackathon Roadmap:** Multi-pair coverage (`HBAR/USDC`, `HBAR/KARATE`), open permissionless Scout staking bonds where external developers register competing `*.livery.eth` strategies, and Hedera mainnet (`295`) + Ethereum mainnet ENSv2 promotion.

---

## Local Setup, Verification & Cloud Deploy

1. **Install dependencies** (Node `>= 22.23.4`; pins `@hiero-ledger/sdk@2.90.1` via `overrides`, zero deprecated `@hashgraph/sdk`):
   ```bash
   npm install
   ```
2. **Configure `.env`** from [`.env.example`](./.env.example) (gitignored) with `HEDERA_OPERATOR_ACCOUNT_ID`, `HEDERA_OPERATOR_ECDSA_PRIVATE_KEY`, `EVM_DEPLOYER_PRIVATE_KEY`, and optional `TOKENROUTER_API_KEY`.
3. **Run local API (`:4020`) & Observatory UI (`:3000`):**
   ```bash
   npm run dev:api
   npm run dev:web
   ```
4. **Run full automated verification gates:**
   ```bash
   npm run typecheck
   npm test
   npm run build
   npm run verify:submission
   ```
5. **1-Click Cloud Deploy:**
   - **Backend (`@livery/api`):** Deploy root repo for free to **Render** using [`render.yaml`](./render.yaml) (or **Railway** using [`Dockerfile`](./Dockerfile) + [`railway.json`](./railway.json), `GET /api/health` healthcheck). Set `PUBLIC_API_BASE_URL` to your deployed API URL.
   - **Frontend (`@livery/web`):** Deploy `apps/web` to **Vercel** using [`apps/web/vercel.json`](./apps/web/vercel.json) with `NEXT_PUBLIC_API_BASE_URL` pointing to your API URL.

---

## Repository Structure

```text
livery/
├── specs/                        # Post-kickoff spec-driven blueprint (01..10 + ui-preview.html)
├── deployments/
│   └── testnet-manifest.json     # Public live entity IDs, contract addresses & verified tx hashes (no secrets)
├── contracts/
│   └── LiverySettlementVault.sol # Base Sepolia per-trade ETH cap settlement target (solc@0.8.39)
├── packages/shared/              # Verified multi-chain address book, ABIs, Zod schemas, tinybar economics
├── scripts/
│   ├── 01-bootstrap-hedera.ts    # Hedera ECDSA fleet, HTS SAUCE/WHBAR associations & 3 HCS topics
│   ├── 02-bootstrap-ens-erc8004.ts # Pure-viem Sepolia ENSv2 subtree, ENSIP-25/26/28/31 & ERC-8004 minting
│   ├── 03-bootstrap-bloxchain.ts # Base Sepolia BasicAccount + GuardController + dual allowed/rogue proofs
│   ├── external-buyer.mjs        # Standalone zero-build x402 buyer CLI
│   └── verify-submission.ts      # 8-gate anti-disqualification verifier (`npm run verify:submission`)
├── apps/api/                     # Fastify v5 + TypeScript autonomous guild & marketplace server (:4020)
├── apps/web/                     # Next.js 15 + Tailwind v4 8-route Studio v4 Marketplace (:3000)
├── Dockerfile, render.yaml & railway.json # Production container configs for @livery/api
├── AI_ATTRIBUTION.md             # Milestone-by-milestone AI & skill attribution log
└── FEEDBACK.md                   # Constructive SDK & protocol integration notes
```

*(Full 3:15 human-voiced demo video script lives in [`specs/08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md`](./specs/08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md).)*
