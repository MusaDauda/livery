# 05: ENSv2 Guild Subtree, `ENSIP-25/26/28/31`, `ERC-8004` & Evolutionary Lineage Guide

> **Mandatory ENS Pass/Fail Gates:**
> 1. Names **MUST** be registered on **Ethereum Sepolia (`11155111`)** (or Mainnet) and resolve live.
> 2. **Zero hard-coded values:** Both the backend orchestrator and the frontend Observatory UI **MUST** resolve agent names, endpoints, risk limits, lineage links, and `ACTIVE` vs. `STRIPPED` badge status live from Ethereum Sepolia (`https://ethereum-sepolia-rpc.publicnode.com`).
> 3. **Working live hosted URL mandatory:** *"Submit with a link to a working live demo, as a video alone won't qualify."*

---

## 1. Parent Name Registration & Subtree Setup on Ethereum Sepolia (`scripts/02-bootstrap-ens-erc8004.ts`)

### 1.1 Critical ENSv2 Sepolia Mechanics (Verified Dec 4, 2026)
- **RPC:** `https://ethereum-sepolia-rpc.publicnode.com` (Chain ID `11155111`; never use broken `sepolia.drpc.org`).
- **ENSv2 Registration Currency Gotcha:** On ENSv2 Sepolia, registering a brand-new `.eth` second-level domain via `ETHRegistrar` (`0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`) pays fees in **`MockUSDC` (`0x240b0316df57887dbbe58b586508b19e633a14aa`)**, **NOT** native ETH `msg.value`.
  - Check if `MockUSDC` exposes a public `mint(address,uint256)` or `faucet()` function on Sepolia (`0x240b0316df57887dbbe58b586508b19e633a14aa`, `4,309 bytes`), approve `ETHRegistrar`, and execute commit-reveal registration via `@ensdomains/cli` (`https://pkg.pr.new/ensdomains/ens-cli/@ensdomains/cli@main`) or direct `viem` contract calls.
- **Dynamic Domain Label Fallback:** In `02-bootstrap-ens-erc8004.ts`, check label availability in order:
  1. `livery` (`livery.eth`)
  2. `liveryguild` (`liveryguild.eth`)
  3. `liveryhouse` (`liveryhouse.eth`)
  4. `liveryhq` (`liveryhq.eth`)
  Save whichever registers cleanly into `deployments/testnet-manifest.json` (`ensParentDomain`) and `.env` (`ENS_PARENT_DOMAIN`), leaving zero hardcoded `.eth` strings anywhere else in the repo.

### 1.2 Deploying the Guild Subregistry & Initial 4 Subnames
Under your registered `<parent>.eth`:
1. Deploy a dedicated `PermissionedResolver` (`OwnedResolver` impl `0x115eb53f0c60696633855f90b138178fb40b2b2c`) and subregistry (`UserRegistryImpl` `0x9bd8a88719068d09ecee662f36c0e3856708366a`) via `VerifiableFactory` (`0xda70306c98e97ece36f997a21368e53298572991`) or `@ensdomains/cli` (`ens resolver deploy`, `ens subregistry deploy`, `ens subname create`).
2. Set `<parent>.eth`'s `livery.roster` index text record to `"desk,alpha,beta,skeptic"` so browser clients discover every active and historical guild member directly from Sepolia.
3. Mint the initial 4 guild subnames:
   - `desk.<parent>.eth`: House Master
   - `alpha.<parent>.eth`: Momentum Scout
   - `beta.<parent>.eth`: Mean-Reversion Scout
   - `skeptic.<parent>.eth`: Adversarial Skeptic Auditor
4. Use **Enhanced Access Control** role bitmaps on `PermissionedRegistry` and `PermissionedResolver` so `desk.<parent>.eth` (or the Referee controller role) holds delegated authority to update operational status records and revoke or mint Scout subnames without transferring root ownership.

---

## 2. Publishing All 4 Agent ENSIP Standards (`ENSIP-25`, `26`, `28`, `31`) + Lineage Records

Every agent subname (`desk`, `alpha`, `beta`, `skeptic`, and any newly spawned `scout-N`) publishes **real, functional records** on its Sepolia `PermissionedResolver` that the orchestrator reads before calling the agent:

