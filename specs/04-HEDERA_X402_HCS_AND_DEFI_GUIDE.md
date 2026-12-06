# 04: Hedera Implementation Guide (`@hiero-ledger/sdk`, `Blocky402`, `HCS`, `SaucerSwap` & External Buyer Script)

> **Terminology & SDK Rule (Enforced by Hedera Judges):**
> 1. Always describe Hedera as **"a public, proof-of-stake distributed ledger that uses hashgraph consensus"**. **NEVER** call Hedera a "blockchain".
> 2. Always write **`HBAR`** uppercase singular (`0.05 HBAR`, `10 HBAR`, never pluralized) and `tinybars` lowercase plural.
> 3. Pin **`@hiero-ledger/sdk` to `2.90.1`** (matching `@x402/hedera@2.33.0`) and **NEVER** install deprecated `@hashgraph/sdk`.

---

## 1. Initializing ECDSA Hedera Accounts & Sub-Agent Bootstrap (`scripts/01-bootstrap-hedera.ts`)

Always construct keys using **`PrivateKey.fromStringECDSA(...)`** so every Hedera account has a deterministic EVM address (`0x...`) compatible with `SaucerSwap`, `ERC-8004`, and `ENSIP-28`:

```typescript
import {
  Client,
  AccountId,
  PrivateKey,
  AccountCreateTransaction,
  Hbar,
  TopicCreateTransaction,
  TokenAssociateTransaction,
  TokenId,
} from '@hiero-ledger/sdk';

export function createHederaTestnetClient(accountIdStr: string, ecdsaHexKey: string): Client {
  const cleanHex = ecdsaHexKey.startsWith('0x') ? ecdsaHexKey.slice(2) : ecdsaHexKey;
  const privateKey = PrivateKey.fromStringECDSA(cleanHex);
  const client = Client.forTestnet();
  client.setOperator(AccountId.fromString(accountIdStr), privateKey);
  return client;
}

// Create isolated ECDSA account for each guild role + associate SAUCE (0.0.1183558) & WHBAR (0.0.15058)
export async function createAgentHederaAccount(
  operatorClient: Client,
  initialHbar: number,
  associateSauce = false
) {
  const agentKey = PrivateKey.generateECDSA();
  const tx = await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(agentKey)
    .setInitialBalance(new Hbar(initialHbar))
    .execute(operatorClient);

  const receipt = await tx.getReceipt(operatorClient);
  const accountId = receipt.accountId!.toString();
  const evmAddress = `0x${agentKey.publicKey.toEvmAddress()}` as `0x${string}`;

  if (associateSauce) {
    const agentClient = createHederaTestnetClient(accountId, agentKey.toStringRaw());
    const assocTx = await new TokenAssociateTransaction()
      .setAccountId(AccountId.fromString(accountId))
      .setTokenIds([TokenId.fromString('0.0.1183558'), TokenId.fromString('0.0.15058')])
      .freezeWith(agentClient)
      .sign(agentKey);
    await (await assocTx.execute(agentClient)).getReceipt(agentClient);
    agentClient.close();
  }

  return {
    accountId,
    privateKeyHex: `0x${agentKey.toStringRaw()}`,
    evmAddress,
  };
}

// Create the 3 HCS Topics: (1) Audited P&L Ledger, (2) Audited Debate Log, (3) Isolated Judge Sandbox
export async function createGuildHcsTopic(operatorClient: Client, memo: string): Promise<string> {
  const tx = await new TopicCreateTransaction()
    .setTopicMemo(memo)
    .execute(operatorClient);
  const receipt = await tx.getReceipt(operatorClient);
  return receipt.topicId!.toString();
}
```

