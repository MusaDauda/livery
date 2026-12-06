# 07: Livery Guild Observatory UI and UX specification

> **Visual and architectural reference:** Read [`./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`](./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md) and [`./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md) alongside this specification, and open [`./ui-preview.html`](./ui-preview.html) in a browser before writing frontend code. Every layout proportion, dual-theme token, SVG chart, table column, drawer, and modal specified below is grounded in 30 visually inspected Mobbin web screens (`Fey`, `Mercury`, `Midday`, `Origin`, `Stripe`, `Wise`, `Plain`, `AirOps`, `Kraken`, `OKX`, `Cohere`, `Neon`) and verified at `1280x660` (real Windows laptop Chrome viewport), `1440x900`, and `1920x1080`.

---

## 1. Core interface mandate: merchant-house clarity, zero chatbox, zero terminal clutter

Screening judges and external developers open dozens of hackathon apps back to back. Two opposite traps ruin AI x crypto interfaces:
1. Opening on a purple neon chatbot textarea with a spinner.
2. Cramming four `12px` server-log tables into a frozen `overflow: hidden` dark-blue sysadmin grid that slices text on a `1280x660` laptop window and buries the product under cryptic IDs.

**Livery avoids both traps.** It has **zero chat input field** and **zero frozen `overflow: hidden` viewport lock**. Instead, it ships as a calm, spacious **5-view institutional fintech web application** modeled on [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp):
- **3-second human comprehension:** Every view, card, and button leads with plain financial English (*"Net house profit: +0.2250 HBAR"*, *"Alpha Bot recommends buying SAUCE"*, *"Fire Losing Bot & Hire Replacement"*, *"Hard cap: 0.0010 ETH max per trade"*), anchored by real interactive SVG financial charts.
- **1-click technical verification:** Every raw `0x...` / `0.0...` address, `ENSIP-25/26/28/31` Sepolia record, `HCS` sequence number, and `HTTP 402` header sits one click away in secondary explorer chips and slide-over drawers.
- **Dual live themes:** Ships with **Obsidian Atelier** (`#0C0C0E` warm neutral charcoal default) and **Warm Vellum Ledger** (`#F7F6F2` warm stone/ivory alternate), switchable live in the sidebar footer.

### 1.1 Non-negotiable copywriting, typography, and craft rules

1. **Always write `HBAR` uppercase singular:** Write `0.0500 HBAR`, `+0.4500 HBAR`, `+0.2250 HBAR` (never pluralize `HBAR` with a trailing `s`, and never lowercase `hbar`) and write `tinybars` lowercase plural.
2. **Never call Hedera a blockchain:** Across all copy, describe Hedera as **"a public, proof-of-stake distributed ledger using hashgraph consensus"** or **"Hedera hashgraph distributed ledger"**, and write `Hedera testnet` / `Hedera mainnet` with lowercase network qualifiers in prose.
3. **Typography (`Plus Jakarta Sans` + `JetBrains Mono`; `Inter` is banned):** Use `Plus Jakarta Sans` in sentence case (`14px` body, `13.5px` table cells, `16px` to `20px` headings, `34px` hero figures) for all UI text. Restrict `JetBrains Mono` (`tabular-nums`) strictly to numbers, `*.livery.eth` handles, `0x...` / `0.0...` IDs, and raw wire payloads.
4. **Delete all-caps eyebrows and 85% of pill badges:** Never put tracked-out uppercase kicker labels (`TRADING FLOOR · ...`) above headings, never join header strings with middle-dot chains, and replace status pills with a `6px` status dot plus plain sentence-case words (`Active`, `Verified`, `Converted`), reserving tinted alert pills strictly for `Stripped (Insolvent)` and `Blocked on-chain`.

---

## 2. Application shell and responsive layout architecture

### 2.1 Structural blueprint (`1280x660` laptop Chrome, `1440x900`, and `1920x1080`)

```text
+----------------------+--------------------------------------------------------------------------------+
| [Crest] Livery       | Overview                            WHBAR $0.0494  SAUCE $0.0075               |
| livery.eth           |                  [Buy Live Call (x402 API)]  [Run Sandbox Round]               | 56px
+----------------------+--------------------------------------------------------------------------------+
|                      | Self-funding trading guild where four licensed AI bots sell verified market    |
| * Overview        1  | calls for 0.05 HBAR, debate live DEX prices, and fire any bot that loses money.|
|   Trading Floor   2  |                                                                                |
|   Counting House  3  | +--------------------------------------------+ +-----------------------------+ |
|   Livery Roll     4  | | Net house profit                           | | Latest market call · #09    | |
|   Strongroom      5  | | +0.2250 HBAR   +0.4500 in / -0.2250 bots   | | Alpha Bot: Buy SAUCE        | |
|                      | | 50.0% gross margin across 9 outside calls  | | Verified by Skeptic &       | |
|                      | |                                            | | swapped on SaucerSwap V2    | |
|                      | | [ Smooth Interactive SVG Area/Line Chart ] | |                             | |
|                      | | [ Gross Revenue vs Net House Profit      ] | | * 1. Paid 0.0500 HBAR toll  | |
|                      | | [ Rounds #01 .. #09 with hover tooltip   ] | | * 2. Hired Alpha & Beta     | |
|                      | +--------------------------------------------+ | * 3. Skeptic checked prices | |
|                      |                                                | * 4. Swapped WHBAR to SAUCE | |
| -------------------- | +--------------------------------------------+ | * 5. Logged HCS receipt #48 | |
| Live networks        | | Recent external x402 calls     View all >  | | * 6. Passed 0.001 ETH guard | |
| * Hedera 296 · 2s    | | 12:04  0.0.7819204  Buy SAUCE  +0.0250 HBAR| +-----------------------------+ |
| * Sepolia · #7842910 | | 11:58  0.0.7814011  Buy SAUCE  +0.0250 HBAR| +-----------------------------+ |
| * Base 84532 · Live  | | 11:48  0.0.7811249  Hold cash  +0.0250 HBAR| | Guild & vault guardrails    | |
|                      | | 11:42  0.0.7808870  Buy SAUCE  +0.0250 HBAR| | 4 licensed bots · 0.0004 of | |
| Theme: [Dark][Light] | +--------------------------------------------+ | 0.0010 ETH trade cap used   | |
+----------------------+------------------------------------------------+-----------------------------+
                       (Natural vertical scroll; zero overflow:hidden clipping at 1280x660 or 1440x900)
```

### 2.2 Shell CSS Grid rules (`apps/web/src/app/globals.css` & `page.tsx`)

Import the dual-theme CSS variables and motion curves from Section 5 of [`./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md`](./09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md):

```css
html, body {
  min-height: 100dvh;
  margin: 0;
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 16px;
  overflow-x: hidden;
  /* NEVER set overflow: hidden on html or body */
}

.livery-app-shell {
  display: grid;
  grid-template-columns: 228px minmax(0, 1fr);
  min-height: 100dvh;
}

.livery-sidebar {
  position: sticky;
  top: 0;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background-color: var(--bg-sidebar);
  border-right: 1px solid var(--border-subtle);
  padding: 16px 12px;
}

.livery-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.livery-topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  background-color: var(--bg-canvas);
  border-bottom: 1px solid var(--border-subtle);
}

.livery-content {
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 24px 28px 40px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

@media (max-width: 1023px) {
  .livery-app-shell {
    grid-template-columns: 1fr;
  }
  .livery-sidebar {
    display: none; /* Replaced by mobile slide-over nav button in topbar */
  }
  .livery-topbar,
  .livery-content {
    padding-left: 16px;
    padding-right: 16px;
  }
}
```

---

## 3. React / Next.js 15 component tree and 5-view specifications

Organize `apps/web/src/` into focused, composable modules (`< 200` lines each):

```text
apps/web/src/
├── app/
│   ├── globals.css                 # Obsidian Atelier & Warm Vellum tokens + tactile button/scroll rules
│   ├── layout.tsx                  # Plus Jakarta Sans + JetBrains Mono (next/font/google) + ThemeProvider
│   └── page.tsx                    # Hydrates /api/manifest + SSE + switches active view (1..5)
├── components/
│   ├── SidebarNav.tsx              # 228px left rail, 5 view links, 3-chain status footer, Dark/Light switch
│   ├── TopHeaderBar.tsx            # 56px header, live WHBAR/SAUCE rates, Buy Live Call & Run Sandbox CTAs
│   ├── OverviewView.tsx            # Default view: Net profit hero + SVG cashflow chart + Round #09 card
│   ├── TradingFloorView.tsx        # Live WHBAR/SAUCE + Supra SVG chart, Alpha vs Beta cards, Skeptic & Swap
│   ├── CountingHouseView.tsx       # 3-metric cashflow strip, Audited vs Sandbox table, Export JSON
│   ├── WireInspectorDrawer.tsx     # Stripe Workbench collapsible HTTP 402 -> Signature -> 200 OK drawer
│   ├── LiveryRollView.tsx          # Untruncated *.livery.eth table, plain roles, Fire Losing Bot flow
│   ├── EnsRecordSheet.tsx          # Right slide-over ENSIP-25/26/28/31 live Sepolia sheet & resolver diff
│   ├── StrongroomView.tsx          # Bloxchain 0.0010 ETH cap meter + Test Safe Trade & Simulate Hacked Bot
│   └── ExternalBuyerModal.tsx      # Centered 3-tab external buyer x402 CLI & live 402 probe modal
└── lib/
    ├── ens-live.ts                 # Direct browser viem Sepolia UniversalResolverV2 reader + fallback()
    └── api-client.ts               # Typed REST fetchers + EventSource('/api/events/stream') hook
```

### 3.1 `SidebarNav.tsx` and `TopHeaderBar.tsx` (Move 1 & Move 5)

Backed by [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Origin](https://mobbin.com/screens/206ca1ac-9c43-4f86-82e8-98c0f24d1140?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

- **`SidebarNav.tsx` (`228px`):**
  - **Brand block:** Engraved geometric Livery Shield SVG (`20x20px`, `1.5px` stroke in `--accent-brass`) + `Livery` (`16px` semibold) + dynamically resolved parent domain (`livery.eth`, `12px` `--font-mono`, `--text-secondary`).
  - **Primary navigation (`5` views, `36px` row height, `8px` radius, `13.5px` medium):**
    1. `Overview` (shortcut `1`)
    2. `Trading Floor` (shortcut `2`)
    3. `Counting House` (shortcut `3`)
    4. `Livery Roll` (shortcut `4`)
    5. `Strongroom` (shortcut `5`)
    - Pressing keys `1` through `5` (when focus is not inside an input or modal) switches views in `0ms` with no transition delay.
  - **Sidebar footer:**
    - Quiet 3-network liveness block (`12px` `--text-secondary`): `Hedera Testnet (296)` (`6px` `--positive` dot + sync age), `Ethereum Sepolia` (`6px` dot + block `#`), `Base Sepolia` (`6px` dot + `Live`).
    - **Theme Switcher:** Two-segment toggle (`Obsidian` / `Vellum`) updating `document.documentElement.dataset.theme` (`"dark"` vs `"light"`) and persisting to `localStorage`.
- **`TopHeaderBar.tsx` (`56px`):**
  - **Left:** Active view `<h1>` in sentence case (`20px` semibold) + live market rate readout (`WHBAR $0.0494`, `SAUCE $0.0075`).
  - **Right (`<= 3` controls):**
    1. When a Sandbox demo round is streaming or selected, a quiet status indicator (`6px` `--warning` dot + `Sandbox demo, excluded from audited profit`).
    2. Secondary button: **`Buy Live Call (x402 API)`** (`height: 36px`, `padding: 0 14px`, `border-radius: 8px`, `border: 1px solid var(--border-strong)`, `background: var(--bg-surface)`), opening `ExternalBuyerModal.tsx`.
    3. Primary tactile button: **`Run Sandbox Round`** (`height: 36px`, `padding: 0 16px`, `border-radius: 8px`, `background: var(--btn-primary-bg)`, `color: var(--btn-primary-fg)`, `font-weight: 600`, `:active { transform: scale(0.97) }`). Triggers `POST /api/sandbox/demo-round` and streams all 6 live steps.

### 3.2 `OverviewView.tsx` (Move 1: Default Landing View)

Backed by [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Square](https://mobbin.com/screens/30ded136-0671-43d5-bad1-e6235aff43d7?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

- **Plain 1-line orientation sentence (`14px`, `--text-secondary`):**
  *"Self-funding trading guild where four licensed AI bots sell verified market calls for 0.05 HBAR, debate live DEX prices, enforce vault spending caps, and fire any bot that loses money."*
- **Top Asymmetric Hero Grid (`display: grid; grid-template-columns: 1.62fr 1fr; gap: 20px`, collapses to `1fr` below `960px`):**
  - **Left Card: `Net house profit` & Interactive SVG Cashflow Chart (`padding: 24px`):**
    - Title `Net house profit` (`16px` semibold) + timeframe/scope pills (`All 9 external calls`, `Per-call economics`).
    - Hero figure **`+0.2250 HBAR`** (`34px` semibold, `-0.03em`, `tabular-nums`) paired inline with `+0.4500 HBAR earned` (`--positive`), `-0.2250 HBAR paid to bots` (`--text-secondary`), and plain caption `50.0% gross margin (+0.2070 HBAR net after Hedera network fees)`.
    - **Interactive SVG Cumulative Revenue vs Net Profit Chart (`height: 184px`, responsive `viewBox="0 0 640 184"`):**
      - Plots two smooth curves across Rounds `#01` through `#09`: Cumulative External Revenue (`0.05` up to `0.4500 HBAR`, `--accent-brass` stroke) and Cumulative Net House Profit (`0.025` up to `+0.2250 HBAR`, `--positive` `2px` stroke with subtle vertical linear-opacity SVG `<linearGradient>` fill strictly inside the `<svg>` data series).
      - Hovering or focusing any data point (`#01`..`#09`) snaps a vertical guide line and shows a crisp tooltip with Round `#`, buyer Hedera ID, revenue, bot payouts, and net profit.
  - **Right Card: `Latest market call` (`Round #09`, `padding: 24px`):**
    - Header: `Latest market call` + `6px` `--positive` dot `Round #09 verified` (`6 of 6 steps`).
    - Plain-English call headline: **`Alpha Bot recommended buying SAUCE`** followed by *"Verified by Skeptic Fact-Checker and swapped 0.2000 WHBAR for 26.24 SAUCE on SaucerSwap V2."*
    - Vertical 6-step progress list in plain English (animating step-by-step during `Run Sandbox Round`, and clickable for Round Replay per [`./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)):
      1. `Buyer paid 0.0500 HBAR toll via Blocky402`
      2. `House Master hired Alpha & Beta traders (-0.0200 HBAR)`
      3. `Skeptic verified SaucerSwap & Supra prices (-0.0050 HBAR)`
      4. `Swapped 0.2000 WHBAR for SAUCE on SaucerSwap V2`
      5. `Stamped receipt #48 on Hedera Consensus Service`
      6. `Recorded within 0.0010 ETH cap on Bloxchain vault`
    - Footer link: `Inspect full debate on Trading Floor`.
- **Bottom Asymmetric Summary Grid (`display: grid; grid-template-columns: 1.35fr 1fr; gap: 20px`, collapses `< 960px`):**
  - **Left Card: `Recent external x402 calls`** (`4` spacious `46px` rows showing Time, Outside Buyer `0.0.xxxxx`, Call `Buy SAUCE`, Net `+0.0250 HBAR`, `Inspect 402 proof`, plus `View all in Counting House`).
  - **Right Card: `Guild roster and vault safety`** (compact 4-row roster with untruncated `desk.livery.eth`, `alpha.livery.eth`, `beta.livery.eth`, `skeptic.livery.eth` + `ERC-8004` trust score bars + `0.0004 / 0.0010 ETH` `GuardController` cap bar + quick actions `Manage guild` and `Test vault guardrails`).

### 3.3 `TradingFloorView.tsx` (Move 2: Live Market SVG Chart & Plain-English Debate)

Backed by [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Kraken](https://mobbin.com/screens/7cef61a7-167f-4abd-ab8a-effc2538da6f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Binance](https://mobbin.com/screens/1dd4caa0-4a84-41db-ae44-37298bd785ff?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Airwallex](https://mobbin.com/screens/e7aeb6db-c9ea-4cb5-a37f-09cc71c2e897?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

- **Top Card: Live `WHBAR / SAUCE` Price & Supra Oracle Spread SVG Chart (`padding: 24px`, chart height `196px`):**
  - Plain header: `WHBAR / SAUCE live market feed` (`6.5867 SAUCE per WHBAR`, `WHBAR $0.0494`, `SAUCE $0.0075`, `Estimated slippage 0.68% within 1.50% limit`).
  - Interactive SVG chart plotting SaucerSwap pool mid-price alongside the Supra Oracle reference line (`0x6Cd5...b917`), with secondary explorer links tucked in the card header (`SaucerSwap Pool 0.0.2661057 ↗`, `Supra Oracle ↗`).
- **Middle 2-Column Trader Debate (`grid-template-columns: 1fr 1fr; gap: 20px`, collapses `< 860px`):**
  - **Left Card (Winning Call, `1px solid var(--accent-brass)`):**
    - Title: **`Alpha Bot recommends buying SAUCE`**
    - Identity line: `alpha.livery.eth` · Momentum Trader · Trust score `91 / 100` · Confidence `84%`
    - Plain 2-sentence rationale citing verified feed numbers (*"WHBAR/SAUCE rose +0.42% across the last five snapshots while pool slippage sits at 0.68%, safely below the 1.50% guild limit. Swapping 0.2000 WHBAR captures upward momentum without breaching house risk rules."*)
    - Secondary proof footer: `Paid 0.0100 HBAR fee ↗` · `Paid 0.0020 HBAR for data ↗`
  - **Right Card (Runner-Up):**
    - Title: **`Beta Bot recommends holding cash`** (updates dynamically to `Scout-3 Bot` once `beta.livery.eth` is fired!)
    - Identity line: `beta.livery.eth` · Contrarian Trader · Trust score `32 / 100` · Confidence `51%`
    - Plain 2-sentence rationale + secondary proof footer (`Paid 0.0100 HBAR fee ↗`).
- **Bottom Card: Skeptic Verification & SaucerSwap V2 Execution Receipt (`padding: 20px 24px`):**
  - **Top half (`Verified by Skeptic Fact-Checker`, `skeptic.livery.eth`):** Three plain-English check items (`Prices match live SaucerSwap and Supra feeds`, `Slippage 0.68% is under 1.50% guild limit`, `Market snapshot is 3 seconds fresh`) + secondary button `Stress-test high slippage veto` (`{ simulateSlippageStress: true }`, demonstrating the `HOLD` capital-preservation circuit breaker) + `HCS Receipt #48 on HashScan ↗`.
  - **Bottom half (`Settled swap on SaucerSwap V2`):** `Converted 0.2000 WHBAR to 26.2410 SAUCE` · `Rate 131.205` · `Router 0.0.1414040` · `View swap on HashScan ↗`.

### 3.4 `CountingHouseView.tsx` and `WireInspectorDrawer.tsx` (Move 3)

Backed by [Mercury](https://mobbin.com/screens/d14e9441-a25f-4730-97a3-d7e7ed531af4?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Monarch](https://mobbin.com/screens/6d208790-6140-48b6-9986-2a57115e4150?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Stripe](https://mobbin.com/screens/08b2d2f2-c1ca-44b5-a2e3-4ff355bb0e79?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Supabase](https://mobbin.com/screens/425eb074-7c7d-43dd-a721-a469b2b07035?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

- **Top 3-Metric Cashflow Strip (`1px solid var(--border-subtle)`, `border-radius: 12px`, `grid-template-columns: repeat(3, 1fr)` with `1px` internal dividers, `padding: 20px 24px`):**
  1. `External buyer revenue`: **`+0.4500 HBAR`** (`24px` `tabular-nums`, `--positive`; caption: `9 outside buyers at 0.0500 HBAR per call`)
  2. `Bot subcontract payouts`: **`-0.2250 HBAR`** (`24px` `tabular-nums`; caption: `Traders -0.1800 HBAR, Fact-checker -0.0450 HBAR`)
  3. `Net house profit`: **`+0.2250 HBAR`** (`24px` `tabular-nums`, `--positive`; caption: `50.0% gross margin (+0.2070 HBAR after Hedera network fees)`)
- **Toolbar:** Segmented control (`Audited external calls (9)` vs `Judge sandbox test runs (1)`) on the left; `Desk Account ↗`, `HCS Ledger Topic ↗`, and `Export audit JSON` (`livery.audit-bundle.v1`) on the right.
- **Spacious Settlement Table (`48px` row height):**
  - Sentence-case headers: `Time`, `Round`, `Outside buyer`, `Call result`, `Paid in / Bot costs`, `House profit`, `Wire proof`.
  - Clicking any row highlights it and opens `WireInspectorDrawer.tsx`.
- **`WireInspectorDrawer.tsx` (Collapsible `Stripe` Workbench Drawer):**
  - Docks smoothly at the bottom of the view or right edge (`240ms var(--ease-drawer)`), pairing a plain-English handshake explanation at top with a `Summary` / `Raw HTTP 402 JSON` switch (`1. HTTP 402 Payment Required` challenge with `Blocky402` `feePayer: "0.0.7162784"`, `2. PAYMENT-SIGNATURE` header + `403` self-payment check passed, `3. HTTP 200 OK` HashScan receipt) and `Copy JSON`.

### 3.5 `LiveryRollView.tsx` and `EnsRecordSheet.tsx` (Move 4)

Backed by [Plain](https://mobbin.com/screens/2c180ddb-acff-4d45-8a6f-62b29e0e958f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [AirOps](https://mobbin.com/screens/1722c6f1-6c78-48d7-b459-3dfef04cdf12?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Braintrust](https://mobbin.com/screens/001ffb6c-e3a1-4d27-938b-98d9616fc9df?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Midday](https://mobbin.com/screens/19da6460-e187-41dc-b969-a5a8159f974b?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

- **Live Sepolia resolution (`ens-live.ts`):** Resolves `<parent>.eth`'s `livery.roster` and all subname records dynamically from Ethereum Sepolia `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) on mount and after pruning.
- **Top Governance Bar:** Plain summary (`1 House Master, 2 Active Traders, 1 Fact-Checker`) on the left; button **`Fire Losing Bot & Hire Replacement`** (`POST /api/evolution/prune`) on the right. Clicking shows a clear pre-revocation impact card explaining why `beta.livery.eth` qualifies for removal (`Net loss -0.0060 HBAR`, `Trust score 32/100 below 40 floor`), then marks `beta.livery.eth` `Stripped (Insolvent)` and inserts `scout-3.livery.eth` (`Active, Gen 2 replacement, 75/100`) with clickable Sepolia Etherscan links.
- **Full-Width Spacious Roster Table (`52px` row height; zero truncation of `.livery.eth` names at `1280px`):**
  - Columns: `Bot license (*.livery.eth)`, `Role` (*House Master*, *Momentum Trader*, *Contrarian Trader*, *Fact-Checker*), `Trust score (ERC-8004)` (`64px` bar + `98 / 100`), `Net profit`, `Status` (`6px` dot + `Active` / `Protected` / `Stripped (Insolvent)`), and `Inspect ENSv2 >`.
- **`EnsRecordSheet.tsx` (Right Slide-Over Sheet, `width: 460px`, `position: fixed; top: 0; right: 0; height: 100dvh; z-index: 50`):**
  - Displays plain-English section headers above live Sepolia records (`ENSIP-25` `ERC-8004` NFT binding, `ENSIP-26` `agent-context` JSON & live `agent-endpoint[web]`, `ENSIP-28` EIP-712 cross-chain wallet consent, `ENSIP-31` `payment-preference`, plus `livery.replacedBy` / `livery.predecessor` lineage and Before/After resolver diff), with `Up` / `Down` / `Esc` instant keyboard navigation.

### 3.6 `StrongroomView.tsx` and `ExternalBuyerModal.tsx` (Move 5)

Backed by [Wise](https://mobbin.com/screens/63f79444-67f7-4c71-a964-cfee71cad090?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Cursor](https://mobbin.com/screens/32551509-499c-4cdb-9002-a850b00bca24?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Customer.io](https://mobbin.com/screens/afb3673d-5351-42ae-971d-2c3dcdeb6039?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Cohere](https://mobbin.com/screens/75c4692f-eca8-415a-8c4d-82243745b05e?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Neon](https://mobbin.com/screens/98843761-ade4-491f-8f32-80953a6a38c8?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp).

- **`StrongroomView.tsx`:**
  - **Top Policy Card (`padding: 24px`):** Heading `Vault spending guardrails` + plain-English explanation (*"Treasury funds sit inside a Bloxchain governed vault on Base Sepolia. Smart-contract rules block over-limit or unapproved transfers on-chain even if an AI bot is compromised."*) + visual spending cap bar (`0.0004 ETH used of 0.0010 ETH per-trade cap`, `0.0006 ETH remaining`) + 3 plain rule rows (`Maximum per trade: 0.0010 ETH`, `Approved destination: Livery Settlement Vault only`, `Role separation: House Master bot cannot alter owner rules`) + `Governed Account on BaseScan ↗`.
  - **Side-by-Side Proof Cards (`grid-template-columns: 1fr 1fr; gap: 20px`):**
    1. **Safe Trade Card:** `Approved settlement within cap` + **`Test Safe Trade`** (`POST /api/vault/test-allowed`) + receipt (`Executed on Base Sepolia`, `0.0004 ETH to approved vault`, `View on BaseScan ↗`).
    2. **Simulated Hack Card:** `Simulated hacked bot drain attempt` (*"Attempts to siphon 0.5000 ETH (500x over cap) to unapproved address 0x0000...dEaD"*) + **`Simulate Hacked Bot`** (`POST /api/vault/test-rogue`) + crimson alert receipt (`Blocked on-chain by GuardController`, `Reason: TargetNotWhitelisted`, `View reverted tx on BaseScan ↗`).
- **`ExternalBuyerModal.tsx` (`width: 560px`, centered `<dialog>` / modal):**
  - 3-segment switch (`5-line buyer CLI`, `Test HTTP 402 challenge live`, `Anti-self-pay rule`), dark code card (`--bg-code`, line numbers `1..5`, `Copy command` button), and bottom-right clipboard confirmation toast.
- **Compliance Footer (bottom of `.livery-content`):**
  *"Settled on Hedera testnet (a public, proof-of-stake distributed ledger using hashgraph consensus), Ethereum Sepolia ENSv2, and Base Sepolia Bloxchain."*

---

## 4. Production deployment and multi-viewport verification checklist

1. **Zero cold-start blank screen (`< 200ms`):** Hydrate immediately from `GET /api/manifest` while live Sepolia `UniversalResolverV2` and Hedera Mirror Node queries refresh in the background (`< 1.5s`), with zero wallet-connect prompt.
2. **Mandatory multi-viewport visual gate:** Open the app at **`1280x660`** (real Windows laptop Chrome viewport), **`1440x900`**, **`1920x1080`**, and **`375x812`** in both **Obsidian (`dark`)** and **Vellum (`light`)** themes: confirm zero horizontal overflow, zero vertically clipped text, untruncated `*.livery.eth` names, interactive SVG charts, and `100%` pass on `npm run verify:submission`.
