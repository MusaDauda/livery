# 01: Product Specification, Multi-Agent Loop & Economic Model

## 1. Core Thesis: Why `Livery` Wins #1 Overall

95% of hackathon submissions at AI x Crypto events build a **single chatbot connected to a wallet**, which fails both economically (it only *spends* money, never *earns* it) and securely (one bad hallucination or prompt injection drains the wallet).

**`Livery`** is an **autonomous multi-agent trading and intelligence guild** modeled on London's historic Livery Companies:
1. **Every agent is an independent economic unit** with its own **Hedera account**, its own **ENSv2 work license (`*.livery.eth`)**, and its own **`ERC-8004` public reputation score**.
2. **Real two-sided unit economics:** The House Master (`desk.livery.eth`) sells verified market calls to outside agents and developers behind an **`x402` (`HTTP 402 Payment Required`)** tollbooth, uses part of each fee to subcontract competing **Scout** agents and an adversarial **Skeptic** auditor via internal `x402` micro-payments, and retains a verifiable **`+46%` to `+50%` net operating margin** on the Hedera hashgraph distributed ledger.
3. **Adversarial intelligence + real DeFi action:** Competing Scouts analyze real live prices from **SaucerSwap** and **Supra**; the **Skeptic** stress-tests the winning call and logs the entire debate onto **Hedera Consensus Service (`HCS`)**; and approved calls trigger a real **`WHBAR -> SAUCE`** swap on **SaucerSwap V2** plus guarded settlement recording inside a **Bloxchain Governed Vault** on **Base Sepolia**.
4. **On-chain Darwinian accountability ("Stripping the Livery"):** Unprofitable or inaccurate Scouts lose their `ENSv2` badge and permissions on-chain, and a newly parameterized heir (`scout-N.livery.eth`) is automatically spawned into the guild subtree with verifiable parent-heir lineage records.

---

## 2. The Four Autonomous Guild Roles

| Role | Default ENSv2 Subname | Own Accounts | Earns From | Spends On | Core Responsibility |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. House Master (Desk Manager)** | `desk.<parent>.eth` | Hedera `DESK_ACCOUNT_ID` + Base Sepolia Broadcaster EOA | External buyers (`0.05 HBAR` per `/api/x402/market-call` via `Blocky402`) | Pays active Scouts (`0.01 HBAR` each) + Skeptic (`0.005 HBAR`) via `x402`; pays tiny HCS/SaucerSwap fees | Orchestrates RFQs, subcontracts Scouts & Skeptic, executes approved SaucerSwap V2 swaps, submits Bloxchain Vault actions, maintains `+0.025 HBAR` gross margin per call. |
| **2. Momentum Scout** | `alpha.<parent>.eth` | Hedera `ALPHA_ACCOUNT_ID` + Sepolia EOA | Paid `0.01 HBAR` per quote by `desk.<parent>.eth` via `x402` | Pays `0.002 HBAR` per round to Data Oracle Relay (`x402`) for live SaucerSwap/Supra snapshot | Computes short-window momentum, volume-weighted spread, and trend-continuation signal (`SWAP_WHBAR_TO_SAUCE` or `HOLD_WHBAR`) with bounded LLM rationale. |
| **3. Mean-Reversion Scout** | `beta.<parent>.eth` *(pruned & replaced by `scout-3` when unprofitable)* | Hedera `BETA_ACCOUNT_ID` + Sepolia EOA | Paid `0.01 HBAR` per quote by `desk.<parent>.eth` via `x402` *(only when hired; skipped/fired if reputation drops below floor)* | Pays `0.002 HBAR` per round to Data Oracle Relay (`x402`), plus optional aggressive-fee mode to trigger natural loss for pruning demo | Computes z-score deviation between SaucerSwap pool mid-price and Supra reference price, proposing contrarian mean-reversion entries. |
| **4. Skeptic Auditor** | `skeptic.<parent>.eth` | Hedera `SKEPTIC_ACCOUNT_ID` + Sepolia EOA | Paid `0.005 HBAR` per audit by `desk.<parent>.eth` via `x402` | Pays `~0.0001 USD` Hedera `HCS` consensus fee to stamp the immutable debate & P&L audit record | Independently re-fetches SaucerSwap pool liquidity/slippage & Supra price staleness; vetoes hallucinated numbers, excessive slippage, or stale feeds. |

