# 08 — Ordered Build Milestones (`M1`–`M8`), Automated Verifier, Video Script & 11-Gate Checklist

## 1. Sequential Build Milestones & Granular Git Commit Plan

Execute these 8 milestones in strict order, committing **2–4 atomic Git commits per milestone (`20+` commits total — NEVER squash!)** and updating `AI_ATTRIBUTION.md` at each step:

| Milestone | Scope | Required Verification Before Committing | Target Git Commits |
| :--- | :--- | :--- | :--- |
| **`M1` — Monorepo & Shared Contracts** | Root `package.json` (`@hiero-ledger/sdk@2.90.1` pinned + `overrides`), `.gitignore`, `.env.example`, `packages/shared` (`addresses.ts`, `schemas.ts`, `explorers.ts`), initial `AI_ATTRIBUTION.md`. | `npm install` succeeds cleanly on Node `v22+`/`v26+`; `npm run typecheck` passes `0` errors. | 3 commits |
| **`M2` — On-Chain Bootstrap Scripts** | `scripts/01-bootstrap-hedera.ts` (accounts, `SAUCE` association, 3 HCS topics), `scripts/02-bootstrap-ens-erc8004.ts` (Sepolia ENSv2 parent + 4 subnames + `ENSIP-25/26/28/31` + `ERC-8004`), `scripts/03-bootstrap-bloxchain.ts` (Base Sepolia Governed Account). | Run all 3 scripts against live testnets once `.env` keys are set; verify `deployments/testnet-manifest.json` contains real non-empty IDs/addresses/txHashes. | 3 commits |
| **`M3` — Hedera `x402`, `HCS` & `SaucerSwap` Engine** | `apps/api/src/hedera/*`: `Blocky402` server middleware + `@x402/hedera` client, self-payment `403` firewall, live SaucerSwap + Supra market feed reader, HCS envelope writer, SaucerSwap V2 swap executor, and `scripts/external-buyer.mjs`. | Integration test confirms: (a) unauthenticated `POST /api/x402/market-call` returns `HTTP 402`, (b) internal wallet gets `HTTP 403`, (c) external test wallet settles `0.05 HBAR` via `Blocky402` and logs HCS receipt. | 4 commits |
| **`M4` — Live ENSv2 Resolver & Evolutionary Referee** | `apps/api/src/ens/*`: live `UniversalResolverV2` reader, `ERC-8004` `giveFeedback()`, and `stripLiveryAndSpawnReplacement()` on Sepolia. | Integration test resolves `desk.<parent>.eth` dynamically from Sepolia and executes 1 real pruning + `scout-3` spawn cycle. | 3 commits |
| **`M5` — Bloxchain Vault Guardrails (+ Uniswap Backup)** | `apps/api/src/vault/bloxchain.ts` (`test-allowed` + `test-rogue` on Base Sepolia) + `uniswap-backup.ts` safety module. | Both `latestAllowedVaultTx` (`EXECUTED`) and `latestBlockedRogueTx` (`REVERTED_BY_GUARD_CONTROLLER`) confirmed on BaseScan! | 3 commits |
| **`M6` — Multi-Agent Orchestrator & Sandbox Isolation** | `apps/api/src/agents/*`: Momentum & Mean-Reversion Scouts, Skeptic 3-check Auditor & `HOLD_WHBAR` circuit breaker, `HouseMasterOrchestrator`, `SSE` hub, single-flight `/api/sandbox/demo-round`, and `RoundAuditBundle` replay cache (see [`./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)). | Full end-to-end round completes in `< 15s` with `0` mocked hashes and strict separation between Audited vs. Sandbox ledgers. | 3 commits |
| **`M7` — 5-View Observatory Web App** | `apps/web` matching [`./07-OBSERVATORY_UI_AND_UX_SPEC.md`](./07-OBSERVATORY_UI_AND_UX_SPEC.md), [`./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`](./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md), [`./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md), and [`./ui-preview.html`](./ui-preview.html): `SidebarNav` (`228px` + Obsidian/Vellum switch), `TopHeaderBar`, `OverviewView` (SVG cashflow chart), `TradingFloorView` (SVG market chart), `CountingHouseView` + `WireInspectorDrawer`, `LiveryRollView` + `EnsRecordSheet`, `StrongroomView`, 3-mode `ExternalBuyerModal`. | `npm run build` succeeds with `0` errors; browser check at `1280x660`, `1440x900`, and `1920x1080` confirms zero clipped text, untruncated `*.livery.eth` names, live SVG charts, and clickable Explorer/HashScan links. | 4 commits |
| **`M8` — Docs, Automated Verifier & Public Deploy** | `scripts/verify-submission.ts` (`npm run verify:submission`), judge-grade root `README.md` with Sponsor Verification Matrix, finalized `AI_ATTRIBUTION.md`, production deploy config. | `npm run verify:submission` exits **`0` (`11/11 PASS`)**; `git log --oneline` shows `20+` granular post-kickoff commits. | 3 commits |

---

## 2. Automated Anti-Disqualification Verifier (`scripts/verify-submission.ts`)

Wire `"verify:submission": "tsx scripts/verify-submission.ts"` in root `package.json`. It **MUST** programmatically check and fail (`exit 1`) on any violation of these 8 checks:

1. **Zero Secret Leak Check:** Confirms `.env` is git-ignored and zero `0x` private keys appear in `git grep`.
2. **Granular Commit Count Check:** Runs `git rev-list --count HEAD` and asserts `>= 15` commits (warns if `< 20`).
3. **Zero Mock / Placeholder Scan:** Scans `apps/` and `packages/` for unfinished placeholder comment tags (`TO` + `DO`, `FIX` + `ME`, `TB` + `D`), `0x123456`, `mockTxHash`, `sepolia.drpc.org`, `hermes.pyth.network/v2/updates/price/latest`, or `@hashgraph/sdk`.
4. **Hedera Terminology Linter:** Scans `README.md` and `apps/web/src` case-insensitively to ensure Hedera is never called a `"blockchain"` (`"Hedera" + "blockchain"` = `0` times) and `HBAR` is never pluralized (`"HBAR" + "s"` = `0` times), while `"hashgraph"` appears `>= 1` time.
5. **Live ENSv2 Resolution Probe:** Calls `https://ethereum-sepolia-rpc.publicnode.com` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) and verifies `desk.<parent>.eth` returns non-empty `agent-context` and `agent-endpoint[web]`.
6. **Live Hedera Mirror Node & Self-Payment Isolation Probe:** Queries `https://testnet.mirrornode.hedera.com/api/v1/topics/${AUDITED_HCS_LEDGER_TOPIC_ID}/messages` and verifies zero audited revenue entries originate from internal/sandbox account IDs.
7. **Live Base Sepolia Bloxchain Dual-Proof Probe:** Calls `https://sepolia.base.org` `eth_getTransactionReceipt` on both `latestAllowedVaultTx` and `latestBlockedRogueTx` in `deployments/testnet-manifest.json` and verifies both exist on-chain!
8. **Mandatory Files Check:** Verifies `README.md`, `AI_ATTRIBUTION.md`, `specs/README.md`, `specs/07-OBSERVATORY_UI_AND_UX_SPEC.md`, `specs/09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`, `specs/10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`, `scripts/external-buyer.mjs`, and `deployments/testnet-manifest.json` all exist and are non-empty.

