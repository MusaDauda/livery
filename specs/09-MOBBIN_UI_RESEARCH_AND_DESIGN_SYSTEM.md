# 09: Mobbin UI research dossier and institutional design system

This document defines the visual world, Mobbin product research, five structural UI moves, dual-theme color system, typography, chart grammar, and interaction engineering behind the **Livery Guild Observatory** ([`./07-OBSERVATORY_UI_AND_UX_SPEC.md`](./07-OBSERVATORY_UI_AND_UX_SPEC.md) and [`./ui-preview.html`](./ui-preview.html)).

## 1. Mobbin research provenance and post-audit lessons

- **Platform and corpus:** `platform: "web"`, `image_format: "jpg"`, 10 targeted `search_screens` queries plus 4 `search_flows` queries across institutional market intelligence apps, business treasury platforms, crypto desks, developer webhook workbenches, credential and role governance, corporate card spending limits, and API quickstart modals.
- **Visual verification count:** 108 web screen captures and 20 multi-step web flows screened; **30 distinct shipped web product screens** (`Fey`, `Mercury`, `Midday`, `Origin`, `Stripe`, `Kraken`, `OKX`, `Coinbase`, `Gemini`, `Binance`, `Monarch`, `Square`, `Airwallex`, `Base`, `Uniswap`, `Railway`, `Supabase`, `Retool`, `Plain`, `AirOps`, `Braintrust`, `Cursor`, `Wise`, `Customer.io`, `Neon`, `Cohere`, `Mistral AI`) visually inspected before citation.
- **User saved collections (`list_collections`):** `0` saved web screens or flows in user collections.
- **Mobbin `ai_usage_notice`:** None returned across any Mobbin MCP call.

### 1.1 Why sysadmin control-panel grids fail (anti-reference record)

Inspecting a cramped 4-quadrant `overflow: hidden` dark-blue grid on an actual Windows laptop Chrome viewport (`1280x640` CSS pixels under Windows 125% to 150% DPI scaling) exposed five severe failures that are permanently banned across Livery:

1. **Never lock `body` or data panels to `overflow: hidden; height: 100vh`:** On a `1280x640` laptop browser window, fixed-viewport 4-pane grids slice text lines horizontally in half, truncate `.livery.eth` handles into `desk.live`, and push lower controls off-screen with no scrollbar.
2. **Never dress a financial product in a sysadmin terminal costume:** Cramming four multi-column tables side-by-side at `12px` in cold blue `#0B0E14` turns an institutional trading house into a noisy server log. Real financial products like [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) give users a `228px` workspace sidebar, generous `24px` to `32px` breathing room, natural vertical scrolling, and dedicated views.
3. **Never wrap every status word in a colored pill badge:** Sixty colored badges on one screen create visual noise where nothing stands out. Status belongs in a `6px` dot plus plain sentence-case words (`Active`, `Converted`, `Verified`), reserving tinted pills strictly for critical exceptions (`Stripped`, `Blocked on-chain`) and solid accent fill strictly for the single primary CTA.
4. **Never write tracked-out ALL-CAPS middle-dot eyebrows or ASCII arrows:** Labels like `TRADING FLOOR · ADVERSARIAL DEBATE` above headings are an AI-generated template tell. Delete every eyebrow kicker and write direct sentence-case headings (`17px` to `22px`) that carry their own weight.
5. **Never put engineer codes ahead of human financial English, and never omit visual charts:** Leading with raw `0.0.2661057` IDs, `z -0.70`, or `RuntimeRBAC` hides what the product does. Lead every card with plain English (*"Net house profit: +0.2250 HBAR"*, *"Alpha Bot recommends buying SAUCE"*, *"Hard cap: 0.0010 ETH max per trade"*) anchored by real interactive SVG charts, while tucking raw `0x...` / `0.0...` hashes, `ENSIP-25/26/28/31` records, and `HTTP 402` payloads into 1-click explorer chips and slide-over drawers.

---

## 2. Visual world and architectural direction

### 2.1 Visual atmosphere: City of London merchant house meets Fey and Mercury

Livery's Operate surface pairs the calm architectural restraint of a London merchant counting house with the precision of [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp), and [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp):