**Bootstrap Allocation Plan (from 1 funded `HEDERA_OPERATOR_ACCOUNT_ID` holding ~40 test HBAR):**
- `DESK_HEDERA_ACCOUNT_ID`: `8 HBAR` (`associateSauce = true`)
- `ALPHA_SCOUT_HEDERA_ACCOUNT_ID`: `3 HBAR`
- `BETA_SCOUT_HEDERA_ACCOUNT_ID`: `3 HBAR`
- `SKEPTIC_HEDERA_ACCOUNT_ID`: `3 HBAR`
- `SANDBOX_CALLER_HEDERA_ACCOUNT_ID`: `5 HBAR`
- `SANDBOX_DESK_HEDERA_ACCOUNT_ID`: `5 HBAR` (`associateSauce = true`)

---

## 2. `x402` Tollbooth via `Blocky402` + Self-Payment Firewall (`apps/api/src/hedera/x402.ts`)

### 2.1 Buyer Client Pattern (`@x402/fetch` + `@x402/hedera@2.33.0`)
Used by `desk.<domain>.eth` (to pay Scouts `0.01 HBAR` and Skeptic `0.005 HBAR`), by Scouts (to pay `0.002 HBAR` for market snapshots), and by **external buyers**:

```typescript
import { wrapFetchWithPayment } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import {
  ExactHederaScheme,
  createClientHederaSigner,
  setSpendControls,
} from '@x402/hedera/exact/client';

export function createHederaX402Fetch(accountId: string, privateKeyHex: string, maxTinybarsPerCall = 10_000_000n) {
  const cleanKey = privateKeyHex.startsWith('0x') ? privateKeyHex.slice(2) : privateKeyHex;
  const signer = createClientHederaSigner({
    accountId,
    privateKey: cleanKey,
    network: 'hedera:testnet',
  });

  const scheme = new ExactHederaScheme(signer);
  // Opt into native HBAR ('0.0.0') with hard per-request spending cap
  setSpendControls(scheme, {
    allowedAssets: ['0.0.0'],
    maxAmountPerPayment: maxTinybarsPerCall.toString(),
  });

  const client = new x402Client();
  client.register('hedera:testnet', scheme);
  return wrapFetchWithPayment(fetch, client);
}
```

*(Implementation Note: On startup in Milestone `M1`/`M3`, inspect exact exported member signatures of `@x402/hedera@2.33.0` inside `node_modules/@x402/hedera/dist` with TypeScript's typechecker so exact parameter names match `2.33.0`'s `.d.ts` definitions cleanly.)*

### 2.2 Resource Server Verification via `Blocky402` (`https://api.testnet.blocky402.com`) & Anti-Self-Pay Firewall
When an external agent hits `POST /api/x402/market-call`:
1. **If `PAYMENT-SIGNATURE` (or `X-PAYMENT`) header is absent:**
   - Emit `SSE` event `X402_CHALLENGE` (feeding both the Counting House wire drawer and the in-browser Live `402` Handshake Tester).
   - Return `HTTP 402 Payment Required` (including CORS `Access-Control-Expose-Headers: PAYMENT-REQUIRED, X-PAYMENT-RESPONSE` so browser clients inspect the raw challenge headers directly) with the `x402Version: 2` JSON body specifying `network: "hedera:testnet"`, `scheme: "exact"`, `asset: "0.0.0"`, `maxAmountRequired: "5000000"` (`0.05 HBAR` in `tinybars`, or `"6000000"` when adaptive surge pricing is active), `payTo: process.env.DESK_HEDERA_ACCOUNT_ID`, and `extra.feePayer: "0.0.7162784"` (retrieved dynamically from `GET https://api.testnet.blocky402.com/supported` on server boot and cached).