---

## 3. Root `README.md` Required Structure (For Partner & Finalist Judges)

Generate the root `README.md` of the new repository with this exact top-level structure so busy async judges verify every bounty in **under 30 seconds**:

1. **Title, 1-Sentence Hook & Live Hosted Observatory URL** (right at line 1!).
2. **Judge & Sponsor Verification Matrix (Top Table):**
   | Partner Track | How `Livery` Integrates It | Exact Source Files & Line Links | Live Deployed Contracts / Accounts / Topics | Pre-Executed Live Explorer Proofs |
   | :--- | :--- | :--- | :--- | :--- |
   | **Hedera — Most Profitable Agent (`$7k`)** | Autonomous `desk.<domain>.eth` earns `0.05 HBAR` via `Blocky402` from external buyers, pays `0.025 HBAR` subcontracting Scouts/Skeptic (`+46%` net margin), logs P&L to `HCS`. | `apps/api/src/hedera/x402.ts`, `hcs-ledger.ts` | `DESK_ACCOUNT_ID`, `AUDITED_HCS_LEDGER_TOPIC_ID` | 3+ clickable `hashscan.io/testnet/...` links |
   | **Hedera — Smartest DeFi Agent (`$7k`)** | Multi-agent Momentum vs Mean-Reversion Scouts + Skeptic Auditor reading live SaucerSwap/Supra feeds, executing real `WHBAR->SAUCE` swaps on SaucerSwap V2 with Agent Kit v4 HCS audit hooks. | `apps/api/src/agents/*`, `saucerswap.ts` | SaucerSwap Router `0.0.1414040`, `AUDITED_HCS_DEBATE_TOPIC_ID` | Clickable SaucerSwap swap tx + HCS debate link |
   | **ENS — AI Agents with ENSv2 (`$5k`)** | Dynamic Sepolia ENSv2 guild subtree (`PermissionedRegistry` + `UniversalResolverV2`), `ENSIP-25/26/28/31` records, and on-chain evolutionary pruning (`STRIPPED` -> `scout-N` spawn). | `apps/api/src/ens/*`, `apps/web/src/lib/ens-live.ts` | `<parent>.eth`, `ERC-8004` `0x8004A818...` / `0x8004B663...` | Sepolia Etherscan registration, revoke & spawn tx links |
   | **ParticleCS / Bloxchain (`$1,750`)** | Base Sepolia Governed Account (`@bloxchain/sdk@2.0.2`, `RuntimeRBAC`, `GuardController`) enforcing spend caps & target allowlists on agent execution. | `apps/api/src/vault/bloxchain.ts` | Governed Account `0x...` on Base Sepolia (`84532`) | **1 Allowed Tx (`BaseScan ↗`)** + **1 Blocked Rogue Tx (`BaseScan ↗`)** |