*(Note: Including the lightweight internal **Data Feed Relay** endpoint `GET /api/x402/internal/market-snapshot` priced at `0.002 HBAR` ensures that **even individual Scout accounts** demonstrably both **earn** `0.01 HBAR` and **spend** `0.002 HBAR` on HashScan, while `desk.<parent>.eth` earns `0.05 HBAR` from external counterparties and spends `0.025 HBAR` subcontracting Scouts + Skeptic.)*

---

## 3. Exact Verified Unit Economics (Hedera *Most Profitable Agent* Math)

Every number below uses native **`HBAR`** (`asset: '0.0.0'` in `@x402/hedera` / `Blocky402`, where `1 HBAR = 100,000,000 tinybars`):

### Per-Call Cashflow Statement for `desk.<parent>.eth`
| Line Item | Counterparty | Mechanism | Amount (`HBAR`) | Amount (`tinybars`) | Verifiable On |
| :--- | :--- | :--- | ---: | ---: | :--- |
| **Gross Revenue** | **External Buyer Agent / Fellow Hacker** *(NEVER builder's own wallets)* | `HTTP 402` via `Blocky402` (`POST /api/x402/market-call`) | **`+0.0500 HBAR`** | `+5,000,000` | HashScan Transfer + `AUDITED_HCS_LEDGER_TOPIC_ID` |
| **Subcontract Cost #1** | `alpha.<parent>.eth` (Scout 1) | Internal `HTTP 402` via `Blocky402` (`POST /api/x402/scout/alpha`) | `-0.0100 HBAR` | `-1,000,000` | HashScan Transfer + `AUDITED_HCS_LEDGER_TOPIC_ID` |
| **Subcontract Cost #2** | `beta.<parent>.eth` or `scout-N.<parent>.eth` (Scout 2) | Internal `HTTP 402` via `Blocky402` (`POST /api/x402/scout/beta`) | `-0.0100 HBAR` | `-1,000,000` | HashScan Transfer + `AUDITED_HCS_LEDGER_TOPIC_ID` |
| **Subcontract Cost #3** | `skeptic.<parent>.eth` (Auditor) | Internal `HTTP 402` via `Blocky402` (`POST /api/x402/skeptic/audit`) | `-0.0050 HBAR` | `-500,000` | HashScan Transfer + `AUDITED_HCS_LEDGER_TOPIC_ID` |
| **Hedera Network Fees** | Hedera Network (`HCS` log + optional `SaucerSwap` micro-swap gas) | `@hiero-ledger/sdk` native tx fees | `~ -0.0020 HBAR` | `~ -200,000` | HashScan Transaction Receipt |
| **NET OPERATING PROFIT** | Retained in `DESK_HEDERA_ACCOUNT_ID` | Self-sustaining positive margin | **`+0.0230 HBAR`** *(**`~46%` Net Margin**)* | **`+2,300,000`** | Mirror Node Balance Delta + HCS Ledger |

### Adaptive Pricing & Graceful Self-Preservation (Bonus Hedera Criterion)
`desk.<parent>.eth` implements dynamic balance-aware pricing:
- **Healthy Reserve (`balance >= 5 HBAR`):** Standard external price `0.05 HBAR`; hires 2 Scouts + 1 Skeptic.
- **High-Demand Surge (`>= 5 calls in 10 mins`):** Automatically raises external `x402` tollbooth price by `+20%` (`0.06 HBAR`) to maximize guild margin.
- **Low-Balance Survival Mode (`balance < 2 HBAR`):** Cuts subcontracting to only the single highest-`ERC-8004`-reputation Scout (`-0.01 HBAR` instead of `-0.02 HBAR`) so operating margin rises to `+70%` without requiring an owner top-up.

---

## 4. End-to-End Execution Lifecycle (Single Causal Loop)

Every market round executes **6 deterministic stages** in `8` to `14` seconds, streaming live stage transitions over `SSE` (`/api/events/stream`) to the Observatory UI:

```text
[External Buyer / Sandbox Caller]
       |
       v  (1) HTTP POST /api/x402/market-call  --> 402 Challenge --> Blocky402 Settlement (+0.05 HBAR)
[House Master: desk.livery.eth]
       |  * Resolves active Scout roster & ENSIP-26 endpoints LIVE from Ethereum Sepolia ENSv2
       |  * Rejects self-payments on audited route (caller != operator/internal wallets)
       v  (2) Parallel x402 Subcontract Calls (-0.01 HBAR each)
+------------------------------+------------------------------+
v                              v                              |
[Momentum Scout: alpha]        [Mean-Reversion Scout: beta]   |
* Pays 0.002 HBAR for live     * Pays 0.002 HBAR for live     |
  SaucerSwap + Supra snapshot    SaucerSwap + Supra snapshot  |
* Returns signed Proposal A    * Returns signed Proposal B    |
+--------------+---------------+--------------+---------------+
               v  (3) Desk picks higher confidence x reputation proposal; calls Skeptic (-0.005 HBAR)
       [Skeptic Auditor: skeptic.livery.eth]
               |  * Verifies zero hallucinated prices vs live SaucerSwap/Supra feed
               |  * Checks pool liquidity, slippage <= maxSlippageBps (from ENSv2 constitution), staleness <= 120s
               |  * Publishes structured Debate + P&L Envelope to Hedera HCS (returns sequenceNumber + HashScan URL)
               v
       +-------+----------------------------------------------+
       | IF APPROVED BY SKEPTIC:                              | IF VETOED BY SKEPTIC:
       v                                                      v
(4A) Execute micro-swap (e.g. 0.2 HBAR WHBAR->SAUCE)   (4B) Hold treasury capital safely (HOLD_WHBAR);
     on SaucerSwap V2 Router (Hedera Testnet 296)           penalize inaccurate Scout score;
     + Submit ALLOWLISTED execution record on               return defensive HOLD signal +
     Bloxchain Governed Vault (Base Sepolia 84532)          verified HCS Skeptic veto receipt
       +-------+----------------------------------------------+
               v  (5) Referee Evaluation & ERC-8004 Feedback
       [Livery Referee]
               |  * Scores each Scout's directional call & cost-efficiency
               |  * Writes giveFeedback() to ERC-8004 ReputationRegistry (0x8004B663...)
               v  (6) Evolutionary Pruning ("Strip the Livery": Auto or 1-Click Trigger)
       * If any Scout's net P&L < 0 or rolling score < 40/100:
         1. Revoke losing Scout's ENSv2 subname record (`status=STRIPPED_INSOLVENT`, clear endpoint & active role bit)
         2. Register new mutated Scout subname (`scout-3.<parent>.eth`) on Sepolia ENSv2 + ERC-8004 with lineage pointers
         3. Emit live `LIVERY_EVOLUTION` event with Sepolia Etherscan tx hashes
```

---

## 5. Deterministic Anti-Hallucination & Fallback Reasoning Design

Judges penalize projects that crash if an external OpenAI or Anthropic API rate-limits during judging or if an LLM invents fake prices:

1. **Deterministic Quantitative Core First:**
   - Live `HBAR/USD`, `SAUCE/USD`, `WHBAR/SAUCE` ratio, 5-sample rolling momentum bps, volatility bps, and Supra oracle reference price are computed in **100% deterministic TypeScript math** from live HTTP and RPC responses *before* any LLM prompt runs.
   - Any numeric field in `ScoutProposal` (`hbarUsd`, `sauceUsd`, `hbarSauceRatio`, `estimatedSlippageBps`, `confidenceBps`) is populated **exclusively from the deterministic math struct**, never parsed blindly from free-form LLM prose.
2. **Proposal Ranking Formula (`HouseMasterOrchestrator`):**
   - `desk.<parent>.eth` scores competing Scout proposals deterministically by `effectiveScore = confidenceBps * (reputationScore / 100)`. A high-reputation Scout (`91/100`) outranks an erratic Scout (`38/100`) even if the erratic Scout claims high confidence.
3. **Optional LLM Thesis Enricher + Hard `3,500ms` Timeout Fallback:**
   - If `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` is configured in `.env`, Scouts and Skeptic generate concise 2-sentence institutional rationales referencing the exact verified numbers (`AbortSignal.timeout(3500)`).
   - If no LLM key is set, or if an LLM provider times out above `3,500ms`, a deterministic template synthesizer builds data-grounded rationales directly from the live metrics (`thesisSource: 'DETERMINISTIC_QUANT_FALLBACK'`), keeping uptime at `100%` during async and live Monday judging.

---

## 6. Deterministic Skeptic Scorecard & Circuit-Breaker Engine

Rather than treating DEX spread spikes or stale feeds as unhandled exceptions, `skeptic.<parent>.eth` operates as a deterministic pre-trade risk gate (`apps/api/src/agents/skeptic.ts`):

| Check Key (`SkepticAuditVerdict.checks`) | Deterministic Rule | Failure Reason Code | On-Failure Outcome |
| :--- | :--- | :--- | :--- |
| **`numbersMatchLiveFeed`** | Every numeric claim in the winning Scout's snapshot and rationale matches Skeptic's independent SaucerSwap re-fetch within `<= 10 bps` (`0.10%`). | `HALLUCINATED_METRIC` | `VETOED` (`HOLD_WHBAR`), Scout penalized `-15` reputation points in `ERC-8004`. |
| **`slippageWithinConstitution`** | Pre-trade router quote (`0.2 HBAR` `WHBAR -> SAUCE`) produces `estimatedSlippageBps <= maxSlippageBps` read live from `desk.<parent>.eth`'s Sepolia ENSv2 `agent-context` (`150 bps` default). | `SLIPPAGE_EXCEEDS_CONSTITUTION` | `VETOED` (`HOLD_WHBAR`), guild treasury principal stays unexposed (`0 HBAR` swap loss). |
| **`feedFreshUnder120s`** | Snapshot age is `<= 120s` and Supra Testnet Storage (`0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917`) bytecode/feed check passes within `<= 300 bps` cross-source tolerance. | `ORACLE_STALE_OR_DIVERGENT` | `VETOED` (`HOLD_WHBAR`), circuit breaker halts swap execution and logs audit proof to `HCS`. |

When any check fails (including when a judge runs a stress-test round with `simulateSlippageStress: true` on `/api/sandbox/demo-round`), `desk.<parent>.eth` retains its `x402` revenue, skips the risky SaucerSwap swap, writes a signed `SKEPTIC_VETO_DEFENSIVE_HOLD` envelope to `HCS`, and returns a clean `HTTP 200 OK` defensive advisory with clickable HashScan proof.

---

## 7. Institutional Cold-Start, Concurrency & Replay Architecture

To operate like a real trading desk rather than a brittle prototype, the core application enforces three runtime guarantees (specified end to end in [`10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)):

1. **`< 200ms` Two-Tier Hydration (Zero Wallet Gate):** Visitors land directly in the Observatory with zero wallet-connect prompts. Tier 1 hydrates instantly from `GET /api/manifest` (serving pre-verified deployed addresses, latest HCS round receipts, and BaseScan guardrail proofs), while Tier 2 revalidates live against Sepolia `UniversalResolverV2`, Hedera Mirror Node, and Base Sepolia RPC within `< 1,500ms` with explicit freshness badges.
2. **Single-Flight Sandbox Lock (Zero Nonce Collisions):** If multiple judges click `Run Judge Sandbox Round` concurrently, `HouseMasterOrchestrator` attaches late joiners to the in-flight `SANDBOX` round's `SSE` broadcast rather than double-spending the same Hedera or Base Sepolia account nonce in parallel.
3. **Round Time-Travel & Verifiable Audit Bundles:** Every completed round stores its 6-stage state transitions (`RoundAuditBundle`, schema `livery.audit-bundle.v1`) so users can scrub step by step through any historical round and export a standalone `.json` proof bundle linking every Hedera `296`, Sepolia `11155111`, and Base Sepolia `84532` transaction hash.