2. **When `PAYMENT-SIGNATURE` is present:**
   - Decode `payerAccountId` from the signed payload *before* calling `/settle`.
   - **CRITICAL ANTI-DISQUALIFICATION CHECK:** Compare `payerAccountId` against the complete set of internal guild wallets (`HEDERA_OPERATOR_ACCOUNT_ID`, `DESK_HEDERA_ACCOUNT_ID`, `ALPHA_SCOUT_HEDERA_ACCOUNT_ID`, `BETA_SCOUT_HEDERA_ACCOUNT_ID`, `SKEPTIC_HEDERA_ACCOUNT_ID`, `SANDBOX_CALLER_HEDERA_ACCOUNT_ID`, `SANDBOX_DESK_HEDERA_ACCOUNT_ID`, plus any spawned `scout-N` account IDs). If `internalWallets.has(payerAccountId)` on `/api/x402/market-call`, **immediately return `HTTP 403`**:
     ```json
     {
       "error": "SelfPaymentForbidden",
       "payerAccountId": "0.0.XXXXXX",
       "message": "Internal and operator wallets are blocked on the audited route to preserve 100% external counterparty P&L. Use POST /api/sandbox/demo-round for internal or judge sandbox tests."
     }
     ```
   - Forward valid external payloads to `POST https://api.testnet.blocky402.com/verify` and `POST https://api.testnet.blocky402.com/settle` (`AbortSignal.timeout(8000)`), capture the returned Hedera Transaction ID, emit `SSE` `X402_SETTLED`, and run the 6-stage Guild Market Loop.

---

## 3. Live Market Feeds (`SaucerSwap` Open API + `Supra` On-Chain Storage)

**NEVER call `hermes.pyth.network/v2/updates/price/latest` without an API key (returns `401 unauthorized`).** Pull live prices deterministically from **SaucerSwap's open REST API** + **Supra Testnet Storage**, keeping a short `30s` last-known-good cache so transient HTTP hiccups trigger explicit staleness checks rather than crashes:

```typescript
import { createPublicClient, http } from 'viem';

const hederaTestnetPublic = createPublicClient({
  transport: http('https://testnet.hashio.io/api', { timeout: 4_000 }),
});

export async function fetchVerifiedHederaMarketSnapshot() {
  const res = await fetch('https://test-api.saucerswap.finance/tokens', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4_500),
  });
  if (!res.ok) throw new Error(`SaucerSwap feed HTTP ${res.status}`);
  const tokens = (await res.json()) as Array<{ id: string; symbol: string; priceUsd: number }>;

  const whbar = tokens.find((t) => t.id === '0.0.15058' || t.symbol === 'WHBAR');
  const sauce = tokens.find((t) => t.id === '0.0.1183558' || t.symbol === 'SAUCE');
  if (!whbar?.priceUsd || !sauce?.priceUsd) {
    throw new Error('Missing live WHBAR or SAUCE price from SaucerSwap API');
  }

  // Corroborate on-chain liveness against Supra Oracle Storage (0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917)
  const supraCode = await hederaTestnetPublic.getCode({
    address: '0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917',
  });

  return {
    fetchedAtIso: new Date().toISOString(),
    hbarUsd: Number(whbar.priceUsd),
    sauceUsd: Number(sauce.priceUsd),
    hbarSauceRatio: Number((whbar.priceUsd / sauce.priceUsd).toFixed(6)),
    supraContractVerified: Boolean(supraCode && supraCode !== '0x'),
    sourceUrl: 'https://test-api.saucerswap.finance/tokens',
  };
}
```

---

## 4. Publishing Tamper-Proof P&L & Debate Trails to `HCS` + Mirror Node Lag Handling

Use **both** `@hashgraph/hedera-agent-kit@4.2.0` (with its built-in **HCS Audit Trail Hook** and transfer cap policy for `Smartest DeFi Agent` bonus points) AND structured JSON envelopes submitted via `TopicMessageSubmitTransaction` to `AUDITED_HCS_LEDGER_TOPIC_ID`:

