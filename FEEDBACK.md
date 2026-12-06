# Livery — Developer Feedback Log

Factual engineering notes and constructive protocol integration feedback gathered during **ETHGlobal Agentic Markets (December 2026)** while building **Livery (`*.livery.eth`)** across Hedera testnet (a public, proof-of-stake distributed ledger using hashgraph consensus), Ethereum Sepolia ENSv2 + `ERC-8004`, and Base Sepolia Bloxchain Protocol.

---

## 1. ParticleCS / Bloxchain Protocol (`@bloxchain/sdk@2.0.2` & `@bloxchain/contracts@2.0.0`)
- **What worked seamlessly:** Deterministic `BasicAccount` cloning via the official Base Sepolia `BasicFactory` (`0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8`), `GuardController` + `RuntimeRBAC` batch meta-transactions separating cold `OWNER_ROLE` signing from hot `BROADCASTER_ROLE` submission, `explainError()` revert decoding (`NoPermission`), and `waitForTransactionAndAssertInner()` preventing silent inner meta-tx reverts.
- **Constructive DX feedback:**
  1. `viem/chains`'s built-in `baseSepolia` includes OP-Stack deposit transaction formatters that conflict with `@bloxchain/sdk`'s unparameterized `PublicClient` TypeScript signature. Widening SDK client generics (or exporting a helper chain config) removes the need for consumers to define a custom `defineChain({ id: 84532, ... })`.
  2. When testing intentional on-chain revert proofs (`executeWithTimeLock` to a non-whitelisted sink), documenting `walletClient.sendTransaction` with explicit gas (instead of `writeContract`, which simulates locally and aborts prior to broadcast) saves builders debugging time.
  3. *(Reminder: submit summary via the official Bloxchain form `https://forms.gle/DKkTisEkeEeh7nay7`.)*

## 2. Hedera (`@hiero-ledger/sdk@2.90.1`, `@x402/hedera@2.33.0`, `@hashgraph/hedera-agent-kit@4.2.0`)
- **What worked seamlessly:** Native `HBAR` (`0.0.0`) `x402` v2 settlements through `Blocky402` (`0.0.7162784`), pre-settle `inspectHederaTransaction()` enabling our `403 SelfPaymentForbidden` firewall before any funds move, `HcsAuditTrailHook` + `AbstractPolicy` in Agent Kit v4, and Supra S-Value Push Oracle reads (`getSvalue(75)` / `getSvalue(432)`).
- **Constructive DX feedback:**
  1. In `@x402/core@2.33.0`, `DEFAULT_ASSETS` only allows USD-pegged tokens (`USDC`) by default, so native `HBAR` (`0.0.0`) requires calling `client.setSpendControls({ allowedAssets: [{ network: 'hedera:testnet', asset: '0.0.0', maxAmountPerPayment }] })` on `x402Client` (rather than on `ExactHederaScheme`). Highlighting this in quickstart snippets avoids silent payment-requirement drops.
  2. In `@hiero-ledger/sdk@2.90.1`, `AccountBalanceQuery` throws a deprecation error at runtime directing developers to Mirror Node REST; removing or deprecating it at the TypeScript level would make migration obvious at compile time.
  3. On ECDSA alias accounts created via `setECDSAKeyWithAlias()`, HTS transfers inside SaucerSwap V1/V2 routers require the account's **ECDSA alias EVM address** (`publicKey.toEvmAddress()`), not the long-zero address (`AccountId.toEvmAddress()`), which reverts with `INVALID_ALIAS_KEY`.
  4. On Hedera testnet, `test-api.saucerswap.finance/tokens` USD metadata diverges from on-chain `WHBAR/SAUCE` pool reserves (`~51–55 SAUCE` per `WHBAR`); routers should compute price impact directly from on-chain `slot0` / `getAmountsOut`.

## 3. Ethereum Sepolia ENSv2 (`UniversalResolverProxy` & `OwnedResolver`) + `ERC-8004`
- **What worked seamlessly:** Pure-`viem` commit-reveal registration of `livery.eth` using `MockUSDC`, deterministic `VerifiableFactory` proxy deployment for `OwnedResolver` and `UserRegistry`, 12-call `multicall` publishing of `ENSIP-25/26/28/31` records, `ERC-8004` `IdentityRegistry` + `ReputationRegistry`, and live browser `UniversalResolverProxy` (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) resolution.
- **Constructive DX feedback:**
  1. `OwnedResolver` expects DNS-encoded `bytes name` (`packetToBytes(fullName)`) rather than `bytes32 namehash` — super clear once seen in the ABI, and great paired with `viem/ens`.
  2. Calling `ReputationRegistry.getClients(agentId)` first before passing non-empty `clientAddresses` to `getSummary()` gives deterministic reputation aggregation across testnets.
3. Canonical `ERC-8004` `ReputationRegistry.giveFeedback()` strictly enforces `Self-feedback not allowed` when called by the Identity NFT owner — having `skeptic.livery.eth`'s distinct ENSIP-28 ECDSA key (`0xd0529129...`) submit feedback creates genuine on-chain separation of duties between guild administrator and adversarial auditor.
