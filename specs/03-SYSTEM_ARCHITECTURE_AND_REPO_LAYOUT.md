# 03 — System Architecture, Monorepo Layout, Schemas & API Contracts

## 1. High-Level System Architecture

```text
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                    LIVERY GUILD OBSERVATORY (apps/web — Next.js 15 / React)            │
│  ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐ ┌───────────────────┐  │
│  │ 1. Livery Roll   │ │ 2. Counting House│ │ 3. Trading Floor │ │ 4. The Strongroom │  │
│  │ (Live Sepolia    │ │ (Audited x402    │ │ (Scout vs Skeptic│ │ (Base Sepolia     │  │
│  │  ENSv2 + ERC8004)│ │  P&L + Wire Log) │ │  + SaucerSwap V2)│ │  Bloxchain Vault) │  │
│  └────────┬─────────┘ └────────┬─────────┘ └────────┬─────────┘ └─────────┬─────────┘  │
└───────────┼────────────────────┼────────────────────┼─────────────────────┼────────────┘
            │ Dynamic viem RPC   │ REST + Live SSE    │ REST + HashScan     │ BaseScan
            ▼                    ▼                    ▼                     ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                 LIVERY GUILD ENGINE & x402 SERVER (apps/api — Fastify + TS)            │
│                                                                                        │
│  [POST /api/x402/market-call] ◄── Blocky402 Middleware (0.05 HBAR to DESK_ACCOUNT)     │
│        │  • Caller Firewall: Rejects internal/operator/sandbox wallets (403)           │
│        ▼                                                                               │
│  [HouseMasterOrchestrator]                                                             │
│    ├──► ENSv2 Live Resolver (Sepolia UniversalResolverV2 -> active Scouts + rules)     │
│    ├──► Internal x402 Client -> Scout Alpha (0.01 HBAR) & Scout Beta (0.01 HBAR)       │
│    │       └──► Scouts pay 0.002 HBAR to Data Snapshot Relay (SaucerSwap + Supra)      │
│    ├──► Internal x402 Client -> Skeptic Auditor (0.005 HBAR) -> HCS Debate Stamp       │
│    ├──► Hedera Execution Service -> SaucerSwap V2 Swap (WHBAR -> SAUCE) + HCS P&L Log  │
│    ├──► Bloxchain Vault Service -> Base Sepolia GuardController Execution / Rejection  │
│    └──► Evolutionary Referee -> ERC-8004 Feedback + ENSv2 Strip-Livery & Spawn Heir    │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Exact Monorepo Directory Structure (`npm workspaces`)

```text
livery/
├── .gitignore                        # Ignores node_modules, .env, dist, .next (commits deployments/testnet-manifest.json!)
├── .env.example                      # Exact template from 02-VERIFIED_NETWORKS_CONTRACTS_AND_ENV.md
├── package.json                      # Root npm workspaces + locked overrides (@hiero-ledger/sdk@2.90.1)
├── tsconfig.base.json                # Strict TypeScript 5.7+ config
├── README.md                         # Judge-facing README with Sponsor Verification Matrix & live explorer links
├── AI_ATTRIBUTION.md                 # Mandatory ETHGlobal 2026 AI attribution log
├── FEEDBACK.md                       # Ready for Uniswap fallback if triggered (and helpful engineering notes)
├── specs/                            # Committed copy of all 13 Livery-Blueprint files (01..10, README, prompt, ui-preview.html)
├── deployments/
│   └── testnet-manifest.json         # Auto-written by bootstrap scripts: real accounts, HCS topics, ENS domain, Vault, tx hashes
├── packages/
│   └── shared/                       # Shared Zod + TypeScript schemas, constants, Explorer link builders
│       ├── package.json
│       └── src/
│           ├── addresses.ts          # All verified contract addresses & chain configs from Spec 02
│           ├── schemas.ts            # Canonical Zod/TS types shared by API, scripts, and Web UI
│           └── explorers.ts          # HashScan, Sepolia Etherscan, and BaseScan deep-link formatters
├── scripts/
│   ├── 01-bootstrap-hedera.ts        # Creates 5 sub-accounts, associates SAUCE, creates 3 HCS topics
│   ├── 02-bootstrap-ens-erc8004.ts   # Registers <domain>.eth + 4 subnames on Sepolia, sets ENSIP-25/26/28/31 & ERC-8004 IDs
│   ├── 03-bootstrap-bloxchain.ts     # Deploys Base Sepolia Governed Account + runs initial Allowed & Rejected proof txs
│   ├── external-buyer.mjs            # Standalone 5-line copy-paste script for fellow ETHGlobal hackers to buy a live call
│   └── verify-submission.ts          # Automated 11-gate submission & anti-DQ verifier (`npm run verify:submission`)
└── apps/
    ├── api/                          # Fastify + TypeScript Autonomous Guild Server (:4020)
    │   ├── package.json
    │   └── src/
    │       ├── index.ts              # Server bootstrap, CORS, SSE hub, health & manifest routes
    │       ├── hedera/
    │       │   ├── client.ts         # @hiero-ledger/sdk@2.90.1 ECDSA client factory
    │       │   ├── x402.ts           # Blocky402 server verification + @x402/hedera buyer wrapper + self-pay firewall
    │       │   ├── hcs-ledger.ts     # HCS P&L + Debate publisher + Mirror Node reader
    │       │   ├── market-feeds.ts   # Live SaucerSwap REST + Supra on-chain reader (zero Pyth Hermes)
    │       │   └── saucerswap.ts     # TokenAssociate check + SaucerSwap V2 SwapRouter execution
    │       ├── ens/
    │       │   ├── resolver.ts       # Live Sepolia UniversalResolverV2 reader (ENSIP-25/26/28/31)
    │       │   └── evolution.ts      # On-chain stripLivery() + spawnReplacementScout() + ERC-8004 giveFeedback()
    │       ├── vault/
    │       │   ├── bloxchain.ts      # @bloxchain/sdk@2.0.2 Base Sepolia allowed settlement + rogue attack rejection
    │       │   └── uniswap-backup.ts # Clean Saturday 12:00 UTC fallback module (@uniswap/universal-router-sdk)
    │       └── agents/
    │           ├── scouts.ts         # Deterministic Momentum & Mean-Reversion math + bounded optional LLM rationale
    │           ├── skeptic.ts        # Deterministic number-hallucination, staleness & slippage auditor
    │           └── orchestrator.ts   # Full 6-stage Audited vs Sandbox execution coordinator
    └── web/                          # Next.js 15 (App Router) + Tailwind v4 5-View Observatory (:3000; see Specs 07, 09 & ui-preview.html)
        ├── package.json
        └── src/
            ├── app/
            │   ├── globals.css       # Obsidian Atelier (#0C0C0E) & Warm Vellum (#F7F6F2) tokens from Spec 09
            │   ├── layout.tsx        # Plus Jakarta Sans + JetBrains Mono (tabular-nums) + ThemeProvider
            │   └── page.tsx          # 228px Sidebar + 5-View Livery Guild Observatory (Overview, Trading, Books, Roll, Vault)
            ├── components/
            │   ├── SidebarNav.tsx
            │   ├── TopHeaderBar.tsx
            │   ├── OverviewView.tsx
            │   ├── TradingFloorView.tsx
            │   ├── CountingHouseView.tsx
            │   ├── WireInspectorDrawer.tsx
            │   ├── LiveryRollView.tsx
            │   ├── EnsRecordSheet.tsx
            │   ├── StrongroomView.tsx
            │   └── ExternalBuyerModal.tsx
            └── lib/
                ├── ens-live.ts       # Direct browser/client Sepolia viem reads (proves zero hard-coded ENS data!)
                └── api-client.ts     # Typed API + EventSource SSE hook