```typescript
import { TopicMessageSubmitTransaction, TopicId, Client } from '@hiero-ledger/sdk';

export async function appendHcsJsonEnvelope(
  client: Client,
  topicIdStr: string,
  envelope: Record<string, unknown>
) {
  const payload = JSON.stringify({
    schema: 'livery.hcs.v1',
    ts: new Date().toISOString(),
    ...envelope,
  });

  const txResp = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(topicIdStr))
    .setMessage(payload)
    .execute(client);

  const receipt = await txResp.getReceipt(client);
  const seq = Number(receipt.topicSequenceNumber.toString());
  const txId = txResp.transactionId.toString();

  return {
    topicId: topicIdStr,
    sequenceNumber: seq,
    transactionId: txId,
    consensusStatus: 'CONSENSUS_FINALIZED' as const,
    hashScanTopicUrl: `https://hashscan.io/testnet/topic/${topicIdStr}`,
    hashScanTxUrl: `https://hashscan.io/testnet/transaction/${txId}`,
  };
}
```

**Handling Mirror Node Indexing Lag (`1.5s` to `4.0s`):**
Hedera hashgraph consensus finalizes `getReceipt(client)` immediately, whereas `https://testnet.mirrornode.hedera.com/api/v1/topics/${topicId}/messages` indexes new messages `1.5s` to `4.0s` later. `hcs-ledger.ts` maintains an in-memory optimistic ring buffer keyed by `(topicId, sequenceNumber)`:
- Immediately after `getReceipt` resolves, `/api/ledger/audited` and SSE events serve the finalized `sequenceNumber` and `transactionId` tagged `CONSENSUS_FINALIZED`.
- Background polling deduplicates by `sequenceNumber` once the Mirror Node REST endpoint returns the indexed message (`MIRROR_INDEXED`), preventing missing rows or double-counted revenue right after a live call.

---

## 5. Resilient `SaucerSwap` DeFi Execution with Pre-Quote Router Selection (`296`)

When `Skeptic` approves a trade (`action === 'SWAP_WHBAR_TO_SAUCE'`), `desk.<domain>.eth` executes a real micro-swap (`0.2 HBAR` -> `SAUCE`) on Hedera Testnet (`296`) with three pre-flight safety checks so thin testnet pool ticks never cause an unhandled revert:

1. **Idempotent Token Association Verification:** Confirm `SAUCE` (`0.0.1183558`) and `WHBAR` (`0.0.15058`) are associated on the executing Desk account via Mirror Node (`GET /api/v1/accounts/${accountId}/tokens?token.id=0.0.1183558`), running `TokenAssociateTransaction` automatically if absent.
2. **Dual-Router Quote Comparison (`V2` Primary, `V1` Liquidity Fallback):**
   - Query expected output on **SaucerSwap V2 SwapRouter (`0.0.1414040` / `0x0000000000000000000000000000000000159398`)** against pool `0.0.2661057` (`0x37814edc1ae88cf27c0c346648721fb04e7e0ae7`) and compare against **SaucerSwap V1 Router (`0.0.19264` / `0x0000000000000000000000000000000000004b40`)** `getAmountsOut`.
   - Select whichever router yields higher `SAUCE` output within `maxSlippageBps` (read dynamically from `desk.<domain>.eth`'s Sepolia ENSv2 constitution). If *both* pools quote slippage above `maxSlippageBps`, trigger deterministic `HOLD_WHBAR` circuit-breaker preservation rather than broadcasting a guaranteed-revert swap.
3. **Verifiable Receipt Capture:** Set `amountOutMinimum = quotedOut * (10000n - BigInt(maxSlippageBps)) / 10000n`, execute the swap, and return the HashScan transaction URL (`https://hashscan.io/testnet/transaction/${txId}`) for both the Observatory Trading Floor and the HCS ledger receipt.

---

## 6. Self-Contained External Buyer Script & 3-Mode Onboarding (`scripts/external-buyer.mjs`)

To make external counterparty purchases effortless for **3 to 15 fellow ETHGlobal hackers** and judges, `scripts/external-buyer.mjs` imports `@x402/*` packages directly (with **zero** dependency on compiling `../apps/api/dist/`):

```javascript
// Run with any independent Hedera Testnet ECDSA account (NOT a Livery internal/operator wallet):
// BUYER_ACCOUNT_ID=0.0.xxxxx BUYER_PRIVATE_KEY=0x... node scripts/external-buyer.mjs https://YOUR-LIVE-API-URL
import { wrapFetchWithPayment } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import { ExactHederaScheme, createClientHederaSigner, setSpendControls } from '@x402/hedera/exact/client';

const apiBase = process.argv[2] || process.env.LIVERY_API_URL || 'http://localhost:4020';
const cleanKey = (process.env.BUYER_PRIVATE_KEY || '').replace(/^0x/, '');
const signer = createClientHederaSigner({
  accountId: process.env.BUYER_ACCOUNT_ID,
  privateKey: cleanKey,
  network: 'hedera:testnet',
});
const scheme = new ExactHederaScheme(signer);
setSpendControls(scheme, { allowedAssets: ['0.0.0'], maxAmountPerPayment: '10000000' });

const client = new x402Client();
client.register('hedera:testnet', scheme);
const paidFetch = wrapFetchWithPayment(fetch, client);

const res = await paidFetch(`${apiBase}/api/x402/market-call`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ pair: 'WHBAR/SAUCE', intent: 'VERIFIED_TRADE_SIGNAL' }),
});
console.log(`HTTP ${res.status}:`, await res.json());
```

Pair this script with the **3-Mode External Buyer Sheet** in the Observatory UI (detailed in [`10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)):
1. **Mode 1 (Fellow Hacker CLI):** 1-click copy command pre-filled with the deployed `PUBLIC_API_BASE_URL`.
2. **Mode 2 (Live Browser `HTTP 402` Challenge Probe):** Sends a real unpaid `POST /api/x402/market-call` right from the browser and renders the live `HTTP 402 Payment Required` headers and `Blocky402` payment requirement JSON in `< 300ms` with zero wallet setup.
3. **Mode 3 (`403 SelfPaymentForbidden` Guard Explanation):** Shows the active blocklist of internal guild account IDs and explains how Livery protects 100% external P&L purity on `AUDITED_HCS_LEDGER_TOPIC_ID`.

---

## 7. Verifiable Round Audit Bundle (`livery.audit-bundle.v1`)

Every completed market call (Audited or Sandbox) assembles a downloadable, deterministic proof artifact (`RoundAuditBundle`) cached on the API (`GET /api/manifest` latest rounds + in-memory history) so judges can scrub through all 6 stages or export `livery-round-<roundId>.json` in one click:

```typescript
export interface RoundAuditBundle {
  schema: 'livery.audit-bundle.v1';
  roundId: string;
  mode: 'AUDITED_EXTERNAL' | 'JUDGE_SANDBOX';
  startedAtIso: string;
  completedAtIso: string;
  ensParentDomain: string;
  sepoliaResolvedAtBlock: string;
  x402Handshake: {
    challengeStatus: 402;
    payerAccountId: string;
    payToAccountId: string;
    settledTinybars: string;
    facilitatorFeePayer: string;
    settlementTxId: string;
    hashScanSettlementUrl: string;
  };
  proposals: Array<{
    scoutEns: string;
    reputationScore: number;
    confidenceBps: number;
    effectiveRankScore: number;
    action: 'SWAP_WHBAR_TO_SAUCE' | 'HOLD_WHBAR';
    subcontractTxId: string;
    dataRelayTxId: string;
  }>;
  skepticVerdict: {
    decision: 'APPROVED' | 'VETOED';
    reasonCode: 'ALL_CHECKS_PASSED' | 'HALLUCINATED_METRIC' | 'SLIPPAGE_EXCEEDS_CONSTITUTION' | 'ORACLE_STALE_OR_DIVERGENT';
    auditFeeTxId: string;
    hcsDebateTopicId: string;
    hcsDebateSeq: number;
  };
  execution: {
    finalAction: 'SWAP_WHBAR_TO_SAUCE' | 'HOLD_WHBAR';
    routerUsed: 'SAUCERSWAP_V2' | 'SAUCERSWAP_V1' | 'NONE_CIRCUIT_BREAKER';
    swapTxId: string | null;
    hcsLedgerTopicId: string;
    hcsLedgerSeq: number;
    bloxchainVaultTxHash: `0x${string}` | null;
    erc8004FeedbackTxHash: `0x${string}` | null;
  };
}
```