### 2.1 `ERC-8004` Registration + `ENSIP-25` Binding
1. Mint an `agentId` NFT for each agent in the canonical Sepolia **`ERC-8004 IdentityRegistry` (`0x8004A818BFB912233c491871b3d84c89A494BD9e`)** (and optionally mirror on Hedera Testnet `0x8004A818BFB912233c491871b3d84c89A494BD9e`), setting `tokenURI` to a data or HTTPS Agent Card JSON.
2. Set the **`ENSIP-25`** verification text record on the agent's ENS resolver:
   - Key: `agent-registration[erc7930-sepolia-0x8004a818bfb912233c491871b3d84c89a494bd9e][<agentId>]` (following exact ENSIP-25 key formatting from `https://docs.ens.domains/ensip/25`) -> Value: `"1"` or signed binding URI.

### 2.2 `ENSIP-26` Agent Context, Endpoints, Operational Constitution & Lineage Keys
Set standard text records (`setText`) on each agent's resolver:
- `agent-context`: Compact JSON manifest read live by `HouseMasterOrchestrator`:
  ```json
  {
    "version": "1.1",
    "guild": "Livery",
    "role": "SCOUT_MOMENTUM",
    "status": "ACTIVE_LIVERY",
    "generation": 1,
    "hederaAccountId": "0.0.XXXXXX",
    "constitution": {
      "maxSlippageBps": 150,
      "maxSpendTinybars": 1000000,
      "minReputationFloor": 40,
      "zScoreEntryThreshold": 1.5
    }
  }
  ```
- `agent-endpoint[web]`: `https://<your-api-domain>/api/x402/scout/alpha` *(The Desk Manager resolves this URL live from Sepolia ENS to know where to send its `x402` request.)*
- `agent-endpoint[mcp]`: `https://<your-api-domain>/mcp/agents/alpha`
- `agent-endpoint[a2a]`: `https://<your-api-domain>/.well-known/agent-alpha.json`
- `livery.predecessor`: Empty `""` on Generation 1 agents; set to `"beta.<parent>.eth"` on a spawned heir (`scout-3.<parent>.eth`).
- `livery.replacedBy`: Empty `""` while active; set to `"scout-3.<parent>.eth"` on the revoked predecessor (`beta.<parent>.eth`).

### 2.3 `ENSIP-28` (`ENS Name Owned Accounts`: Cross-Chain Signed Consent)
Each agent signs an **EIP-712 consent message** using its ECDSA key (`PrivateKey.fromStringECDSA` EVM key for Hedera Chain ID `296` + Base Sepolia Chain ID `84532`) proving that account consents to be listed under `<agent>.<parent>.eth`:
- Store `accounts[296]` and `accounts[296][<evmAddr>] = abi.encode(expiresAt, signature)` via ENSIP-24 `setData` (alongside fallback structured text record `ensip28.accounts.296`) so anyone resolving `<agent>.<parent>.eth` can cryptographically verify the agent owns its Hedera ECDSA wallet.

### 2.4 `ENSIP-31` (`payment-preference`)
Set the `payment-preference` data and text record encoding the agent's preferred settlement rail: **Hedera Testnet (`chainId 296`) native `HBAR` (`0.0.0`) via `x402`**, followed by Base Sepolia (`84532`).

---

## 3. Live Dynamic Resolution with Block Provenance (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`)

Use `viem@2.58.8` pointed at `https://ethereum-sepolia-rpc.publicnode.com` with `universalResolverAddress: '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe'` in **both** `apps/api/src/ens/resolver.ts` and `apps/web/src/lib/ens-live.ts`, capturing `resolvedAtBlock` so the UI displays live Sepolia block freshness:

```typescript
import { createPublicClient, fallback, http } from 'viem';
import { sepolia } from 'viem/chains';

export const sepoliaEnsClient = createPublicClient({
  chain: {
    ...sepolia,
    contracts: {
      ...sepolia.contracts,
      ensUniversalResolver: {
        address: '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe',
      },
    },
  },
  transport: fallback([
    http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com', { timeout: 3_500 }),
    http('https://rpc.sepolia.org', { timeout: 3_500 }),
  ]),
});

export async function resolveAgentLiveFromEns(fullEnsName: string) {
  const [blockNumber, contextRaw, webEndpoint, mcpEndpoint, paymentPref, predecessor, replacedBy] =
    await Promise.all([
      sepoliaEnsClient.getBlockNumber(),
      sepoliaEnsClient.getEnsText({ name: fullEnsName, key: 'agent-context' }),
      sepoliaEnsClient.getEnsText({ name: fullEnsName, key: 'agent-endpoint[web]' }),
      sepoliaEnsClient.getEnsText({ name: fullEnsName, key: 'agent-endpoint[mcp]' }),
      sepoliaEnsClient.getEnsText({ name: fullEnsName, key: 'payment-preference' }),
      sepoliaEnsClient.getEnsText({ name: fullEnsName, key: 'livery.predecessor' }),
      sepoliaEnsClient.getEnsText({ name: fullEnsName, key: 'livery.replacedBy' }),
    ]);

  return {
    ensName: fullEnsName,
    resolvedAtBlock: blockNumber.toString(),
    context: contextRaw ? JSON.parse(contextRaw) : null,
    webEndpoint,
    mcpEndpoint,
    paymentPref,
    lineage: {
      predecessorEns: predecessor || null,
      replacedByEns: replacedBy || null,
    },
  };
}
```