3. **Architecture Diagram & Plain-English Unit Economics Table** (`+0.05 HBAR` revenue vs `-0.027 HBAR` total costs = `+0.023 HBAR` net profit).
4. **30-Second External Buyer Quickstart** (`node scripts/external-buyer.mjs <LIVE_URL>`).
5. **Local Setup & Reproduction Steps** + link to `AI_ATTRIBUTION.md` and `./specs/`.

---

## 4. Word-for-Word 3:15 Demo Video Script (Read in Your Real Human Voice!)

> **CRITICAL VIDEO RULES:** Record at **1080p**, length **`3:00–3:35`** (strictly inside `2:00–4:00`), **1x normal speed**, **NO background music**, and **SPEAK IN YOUR OWN REAL HUMAN VOICE** (AI/TTS voiceovers are automatically disqualified!).

- **`0:00 – 0:25` (Open Directly on the Live Hosted Observatory UI — Zero Slides!):**
  *"Most AI trading bots fail for two reasons: they burn money instead of earning it, and one bad prompt can drain their wallet. Meet **Livery** — an autonomous, self-funding AI trading guild modeled on London's historic Livery Companies, where every agent holds an ENSv2 work license, earns and spends real HBAR on Hedera's hashgraph distributed ledger, executes inside a Bloxchain safety vault, and gets automatically fired on-chain if it loses money."*
- **`0:25 – 1:20` (Trading Floor & Counting House — External `x402` Purchase, Scout vs. Skeptic Debate & SaucerSwap Swap):**
  *"Let's watch a live market call. An outside buyer agent hits our House Master endpoint `desk.livery.eth`. In our HTTP 402 Wire Inspector, you can see the automatic `x402` challenge settled via Blocky402 — adding `0.05 HBAR` of external revenue. Immediately, our House Master subcontracts two rival Scouts for `0.01 HBAR` each. Both pull live WHBAR and SAUCE prices from SaucerSwap and Supra. Before a single coin moves, our Skeptic agent cross-checks the numbers, confirms slippage is inside the agent's ENSv2 constitution, stamps the debate onto Hedera Consensus Service — right here on HashScan — and executes a real WHBAR-to-SAUCE swap on SaucerSwap V2, netting a 46% operating profit."*