```

---

## 3. Canonical Shared TypeScript Data Contracts (`packages/shared/src/schemas.ts`)

Use these exact structures so backend, bootstrap scripts, and frontend stay 100% aligned:

```typescript
export type AgentRole = 'DESK_MASTER' | 'SCOUT_MOMENTUM' | 'SCOUT_MEAN_REV' | 'SKEPTIC_AUDITOR';
export type LiveryStatus = 'ACTIVE_LIVERY' | 'STRIPPED_INSOLVENT' | 'STRIPPED_SLASHED';

export interface AgentLiveryCard {
  ensName: string;                    // e.g. "alpha.livery.eth" — ALWAYS resolved live from Sepolia
  role: AgentRole;
  status: LiveryStatus;
  erc8004AgentId: string;             // Token ID in 0x8004A818...
  reputationScore: number;            // 0..100 from ERC-8004 ReputationRegistry + rolling ledger
  hederaAccountId: string;            // e.g. "0.0.5432199"
  evmAddress: `0x${string}`;          // Bound via ENSIP-28 EIP-712 consent signature
  ensip26Context: string;             // Live ENSIP-26 'agent-context' JSON/text
  ensip26Endpoint: string;            // Live ENSIP-26 'agent-endpoint[web]'
  ensip31PaymentPref: string;         // Live ENSIP-31 'payment-preference' hex
  maxSlippageBps: number;             // Parsed from ENSv2 operational constitution text record
  earnedHbar: number;                 // Summed from Hedera Mirror Node / HCS ledger
  spentHbar: number;
  netPnlHbar: number;
  resolvedAtBlock?: string;           // Live Sepolia block provenance (see Spec 10)
  lineage?: {
    predecessor?: string;             // ENSv2 'livery.predecessor' (e.g. "beta.livery.eth")
    replacedBy?: string;              // ENSv2 'livery.replacedBy' (e.g. "scout-3.livery.eth")
    generation?: number;
  };
}

