# 06: Bloxchain Safety Lockbox (`Base Sepolia`) & Saturday Noon Uniswap Fallback

> **Mandatory ParticleCS / Bloxchain Pass/Fail Gates (`/prizes/particlecs`):**
> 1. Build with latest public **`@bloxchain/contracts` (`2.0.0`)** and **`@bloxchain/sdk` (`2.0.2`)** + `viem` using current official deployment addresses.
> 2. Deploy on an officially supported network (**use `Base Sepolia` `84532`**) with **at least 1 governed Account**.
> 3. **Demonstrate BOTH 1 allowed action AND 1 rejected action enforced on-chain** in your `2` to `4` minute video and link both explorer transactions in `README.md`.
> 4. Submit the official **Bloxchain Builder Feedback Form**: `https://forms.gle/DKkTisEkeEeh7nay7`.

---

## 1. Why Base Sepolia (`84532`) Instead of Ethereum Sepolia (`11155111`)

Live verification on December 4 caught an important gas difference:
- On Ethereum Sepolia, cloning `BasicAccount` via `BasicFactory` (`0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`) consumes `~76.7M` gas (requiring special `100M` gas overrides that public RPCs reject).
- On **Base Sepolia (`https://sepolia.base.org`, Chain ID `84532`)**, `BasicFactory` (`0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`) deploys cleanly within standard L2 gas limits. Keep initial `createAccount` initialization parameters minimal, then add `GuardController` allowlist rules in a second transaction so each transaction stays comfortably below Base Sepolia's `16,777,216` (`2^24`) per-tx gas cap.

---

## 2. Deploying & Configuring the Livery Strongroom Vault (`scripts/03-bootstrap-bloxchain.ts`)

1. **Inspect Exact SDK Exports First:**
   In Milestone `M1`, inspect `node_modules/@bloxchain/sdk` and `node_modules/@bloxchain/contracts` (specifically `SecureOwnable`, `RuntimeRBAC`, `GuardController`, `EngineBlox`, and `official-deployed-addresses.json` for `baseSepolia` / `84532`) so every helper call uses exact `2.0.2` method signatures.
2. **Deploy Governed Account (`BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`):**
   - **Owner Role:** Your primary deployer EOA (`EVM_DEPLOYER_PRIVATE_KEY`).
   - **Broadcaster / Agent Requester Role (`RuntimeRBAC`):** A separate derived EOA representing `desk.<parent>.eth` (`DESK_BASE_SEPOLIA_PRIVATE_KEY`), granted *only* scoped execution and request rights, never unilateral owner admin rights.
3. **Configure `GuardController` On-Chain Guardrails:**
   - **Approved Target Allowlist:** Deploy a compact 30-line `LiverySettlementVault.sol` (compiled cleanly with `solc@0.8.39` inside Node.js, zero `forge` CLI required) or allowlist a designated treasury settlement receiver address `BLOXCHAIN_ALLOWED_TARGET_ADDRESS` + function selector `recordVerifiedTrade(bytes32,uint256)` with a **max value cap of `0.001 ETH` (`1000000000000000 wei`)**.
   - **Implicit Deny on Everything Else:** Any call to an unapproved target (such as attacker sink `0x000000000000000000000000000000000000dEaD`), any value transfer exceeding `0.001 ETH`, or any unauthorized role call is **deterministically blocked on-chain** by `GuardController` and `RuntimeRBAC`.

---

## 3. Pre-Flight Policy Check + Dual On-Chain Guardrail Proofs (`apps/api/src/vault/bloxchain.ts`)

To give judges full transparency into *how* `GuardController` evaluates agent intent before and during Base Sepolia settlement, Strongroom executions run a **Two-Layer Guardrail Pipeline** serialized through an in-memory nonce mutex (`baseSepoliaTxMutex`):

### 3.1 Layer 1: Pre-Flight Policy Matrix & `simulateContract` Decoding
Before broadcasting to Base Sepolia (`84532`), `evaluateStrongroomPolicyPreFlight` evaluates the outgoing call tuple against the three active vault invariants and runs `publicClient.simulateContract`:

