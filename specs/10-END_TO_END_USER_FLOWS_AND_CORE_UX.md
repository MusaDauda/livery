# 10: End-to-End User Flows, State Machines & Core Application Overhaul

> **Scope & Purpose:** This specification upgrades `Livery` (`*.livery.eth`) beyond static screen layout into a complete, deterministic multi-chain application. It defines all 6 end-to-end user journeys, client-server state machines, latency budgets, concurrency locks, circuit-breaker recovery paths, and verifiable Mobbin web flow precedents connecting [`01-PRODUCT_SPEC_AND_ECONOMIC_MODEL.md`](./01-PRODUCT_SPEC_AND_ECONOMIC_MODEL.md), [`03-SYSTEM_ARCHITECTURE_AND_REPO_LAYOUT.md`](./03-SYSTEM_ARCHITECTURE_AND_REPO_LAYOUT.md), [`04-HEDERA_X402_HCS_AND_DEFI_GUIDE.md`](./04-HEDERA_X402_HCS_AND_DEFI_GUIDE.md), [`05-ENSV2_FLEET_AND_ERC8004_GUIDE.md`](./05-ENSV2_FLEET_AND_ERC8004_GUIDE.md), [`06-BLOXCHAIN_VAULT_AND_UNISWAP_FALLBACK.md`](./06-BLOXCHAIN_VAULT_AND_UNISWAP_FALLBACK.md), and [`07-OBSERVATORY_UI_AND_UX_SPEC.md`](./07-OBSERVATORY_UI_AND_UX_SPEC.md).

---

## 1. Core Application Audit: 6 Gaps Resolved

Async ETHGlobal judges, sponsor engineers (Hedera, ENS, ParticleCS/Bloxchain), and fellow hackathon builders interact with `Livery` under unpredictable testnet conditions. Six structural upgrades close the gap between a brittle hackathon script and a reliable trading and governance terminal:

| # | Fragile Demo Failure Mode | Institutional Core Upgrade in `Livery` | Owning Modules |
| :---: | :--- | :--- | :--- |
| **1** | **Cold-Start Blank Screen & Wallet Gate:** Forced wallet-connect modals or `3s` empty skeletons while querying 3 testnets (`296`, `11155111`, `84532`). | **Zero-Gate `<200ms` Two-Tier Hydration:** Immediate first paint from `GET /api/manifest` paired with background `viem` Sepolia `UniversalResolverV2` and Hedera Mirror Node revalidation plus explicit block and sync-age badges. | `apps/api/src/index.ts`, `apps/web/src/lib/ens-live.ts` |
| **2** | **Opaque 12-Second Spinner & Ephemeral State:** Clicking a demo button hangs until completion, with no way to inspect prior stages or export proof. | **6-Stage SSE Pipeline, Single-Flight Lock & Time-Travel Scrubber:** Live stage stepper (`1..6`), concurrent judge attachment (zero nonce collisions), historical round scrubber, and 1-click `livery.audit-bundle.v1` `.json` download. | `apps/api/src/agents/orchestrator.ts`, `TradingFloorPane.tsx` |
| **3** | **External Buyer Friction & Accidental Self-Pay DQ:** Relative build imports break external CLI scripts; testing with an operator wallet pollutes audited revenue. | **3-Mode Buyer Sheet + `403 SelfPaymentForbidden` Firewall:** Zero-build `@x402/*` buyer script, in-browser unpaid `HTTP 402` header probe (`<300ms`), and pre-settlement internal-wallet blocklist. | `scripts/external-buyer.mjs`, `apps/api/src/hedera/x402.ts`, `ExternalBuyerModal.tsx` |
| **4** | **Unhandled Testnet Spread Spikes or LLM Timeouts:** Thin DEX ticks or slow LLM APIs throw `HTTP 500` during judging. | **Deterministic Skeptic Scorecard & `HOLD_WHBAR` Circuit Breaker:** Dual SaucerSwap `V2`/`V1` quote check, `3,500ms` LLM abort fallback to deterministic quant prose, and audited `HCS` defensive-hold receipts on veto. | `apps/api/src/agents/skeptic.ts`, `apps/api/src/hedera/saucerswap.ts` |
| **5** | **Opaque Credential Revocation:** Firing an agent runs hidden transactions without showing insolvency math, lineage, or what changed on ENSv2. | **Pre-Audit Insolvency Scorecard, Bidirectional Lineage & Resolver Diff:** Shows rolling net `HBAR` deficit and Skeptic veto rate up front, writes `livery.replacedBy` and `livery.predecessor` on Sepolia, and renders a key-by-key ENSv2 diff. | `apps/api/src/ens/evolution.ts`, `LiveryRollPane.tsx` |
| **6** | **Client-Only Reverts Swallowing On-Chain Proofs:** Standard `eth_estimateGas` aborts locally before Base Sepolia records a rejected rogue transaction. | **Two-Layer Strongroom Guardrail Flow:** Pre-flight 3-rule policy check (`simulateContract` error decode) followed by fixed-gas (`350_000n`) Base Sepolia broadcast producing real `EXECUTED` and `REVERTED_BY_GUARD_CONTROLLER` BaseScan receipts. | `apps/api/src/vault/bloxchain.ts`, `StrongroomVaultPane.tsx` |