> **Why This Wins ENS 1st Place:** If you clear or revoke an agent's ENS record on Sepolia, `HouseMasterOrchestrator` immediately sees `status !== 'ACTIVE_LIVERY'` and `webEndpoint === ''` on the very next call and **stops routing `x402` subcontract fees to that agent**, proving ENS is 100% load-bearing infrastructure rather than a cosmetic badge.

---

## 4. Pre-Audit Insolvency Check, "Strip the Livery" & Bidirectional Lineage (`apps/api/src/ens/evolution.ts`)

### 4.1 Pre-Audit Insolvency Scorecard (Shown Before Pruning)
Before executing on-chain revocation, the Referee evaluates every active Scout against three transparent rules (exposed to the UI so judges see *why* a Scout qualifies for pruning before clicking `Strip Livery & Spawn Heir`):
1. **Net `HBAR` Insolvency:** `netPnlHbar < 0` over the rolling evaluation window (e.g., data relay spend + attributed rejected quotes exceed subcontract earnings).
2. **Adversarial Veto Rate:** Skeptic approval rate `< 40%` across recent proposals.
3. **`ERC-8004` Floor Breach:** Rolling `reputationScore < constitution.minReputationFloor` (`40/100`).

### 4.2 Four-Step On-Chain Revocation, Lineage Linking & Heir Regrowth
When `POST /api/evolution/prune` executes:

1. **Record On-Chain `ERC-8004` Feedback (`0x8004B663056A597Dffe9eCcC1965A193B7388713`):**
   Submit `giveFeedback(agentId, score, tag1="LIVERY_AUDIT", tag2="PRUNED", ...)` linking the HCS audit receipt hash (`erc8004FeedbackTxHash`).
2. **Strip the Losing Scout's Livery on Sepolia ENSv2 (`revokeSepoliaTxHash`):**
   - Update `<loser>.<parent>.eth`'s `agent-context` text record on-chain to `"status": "STRIPPED_INSOLVENT"`, `"replacedBy": "scout-N.<parent>.eth"`, and `"revocationReason"`.
   - Clear `agent-endpoint[web]` to `""`, set `livery.replacedBy` to `"scout-N.<parent>.eth"`, and clear its active role bitmap on `PermissionedRegistry` and `PermissionedResolver`.
3. **Spawn & License the Mutated Generation-2 Heir (`spawnSepoliaTxHash`):**
   - Allocate a fresh Hedera Testnet ECDSA account for `scout-${nextIndex}.${parentDomain}` (e.g., `scout-3.livery.eth`) with mutated constitution bounds: `generation: 2`, `maxSlippageBps: 100` (tightened from `150`), and `zScoreEntryThreshold: 2.2` (tightened from `1.5`).
   - Mint `scout-3.<parent>.eth` under your Sepolia ENSv2 subregistry, set `livery.predecessor = "<loser>.<parent>.eth"`, publish all `ENSIP-25/26/28/31` records, mint its `ERC-8004` Identity NFT, and append `scout-3` to `<parent>.eth`'s `livery.roster` text record so browser `viem` clients discover both the stripped predecessor and its active heir dynamically from Sepolia.
4. **Broadcast Live Proof + Before/After Resolver Diff:**
   Emit `SSE` event `LIVERY_EVOLUTION` returning `EvolutionPruningReceipt` plus a structured `resolverDiff` array (`status: ACTIVE_LIVERY -> STRIPPED_INSOLVENT`, `agent-endpoint[web]: https://... -> [CLEARED]`, `livery.replacedBy: "" -> scout-3.<parent>.eth`, `heir.constitution.maxSlippageBps: 150 -> 100`) and clickable Sepolia Etherscan URLs (detailed in [`10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)).