export interface LiveMarketSnapshot {
  fetchedAtIso: string;
  hbarUsd: number;                    // Live from SaucerSwap API
  sauceUsd: number;                   // Live from SaucerSwap API
  hbarSauceRatio: number;             // Computed deterministically: hbarUsd / sauceUsd
  supraReferenceRaw?: string;         // Live on-chain read from 0x6Cd59830...
  rollingMomentumBps: number;
  estimatedSlippageBps: number;
  sourceUrl: string;
}

export interface ScoutProposal {
  scoutEns: string;
  strategy: 'MOMENTUM' | 'MEAN_REVERSION';
  action: 'SWAP_WHBAR_TO_SAUCE' | 'HOLD_WHBAR';
  recommendedAmountHbar: number;
  confidenceBps: number;              // 0..10000
  snapshot: LiveMarketSnapshot;       // Exact grounded numbers
  rationale: string;                  // Grounded 2-sentence thesis
  x402PaymentTxId: string;            // HashScan tx ID of Desk -> Scout 0.01 HBAR payment
  dataFeedCostTxId: string;           // HashScan tx ID of Scout -> Data Relay 0.002 HBAR payment
}

export interface SkepticAuditVerdict {
  skepticEns: string;
  winningScoutEns: string;
  decision: 'APPROVED' | 'VETOED';
  checks: {
    numbersMatchLiveFeed: boolean;
    slippageWithinConstitution: boolean;
    feedFreshUnder120s: boolean;
  };
  critique: string;
  x402AuditFeeTxId: string;           // Desk -> Skeptic 0.005 HBAR tx ID
  hcsTopicId: string;
  hcsSequenceNumber: number;
  hashScanTopicUrl: string;
}

export interface VaultGuardrailReceipt {
  mode: 'ALLOWED_SETTLEMENT' | 'BLOCKED_ROGUE_DRAIN';
  chainId: 84532;
  governedAccount: `0x${string}`;
  targetAddress: `0x${string}`;
  requestedValueWei: string;
  onChainOutcome: 'EXECUTED' | 'REVERTED_BY_GUARD_CONTROLLER';
  txHash: `0x${string}`;
  baseScanUrl: string;
  timestampIso: string;
}

export interface EvolutionPruningReceipt {
  firedScoutEns: string;
  reason: string;
  revokeSepoliaTxHash: `0x${string}`;
  spawnedHeirEns: string;
  spawnSepoliaTxHash: `0x${string}`;
  erc8004FeedbackTxHash: `0x${string}`;
  sepoliaExplorerUrls: string[];
  resolverDiff?: Array<{ key: string; before: string; after: string }>;
  timestampIso: string;
}

