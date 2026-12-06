# 02 — Verified Networks, Contract Address Book, Locked Packages & `.env.example`

> **All endpoints, bytecode deployments, and package versions below were verified live on December 4, 2026.** Do NOT substitute unverified blog addresses or broken RPC endpoints.

---

## 1. Verified Network RPCs, Explorers & Faucets

| Network | Chain ID | Verified Primary RPC URL | Block Explorer | Official Faucet | Critical Notes |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Hedera Testnet** | `296` (`0x128`) | `https://testnet.hashio.io/api` | `https://hashscan.io/testnet` | `https://portal.hedera.com/` | Mirror Node REST: `https://testnet.mirrornode.hedera.com/api/v1` |
| **Ethereum Sepolia** | `11155111` (`0xaa36a7`) | `https://ethereum-sepolia-rpc.publicnode.com` | `https://sepolia.etherscan.io` | `https://www.alchemy.com/faucets/ethereum-sepolia` | **NEVER use `https://sepolia.drpc.org`** (`HTTP 400` failure verified Dec 4). |
| **Base Sepolia** | `84532` (`0x14a34`) | `https://sepolia.base.org` | `https://sepolia.basescan.org` | `https://www.alchemy.com/faucets/base-sepolia` | Primary chain for Bloxchain Vault (avoids Sepolia's ~76.7M clone gas quirk). |
| **Unichain Sepolia** *(Fallback)* | `1301` (`0x515`) | `https://sepolia.unichain.org` | `https://sepolia.uniscan.xyz` | `https://faucet.quicknode.com/unichain/sepolia` | Only needed if Saturday `12:00 UTC` Uniswap fallback is triggered. |
| **Hedera Mainnet** *(Optional Bonus)* | `295` (`0x127`) | `https://mainnet.hashio.io/api` | `https://hashscan.io/mainnet` | *(Real HBAR)* | Mirror Node: `https://mainnet.mirrornode.hedera.com/api/v1` |
| **Ethereum Mainnet** *(Optional Bonus)* | `1` (`0x1`) | `https://ethereum-rpc.publicnode.com` | `https://etherscan.io` | *(Real ETH)* | Optional bonus if attaching a subname to an existing Mainnet `.eth` domain. |

---

## 2. Complete Verified Smart Contract & Facilitator Address Book

### 2.1 Hedera Testnet (`296`) — `Blocky402`, `SaucerSwap`, `Supra` & System Contracts
| Component | Identifier / Address | Verified Role & Gotchas |
| :--- | :--- | :--- |
| **Blocky402 Testnet Facilitator** | `https://api.testnet.blocky402.com` *(check: `/supported`)* | Open testnet `x402` (`v2`, `scheme: "exact"`) facilitator; `feePayer: "0.0.7162784"`. Zero API key required. *(Mainnet: `https://api.blocky402.com`, `feePayer: "0.0.10571514"`).* |
| **SaucerSwap Token Price REST API** | `https://test-api.saucerswap.finance/tokens` *(Mainnet: `https://api.saucerswap.finance/tokens`)* | Open `HTTP 200` JSON price feed (zero API key). **DO NOT use unauthenticated `hermes.pyth.network/v2/updates/price/latest`** (`401 unauthorized`). |
| **SaucerSwap V2 SwapRouter** | Entity `0.0.1414040` · EVM `0x0000000000000000000000000000000000159398` | Verified `DEPLOYED (13,831 bytes)`. *(V1 Router backup: `0.0.19264` / `0x0000000000000000000000000000000000004b40`).* |
| **WHBAR / SAUCE V2 Pool** | Entity `0.0.2661057` · EVM `0x37814edc1ae88cf27c0c346648721fb04e7e0ae7` | Active testnet liquidity pool (`deleted=false`). |
| **WHBAR Token** | Entity `0.0.15058` · EVM `0x0000000000000000000000000000000000003ad2` | Wrapped HBAR on Hedera Testnet. |
| **SAUCE Token** | Entity `0.0.1183558` · EVM `0x0000000000000000000000000000000000120f46` | **CRITICAL:** Run `TokenAssociateTransaction` on the executing Hedera account *before* swapping into `SAUCE`! |
| **HTS System Precompile** | `0x0000000000000000000000000000000000000167` | Hedera Token Service system contract (`HSS` Schedule Service: `0x...016b`). |
| **Supra Oracle Storage / Pull (`296`)** | Storage: `0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917`<br>Pull: `0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0` | Verified `DEPLOYED (209 bytes)` on Hedera Testnet for on-chain oracle reads. |

---

### 2.2 Ethereum Sepolia (`11155111`) & Mainnet (`1`) — Official `ENSv2` Contracts
| Contract | Ethereum Sepolia (`11155111`) | Ethereum Mainnet (`1`) |
| :--- | :--- | :--- |
| **`UpgradableUniversalResolverProxy`** *(Use for all `viem` reads!)* | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` | `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` |
| **`UniversalResolverV2`** | `0x24e1d8e068620b647ca097f961a61055f4f42d72` | `0x06fdd07f007adac667177b46ab2eb9a75132cfd5` |
| **`RootRegistry` (`PermissionedRegistry`)** | `0xb458d6a3a77919449d03e7a6903e7a6903c26827c1ec43f` *(see note: exact verified `0xb458d6a3a77919449d03e7a6903c26827c1ec43f`)* | `0x2553c09be6447beffdb86fa622ad41fb8f77a91e` |
| **`ETHRegistry` (`PermissionedRegistry`)** | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` | `0xf60aba43e1f7f3dab1186ff03b561401c9df85e2` |
| **`ETHRegistrar`** | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` | `0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81` |
| **`PermissionedResolverImpl` (`OwnedResolver`)** | `0x115eb53f0c60696633855f90b138178fb40b2b2c` | `0x565b0f456a04ac9b48758190e90030623cff57c5` |
| **`VerifiableFactory`** | `0xda70306c98e97ece36f997a21368e53298572991` | `0x77510ba162dfea3d8989e3f0928a691b345730d2` |
| **`UserRegistryImpl`** | `0x9bd8a88719068d09ecee662f36c0e3856708366a` | `0xfaa23592aca10a6d8875b18ea86954e8eb6d8d72` |
| **`MockUSDC` (Sepolia Registration Payment Token)** | `0x240b0316df57887dbbe58b586508b19e633a14aa` | *(N/A — Sepolia ENSv2 `.eth` registration pays in `MockUSDC`, NOT native ETH!)* |

*(Double-check note: Sepolia `RootRegistry` is `0xb458d6a3a77919449d03e7a6903c26827c1ec43f` — 40 hex chars.)*

---

### 2.3 Canonical `ERC-8004` (*Trustless Agents*) Registries
> **Gotcha Warning:** Do NOT use Mainnet address `0x8004A169...` on Sepolia (`EMPTY 0x` on testnets!). Use the exact Testnet addresses below across Ethereum Sepolia, Base Sepolia, and Hedera Testnet:

| Contract | Testnets (`Sepolia 11155111`, `Base Sepolia 84532`, `Hedera Testnet 296`) | Ethereum Mainnet (`1`) |
| :--- | :--- | :--- |
| **`IdentityRegistry`** | `0x8004A818BFB912233c491871b3d84c89A494BD9e` | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| **`ReputationRegistry`** | `0x8004B663056A597Dffe9eCcC1965A193B7388713` | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` |

---

### 2.4 Base Sepolia (`84532`) — ParticleCS / Bloxchain Protocol (`@bloxchain/contracts@2.0.0`)
| Contract | Base Sepolia (`84532`) & Sepolia (`11155111`) Address | Important Deployment Rule |
| :--- | :--- | :--- |
| **`BasicFactory`** | `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8` | Deploy on **Base Sepolia (`84532`)** and keep initial `GuardController` batch config lean (stays safely under Base Sepolia's `16,777,216` tx gas cap). |
| **`BasicAccount` (Impl)** | `0xcd82b509a099b69e612ebc8c20bbe9f900b17402` | Cloned deterministically by `BasicFactory`. |
| **`CreateX`** | `0xba5ed099633d3b313e4d5f7bdc1305d3c28ba5ed` | Canonical deterministic deployer. |

---

### 2.5 Conditional Saturday `12:00 UTC` Fallback — Uniswap v4 `PoolManager`
*(Used ONLY if Bloxchain hits an unresolvable blocker before Saturday `12:00 UTC`):*
- **Base Sepolia (`84532`) `PoolManager`:** `0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408`
- **Unichain Sepolia (`1301`) `PoolManager`:** `0x00b036b58a818b1bc34d502d3fe730db729e62ac`
- **Ethereum Sepolia (`11155111`) `PoolManager`:** `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543`

---

## 3. Exact Locked `npm` Package Versions

Pin these exact versions in your root/workspace `package.json` (plus an `overrides` block for `@hiero-ledger/sdk`) to eliminate peer-dependency and prototype-instance conflicts on `Node v26.x`:

```json
{
  "engines": {
    "node": ">=22.23.4"
  },
  "dependencies": {
    "@hiero-ledger/sdk": "2.90.1",
    "@hashgraph/hedera-agent-kit": "4.2.0",
    "@x402/core": "2.33.0",
    "@x402/fetch": "2.33.0",
    "@x402/hedera": "2.33.0",
    "@bloxchain/contracts": "2.0.0",
    "@bloxchain/sdk": "2.0.2",
    "viem": "2.58.8",
    "zod": "^3.24.2",
    "dotenv": "^16.4.7"
  },
  "overrides": {
    "@hiero-ledger/sdk": "2.90.1"
  }
}
```

> **Optional ENSv2 CLI Helper (Installed Globally or Invoked via Tarball URL):**  
> `@ensdomains/cli` is hosted on `pkg.pr.new` (not npm registry):  
> `npm install -D "https://pkg.pr.new/ensdomains/ens-cli/@ensdomains/cli@main"` *(or invoke ENSv2 contracts directly with `viem@2.58.8` ABIs as shown in `05-ENSV2_FLEET_AND_ERC8004_GUIDE.md` so CI/CD builds never depend on preview tarball uptime!).*

---

## 4. Complete `.env.example` (Commit `.env.example`; NEVER Commit `.env`)

```dotenv
# ============================================================================
# LIVERY — ENVIRONMENT CONFIGURATION (.env.example)
# Copy to .env and populate ONLY testnet keys. NEVER commit .env to Git!
# ============================================================================

NODE_ENV=development
PORT=4020
PUBLIC_API_BASE_URL=http://localhost:4020
NEXT_PUBLIC_API_BASE_URL=http://localhost:4020

# --- 1. HEDERA TESTNET (Chain ID 296) ---
HEDERA_NETWORK=testnet
HEDERA_RPC_URL=https://testnet.hashio.io/api
HEDERA_MIRROR_NODE_URL=https://testnet.mirrornode.hedera.com/api/v1
BLOCKY402_FACILITATOR_URL=https://api.testnet.blocky402.com

# Bootstrap Funding Operator (Only used by setup script to create/fund agent accounts;
# NEVER used to call /api/x402/market-call!)
HEDERA_OPERATOR_ACCOUNT_ID=0.0.XXXXXX
HEDERA_OPERATOR_ECDSA_PRIVATE_KEY=0xYOUR_HEDERA_PORTAL_ECDSA_HEX_KEY

# Populated automatically by `npm run bootstrap:hedera` (saved in deployments/testnet-manifest.json):
DESK_HEDERA_ACCOUNT_ID=
DESK_HEDERA_PRIVATE_KEY=
ALPHA_SCOUT_HEDERA_ACCOUNT_ID=
ALPHA_SCOUT_HEDERA_PRIVATE_KEY=
BETA_SCOUT_HEDERA_ACCOUNT_ID=
BETA_SCOUT_HEDERA_PRIVATE_KEY=
SKEPTIC_HEDERA_ACCOUNT_ID=
SKEPTIC_HEDERA_PRIVATE_KEY=

# Strictly Isolated Judge Sandbox Account (Excluded from Audited P&L Ledger!)
SANDBOX_CALLER_HEDERA_ACCOUNT_ID=
SANDBOX_CALLER_HEDERA_PRIVATE_KEY=
SANDBOX_DESK_HEDERA_ACCOUNT_ID=

# Hedera Consensus Service (HCS) Topics (Populated by bootstrap:hedera)
AUDITED_HCS_LEDGER_TOPIC_ID=
AUDITED_HCS_DEBATE_TOPIC_ID=
SANDBOX_HCS_TOPIC_ID=

# --- 2. ETHEREUM SEPOLIA (Chain ID 11155111 — ENSv2 & ERC-8004) ---
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
EVM_DEPLOYER_PRIVATE_KEY=0xYOUR_SEPOLIA_AND_BASE_SEPOLIA_TESTNET_PRIVATE_KEY

# Preferred parent label (script auto-checks availability: livery -> liveryguild -> liveryhouse)
ENS_PREFERRED_LABEL=livery
ENS_PARENT_DOMAIN=
ENS_SUBREGISTRY_ADDRESS=
ENS_UNIVERSAL_RESOLVER=0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe
ERC8004_IDENTITY_REGISTRY=0x8004A818BFB912233c491871b3d84c89A494BD9e
ERC8004_REPUTATION_REGISTRY=0x8004B663056A597Dffe9eCcC1965A193B7388713

# --- 3. BASE SEPOLIA (Chain ID 84532 — Bloxchain Safety Vault) ---
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
BLOXCHAIN_BASIC_FACTORY=0xd0b7fb73518a6f02a06213c909ecb9f410c48da8
BLOXCHAIN_GOVERNED_ACCOUNT_ADDRESS=
BLOXCHAIN_ALLOWED_TARGET_ADDRESS=

# --- 4. OPTIONAL BOUNDED LLM ENRICHER (Deterministic fallback runs if blank) ---
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
```