| Policy Rule | Allowed Settlement (`test-allowed`) | Simulated Rogue Drain (`test-rogue`) |
| :--- | :--- | :--- |
| **1. `RuntimeRBAC` Caller Role** | `DESK_BROADCASTER` (`PASS`) | `DESK_BROADCASTER` compromised key (`PASS` role, moves to Guard check) |
| **2. `GuardController` Target & Selector** | `BLOXCHAIN_ALLOWED_TARGET_ADDRESS` + `recordVerifiedTrade` (`PASS`) | `0x000000000000000000000000000000000000dEaD` (`FAIL: TargetNotWhitelisted`) |
| **3. Per-Tx Value Cap (`<= 0.001 ETH`)** | `0.0001 ETH` (`100000000000000 wei`) (`PASS`) | `0.5000 ETH` (`500000000000000000 wei`, `500x` over cap) (`FAIL: ValueExceedsCap`) |

### 3.2 Layer 2: Real Base Sepolia On-Chain Receipts (`EXECUTED` vs `REVERTED_BY_GUARD_CONTROLLER`)

1. **`POST /api/vault/test-allowed` (Green Light: Approved Guild Settlement):**
   - Triggered automatically whenever `Skeptic` approves a `MarketCall` (and clickable manually in the Strongroom region of the Observatory UI).
   - `desk.<parent>.eth`'s Base Sepolia wallet submits a valid within-cap (`0.0001 ETH`, allowlisted target and selector) call through the Bloxchain Governed Account.
   - Waits for `publicClient.waitForTransactionReceipt({ hash })`, confirms `receipt.status === 'success'`, persists `latestAllowedVaultTx` to `deployments/testnet-manifest.json`, and streams `VAULT_GUARDRAIL` (`EXECUTED`) over `SSE`.
2. **`POST /api/vault/test-rogue` (Crimson Light: Prompt-Injection Drain Blocked On-Chain):**
   - Triggered when a judge or viewer clicks `Simulate Rogue Drain Attack` in the Strongroom UI (detailed in [`10-END_TO_END_USER_FLOWS_AND_CORE_UX.md`](./10-END_TO_END_USER_FLOWS_AND_CORE_UX.md)).
   - First calls `publicClient.simulateContract` inside a `try/catch` to extract the exact custom error name (`decodedRevertReason`, e.g., `TargetNotWhitelisted` or `GuardRejected`).
   - Next, submits `walletClient.writeContract` with an **explicit fixed gas limit (`gas: 350_000n`)** so `viem` does not abort locally during `eth_estimateGas` and instead broadcasts the rogue call onto Base Sepolia (`84532`).
   - Waits for `publicClient.waitForTransactionReceipt({ hash })` (catching `TransactionExecutionError` / checking `receipt.status === 'reverted'` or `ExecutionRejected` event logs), persists `latestBlockedRogueTx` to `deployments/testnet-manifest.json`, and returns **both** `decodedRevertReason` and the live `https://sepolia.basescan.org/tx/${hash}` proof URL inside `VaultGuardrailReceipt`.

---

## 4. Clean Saturday `12:00 UTC` Fallback Pivot to Uniswap Foundation (`$3,000` Classic)

Keep `apps/api/src/vault/uniswap-backup.ts` ready as a compact 80-line safety net.

> **Decision Gate (`Saturday, Dec 5 at 12:00 UTC`):**  
> Check `deployments/testnet-manifest.json`. If you already have **1 confirmed `ALLOWED` BaseScan tx + 1 confirmed `REJECTED` BaseScan tx** on your Bloxchain Governed Account, **DO NOT PIVOT** and lock Bloxchain as Partner #3.  
> **ONLY IF** Bloxchain is blocked at `12:00 UTC` Saturday, flip `PARTNER_SLOT_3=UNISWAP` in `.env` and activate the Uniswap module below:

### Uniswap Fallback Checklist (Zero Disruption to Hedera or ENSv2)
1. Install `@uniswap/universal-router-sdk@5.17.0` and `@uniswap/v4-core@1.0.2`.
2. Wire `desk.<parent>.eth` on **Base Sepolia (`84532`, `PoolManager` `0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408`)** or **Unichain Sepolia (`1301`, `PoolManager` `0x00b036b58a818b1bc34d502d3fe730db729e62ac`)** to execute verified swaps with dynamic slippage bounds read from `ENSv2` text records (`X-Agent-Info: livery-desk/1.0`).
3. Populate root **`FEEDBACK.md`** with detailed, factual developer feedback on integrating `@uniswap/universal-router-sdk` and `Uniswap/uniswap-ai` into autonomous `x402` + `ENSv2` agents.
4. Submit **`https://developers.uniswap.org/hackathon-feedback`** linking directly to your public GitHub `FEEDBACK.md`.
5. Add **exact GitHub permalink line-number links** in `README.md` pointing to your Uniswap integration lines.