export interface RoundAuditBundle {
  schema: 'livery.audit-bundle.v1';
  roundId: string;
  mode: 'AUDITED_EXTERNAL' | 'JUDGE_SANDBOX';
  snapshot: LiveMarketSnapshot;
  proposals: ScoutProposal[];
  skepticVerdict: SkepticAuditVerdict;
  saucerSwapTxUrl?: string;
  vaultReceipt?: VaultGuardrailReceipt;
  completedAtIso: string;
}
```

---

## 4. Complete Backend HTTP, `x402` & `SSE` API Specification (`apps/api`)

| Method & Route | Auth / Payment | Purpose & Behavior |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns live connectivity status for Hedera Testnet, Sepolia ENSv2, Base Sepolia Bloxchain, and active manifest summary. |
| `GET /api/manifest` | Public | Returns public deployed addresses, HCS topic IDs, ENSv2 parent domain, and pre-verified transaction links from `deployments/testnet-manifest.json`. |
| `POST /api/x402/market-call` | **`HTTP 402` (`0.05 HBAR` via `Blocky402` to `DESK_HEDERA_ACCOUNT_ID`)** | **Primary Audited External Endpoint.** First request without `PAYMENT-SIGNATURE` returns `402 Payment Required` + `x402` v2 payment spec + wire metadata. Retried request verifies payer is **NOT** in internal wallet blocklist (`403 SelfPaymentForbidden`), settles `0.05 HBAR` via `Blocky402`, runs the full 6-stage Scout + Skeptic + SaucerSwap + HCS P&L loop, and returns `MarketCallResponse`. |
| `POST /api/x402/scout/:scoutId` | Internal `HTTP 402` (`0.01 HBAR`) | Paid by `desk.<domain>.eth` via `@x402/fetch` to hire each active Scout. |
| `GET /api/x402/internal/market-snapshot` | Internal `HTTP 402` (`0.002 HBAR`) | Paid by Scouts to acquire live SaucerSwap + Supra snapshot (proving Scouts both earn and spend). |
| `POST /api/x402/skeptic/audit` | Internal `HTTP 402` (`0.005 HBAR`) | Paid by `desk.<domain>.eth` to Skeptic to audit & stamp HCS verdict. |
| `POST /api/sandbox/demo-round` | Public (Single-flight attach + 15s cooldown) | **Strictly Isolated 1-Click Judge Demo.** Accepts optional `{ simulateSlippageStress?: boolean }` (see [`./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)); executes the live loop using `SANDBOX_CALLER` -> `SANDBOX_DESK` and `SANDBOX_HCS_TOPIC_ID` without touching the audited P&L ledger, and caches `RoundAuditBundle` (`GET /api/rounds/:roundId/audit-bundle`). |
| `GET /api/ledger/audited` | Public | Queries Hedera Mirror Node for `DESK_HEDERA_ACCOUNT_ID` + `AUDITED_HCS_LEDGER_TOPIC_ID` messages, returning real external revenue, subcontract costs, net profit, and HashScan links. |
| `POST /api/vault/test-allowed` | Public (Rate-limited) | Executes a real within-policy action through the Base Sepolia Bloxchain Governed Account and returns the confirmed BaseScan `EXECUTED` receipt. |
| `POST /api/vault/test-rogue` | Public (Rate-limited) | Simulates a prompt-injected agent attempting an unauthorized transfer to `0x000000000000000000000000000000000000dEaD` above cap; captures the real Base Sepolia on-chain `GuardController` rejection receipt! |
| `POST /api/evolution/prune` | Public / Admin-guarded | Runs the Referee evaluation: revokes the underperforming Scout's `ENSv2` subname status on Sepolia, updates `ERC-8004` reputation, and registers `scout-N.<domain>.eth`. |
| `GET /api/events/stream` | Public (`text/event-stream`) | Real-time `SSE` stream pushing `X402_CHALLENGE`, `X402_SETTLED`, `SCOUT_PROPOSAL`, `SKEPTIC_VERDICT`, `SAUCERSWAP_EXECUTED`, `VAULT_GUARDRAIL`, and `LIVERY_EVOLUTION` events straight to the 4-pane UI! |
