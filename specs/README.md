# Livery (`*.livery.eth`) — Complete Standalone Implementation Blueprint

> **Event:** ETHGlobal Agentic Markets (`December 3–10, 2026`)  
> **Authored:** December 4, 2026 *(Post-Kickoff Classic Track Spec — safe and required to commit inside `specs/` in your new repository under ETHGlobal's 2026 Spec-Driven Development Rule)*  
> **Hard Submission Deadline:** **Sunday, December 6, 2026 at `17:00 UTC` (`12:00 PM EST`)** — target early submission by **`15:00 UTC`**  
> **Prize Targets (`$20,750` Partner Pool + Top-10 Finalist + `$10,000` AWS Credits):**
> 1. **ETHGlobal Agentic Markets Top-10 Finalist** (`250 USDC` solo + Finalist Hoodie + `$10,000` AWS Credits)
> 2. **Hedera (`$14,000` Classic Pool):** *Most Profitable Agent* (`$7,000`) **+** *Smartest DeFi Agent* (`$7,000`)
> 3. **ENS (`$5,000` Pool):** *Best Integration of AI Agents with ENSv2*
> 4. **ParticleCS / Bloxchain Protocol (`$1,750` Pool):** *Best Governed Agentic App with Bloxchain Protocol* *(with built-in Saturday `12:00 UTC` fallback switch to **Uniswap Foundation `$3,000` Classic** if needed)*

---

## 1. What `Livery` Is (In Plain, Everyday English)

In London's historic financial district, **Livery Companies** were the elite trading guilds that issued official badges ("liveries") allowing traders onto the floor—and **stripped the badge the moment a trader broke the house rules or lost money**.

**`Livery`** brings that exact institution on-chain for autonomous AI agents. It is a **self-funding, survival-of-the-fittest AI trading and market-intelligence house** where every helper bot must earn its keep or lose its license:

1. **A Pay-Per-Question Tollbooth (`x402` via `Blocky402` on Hedera):** Outside AI bots and fellow hackathon builders pay a tiny fee (`0.05 HBAR`) automatically over a standard web link—no logins, no API keys, no credit cards—to buy a live, double-checked market trade call from the House Master (`desk.livery.eth`).
2. **Competing Scouts + A Skeptic Fact-Checker:** The House Master spends part of that fee (`0.01 HBAR` each via internal `x402`) to hire two rival analyst bots—**Momentum Scout** (`alpha.livery.eth`) and **Mean-Reversion Scout** (`beta.livery.eth`)—which pull **real live market prices** from **SaucerSwap** and **Supra**. Before any money moves, a **Skeptic Bot** (`skeptic.livery.eth`, paid `0.005 HBAR`) cross-examines the winning Scout's math and stamps the entire debate and profit receipt (`+0.025 HBAR` net House profit = **`50%` margin**) onto **Hedera's tamper-proof public receipt book (`HCS`)**, viewable on **HashScan**.
3. **Real DeFi Execution + An Unbreakable Safety Lockbox (`SaucerSwap` + `Bloxchain`):** Approved calls trigger a real token swap (`WHBAR -> SAUCE`) on **SaucerSwap V2** (Hedera Testnet) and record treasury settlement through a **Bloxchain Governed Vault** on **Base Sepolia**—proving live on-screen both **(a) a Green-Light approved action** and **(b) a Red-Light simulated hacked bot getting blocked cold on-chain**.
4. **"Strip the Livery" Evolutionary Firing (`ENSv2` + `ERC-8004`):** Every bot holds a live **ENSv2** digital badge and work license (`*.livery.eth`) linked to its **`ERC-8004`** public reliability card. After each evaluation window, an automatic Referee checks real profit-and-loss and accuracy: **any Scout that loses money or fails Skeptic audits has its `ENSv2` badge publicly revoked on-chain ("fired") and a fresh upgraded replacement (`scout-3.livery.eth`) is spawned automatically!**

*(Brand Safety Note: Why `Livery` with an `i` instead of `Levery` with an `e`? Live verification caught an existing institutional Uniswap v4 startup at `levery.io`. Spelling it **`Livery`** avoids any brand collision with judges while keeping the exact pronunciation and historic trading-guild story. Even better, the ENS setup script automatically checks `livery.eth` availability on Sepolia and falls back cleanly to `liveryguild.eth` or `liveryhouse.eth` if someone already claimed `livery.eth` on testnet!)*

---

## 2. How to Copy This Folder Into a New Project & Hand It to an AI Builder

This folder (`Livery-Blueprint`) is **100% self-contained** (`0` links point outside this folder). Follow these 4 steps to spin up a clean Classic Track repository and let your AI coding agent build it from start to finish:

### Step 1 — Create a Brand-New Empty Folder & Copy This Blueprint Inside `specs/`
Open PowerShell and run (adjust the target folder path if you prefer another location):

```powershell
# 1. Create a fresh, empty project folder outside github-legend
New-Item -ItemType Directory -Force -Path "C:\Users\Musa\Documents\07 - Projects\livery\specs" | Out-Null

# 2. Copy all 13 blueprint files (specs 01..10, README, master prompt, and ui-preview.html) into livery\specs\
Copy-Item -Path "C:\Users\Musa\Documents\07 - Projects\github-legend\Livery-Blueprint\*" `
          -Destination "C:\Users\Musa\Documents\07 - Projects\livery\specs\" -Recurse -Force

# 3. Initialize a fresh Git repository (Classic Track requires fresh post-kickoff commit history!)
Set-Location "C:\Users\Musa\Documents\07 - Projects\livery"
git init -b main
git add specs/
git commit -m "docs(specs): add post-kickoff Livery architecture and implementation specifications"
```

> **Why put this inside `specs/` and commit it?** ETHGlobal's 2026 rules explicitly allow Spec-Driven AI Development **provided you commit your post-kickoff spec files into your public repository** so judges can see how you directed the AI!

### Step 2 — Grab Free Practice Coins (10 Minutes, Free)
Before the AI runs live test-network transactions in Milestone 2, claim free test coins from these 3 official faucets (links also inside [`02-VERIFIED_NETWORKS_CONTRACTS_AND_ENV.md`](./02-VERIFIED_NETWORKS_CONTRACTS_AND_ENV.md)):
1. **Hedera Testnet (`HBAR`):** `https://portal.hedera.com/` — create/copy 1 main ECDSA testnet account (`0.0.xxxxx` + `0x...` ECDSA private key; the AI's setup script will automatically fund the 4 sub-agent accounts + 1 sandbox account from it!).
2. **Ethereum Sepolia (`ETH` for ENSv2):** `https://www.alchemy.com/faucets/ethereum-sepolia` (or `https://cloud.google.com/application/web3/faucet/ethereum/sepolia`).
3. **Base Sepolia (`ETH` for Bloxchain Safety Vault):** `https://www.alchemy.com/faucets/base-sepolia`.

*(Note: Your AI agent can immediately build Milestone 1 — the entire monorepo scaffold, TypeScript types, engines, and UI — even while you are claiming faucet coins, then plug your `.env` keys in for Milestone 2!)*

### Step 3 — Paste the Master Prompt Into Your AI Coding Agent
Open your new `C:\Users\Musa\Documents\07 - Projects\livery` folder in your AI coding tool, open [`specs/AI_AGENT_MASTER_PROMPT.md`](./AI_AGENT_MASTER_PROMPT.md), copy the prompt block verbatim, and send it.

### Step 4 — The Only 3 Things *You* Must Do Personally (Everything Else Is Automated)
1. **Push to a new public GitHub repo** (`git remote add origin ... && git push -u origin main`) and deploy the live web URL (Vercel + Railway/Render).
2. **Saturday Evening (10 mins):** Drop your live URL + the auto-generated 5-line buyer snippet into ETHGlobal Discord (`#hedera`, `#agentic-markets`) and trade test calls with **3–5 other hackathon builders** so your House Master account has **100% genuine external counterparty revenue** (Hedera strictly disqualifies self-payments from your own wallet!).
3. **Sunday Morning Before `15:00 UTC` (20 mins):** Record the `3:15` screen-share demo video **speaking in your own real human voice** (AI/TTS voices are auto-rejected!), submit the Bloxchain feedback form (`https://forms.gle/DKkTisEkeEeh7nay7`), and submit on the ETHGlobal Hacker Dashboard selecting **`Finalist and Partner Prizes`** + **`Hedera`**, **`ENS`**, and **`ParticleCS / Bloxchain`**.

---

## 3. Complete Blueprint File Index (Read Order for AI & Humans)

| File | Purpose |
| :--- | :--- |
| [`README.md`](./README.md) | Plain-English overview, folder copy instructions, and human vs. AI responsibilities. |
| [`AI_AGENT_MASTER_PROMPT.md`](./AI_AGENT_MASTER_PROMPT.md) | **Copy-paste kickoff prompt** and strict operating guardrails for the AI coding agent. |
| [`01-PRODUCT_SPEC_AND_ECONOMIC_MODEL.md`](./01-PRODUCT_SPEC_AND_ECONOMIC_MODEL.md) | Complete functional spec of all 4 agents, exact `HBAR` unit economics, debate math, and evolutionary pruning rules. |
| [`02-VERIFIED_NETWORKS_CONTRACTS_AND_ENV.md`](./02-VERIFIED_NETWORKS_CONTRACTS_AND_ENV.md) | Dec 4 live-verified RPC URLs, contract addresses (`ENSv2`, `ERC-8004`, `SaucerSwap`, `Supra`, `Blocky402`, `Bloxchain`, `Uniswap v4`), locked `npm` versions, and `.env.example`. |
| [`03-SYSTEM_ARCHITECTURE_AND_REPO_LAYOUT.md`](./03-SYSTEM_ARCHITECTURE_AND_REPO_LAYOUT.md) | Exact monorepo file tree, TypeScript data contracts, HTTP/`x402` API endpoints, and Server-Sent Events (`SSE`) live stream schema. |
| [`04-HEDERA_X402_HCS_AND_DEFI_GUIDE.md`](./04-HEDERA_X402_HCS_AND_DEFI_GUIDE.md) | Step-by-step Hedera guide: `@hiero-ledger/sdk@2.90.1`, `Blocky402` server & buyer, `HCS` audit/P&L topics, `SaucerSwap` V2 swaps, Sandbox isolation, and external-buyer script. |
| [`05-ENSV2_FLEET_AND_ERC8004_GUIDE.md`](./05-ENSV2_FLEET_AND_ERC8004_GUIDE.md) | Step-by-step ENSv2 Sepolia guide: `MockUSDC` registration, subnames, `ENSIP-25/26/28/31` records, `ERC-8004` reputation, and on-chain badge revocation & regrowth. |
| [`06-BLOXCHAIN_VAULT_AND_UNISWAP_FALLBACK.md`](./06-BLOXCHAIN_VAULT_AND_UNISWAP_FALLBACK.md) | Step-by-step Base Sepolia Bloxchain `GuardController` vault guide (1 allowed + 1 rejected on-chain tx) + clean Saturday `12:00 UTC` Uniswap fallback module. |
| [`07-OBSERVATORY_UI_AND_UX_SPEC.md`](./07-OBSERVATORY_UI_AND_UX_SPEC.md) | 5-view Livery Guild Observatory Next.js + Tailwind v4 UI specification (`Overview`, `Trading Floor`, `Counting House`, `Livery Roll`, `Strongroom`, `228px` sidebar, Obsidian & Vellum themes, interactive SVG charts, `HTTP 402` wire drawer, `ENSv2` sheet). |
| [`08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md`](./08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md) | Milestones `M1` to `M8` with git commit checkpoints, automated `verify:submission` test suite, `README.md` & `AI_ATTRIBUTION.md` templates, 3-minute human video script, and 11-gate checklist. |
| [`09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`](./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md) | Mobbin web product research dossier (30 inspected screens across `Fey`, `Mercury`, `Midday`, `Origin`, `Stripe`, `Wise`, `Plain`, `AirOps`), 5 structural UI moves, Obsidian/Vellum tokens, `Plus Jakarta Sans` + `JetBrains Mono` typography, and `emil-design-eng` motion curves. |
| [`10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md) | End-to-end user flows (`1..6`), `<200ms` two-tier hydration, round time-travel & `.json` audit export, 3-mode buyer modal, Skeptic circuit breaker, ENSv2 lineage diff, and two-layer Strongroom proofs. |
| [`ui-preview.html`](./ui-preview.html) | Standalone zero-dependency interactive 5-view HTML5/CSS/JS reference prototype of the Livery Guild Observatory (with live Obsidian/Vellum theme switch and interactive SVG charts, verified at `1280x660` and `1440x900`). |