- **Density:** `5/10` (balanced daily-driver financial software: breathable `24px` card padding, `48px` table rows, maximum 2 cards side-by-side in the main column).
- **Variance:** `6/10` (confident `62% / 38%` asymmetric hero split on `Overview`; never 3 or 4 equal-width boxes).
- **Motion:** `6/10` (tactile `160ms` `scale(0.97)` button press, `0ms` instant keyboard view switching, `240ms` custom `ease-drawer` sheets, interactive SVG chart hover crosshairs).
- **Dual-theme commitment:** Ships with both **Obsidian Atelier** (`#0C0C0E` warm neutral charcoal default, inspired by [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) and [Origin](https://mobbin.com/screens/206ca1ac-9c43-4f86-82e8-98c0f24d1140?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)) and **Warm Vellum Ledger** (`#F7F6F2` warm stone/ivory alternate, inspired by [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) and [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)), switchable live from the sidebar footer.

### 2.2 Frozen preserve list (non-negotiable sponsor & protocol truth)

1. **Zero chatbox:** Zero conversational prompt box, chat thread, or floating assistant widget anywhere.
2. **All four sponsor protocol pillars intact and 1-click verifiable:**
   - **Ethereum Sepolia (`11155111`) ENSv2 + ERC-8004:** Live browser `viem` resolution via `UniversalResolverV2` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`), `ENSIP-25` (`ERC-8004` Identity `0x8004A818...` and Reputation `0x8004B663...`), `ENSIP-26` (`agent-context` and `agent-endpoint[web]`), `ENSIP-28` (EIP-712 cross-chain consent), `ENSIP-31` (`payment-preference`), and live evolutionary badge revocation (`beta.livery.eth` stripped, `scout-3.livery.eth` spawned).
   - **Hedera Testnet (`296`) x402 + HCS Audited Books:** Strict isolation between `Audited external calls` (`DESK_HEDERA_ACCOUNT_ID` + `AUDITED_HCS_LEDGER_TOPIC_ID`, rejecting self-payments with `403 SelfPaymentForbidden`) and `Judge sandbox test runs` (`SANDBOX_HEDERA_ACCOUNT_ID` + `SANDBOX_HCS_TOPIC_ID`), collapsible `HTTP 402` -> `PAYMENT-SIGNATURE` -> `200 OK` wire drawer, and 3-mode external buyer `x402` modal.
   - **Hedera Testnet (`296`) Scout vs Skeptic & SaucerSwap V2:** Live `WHBAR` and `SAUCE` prices from SaucerSwap REST API (`https://test-api.saucerswap.finance/tokens`) corroborated against Supra Storage (`0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917`), Alpha vs Beta plain-English debate, Skeptic 3-check verification, HCS sequence link, and SaucerSwap V2 Router (`0.0.1414040`) swap receipt.
   - **Base Sepolia (`84532`) Bloxchain Governed Vault:** Deployed Governed Account via `BasicFactory` (`0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`), `RuntimeRBAC` (`Owner` vs `Desk Broadcaster`), `GuardController` (`0.0010 ETH` max cap + allowlisted vault target), and interactive `Test Safe Trade` (Allowed green BaseScan tx) + `Simulate Hacked Bot` (Blocked crimson BaseScan revert tx).
3. **Strict terminology:** Always write `HBAR` uppercase singular (never pluralize `HBAR` with a trailing `s`) and `tinybars` lowercase plural. Always describe Hedera as **"a public, proof-of-stake distributed ledger using hashgraph consensus"** or **"Hedera hashgraph distributed ledger"** (never call Hedera a blockchain).

---

## 3. Visually inspected Mobbin reference catalog (Take vs Leave)

### 3.1 Anchor screens (workspace shell, warm charcoal & vellum palettes, charts, and drawers)

| Role | Product (Mobbin link) | Structural decision adopted ("Take") | Brand, copy, and chrome rejected ("Leave") |
| :--- | :--- | :--- | :--- |
| Anchor 1 | [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Warm Obsidian charcoal palette (`#0C0C0E` ground, `#151519` `12px`-radius surface), plain sentence-case market thesis header (`The markets are neutral`), delicate high-contrast SVG price/performance line chart with timeframe pills (`1M 3M YTD 1Y`), and quiet horizontal micro-bars with unbadged green/red numerals. | Floating bottom macOS-style dock pill, consumer stock tickers (`MSFT`, `ADBE`), and right-hand broker connect promo card. |
| Anchor 2 | [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Calm `228px` left navigation rail paired with an asymmetric `Overview` hero: `34px` headline treasury figure (`$1,774.66`) inline with green inflow (`+$26.79`) and red outflow (`-$39.78`) above a smooth area/line chart, flanked by a right-hand account/status card with right-aligned tabular balances. | `Welcome, Sam` personal greeting, `Move money` fiat wire dropdown, and purple chart fill tint. |
| Anchor 3 | [Mercury](https://mobbin.com/screens/d14e9441-a25f-4730-97a3-d7e7ed531af4?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Three-column cashflow summary strip (`Net change`, green `Money in`, `Money out`) directly above a spacious `48px`-row ledger where clicking any row opens a detail sheet with counterparty header, large tabular amount, and timestamped settlement timeline. | Xero GL accounting code dropdown, PDF receipt upload box, and team comment input. |
| Anchor 4 | [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Warm Vellum light theme (`#F7F6F2` / `#FFFFFF` with `1px` `#E5E2DA` borders), explicit `Theme: Light / Dark` switcher pattern, and spacious metric cards pairing plain-English labels (`Cash Balance`, `Transactions`) with crisp large numerals and short plain context (`across 2 accounts`). | Centered `"How can I help you today?"` AI chat prompt box (strictly banned in Livery) and invoice time-tracking shortcuts. |
| Anchor 5 | [Origin](https://mobbin.com/screens/206ca1ac-9c43-4f86-82e8-98c0f24d1140?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Left dark navigation sidebar (`220px`) paired with top view title (`Invest`), subtle status dot (`Markets closed`), multi-series SVG trend charts, and right-hand horizontal bar breakdown with right-aligned percentages. | Bottom-left `Ask anything` AI chat button, equity/estate planning nav links, and retail news paragraphs. |
| Anchor 6 | [Stripe](https://mobbin.com/screens/08b2d2f2-c1ca-44b5-a2e3-4ff355bb0e79?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Developer Workbench collapsible event and wire inspector pairing chronological rows (`HH:MM:SS` tabular timestamps) with a structured metadata block (`Event ID`, `Origin date`, `Source`) and syntax-colored JSON payload viewer with one-click copy. | Stripe `#635BFF` indigo accent, bottom `$ Enter a shell command...` prompt, and fiat `MYR` billing copy. |

### 3.2 Pool screens (trading comparisons, roster governance, vault limits, and API modals)

| Surface | Product (Mobbin link) | Specific structural decision adopted ("Take") | Rejected traits ("Leave") |
| :--- | :--- | :--- | :--- |
| Top sandbox isolation & dual compare | [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Explicit top-bar `Demo` isolation indicator beside the live switch so sandbox test runs never blur with real external accounts; side-by-side 2-column comparison layout. | Pure `#000000` background, 30-row order book ladder, and retail percentage sliders. |
| Price & spread chart framing | [Kraken](https://mobbin.com/screens/7cef61a7-167f-4abd-ab8a-effc2538da6f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Top pair rate readout (`LAST PRICE`, `INDEX PRICE`, `24H CHANGE`) in tabular numerals and live `Online` green dot connection status. | Kraken purple tint, candlestick drawing toolbars, and `10x` margin toggle. |
| Autonomous bot metrics | [Binance](https://mobbin.com/screens/1dd4caa0-4a84-41db-ae44-37298bd785ff?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Strategy comparison cards pairing plain return metrics with bounded operating parameters (`Upper Price`, `Lower Price`) and live refresh age. | `#FCD535` yellow buttons, retail `Copy` trading CTAs, and marketing mega-menus. |
| Settled swap receipt row | [Airwallex](https://mobbin.com/screens/e7aeb6db-c9ea-4cb5-a37f-09cc71c2e897?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Structured conversion receipt showing `Converted` status, exact execution rate, `From` amount, `To` amount, and clickable reference ID. | Purple `New conversion` CTA and multi-field date filter form. |
| Segmented switch & 1px KPI cells | [Monarch](https://mobbin.com/screens/6d208790-6140-48b6-9986-2a57115e4150?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Single `1px`-bordered summary strip divided by `1px` vertical hairlines under a 2-option segmented pill switch. | Coral-orange accent, `Free trial` upsell card, and `AI Assistant` nav item. |
| Step progress counter | [Square](https://mobbin.com/screens/30ded136-0671-43d5-bad1-e6235aff43d7?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Plain progress counter (`4 of 6 steps completed` with slim horizontal progress bar) and 3-column banking summary strip. | Blurred merchant photo banner and POS retail navigation. |
| Wire `Summary / Raw` switch | [Supabase](https://mobbin.com/screens/425eb074-7c7d-43dd-a721-a469b2b07035?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Side/split log inspector with a 2-tab switch (`Details` vs `Raw`), endpoint freshness label, copy icon, and close `X` button. | Serverless CPU/heap telemetry copy and neon green brand mark. |
| Roster counts & row chevron | [Plain](https://mobbin.com/screens/2c180ddb-acff-4d45-8a6f-62b29e0e958f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Role count summary bar above spacious member rows with `6px` status dot, plain role label, and right `>` chevron opening a detail sheet. | Human photo avatars, email addresses, and helpdesk SLA links. |
| Root lock & revoke action | [AirOps](https://mobbin.com/screens/1722c6f1-6c78-48d7-b459-3dfef04cdf12?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Spacious roster rows with root `Admin` protection (cannot self-delete `desk.livery.eth`) and explicit revoke control on subordinate members. | Forest-green `Invite` CTA and email invite toast. |
| Score bar & credential columns | [Braintrust](https://mobbin.com/screens/001ffb6c-e3a1-4d27-938b-98d9616fc9df?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Compact horizontal score bars paired with right-aligned tabular ratios (`91 / 100`) and monospace identifier columns. | Royal-blue CTA and SaaS plan upsell box. |
| Flush right-hand record sheet | [Midday](https://mobbin.com/screens/19da6460-e187-41dc-b969-a5a8159f974b?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Full-height right slide-over sheet with horizontal-rule sections and bottom-right `Up` / `Down` / `Esc` keyboard navigation hints. | Retail expense categories (`Coffee`, `Meals`) and receipt dropzone. |
| Spending cap bar & remaining limit | [Wise](https://mobbin.com/screens/63f79444-67f7-4c71-a964-cfee71cad090?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Plain-English spending limit title above a full-width horizontal capacity bar, right-aligned remaining allowance (`0.0006 ETH remaining`), and paired action buttons below. | Lime-green referral pill and ATM withdrawal copy. |
| Hard-cap utilization card | [Cursor](https://mobbin.com/screens/32551509-499c-4cdb-9002-a850b00bca24?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | `1px`-bordered spending limit card combining left rule name, right tabular spent-over-cap figure, and slim utilization track. | `Pro $20/mo` SaaS subscription cards. |
| Explicit allowlist rule statement | [Customer.io](https://mobbin.com/screens/afb3673d-5351-42ae-971d-2c3dcdeb6039?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Dedicated allowlist rule block stating in plain words that only the allowlisted target is permitted and all others are denied. | Pink trial banner and bottom-right `Ask Agent` button. |
| Dark terminal snippet & copy toast | [Cohere](https://mobbin.com/screens/75c4692f-eca8-415a-8c4d-82243745b05e?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Neon](https://mobbin.com/screens/98843761-ade4-491f-8f32-80953a6a38c8?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Mistral AI](https://mobbin.com/screens/fd7807e2-5bb5-479e-ba9f-f4994f63ca0c?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Centered API quickstart modal framing a line-numbered (`1..5`) code block with top-right `Copy` button and bottom-right clipboard confirmation toast. | Chatbot prompt examples, Vite scaffolding steps, and mascot illustrations. |

---

## 4. The five structural UI moves and Move Roll Call

Every improvement from the baseline 2x2 ASCII wireframe maps to one of these five moves:

| # | Baseline problem | V2 structural decision | Verified Mobbin roll call | What it adds | What it removes |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | Four equal `50/50` boxes cram dense tables into one static screen with zero charts and zero plain-English orientation. | Introduce a `228px` left merchant-house sidebar (`Overview`, `Trading Floor`, `Counting House`, `Livery Roll`, `Strongroom`, 3-chain status footer, and Obsidian/Vellum theme toggle) opening onto a scrollable `Overview` with a `34px` `Net house profit: +0.2250 HBAR` hero card, interactive SVG cumulative revenue vs bot-cost chart, and plain-English `Latest market call` 6-step card. | [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Origin](https://mobbin.com/screens/206ca1ac-9c43-4f86-82e8-98c0f24d1140?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Square](https://mobbin.com/screens/30ded136-0671-43d5-bad1-e6235aff43d7?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | `228px` 5-view sidebar + Obsidian/Vellum theme toggle; `Overview` asymmetric `62%/38%` hero; interactive SVG cumulative `HBAR` revenue & profit chart; natural page scroll safe at `1280x660`. | Frozen `overflow: hidden` 4-box grid; cold `#0B0E14` terminal blue; tracked-out ALL-CAPS middle-dot kickers. |
| **2** | Raw quantitative fragments (`z -0.70`, `0.0.2661057`) obscure what the rival bots decided and why. | Anchor `Trading Floor` with a live `WHBAR / SAUCE` price and Supra oracle band SVG chart above two plain-English trader recommendation cards (*"Alpha Bot recommends buying SAUCE"* vs *"Beta Bot recommends holding cash"*), followed by the Skeptic Fact-Checker's 3-point check bar and SaucerSwap V2 swap receipt. | [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Kraken](https://mobbin.com/screens/7cef61a7-167f-4abd-ab8a-effc2538da6f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Binance](https://mobbin.com/screens/1dd4caa0-4a84-41db-ae44-37298bd785ff?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Airwallex](https://mobbin.com/screens/e7aeb6db-c9ea-4cb5-a37f-09cc71c2e897?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Live `WHBAR/SAUCE` + Supra spread SVG chart; plain-English bot headlines and 2-sentence theses; 1-click secondary HashScan proof chips; slippage stress-test trigger. | Cryptic math abbreviations in primary headings; shield and currency emoji prefixes; stacked pill soup. |
| **3** | Stacked P&L lines and inline `HTTP 402` JSON crush the Counting House ledger and blur Sandbox isolation. | Group `External buyer revenue` (`+0.4500 HBAR`), `Bot subcontract payouts` (`-0.2250 HBAR`), and `Net house profit` (`+0.2250 HBAR`) in a 3-cell `1px`-divided strip above an `Audited external calls` / `Judge sandbox test runs` table where clicking any row opens a collapsible `Stripe` Workbench `HTTP 402` wire drawer. | [Mercury](https://mobbin.com/screens/d14e9441-a25f-4730-97a3-d7e7ed531af4?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Monarch](https://mobbin.com/screens/6d208790-6140-48b6-9986-2a57115e4150?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Stripe](https://mobbin.com/screens/08b2d2f2-c1ca-44b5-a2e3-4ff355bb0e79?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Supabase](https://mobbin.com/screens/425eb074-7c7d-43dd-a721-a469b2b07035?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | 3-cell cashflow strip; `Audited external calls` vs `Judge sandbox test runs` switch; `48px`-row settlement table; collapsible `Summary` / `Raw HTTP 402 JSON` wire drawer + `.json` audit export. | Inline raw `402` header dump; truncated column headers. |
| **4** | Narrow bullet list truncates `*.livery.eth` names and hides ENSv2 records and pruning reasons. | Build `Livery Roll` as a full-width spacious table with untruncated `*.livery.eth` handles, plain-English roles (*House Master*, *Momentum Trader*, *Contrarian Trader*, *Fact-Checker*), `ERC-8004` trust score bars, quiet `6px` status dots, `Fire Losing Bot & Hire Replacement` governance action, and a right slide-over `ENSIP-25/26/28/31` record sheet. | [Plain](https://mobbin.com/screens/2c180ddb-acff-4d45-8a6f-62b29e0e958f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [AirOps](https://mobbin.com/screens/1722c6f1-6c78-48d7-b459-3dfef04cdf12?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Braintrust](https://mobbin.com/screens/001ffb6c-e3a1-4d27-938b-98d9616fc9df?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Midday](https://mobbin.com/screens/19da6460-e187-41dc-b969-a5a8159f974b?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Untruncated `*.livery.eth` roster table; plain role titles; pre-firing insolvency impact preview; `beta -> scout-3` lineage & resolver diff inside right `ENSv2` sheet. | Truncated `desk.live` cells; bullet list with colored circle and flame emoji; 20+ green `ACTIVE` pill boxes. |
| **5** | Vault limits sit as raw contract jargon detached from proof buttons, and top-bar actions compete for focus. | Pair a visual `0.0010 ETH` per-trade cap bar and plain-English vault rules above side-by-side `Test Safe Trade` and `Simulate Hacked Bot` BaseScan proof cards on `Strongroom`, while the `56px` top header holds one tactile `Run Sandbox Round` primary CTA beside `Buy Live Call (x402 API)`. | [Wise](https://mobbin.com/screens/63f79444-67f7-4c71-a964-cfee71cad090?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Cursor](https://mobbin.com/screens/32551509-499c-4cdb-9002-a850b00bca24?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Customer.io](https://mobbin.com/screens/afb3673d-5351-42ae-971d-2c3dcdeb6039?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Cohere](https://mobbin.com/screens/75c4692f-eca8-415a-8c4d-82243745b05e?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Neon](https://mobbin.com/screens/98843761-ade4-491f-8f32-80953a6a38c8?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) | Plain-English `Strongroom` cap meter + side-by-side Allowed/Blocked BaseScan cards; `56px` top header with 1 primary button (`scale(0.97)` press) + 3-mode `ExternalBuyerModal`. | Raw `RuntimeRBAC` header clutter; competing header emoji buttons. |

### 4.1 Canonical `redesign-screen` report lines (for board and review parity)

1. **A 228px sidebar and treasury chart lead the Overview.** Replaced the four equal quadrants with a 5-view workspace shell (`Overview`, `Trading Floor`, `Counting House`, `Livery Roll`, `Strongroom`), an Obsidian/Vellum theme toggle, and a `Net house profit: +0.2250 HBAR` hero card with an interactive SVG cashflow chart.
   References: [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Mercury](https://mobbin.com/screens/d575358b-679b-4d52-aa98-5026970291b3?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Midday](https://mobbin.com/screens/ab2ed752-e53c-418e-9ff1-8891022b1b76?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Origin](https://mobbin.com/screens/206ca1ac-9c43-4f86-82e8-98c0f24d1140?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Square](https://mobbin.com/screens/30ded136-0671-43d5-bad1-e6235aff43d7?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)
2. **A live WHBAR/SAUCE chart frames plain-English bot calls.** Added a `WHBAR / SAUCE` and Supra reference chart above two plain-English trader cards (`Alpha Bot recommends buying SAUCE` vs `Beta Bot recommends holding cash`), Skeptic verification checks, and the SaucerSwap V2 swap receipt.
   References: [Fey](https://mobbin.com/screens/53357e14-9365-46af-8fc9-cd1347d0fca5?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Kraken](https://mobbin.com/screens/7cef61a7-167f-4abd-ab8a-effc2538da6f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Binance](https://mobbin.com/screens/1dd4caa0-4a84-41db-ae44-37298bd785ff?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Airwallex](https://mobbin.com/screens/e7aeb6db-c9ea-4cb5-a37f-09cc71c2e897?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)
3. **A 3-metric cashflow strip and collapsible wire drawer organize the ledger.** Grouped revenue, bot payouts, and net profit above an `Audited external calls` / `Judge sandbox test runs` switch, moving raw `HTTP 402` payloads into a collapsible Workbench drawer.
   References: [Mercury](https://mobbin.com/screens/d14e9441-a25f-4730-97a3-d7e7ed531af4?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Monarch](https://mobbin.com/screens/6d208790-6140-48b6-9986-2a57115e4150?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Stripe](https://mobbin.com/screens/08b2d2f2-c1ca-44b5-a2e3-4ff355bb0e79?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Supabase](https://mobbin.com/screens/425eb074-7c7d-43dd-a721-a469b2b07035?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)
4. **Full-width roster rows and a right ENSv2 sheet replace the bullet list.** Expanded the Livery Roll so every `*.livery.eth` name reads in full beside plain-English roles, `ERC-8004` trust bars, `Fire Losing Bot & Hire Replacement`, and a slide-over `ENSIP-25/26/28/31` sheet.
   References: [Plain](https://mobbin.com/screens/2c180ddb-acff-4d45-8a6f-62b29e0e958f?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [AirOps](https://mobbin.com/screens/1722c6f1-6c78-48d7-b459-3dfef04cdf12?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Braintrust](https://mobbin.com/screens/001ffb6c-e3a1-4d27-938b-98d9616fc9df?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Midday](https://mobbin.com/screens/19da6460-e187-41dc-b969-a5a8159f974b?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)
5. **Plain vault rules and one primary Sandbox CTA clarify safety and testing.** Paired a `0.0010 ETH` spending cap meter above `Test Safe Trade` and `Simulate Hacked Bot` BaseScan cards, and anchored `Run Sandbox Round` beside `Buy Live Call (x402 API)` in the `56px` header.
   References: [Wise](https://mobbin.com/screens/63f79444-67f7-4c71-a964-cfee71cad090?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Cursor](https://mobbin.com/screens/32551509-499c-4cdb-9002-a850b00bca24?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Customer.io](https://mobbin.com/screens/afb3673d-5351-42ae-971d-2c3dcdeb6039?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Cohere](https://mobbin.com/screens/75c4692f-eca8-415a-8c4d-82243745b05e?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [Neon](https://mobbin.com/screens/98843761-ade4-491f-8f32-80953a6a38c8?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp) · [OKX](https://mobbin.com/screens/433e97cd-b631-497b-9ccb-5d1d70095954?utm_source=antigravity&utm_medium=ai-assistant&utm_source_platform=mcp)

---

## 5. Dual-theme tokens, typography, and motion system

### 5.1 Obsidian Atelier (`dark`, default) and Warm Vellum Ledger (`light`) CSS variables

```css
:root,
[data-theme="dark"] {
  /* Obsidian Atelier (Fey / Origin warm neutral charcoal; zero cold navy, zero #000000) */
  --bg-canvas: #0C0C0E;
  --bg-sidebar: #111114;
  --bg-surface: #151519;
  --bg-raised: #1C1C22;
  --bg-code: #0E0E11;
  --bg-overlay: rgba(8, 8, 10, 0.72);

  --border-subtle: #232329;
  --border-strong: #32323C;

  --text-primary: #F4F3EF;       /* 17.8:1 on #0C0C0E */
  --text-secondary: #9E9CA6;     /* 6.9:1 on #151519 (warm tinted pewter, never flat gray) */
  --text-muted: #6E6C78;         /* 4.6:1 minimum */

  /* Single primary brand accent: Burnished Guild Brass */
  --accent-brass: #D4A853;
  --accent-brass-hover: #DFB768;
  --accent-brass-soft: rgba(212, 168, 83, 0.12);
  --btn-primary-bg: #D4A853;
  --btn-primary-fg: #0C0C0E;     /* 9.1:1 contrast */

  /* Semantic state roles (used on 6px dots, chart strokes, and rare alert states) */
  --positive: #22C55E;
  --positive-soft: rgba(34, 197, 94, 0.11);
  --negative: #EF4444;
  --negative-soft: rgba(239, 68, 68, 0.12);
  --warning: #F59E0B;
  --warning-soft: rgba(245, 158, 11, 0.12);

  --chart-grid: rgba(244, 243, 239, 0.06);
  --chart-area-top: rgba(34, 197, 94, 0.18);
  --chart-area-bottom: rgba(34, 197, 94, 0.0);
  --shadow-sheet: -16px 0 40px rgba(0, 0, 0, 0.45);
}

[data-theme="light"] {
  /* Warm Vellum Ledger (Mercury / Midday warm ivory & stone; zero stark hospital blue-white) */
  --bg-canvas: #F7F6F2;
  --bg-sidebar: #EFECE6;
  --bg-surface: #FFFFFF;
  --bg-raised: #F2F0EA;
  --bg-code: #16161A;            /* Code blocks stay dark carbon for syntax legibility */
  --bg-overlay: rgba(22, 22, 24, 0.42);

  --border-subtle: #E5E2DA;
  --border-strong: #CFCBC0;

  --text-primary: #161618;       /* 16.2:1 on #F7F6F2 */
  --text-secondary: #57555D;     /* 6.8:1 on #FFFFFF */
  --text-muted: #75727B;         /* 4.6:1 on #FFFFFF */

  --accent-brass: #9A6F18;
  --accent-brass-hover: #7F5B12;
  --accent-brass-soft: rgba(154, 111, 24, 0.10);
  --btn-primary-bg: #161618;     /* Mercury/Midday crisp carbon primary button in light mode */
  --btn-primary-fg: #FAF9F5;     /* 15.8:1 contrast */

  --positive: #15803D;
  --positive-soft: rgba(21, 128, 61, 0.09);
  --negative: #B91C1C;
  --negative-soft: rgba(185, 28, 28, 0.09);
  --warning: #B45309;
  --warning-soft: rgba(180, 83, 9, 0.10);

  --chart-grid: rgba(22, 22, 24, 0.06);
  --chart-area-top: rgba(21, 128, 61, 0.15);
  --chart-area-bottom: rgba(21, 128, 61, 0.0);
  --shadow-sheet: -12px 0 32px rgba(22, 22, 24, 0.12);
}
```

### 5.2 Typography (`Plus Jakarta Sans` + `JetBrains Mono`; `Inter` is banned)

- **Primary Sans (`--font-sans`):** `'Plus Jakarta Sans', 'Geist', -apple-system, BlinkMacSystemFont, sans-serif`. Carries all headings, navigation items, buttons, table headers, role titles, status words, and plain-English descriptions.
- **Data & Code Mono (`--font-mono`):** `'JetBrains Mono', 'Geist Mono', ui-monospace, Consolas, monospace` with `font-variant-numeric: tabular-nums lining-nums`. Used **only** for `0x...` / `0.0...` IDs, `*.livery.eth` handles, right-aligned tabular figures, and raw `HTTP 402` / `ENSIP` payloads. Never style a UI button, nav item, or card heading in monospace.
- **Fixed `rem` scale (sentence case everywhere; zero ALL-CAPS labels):**
  - `--text-hero`: `2.125rem` (`34px`, `line-height: 1.12`, `font-weight: 600`, `letter-spacing: -0.03em`, `tabular-nums`) for `Overview` Net House Profit (`+0.2250 HBAR`) and view headline totals.
  - `--text-kpi`: `1.5rem` (`24px`, `line-height: 1.2`, `font-weight: 600`, `letter-spacing: -0.025em`, `tabular-nums`) for 3-column summary figures on `Counting House` and `Strongroom`.
  - `--text-h1`: `1.25rem` (`20px`, `line-height: 1.3`, `font-weight: 600`, `letter-spacing: -0.02em`) for top header view titles (`Overview`, `Trading Floor`, `Counting House`, `Livery Roll`, `Strongroom`).
  - `--text-h2`: `1.0rem` (`16px`, `line-height: 1.35`, `font-weight: 600`, `letter-spacing: -0.015em`) for card titles (`Net house profit`, `Alpha Bot recommends buying SAUCE`, `Vault spending guardrails`).
  - `--text-body`: `0.875rem` (`14px`, `line-height: 1.55`, `font-weight: 400`, max measure `68ch`) for plain-English explanations and bot rationales.
  - `--text-table`: `0.84375rem` (`13.5px`, `line-height: 1.45`, `font-weight: 500`) for `48px`-tall table cells and sidebar navigation links.
  - `--text-caption`: `0.75rem` (`12px`, `line-height: 1.4`, `font-weight: 500`) for sentence-case table column headers (`Agent`, `Role`, `Trust score`, `Net profit`, `Status`), chart axis ticks, and compact explorer links.

### 5.3 Elevation, radii, browser surfaces, and `emil-design-eng` motion curves

- **Declare elevation once:** Cards use `background: var(--bg-surface)`, `border: 1px solid var(--border-subtle)`, `border-radius: 12px`, and `box-shadow: none` (zero ghost-card border+shadow stacking). Buttons and inputs use `border-radius: 8px`.
- **Themed browser surfaces:** Style `::selection` (`background: var(--accent-brass-soft); color: var(--text-primary)`), slim `6px` scrollbars matching `--border-strong`, `2px solid var(--accent-brass)` `:focus-visible` outlines with `outline-offset: 2px`, and `text-underline-offset: 3px` on links.
- **Custom easing & tactile feedback (`emil-design-eng`):**
  ```css
  :root {
    --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
    --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  }
  button {
    transition: transform 160ms var(--ease-out), background-color 160ms ease, border-color 160ms ease;
  }
  button:active:not(:disabled) {
    transform: scale(0.97);
  }
  ```
- **Frequency-gated motion rules:**
  - **Keyboard shortcuts (`1`..`5` view switching, `Esc` dismiss, `ArrowUp`/`ArrowDown` row stepping):** `0ms` instant swap (never animate keyboard-initiated actions).
  - **Slide-over `EnsRecordSheet` & collapsible `WireInspectorDrawer`:** `240ms var(--ease-drawer)` on enter, `180ms var(--ease-out)` on exit (asymmetric faster exit), animating `transform` and `opacity` only.
  - **Centered `ExternalBuyerModal`:** Enters from `transform: scale(0.96); opacity: 0` over `200ms var(--ease-out)` (`transform-origin: center`).
  - **Touch hover guard & reduced motion:** Wrap hover states in `@media (hover: hover) and (pointer: fine)` and disable transform motion inside `@media (prefers-reduced-motion: reduce)`.

---

## 6. Viewport safety and anti-slop quality gates

1. **Real Windows laptop Chrome viewport gate (`1280x660` CSS pixels):** Alongside `1440x900` and `1920x1080`, every view MUST be verified at `1280x660` with zero clipped lines, zero horizontal scrollbars, and zero truncated `.livery.eth` handles.
2. **Badge budget (`<= 3` tinted pills visible per viewport):** Use `6px` status dots + plain sentence-case words (`Active`, `Verified`, `Converted`) for normal states.
3. **Human-first copy gate:** Every view opens with plain financial English intelligible to a first-time visitor in 3 seconds, with `0x...` / `0.0...` addresses, `ENSIP` keys, and `HTTP 402` headers accessible in one click via secondary chips and drawers.
4. **Banned patterns:** Zero `Inter`, zero `#000000`, zero cold navy `#0B0E14`, zero ALL-CAPS eyebrow kickers, zero middle-dot `A · B · C` header chains, zero ASCII arrows in headings, zero emoji icons, zero chat inputs, zero pluralized `HBAR`, and zero references to Hedera as a blockchain.
