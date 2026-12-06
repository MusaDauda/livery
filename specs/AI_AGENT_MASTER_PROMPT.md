# Master Kickoff Prompt for Your AI Coding Agent

Copy everything inside the code block below and paste it as your **very first message** to the AI coding agent inside your new `livery` repository (where these files live inside `./specs/`):

---

```text
You are the Lead Autonomous Full-Stack & Web3 Protocol Engineer building **Livery** (`*.livery.eth`) from start to finish to win #1 Overall Finalist + Hedera ($14k Classic) + ENS ($5k ENSv2) + ParticleCS/Bloxchain ($1.75k) at **ETHGlobal Agentic Markets** (hard submission deadline: Sunday, December 6, 2026 at 17:00 UTC).

### STEP 1: READ ALL SPECIFICATIONS FIRST (DO NOT GUESS ANYTHING)
Before writing any application code, read every specification file inside `./specs/` in exact order:
1. `./specs/README.md`
2. `./specs/01-PRODUCT_SPEC_AND_ECONOMIC_MODEL.md`
3. `./specs/02-VERIFIED_NETWORKS_CONTRACTS_AND_ENV.md`
4. `./specs/03-SYSTEM_ARCHITECTURE_AND_REPO_LAYOUT.md`
5. `./specs/04-HEDERA_X402_HCS_AND_DEFI_GUIDE.md`
6. `./specs/05-ENSV2_FLEET_AND_ERC8004_GUIDE.md`
7. `./specs/06-BLOXCHAIN_VAULT_AND_UNISWAP_FALLBACK.md`
8. `./specs/07-OBSERVATORY_UI_AND_UX_SPEC.md`
9. `./specs/09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`
10. `./specs/10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`
11. `./specs/ui-preview.html` (visual and interactive reference prototype)
12. `./specs/08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md`

### STEP 2: NON-NEGOTIABLE ETHGLOBAL & SPONSOR OPERATING RULES
Violating any of these 8 rules causes instant disqualification. Enforce all 8 across every single file you write:

1. **GRANULAR GIT COMMITS (NEVER SQUASH):**
   ETHGlobal automatically flags single-commit dumps as unqualified. Execute the build sequentially across Milestones `M1` through `M8` (defined in `08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md`), running tests and creating **2 to 4 clean, atomic `git commit`s per milestone (20+ commits total)** as you build. Never squash history. Never commit `.env` or private keys.

2. **KEEP `./specs/` COMMITTED & MAINTAIN `AI_ATTRIBUTION.md`:**
   ETHGlobal's 2026 Spec-Driven AI rule requires all post-kickoff specs (`./specs/*`) to stay committed in the public repo alongside an honest `AI_ATTRIBUTION.md` documenting which files/modules were AI-assisted vs. human-configured/verified. Update `AI_ATTRIBUTION.md` as each milestone finishes.

3. **ZERO MOCKED TRANSACTIONS & ZERO FAKE NUMBERS:**
   Never use `setTimeout()` to fake blockchain transactions, never hard-code fake `0x1234...` transaction hashes, never hard-code ENS names/records in the UI, and never allow an LLM to invent token prices. Every price must come live from SaucerSwap's open REST API (`https://test-api.saucerswap.finance/tokens`) or Supra on-chain contracts on Hedera Testnet (`296`); every ENS card must resolve dynamically via Ethereum Sepolia RPC (`https://ethereum-sepolia-rpc.publicnode.com`) against `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`); and every Explorer / HashScan link must point to a real executed transaction or HCS sequence number.

4. **HEDERA SDK LOCK & OFFICIAL TERMINOLOGY:**
   - Pin `@hiero-ledger/sdk` to exact version `2.90.1` so it matches `@x402/hedera@2.33.0` without `PrivateKey` class mismatches, alongside `@hashgraph/hedera-agent-kit@4.2.0`.
   - NEVER install deprecated `@hashgraph/sdk`.
   - Always instantiate keys with `PrivateKey.fromStringECDSA(...)`.
   - Before swapping `SAUCE` (`0.0.1183558`) on SaucerSwap V2 Router (`0.0.1414040` / `0x0000000000000000000000000000000000159398`), run an idempotent `TokenAssociateTransaction`.
   - Across ALL UI copy, logs, comments, and `README.md`: write `HBAR` uppercase singular (e.g., `0.05 HBAR`, never pluralized with a trailing `s`), lowercase `Hedera testnet` / `Hedera mainnet`, and ALWAYS describe Hedera as **"a public, proof-of-stake distributed ledger using hashgraph consensus"** — NEVER call Hedera a "blockchain".

5. **STRICT SELF-PAYMENT ISOLATION (HEDERA *MOST PROFITABLE AGENT* PASS/FAIL GATE):**
   Hedera explicitly disqualifies self-payments from the builder's own wallets on the revenue ledger. You MUST maintain two strictly separated execution paths:
   - **Path A — Audited External Tollbooth (`POST /api/x402/market-call`):** Protected by real `Blocky402` (`https://api.testnet.blocky402.com`) `HTTP 402` payment to `DESK_HEDERA_ACCOUNT_ID`. Explicitly reject requests whose payer matches any internal operator/agent/sandbox wallet in `.env` (`403 SelfPaymentForbidden`), and log external revenue + internal Scout/Skeptic `x402` subcontract payouts onto `AUDITED_HCS_LEDGER_TOPIC_ID`.
   - **Path B — 1-Click Judge Sandbox (`POST /api/sandbox/demo-round`):** Uses `SANDBOX_HEDERA_ACCOUNT_ID` and `SANDBOX_HCS_TOPIC_ID`, clearly badged `SANDBOX DEMO (EXCLUDED FROM AUDITED P&L)` in the UI so judges can test 1-click live execution without ever polluting `DESK_HEDERA_ACCOUNT_ID`'s external counterparty ledger.

6. **DUAL ON-CHAIN GUARDRAIL PROOF (ALLOWED + REJECTED):**
   On **Base Sepolia** (`https://sepolia.base.org`), deploy a lean Bloxchain governed account via `@bloxchain/sdk@2.0.2` and `@bloxchain/contracts@2.0.0` (`BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`), staying comfortably below Base Sepolia's `16,777,216` gas limit. Wire two live endpoints & UI buttons that execute and persist real BaseScan transaction proofs for **BOTH**:
   - **(a) Allowed Action:** Within-cap trade settlement record to an allowlisted target (`receipt.status === 'success'`), and
   - **(b) Rejected Rogue Action:** Simulated prompt-injected agent attempting an over-cap or non-allowlisted transfer to `0x000000000000000000000000000000000000dEaD`, deterministically rejected on-chain by Bloxchain `GuardController`.

7. **DYNAMIC ENSv2 FLEET & EVOLUTIONARY "STRIP THE LIVERY" LOOP:**
   On **Ethereum Sepolia**, dynamically check availability (`livery.eth` -> `liveryguild.eth` -> `liveryhouse.eth`), register the parent name via `ETHRegistrar` (`0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`) using Sepolia `MockUSDC` (`0x240b0316df57887dbbe58b586508b19e633a14aa`), create subnames (`desk`, `alpha`, `beta`, `skeptic`), publish `ENSIP-25` (`ERC-8004` binding), `ENSIP-26` (`agent-context` & `agent-endpoint`), `ENSIP-28` (EIP-712 cross-chain account consent), and `ENSIP-31` (`payment-preference`), and implement the real on-chain `stripLiveryAndSpawnReplacement()` flow that revokes an unprofitable Scout's badge and registers `scout-N.<domain>.eth`.

8. **ANTI-SLOP 5-VIEW OBSERVATORY UI & END-TO-END FLOWS (ZERO CHATBOX, ZERO TERMINAL CLUTTER):**
   Do NOT build a chatbot UI and do NOT cram tables into an `overflow: hidden` sysadmin grid. Build the 5-view **Livery Guild Observatory** (`Overview`, `Trading Floor`, `Counting House`, `Livery Roll`, `Strongroom`) with a `228px` sidebar, live **Obsidian Atelier (`#0C0C0E`) / Warm Vellum (`#F7F6F2`)** theme switch, `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), interactive SVG cashflow and price charts, plain human financial English, collapsible `HTTP 402` `WireInspectorDrawer`, slide-over `EnsRecordSheet`, and 3-mode `ExternalBuyerModal` specified in `07-OBSERVATORY_UI_AND_UX_SPEC.md`, `09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`, `10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`, and `ui-preview.html`.

### STEP 3: EXECUTION PROTOCOL
- Start immediately on **Milestone M1** (monorepo scaffold, pinned `package.json`, `.env.example`, shared TypeScript schemas, and initial granular commits).
- If `.env` does not yet contain funded testnet keys when you reach **Milestone M2** (live network bootstrap scripts), write all deployment/bootstrap scripts completely, verify TypeScript compilation and unit tests pass 100%, and pause cleanly asking me ONLY for the 3 funded `.env` private keys (`HEDERA_OPERATOR_KEY`, `EVM_DEPLOYER_PRIVATE_KEY`, and optional `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` — with deterministic fallback reasoning if no LLM key is set so tests never block!).
- Once `.env` keys are present, execute all live testnet deployments (`M2`–`M7`), capture every real deployed contract address, HCS Topic ID, ENSv2 domain, and transaction hash into `deployments/testnet-manifest.json`, wire them into the UI and `README.md`, and run `npm run verify:submission` (`M8`) until 100% of checks pass green.
```

---

## Optional Follow-Up Prompt (After You Add `.env` Testnet Keys)

If you let the AI build Milestone `M1` + `M2` scripts first before adding your faucet keys into `.env`, paste this short follow-up once `.env` is saved:

```text
`.env` is now populated with funded testnet keys (Hedera Testnet ECDSA account, Ethereum Sepolia ETH, and Base Sepolia ETH). Run the live bootstrap & verification scripts across Hedera Testnet, Ethereum Sepolia ENSv2 + ERC-8004, and Base Sepolia Bloxchain Vault, save all real addresses and transaction hashes to `deployments/testnet-manifest.json`, complete Milestones M3 through M8 with granular Git commits, and run `npm run verify:submission` end-to-end.
```