- **`1:20 – 2:10` (The Strongroom — Bloxchain Green-Light vs. Red-Light On-Chain Vault Proof):**
  *"What if an agent gets prompt-injected? Our treasury sits inside a Bloxchain Protocol Governed Account on Base Sepolia using `RuntimeRBAC` and `GuardController`. When I click **Execute Approved Settlement**, the within-cap transaction succeeds on BaseScan. Now watch when I click **Simulate Hacked Bot Attack**, trying to drain `0.5 ETH` to an unapproved wallet: Bloxchain's `GuardController` blocks the transaction dead on-chain — here is the verified rejected transaction right on BaseScan."*
- **`2:10 – 3:00` (The Livery Roll — ENSv2 Live Resolution & Evolutionary "Strip the Livery" Finale):**
  *"Finally, the Livery Roll resolves our entire guild roster live from Ethereum Sepolia ENSv2 — including ENSIP-25 ERC-8004 reputation bindings, ENSIP-26 endpoints, ENSIP-28 cross-chain account consent, and ENSIP-31 payment preferences. When I trigger our **Strip Livery & Spawn Heir** audit, the Referee catches our underperforming Scout, records negative ERC-8004 feedback, revokes its ENSv2 badge on-chain — marking it STRIPPED — and automatically spawns a replacement heir `scout-3` onto the guild subtree."*
- **`3:00 – 3:20` (Close on Live Public URL & GitHub Verification Matrix):**
  *"Every transaction, HashScan topic, Sepolia ENSv2 record, and BaseScan guardrail proof is live at our public URL and linked at the top of our GitHub README. Thank you!"*

---

## 5. Final 11-Gate Pre-Submission Checklist (Sunday Dec 6 Before `15:00 UTC`)

- [ ] **Gate 1 (Fresh Classic Repo):** Brand-new GitHub repo created after Dec 3 `17:00 UTC`, public, `.env` NOT committed.
- [ ] **Gate 2 (Granular Commits):** `20+` natural commits across the build (`git log --oneline`), zero squashing.
- [ ] **Gate 3 (AI Attribution & Specs):** `AI_ATTRIBUTION.md` and `./specs/*` committed in the public repo.
- [ ] **Gate 4 (Video Compliance):** `2:30–3:45` duration, `1080p`, `1x` speed, **your real human voice** (zero TTS!).
- [ ] **Gate 5 (Live Hosted URL):** Public Vercel + API URL works in an incognito window with zero hardcoded ENS strings (`ENS` auto-DQ gate!).
- [ ] **Gate 6 (External Hedera Counterparty Revenue):** `>= 3–5` real external `x402` calls from fellow hackers/external wallets visible on `DESK_HEDERA_ACCOUNT_ID` HashScan (`0` self-wallet calls on audited route!).
- [ ] **Gate 7 (Hedera DeFi + Terminology):** At least 1 real SaucerSwap swap + HCS ledger & debate logs on HashScan; zero instances calling Hedera a blockchain and zero pluralized `HBAR` units.
- [ ] **Gate 8 (Dual Bloxchain Proof):** Both **1 Allowed** AND **1 Rejected** Base Sepolia transactions shown in the video and linked in `README.md`.
- [ ] **Gate 9 (Partner Feedback Form):** Submitted `https://forms.gle/DKkTisEkeEeh7nay7` for Bloxchain *(or `FEEDBACK.md` + `https://developers.uniswap.org/hackathon-feedback` if pivoted)*.
- [ ] **Gate 10 (3-Partner Cap on Dashboard):** Selected **`Finalist and Partner Prizes`** + **`Hedera`**, **`ENS`**, and **`ParticleCS / Bloxchain`**.
- [ ] **Gate 11 (Early Buffer):** Submitted on ETHGlobal Hacker Dashboard by **`15:00 UTC` Sunday Dec 6** (2 full hours ahead of the `17:00 UTC` cutoff).