---

## 2. Mobbin Multi-Step Flow Evidence Matrix

All 12 web flows below were retrieved via Mobbin `search_flows` (`platform: "web"`) and visually inspected across 31 full-resolution (`2400x1600`) step screenshots:

| Product & Flow | Verified Mobbin Flow URL | Take (Structural Flow Pattern Adopted) | Leave (Brand & Domain Traits Excluded) |
| :--- | :--- | :--- | :--- |
| **OKX** (*Orders*, 5 screens) | [OKX](https://mobbin.com/flows/d1e1707b-d3a0-4528-bf91-ca63bda82cf2?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Cold-arrival trading desk pre-populated with demo balance, explicit `Demo` label on primary action buttons, adjacent switch to live trading, and in-place `Order history` row insertion with a per-row `Details` trigger. | Dual manual retail buy/sell tickets, 30-row order book ladder, and floating white `Quick start` pill. |
| **Steep** (*Removing a member*, 3 screens; cold-start banner structure) | [Steep](https://mobbin.com/flows/885f5c2f-f02d-431e-825c-ad82c0ecfdc1?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Non-blocking provenance badge (`Using demo data`) paired with a secondary setup action so cold visitors inspect a populated workspace without a login wall. | Light sidebar navigation, flag emoji in team header, and unconfirmed 1-click deletion. |
| **Gemini** (*Buying an asset (limit)*, 7 screens) | [Gemini](https://mobbin.com/flows/081f84d3-fedc-45d0-9528-6257a1339c8d?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Live reference market price printed directly beneath the target price, in-place transformation into a 6-row pre-execution verification gate (`Fee`, `Total`, capital-hold rule), and timestamped key-value execution receipt. | White outer page frame, recurring-buy schedule selector, and retail asset marketing blurb. |
| **Coinbase** (*Buying crypto (BTC)*, 4 screens) | [Coinbase](https://mobbin.com/flows/1df02fe1-31f9-4176-9cd3-523d8d38d7f2?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Inline fee-formula breakdown popover, live UTC clock in the market stage footer, and zero-reload `Success!` confirmation paired with immediate `Filled` row insertion in the bottom table. | Perpetual futures `40 USDC` promotional banner and retail `Earn` / `Referral` navigation items. |
| **Coinbase** (*Orders*, 3 screens) | [Coinbase](https://mobbin.com/flows/0ff6a598-df2b-4d73-b893-d3a4bf490fc1?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Tabular `Orders / Fills / Fees` ledger header pairing status filter pills on the left with a bordered statement export button (`Visit statements`) on the right. | Empty full-page table whitespace and `Cancel all` button where settled `HCS` receipts are immutable. |
| **Mercury** (*Creating a budget*, 15 screens) | [Mercury](https://mobbin.com/flows/163a9014-36b1-4bd8-9ba1-fc0ccc370d76?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Split policy view pairing plain-English rule allowance (`Any transaction below the budget spend limit is allowed`) with a live policy summary card and segmented cap utilization bar. | Pastel lavender right background, decorative category icon picker, and employee debit card steps. |
| **Wise** (*Spending limits* & *Setting a card limit*, 8 screens) | [Wise Limits](https://mobbin.com/flows/fd6dd7fe-f5c1-4fce-a3bd-4bc7ba8956f6?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Wise Card](https://mobbin.com/flows/16145b3b-20a7-4d02-8663-0ad2df752785?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Separation between global account limits and per-actor caps, 3-item constraint list beside inputs, and explicit hard-stop rejection copy above remaining-allowance bars. | Physical card illustration, lime-green buttons, and ATM withdrawal fee rows. |
| **OpenAI Platform** (*Setting a budget*, 4 screens; rate-limit matrix structure) | [OpenAI Platform](https://mobbin.com/flows/75170e21-cbf3-4b64-8318-9350619f3e97?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Top-level cap utilization card stacked directly above a deterministic monospace parameter table, with `Playground` and `API reference` triggers in the header. | Soft-cap billing caveat (`actual costs may exceed this budget`) and token-per-minute columns. |
| **Snowflake** (*Creating a budget*, 5 screens; baseline modal structure) | [Snowflake](https://mobbin.com/flows/2a308272-9c7f-47d0-bf94-c776cf6a1104?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Printing historical baseline and projected metrics inside the governance dialog before confirmation, followed by a non-blocking top status banner and 3-column summary counters. | Light blue info callout bar and 31-day credit forecast chart. |
| **Adobe Express** (*Removing a member*, 4 screens; license reassignment sequence) | [Adobe Express](https://mobbin.com/flows/b5d836a3-42e5-4324-b9f7-3080d26c7b74?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Pre-revocation impact confirmation stating immediate access loss, preservation of historical records, and license slot reassignment before the red confirm action, plus in-place roster count update. | Consumer template gallery backdrop and complete removal of the historical row from the table. |
| **Notion** (*Removing a member*, 6 screens; capability menu & reason capture) | [Notion](https://mobbin.com/flows/8449d0f1-05f5-4656-b45a-e5507e29d9c4?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Listing exact role capabilities inside the member row dropdown and recording an explicit revocation reason before updating active member counts. | Churn-survey checkboxes (`Too expensive`, `Not using it enough`). |
| **Twenty**, **Linear** & **Midday** (*Creating an API key*, 4/8/7 screens) | [Twenty](https://mobbin.com/flows/8076aeb1-ba10-4615-b7c4-4ca00dcc1095?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Linear](https://mobbin.com/flows/1f302451-fa0a-493f-8cee-7ced89ffdc83?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Midday](https://mobbin.com/flows/4e70fbe3-2fd5-4037-9029-93d9c4f9b41a?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Inline live `Send API Request` playground launcher (`Twenty`), explicit caller-attribution rule + bottom-right green copy toast (`Linear`), and 3-way segmented mode switch inside a centered modal (`Midday`). | Light-mode settings forms, OAuth app sections, and static 30-day bearer tokens. |

---

## 3. Flow 1: Cold Arrival, `<200ms` Hydration & Freshness State Machine

**Actor:** Async ETHGlobal screening judge, ENS/Hedera/Bloxchain partner judge, or external visitor opening the public hosted URL in an incognito browser window (`0` connected wallets, `0` local storage).

**Structural Precedent:** Open directly onto the populated trading and governance workspace with zero authentication gate, an explicit sandbox label on the interactive demo trigger, and non-blocking provenance badges showing whether each region displays cached manifest data or live-verified chain state.
References: [OKX](https://mobbin.com/flows/d1e1707b-d3a0-4528-bf91-ca63bda82cf2?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Steep](https://mobbin.com/flows/885f5c2f-f02d-431e-825c-ad82c0ecfdc1?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

### Step-by-Step Sequence & Hydration State Machine

```text
[Browser GET /]
   |
   +--> Tier 1 (0ms..200ms): Fetch GET /api/manifest (in-memory cached testnet-manifest.json + latest rounds)
   |      * Renders full 4-region Observatory immediately (0 blank skeletons, 0 layout shift)
   |      * Top bar pills show: [Hedera 296: Hydrated] [Sepolia 11155111: Hydrated] [Base 84532: Hydrated]
   |
   +--> Tier 2 (200ms..1,400ms, Parallel Revalidation):
          |-- (A) Browser viem ens-live.ts -> Sepolia UniversalResolverV2 (0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe)
          |       Resolves <parent>.eth livery.roster + ENSIP-25/26/28/31 + getBlockNumber()
          |       Updates pill -> [Sepolia #7891234 * Live]
          |-- (B) GET /api/ledger/audited -> Hedera Mirror Node + optimistic HCS ring buffer
          |       Updates pill -> [Hedera 296 * Mirror 2s ago]
          |-- (C) GET /api/health -> Base Sepolia block & Bloxchain Governed Account check
          |       Updates pill -> [Base Sepolia #21450912 * Live]
          +-- (D) EventSource(/api/events/stream) -> Connected (auto-reconnects on 3s backoff)
```

### Edge & Degraded States
1. **Single-Chain Public RPC Slowdown (`> 2,500ms`):** If `ethereum-sepolia-rpc.publicnode.com` spikes, `ens-live.ts` fails over automatically to `https://rpc.sepolia.org` via `viem` `fallback()`. If both time out at `3,500ms`, the Sepolia status pill turns amber (`Sepolia: Cached Manifest Snapshot [Retry]`) while Hedera and Base Sepolia remain green and interactive.
2. **Zero Wallet Prompt Guarantee:** Neither `window.ethereum` nor WalletConnect is invoked on load or during Judge Sandbox execution. Judges never approve a browser extension popup to verify the app.

---

## 4. Flow 2: Judge 1-Click Sandbox Execution, Round Replay & Audit Bundle Export

**Actor:** Judge clicking `Run Judge Sandbox Round` in the top command bar, or scrubbing through previously executed Audited and Sandbox rounds.

**Structural Precedent:** Keep the market stage visible while advancing inline verification states, confirm completion in place while inserting the settled row directly into the bottom ledger without page reload, and place a bordered audit export button in the ledger header.
References: [Gemini](https://mobbin.com/flows/081f84d3-fedc-45d0-9528-6257a1339c8d?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Coinbase](https://mobbin.com/flows/1df02fe1-31f9-4176-9cd3-523d8d38d7f2?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Coinbase](https://mobbin.com/flows/0ff6a598-df2b-4d73-b893-d3a4bf490fc1?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

### 6-Stage Execution State Machine (`POST /api/sandbox/demo-round` + `SSE`)

| Stage | SSE Event Name | Target Latency | Live On-Chain / Protocol Action | Visible UI State Change |
| :---: | :--- | :---: | :--- | :--- |
| **1** | `X402_CHALLENGE` -> `X402_SETTLED` | `0.0s - 1.8s` | `SANDBOX_CALLER` hits sandbox tollbooth, receives `HTTP 402` challenge, signs `0.05 HBAR` (`5,000,000 tinybars`), settles via `Blocky402` to `SANDBOX_DESK`. | Step 1 lights amber then green; Counting House switches to `Judge Sandbox Runs` tab (badged `Isolated from Audited P&L`) and streams the 402 handshake. |
| **2** | `ENS_ROSTER_RESOLVED` -> `SCOUT_PROPOSAL` | `1.8s - 4.5s` | `HouseMasterOrchestrator` resolves active Scouts and `maxSlippageBps` from Sepolia ENSv2, pays `0.01 HBAR` (`x402`) to each active Scout; Scouts pay `0.002 HBAR` for SaucerSwap + Supra snapshot. | Step 2 completes; competing `Momentum` (`alpha`) and `Mean-Reversion` (`beta` or `scout-3`) cards populate with live `WHBAR` and `SAUCE` prices, `confidenceBps`, and `effectiveRankScore`. |
| **3** | `SKEPTIC_VERDICT` | `4.5s - 7.0s` | Desk pays `skeptic.<parent>.eth` `0.005 HBAR` (`x402`); Skeptic runs the 3 deterministic checks (`numbersMatchLiveFeed`, `slippageWithinConstitution`, `feedFreshUnder120s`) and stamps `SANDBOX_HCS_TOPIC_ID`. | Step 3 completes; Skeptic 3-check scorecard renders checkmarks (or crimson veto reason) plus clickable `HCS Seq #<n>` HashScan link. |
| **4** | `SAUCERSWAP_EXECUTED` *(or `CIRCUIT_BREAKER_HOLD`)* | `7.0s - 10.0s` | If `APPROVED`, executes `0.2 HBAR` `WHBAR -> SAUCE` swap on SaucerSwap V2 (`0.0.1414040`, or V1 `0.0.19264` if deeper tick liquidity). If `VETOED`, holds `WHBAR` (`0 HBAR` swap risk). | Step 4 completes; swap execution bar displays exact `SAUCE` received and HashScan swap tx link (or amber `HOLD_WHBAR` capital-preservation badge). |
| **5** | `HCS_LEDGER_STAMPED` -> `VAULT_GUARDRAIL` | `10.0s - 12.2s` | Writes `livery.hcs.v1` P&L receipt (`+0.0230 HBAR` net) to HCS and submits within-cap settlement record to Base Sepolia Bloxchain Governed Account (`84532`). | Step 5 completes; new row inserts at top of `Judge Sandbox Runs` table while `Audited External P&L` totals remain untouched; Strongroom updates latest `EXECUTED` tx link. |
| **6** | `ROUND_COMPLETED` | `12.2s - 13.5s` | Referee computes directional accuracy + cost efficiency, writes `giveFeedback()` to `ERC-8004 ReputationRegistry` (`0x8004B663...`), and caches `RoundAuditBundle`. | Step 6 turns green; `Export Audit Bundle (.json)` button activates; Round Scrubber unlocks Stages `1..6` for instant replay. |

### Concurrent Judge Protection & Time-Travel Scrubber
- **Single-Flight Sandbox Attachment:** If Judge B clicks `Run Judge Sandbox Round` while Judge A's sandbox round (`round_01J...`) is at Stage 3, `/api/sandbox/demo-round` returns `HTTP 202 Accepted` (`{ attachedToInFlightRound: true, roundId, currentStage: 3 }`). Judge B's UI attaches immediately to Stage 3 of the live `SSE` stream, preventing Hedera and Base Sepolia nonce collisions. After completion, a `15s` cooldown countdown (`Ready in 15s`) prevents faucet depletion while keeping historical replay 100% interactive.
- **Historical Round Time-Travel & `.json` Export:** Selecting any row in `Audited External P&L` or `Judge Sandbox Runs` loads its `RoundAuditBundle` into the Trading Floor stage. Clicking Stages `1..6` steps backward or forward through that round's exact market snapshot, Scout math, `HTTP 402` headers, and explorer hashes, and clicking `Export Verifiable Audit Bundle (.json)` downloads `livery-round-<roundId>.json` (`schema: "livery.audit-bundle.v1"`).

---

## 5. Flow 3: External Buyer 3-Mode Onboarding & Anti-Self-Payment Firewall

**Actor:** Fellow ETHGlobal hacker in `#hedera` or `#agentic-markets`, external autonomous buyer agent, or Hedera *Most Profitable Agent* judge auditing revenue authenticity.

**Structural Precedent:** Present a centered developer modal with a 3-way segmented mode switch at the top, an interactive in-browser `Send API Request` wire probe for zero-setup verification, a line-numbered monospace CLI snippet with clipboard confirmation toast, and an explicit caller-attribution rule statement up front.
References: [Midday](https://mobbin.com/flows/4e70fbe3-2fd5-4037-9029-93d9c4f9b41a?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Twenty](https://mobbin.com/flows/8076aeb1-ba10-4615-b7c4-4ca00dcc1095?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Linear](https://mobbin.com/flows/1f302451-fa0a-493f-8cee-7ced89ffdc83?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

### Three Modes Inside `ExternalBuyerModal.tsx`

1. **Segment 1: `Fellow Hacker CLI (0.05 HBAR)`**
   - Displays the self-contained command (`BUYER_ACCOUNT_ID=0.0.xxxxx BUYER_PRIVATE_KEY=0x... node scripts/external-buyer.mjs <LIVE_API_URL>`) backed by direct `@x402/fetch`, `@x402/core`, and `@x402/hedera` imports (requiring zero local backend build).
   - Clicking `Copy Command` copies the command and triggers a bottom-right green confirmation toast (`External buyer command copied to clipboard`).
   - When the external buyer executes the command, every connected Observatory browser sees `Audited External P&L` increment live (`+0.0500 HBAR` gross revenue, `+0.0230 HBAR` net profit) via `SSE`.
2. **Segment 2: `Live HTTP 402 Wire Probe (In-Browser)`**
   - Clicking `Send Unpaid POST /api/x402/market-call` dispatches a real browser `fetch` without `PAYMENT-SIGNATURE`.
   - Within `<300ms`, the panel displays the live `HTTP 402 Payment Required` status code, response latency, and the exact `x402Version: 2` JSON challenge (`network: "hedera:testnet"`, `scheme: "exact"`, `asset: "0.0.0"`, `maxAmountRequired: "5000000"`, `payTo: DESK_HEDERA_ACCOUNT_ID`, `extra.feePayer: "0.0.7162784"`), proving the live `Blocky402` tollbooth is active without needing a wallet.
3. **Segment 3: `403 Self-Pay Firewall (Anti-DQ Proof)`**
   - Lists the active server-side blocklist (`HEDERA_OPERATOR_ACCOUNT_ID`, `DESK`, `ALPHA`, `BETA`, `SKEPTIC`, `SANDBOX_CALLER`, `SANDBOX_DESK`, and all spawned `scout-N` accounts).
   - Includes a `Verify Firewall Rule` button (or curl preview) showing the deterministic `HTTP 403 SelfPaymentForbidden` rejection returned before `Blocky402` `/settle` whenever an internal guild account attempts to call `/api/x402/market-call`, keeping `AUDITED_HCS_LEDGER_TOPIC_ID` 100% external.

---

## 6. Flow 4: Deterministic Skeptic Veto, Slippage Stress-Test & Circuit Breaker

**Actor:** Hedera *Smartest DeFi Agent* judge testing adversarial resilience, or live market round encountering wide testnet pool spread, stale data, or LLM timeout.

**Structural Precedent:** Display live reference price vs execution threshold side by side before trade execution, stack hard risk limits in a deterministic parameter table, and enforce an explicit hard-stop hold when a threshold is breached.
References: [Gemini](https://mobbin.com/flows/081f84d3-fedc-45d0-9528-6257a1339c8d?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [OpenAI Platform](https://mobbin.com/flows/75170e21-cbf3-4b64-8318-9350619f3e97?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Wise](https://mobbin.com/flows/fd6dd7fe-f5c1-4fce-a3bd-4bc7ba8956f6?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

### Interactive Stress-Test & Live Circuit-Breaker Sequence
1. **Triggering a Deterministic Veto (Natural or On-Demand Stress Test):**
   - Next to `Run Judge Sandbox Round`, a secondary `Stress-Test Tight Slippage (10 bps)` option passes `{ simulateSlippageStress: true }` to `POST /api/sandbox/demo-round` (or occurs naturally whenever SaucerSwap pool slippage exceeds `desk.<parent>.eth`'s Sepolia ENSv2 `maxSlippageBps: 150`).
2. **Skeptic 3-Check Rejection & Capital Preservation (`HOLD_WHBAR`):**
   - Stages 1 and 2 run normally (Scouts pull live SaucerSwap + Supra prices and propose `SWAP_WHBAR_TO_SAUCE`).
   - At Stage 3, `skeptic.<parent>.eth` flags `slippageWithinConstitution: false` (`reasonCode: "SLIPPAGE_EXCEEDS_CONSTITUTION"`), marks the verdict `VETOED`, and logs `SKEPTIC_VETO_DEFENSIVE_HOLD` onto `HCS` (`sequenceNumber` + HashScan link).
   - At Stage 4, `HouseMasterOrchestrator` activates the circuit breaker: `0 HBAR` of treasury principal is exposed to SaucerSwap, the inaccurate Scout receives negative `ERC-8004` feedback, and the caller receives a clean `HTTP 200 OK` defensive `HOLD_WHBAR` advisory with full `HCS` proof.
3. **LLM Timeout Resilience (`3,500ms` Budget):**
   - If `OPENAI_API_KEY` is blank or exceeds `3,500ms`, `scouts.ts` and `skeptic.ts` immediately emit deterministic quantitative rationales (`thesisSource: "DETERMINISTIC_QUANT_FALLBACK"`), badged `Quant Deterministic` in the Scout card header with zero user-facing error.

---

## 7. Flow 5: Evolutionary Governance ("Strip the Livery"), Lineage & Resolver Diff

**Actor:** ENS judge or viewer inspecting live Sepolia ENSv2 records in the Livery Roll and triggering `Strip Livery & Spawn Heir` (`POST /api/evolution/prune`).

**Structural Precedent:** Display the historical performance baseline inside the confirmation surface before acting, state the three exact governance consequences (revoked endpoint access, preserved historical audit trail, reassigned active slot), record the structured revocation reason, and update the roster in place with a non-blocking confirmation banner.
References: [Snowflake](https://mobbin.com/flows/2a308272-9c7f-47d0-bf94-c776cf6a1104?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Adobe Express](https://mobbin.com/flows/b5d836a3-42e5-4324-b9f7-3080d26c7b74?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Notion](https://mobbin.com/flows/8449d0f1-05f5-4656-b45a-e5507e29d9c4?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

### 4-Step Governance & Lineage Sequence
1. **Step 1: Live ENSv2 Inspection & Pre-Audit Insolvency Preview:**
   - Clicking any row in the Livery Roll opens the right-hand **ENSv2 Record Inspector Sheet**, querying Ethereum Sepolia `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) live from the browser (`ens-live.ts`) to display `ENSIP-25` (`ERC-8004` token ID), `ENSIP-26` (`agent-context` + `agent-endpoint[web]`), `ENSIP-28` (EIP-712 Hedera `296` consent), `ENSIP-31` (`payment-preference`), and `Sepolia Block #<n>`.
   - Clicking `Strip Livery & Spawn Heir` opens a compact pre-audit confirmation state showing *why* `beta.<parent>.eth` is insolvent (`Net Contribution: -0.0060 HBAR`, `Skeptic Approval Rate: 25% < 40% floor`, `ERC-8004 Score: 32/100 < 40 floor`) and stating the three on-chain actions:
     1. Clear `beta.<parent>.eth` `agent-endpoint[web]` and active role bit on Sepolia ENSv2 (`status: STRIPPED_INSOLVENT`).
     2. Preserve all historical `HCS` debate and `ERC-8004` reputation records permanently on-chain, setting `livery.replacedBy = "scout-3.<parent>.eth"`.
     3. Mint Generation-2 heir `scout-3.<parent>.eth` with `livery.predecessor = "beta.<parent>.eth"` and tightened constitution (`maxSlippageBps: 150 -> 100`, `zScoreEntryThreshold: 1.5 -> 2.2`).
2. **Step 2: Sequential On-Chain Sepolia Execution (`POST /api/evolution/prune`):**
   - Writes negative `giveFeedback()` to `ERC-8004 ReputationRegistry` (`0x8004B663056A597Dffe9eCcC1965A193B7388713`), executes `revokeSepoliaTxHash` on `beta.<parent>.eth`, mints and configures `scout-3.<parent>.eth` (`spawnSepoliaTxHash`), and appends `scout-3` to `<parent>.eth`'s `livery.roster` text record.
3. **Step 3: In-Place Roster Update + Before/After ENSv2 Resolver Diff:**
   - Unlike consumer SaaS tables that delete removed members, Livery keeps `beta.<parent>.eth` visible in the Livery Roll badged crimson `STRIPPED_INSOLVENT` with an inline lineage tag (`-> scout-3`), inserts `scout-3.<parent>.eth` directly below it badged emerald `ACTIVE_LIVERY (Gen 2, Rep 75)`, and re-runs browser `viem` resolution against Sepolia to confirm live on-chain state.
   - Renders the **ENSv2 Resolver Diff Card** with clickable Sepolia Etherscan links for all 3 transactions (`ERC-8004 Feedback Tx`, `Revoke Livery Tx`, `Spawn Heir Tx`).
4. **Step 4: Load-Bearing Proof on Next Market Round:**
   - On the very next Sandbox or External round, `HouseMasterOrchestrator` reads Sepolia ENSv2 live, skips `beta.<parent>.eth` (`status === "STRIPPED_INSOLVENT"`), and routes the `0.01 HBAR` `x402` subcontract fee to `scout-3.<parent>.eth`.

---

## 8. Flow 6: Strongroom Pre-Flight Policy Check + Dual Base Sepolia Guardrail Proofs

**Actor:** ParticleCS / Bloxchain judge verifying `@bloxchain/contracts@2.0.0` + `@bloxchain/sdk@2.0.2` integration on Base Sepolia (`84532`) for both 1 allowed action and 1 rejected rogue action.

**Structural Precedent:** Pair explicit plain-language spend rules and live policy card state directly above hard-cap enforcement rows so the user sees the active rule invariants before triggering allowed or blocked execution.
References: [Mercury](https://mobbin.com/flows/163a9014-36b1-4bd8-9ba1-fc0ccc370d76?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Wise](https://mobbin.com/flows/16145b3b-20a7-4d02-8663-0ad2df752785?tab=screens&utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

### Dual Green-Light / Crimson-Light Sequence (`StrongroomVaultPane.tsx`)

1. **Persistent Policy Header (Always Visible):**
   - Displays the deployed Base Sepolia `Governed Account` (`0x...`, clickable BaseScan link), `RuntimeRBAC` separation (`Owner` deployer cold key vs `Desk Broadcaster` hot requester key), `Max Value Cap: 0.001 ETH` utilization bar, and `Allowlisted Target: LiverySettlementVault.recordVerifiedTrade(bytes32,uint256)`.
2. **Action A: `Execute Approved Settlement` (`POST /api/vault/test-allowed`):**
   - **Pre-Flight Check (`<150ms`):** Marks all 3 policy rules `PASS` (`Caller = DESK_BROADCASTER`, `Target = Allowlisted Vault`, `Value = 0.0001 ETH <= 0.001 ETH`).
   - **Base Sepolia Execution (`1.5s - 3.5s`):** Submits transaction through `GuardController`, confirms `receipt.status === 'success'`, updates `latestAllowedVaultTx`, and renders the green `EXECUTED ON BASE SEPOLIA` receipt row with clickable `https://sepolia.basescan.org/tx/...` proof.
3. **Action B: `Simulate Rogue Drain Attack` (`POST /api/vault/test-rogue`):**
   - **Simulated Threat Scenario:** Compromised agent prompt injection attempting to transfer `0.5000 ETH` (`500x` cap) to unapproved sink `0x000000000000000000000000000000000000dEaD`.
   - **Layer 1 (`simulateContract` Error Decode):** Captures exact Solidity revert reason (`TargetNotWhitelisted` / `ValueExceedsCap` / `GuardRejected`) and highlights Rules 2 and 3 crimson `FAIL`.
   - **Layer 2 (Real On-Chain Rejected Receipt via `gas: 350_000n`):** Broadcasts the transaction with explicit gas limit onto Base Sepolia (`84532`) so BaseScan records an immutable on-chain reverted transaction / `ExecutionRejected` event, rendering the crimson `BLOCKED ON-CHAIN BY GUARDCONTROLLER` badge + decoded error + clickable `https://sepolia.basescan.org/tx/...` link side by side with the Allowed proof.

---

## 9. End-to-End Latency Budgets & Failure Recovery Matrix

| User Action / System Path | P50 Target | Hard Timeout | Deterministic Recovery Behavior |
| :--- | :---: | :---: | :--- |
| **Cold Page Load (`GET /` + `/api/manifest`)** | `120ms` | `500ms` | Bundled static fallback of `testnet-manifest.json` renders immediately if API container is waking; SSE reconnects automatically. |
| **Browser Live Sepolia ENSv2 Read (`ens-live.ts`)** | `650ms` | `3,500ms` | `viem` `fallback()` switches from `ethereum-sepolia-rpc.publicnode.com` to `rpc.sepolia.org`; preserves last verified Sepolia snapshot with block badge on timeout. |
| **Live Browser `HTTP 402` Wire Probe** | `180ms` | `2,000ms` | Returns exact `x402Version: 2` challenge directly from Fastify memory (`cachedBlocky402FeePayer`), zero on-chain gas required. |
| **Full 6-Stage Market Round (Audited or Sandbox)** | `9.5s` | `18.0s` | Per-step `AbortSignal.timeout`: LLM capped at `3.5s` (quant fallback), SaucerSwap REST capped at `4.5s` (`30s` cache + staleness check), router pre-quote prevents revert swaps. |
| **Strongroom Allowed or Rogue Proof (`84532`)** | `2.4s` | `12.0s` | Serialized via `baseSepoliaTxMutex` to eliminate nonce collisions; pre-executed `latestAllowedVaultTx` and `latestBlockedRogueTx` remain clickable in manifest at all times. |
| **Evolutionary Pruning & Heir Spawn (`11155111`)** | `14.0s` | `35.0s` | Streams intermediate step progress (`1/3 ERC-8004 Feedback`, `2/3 Strip ENSv2 Badge`, `3/3 Spawn Heir scout-N`); idempotent check skips already-revoked subnames on retry. |
