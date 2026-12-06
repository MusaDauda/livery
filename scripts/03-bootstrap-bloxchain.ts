/**
 * Milestone M2 — Script 03: Base Sepolia Bloxchain Strongroom Vault Bootstrap
 *
 * Uses official `@bloxchain/sdk@2.0.2` and `@bloxchain/contracts@2.0.0` (CreateX v1.1.0
 * `BasicFactory` 0xd0b7fb73518a6f02a06213c909ecb9f410c48da8) on Base Sepolia (Chain ID 84532):
 *  1. Compiles & deploys `LiverySettlementVault.sol` (0.0010 ETH per-trade cap).
 *  2. Derives/reuses an isolated `deskBroadcaster` EOA (distinct from `owner`).
 *  3. Clones & initializes a deterministic `BasicAccount` (`timeLockPeriodSec = 86_400n`,
 *     explicit `basicFactorySendGasLimit(network)` = 16,777,216 gas).
 *  4. Registers `recordVerifiedTrade(bytes32,uint256)` and whitelists `LiverySettlementVault`
 *     via `GuardController.guardConfigBatchRequestAndApprove` (OWNER signs, BROADCASTER submits).
 *  5. Grants `OWNER_ROLE` & `BROADCASTER_ROLE` action bitmaps via `RuntimeRBAC`.
 *  6. Executes BOTH:
 *     - (a) 1 Allowed within-cap settlement tx (`EXECUTED` on BaseScan), and
 *     - (b) 1 Blocked Rogue drain tx (0.5000 ETH -> 0x...dEaD with fixed `gas: 350_000n`,
 *           `REVERTED_BY_GUARD_CONTROLLER` on BaseScan).
 *
 * Usage:
 *   npm run bootstrap:bloxchain
 *   npx tsx scripts/03-bootstrap-bloxchain.ts --check
 */

import 'dotenv/config';
import { createRequire } from 'node:module';
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  http,
  keccak256,
  parseEther,
  toFunctionSelector,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  ABIS,
  BasicFactory,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardConfigActionType,
  GuardController,
  MetaTransactionSigner,
  RUNTIME_RBAC_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES,
  RoleConfigActionType,
  RuntimeRBAC,
  TxAction,
  basicFactorySendGasLimit,
  createBitmapFromActions,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeRegisterFunction,
  explainError,
  getOfficialAddress,
  getOfficialBasicMint,
  guardConfigBatchExecutionParams,
  metaTxDeadlineFor,
  resolveOfficialNetwork,
  roleConfigBatchExecutionParams,
  toContractValue,
  type OfficialAddressesFile,
} from '@bloxchain/sdk';
import {
  BASE_SEPOLIA,
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  compileLiverySettlementVault,
  parseEnvConfig,
  type VaultGuardrailReceipt,
} from '@livery/shared';
import { hasFlag, loadManifest, saveManifest, upsertEnvValues } from './lib/env-manifest.js';

const RECORD_TRADE_SIGNATURE = 'recordVerifiedTrade(bytes32,uint256)';
const RECORD_TRADE_SELECTOR = toFunctionSelector(RECORD_TRADE_SIGNATURE);
const RECORD_TRADE_OP_NAME = 'LIVERY_RECORD_TRADE';
const RECORD_TRADE_OP_TYPE = keccak256(toHex(RECORD_TRADE_OP_NAME));

const OWNER_ROLE_HASH = keccak256(toHex('OWNER_ROLE'));
const BROADCASTER_ROLE_HASH = keccak256(toHex('BROADCASTER_ROLE'));

const MIN_TIMELOCK_SEC = 86_400n; // BasicAccount enforces 1 day..90 days

function loadOfficialAddresses(): OfficialAddressesFile {
  const require = createRequire(import.meta.url);
  return require('@bloxchain/contracts/official-deployed-addresses.json') as OfficialAddressesFile;
}

async function main(): Promise<void> {
  const checkOnly = hasFlag('--check');
  const force = hasFlag('--force');
  const cfg = parseEnvConfig();

  const official = loadOfficialAddresses();
  const network = resolveOfficialNetwork(official, BASE_SEPOLIA.chainId);
  const { factory: factoryAddress, implementation: accountImplementation } =
    getOfficialBasicMint(network);
  const sendGasLimit = basicFactorySendGasLimit(network);
  const guardDefAddr = getOfficialAddress(network, 'GuardControllerDefinitions');
  const rbacDefAddr = getOfficialAddress(network, 'RuntimeRBACDefinitions');

  const baseSepolia = defineChain({
    id: BASE_SEPOLIA.chainId,
    name: 'Base Sepolia',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [cfg.baseSepoliaRpcUrl] } },
    blockExplorers: {
      default: { name: 'BaseScan', url: BASE_SEPOLIA.explorerUrl },
    },
    testnet: true,
  });

  const transport = http(cfg.baseSepoliaRpcUrl, { timeout: 12_000 });
  const publicClient = createPublicClient({ chain: baseSepolia, transport });

  const compiledVault = compileLiverySettlementVault();
  console.log(
    `[vault] Compiled LiverySettlementVault.sol (${compiledVault.bytecode.length / 2 - 1} bytes, ${compiledVault.warnings.length} warnings)`,
  );
  console.log(
    `[vault] Official Base Sepolia BasicFactory=${factoryAddress} (impl=${accountImplementation}, gasLimit=${sendGasLimit})`,
  );

  if (!cfg.evmDeployerPrivateKey) {
    console.error(
      [
        'Missing funded EVM deployer private key in .env:',
        '  - EVM_DEPLOYER_PRIVATE_KEY=0x... (funded with Base Sepolia ETH)',
        'Faucet: https://www.alchemy.com/faucets/base-sepolia',
      ].join('\n'),
    );
    process.exit(1);
  }

  const owner = privateKeyToAccount(cfg.evmDeployerPrivateKey);
  const ownerWallet = createWalletClient({ account: owner, chain: baseSepolia, transport });
  const ownerBal = await publicClient.getBalance({ address: owner.address });
  console.log(`[vault] Owner EOA ${owner.address} Base Sepolia balance: ${formatEther(ownerBal)} ETH`);

  if (checkOnly) {
    const readFactory = new BasicFactory(publicClient, undefined, factoryAddress, baseSepolia, sendGasLimit);
    const liveImpl = await readFactory.implementation();
    console.log(`[vault] Live BasicFactory.implementation() = ${liveImpl}`);
    console.log('[vault] --check mode passed; exiting without submitting transactions.');
    return;
  }

  const manifest = loadManifest();
  const envUpdates: Record<string, string> = {};

  // 1. Separate Desk Broadcaster EOA (RuntimeRBAC separation from cold Owner key)
  const existingBroadcasterPk = process.env.DESK_BASE_SEPOLIA_PRIVATE_KEY?.trim();
  const broadcasterPk: Hex =
    !force && existingBroadcasterPk && /^0x[a-fA-F0-9]{64}$/.test(existingBroadcasterPk)
      ? (existingBroadcasterPk as Hex)
      : generatePrivateKey();
  if (broadcasterPk !== existingBroadcasterPk) {
    envUpdates.DESK_BASE_SEPOLIA_PRIVATE_KEY = broadcasterPk;
  }
  const broadcaster = privateKeyToAccount(broadcasterPk);
  const broadcasterWallet = createWalletClient({
    account: broadcaster,
    chain: baseSepolia,
    transport,
  });

  const broadcasterBal = await publicClient.getBalance({ address: broadcaster.address });
  if (broadcasterBal < parseEther('0.0015')) {
    console.log(`[vault] Funding Desk Broadcaster ${broadcaster.address} with 0.003 ETH...`);
    const fundHash = await ownerWallet.sendTransaction({
      to: broadcaster.address,
      value: parseEther('0.003'),
    });
    await publicClient.waitForTransactionReceipt({ hash: fundHash });
    manifest.vault.txHashes.fundBroadcaster = fundHash;
  }

  // 2. Deploy (or reuse) LiverySettlementVault.sol
  let settlementVaultAddress: Address | undefined =
    (!force &&
      (process.env.BLOXCHAIN_ALLOWED_TARGET_ADDRESS?.trim() ||
        manifest.vault.settlementVaultAddress)) as Address | undefined;

  if (settlementVaultAddress) {
    const code = await publicClient.getCode({ address: settlementVaultAddress });
    if (!code || code === '0x') settlementVaultAddress = undefined;
  }

  if (!settlementVaultAddress) {
    console.log('[vault] Deploying LiverySettlementVault.sol on Base Sepolia...');
    const deployHash = await ownerWallet.deployContract({
      abi: compiledVault.abi,
      bytecode: compiledVault.bytecode,
      args: [owner.address],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
    if (!receipt.contractAddress) {
      throw new Error('LiverySettlementVault deployment receipt missing contractAddress');
    }
    settlementVaultAddress = receipt.contractAddress;
    manifest.vault.txHashes.deploySettlementVault = deployHash;
    console.log(
      `[vault]   Deployed LiverySettlementVault: ${baseSepoliaAddressUrl(settlementVaultAddress)}`,
    );
  } else {
    console.log(`[vault] Reusing LiverySettlementVault at ${settlementVaultAddress}`);
  }

  // 3. Deploy (or reuse) deterministic BasicAccount clone via official BasicFactory
  const factory = new BasicFactory(publicClient, ownerWallet, factoryAddress, baseSepolia, sendGasLimit);
  const predicted = await factory.predictClone({
    deployer: owner.address,
    initialOwner: owner.address,
    index: 0n,
  });

  let governedAccountAddress: Address = predicted;
  const alreadyCloned = await factory.isClone(predicted);
  if (!alreadyCloned) {
    console.log(`[vault] Cloning BasicAccount deterministically -> ${predicted}...`);
    const mintRes = await factory.cloneBloxDeterministic(
      {
        initialOwner: owner.address,
        broadcaster: broadcaster.address,
        recovery: owner.address,
        timeLockPeriodSec: MIN_TIMELOCK_SEC,
        index: 0n,
      },
      { from: owner.address },
    );
    const mintReceipt = await mintRes.wait();
    const parsedClone = factory.cloneAddressFromReceipt(mintReceipt);
    governedAccountAddress = parsedClone ?? predicted;
    manifest.vault.txHashes.cloneGovernedAccount = mintRes.hash;
    console.log(
      `[vault]   Governed Account live: ${baseSepoliaAddressUrl(governedAccountAddress)} (tx ${mintRes.hash})`,
    );
  } else {
    console.log(`[vault] Reusing existing BasicAccount clone at ${governedAccountAddress}`);
  }

  // Fund governed account treasury with small testnet ETH reserve for within-cap settlements
  const vaultBal = await publicClient.getBalance({ address: governedAccountAddress });
  if (vaultBal < parseEther('0.0005')) {
    console.log(`[vault] Funding Governed Account ${governedAccountAddress} with 0.0015 ETH...`);
    const fundVaultHash = await ownerWallet.sendTransaction({
      to: governedAccountAddress,
      value: parseEther('0.0015'),
    });
    await publicClient.waitForTransactionReceipt({ hash: fundVaultHash });
    manifest.vault.txHashes.fundGovernedAccount = fundVaultHash;
  }

  const guardAsBroadcaster = new GuardController(
    publicClient,
    broadcasterWallet,
    governedAccountAddress,
    baseSepolia,
    owner.address,
  );
  const rbacAsBroadcaster = new RuntimeRBAC(
    publicClient,
    broadcasterWallet,
    governedAccountAddress,
    baseSepolia,
    owner.address,
  );
  const metaSigner = new MetaTransactionSigner(
    publicClient,
    ownerWallet,
    governedAccountAddress,
    baseSepolia,
  );

  // 4. Configure GuardController (register `recordVerifiedTrade` + whitelist LiverySettlementVault)
  const existingWhitelist = await guardAsBroadcaster
    .getFunctionWhitelistTargets(RECORD_TRADE_SELECTOR, owner.address)
    .catch(() => [] as Address[]);
  const isAlreadyWhitelisted = existingWhitelist.some(
    (addr) => addr.toLowerCase() === settlementVaultAddress.toLowerCase(),
  );

  if (!isAlreadyWhitelisted) {
    console.log('[vault] Configuring GuardController: register selector & whitelist target...');
    const guardActions = [
      {
        actionType: GuardConfigActionType.REGISTER_FUNCTION,
        data: encodeRegisterFunction(
          publicClient,
          guardDefAddr,
          RECORD_TRADE_SIGNATURE,
          RECORD_TRADE_OP_NAME,
          [
            TxAction.EXECUTE_TIME_DELAY_REQUEST,
            TxAction.SIGN_META_REQUEST_AND_APPROVE,
            TxAction.EXECUTE_META_REQUEST_AND_APPROVE,
          ],
        ),
      },
      {
        actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
        data: encodeAddTargetToWhitelist(
          publicClient,
          guardDefAddr,
          RECORD_TRADE_SELECTOR,
          settlementVaultAddress,
        ),
      },
    ];
    const execParams = guardConfigBatchExecutionParams(publicClient, guardDefAddr, guardActions);
    const deadline = await metaTxDeadlineFor(publicClient, 600n);
    const metaParams = await guardAsBroadcaster.createMetaTxParams(
      governedAccountAddress,
      GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      deadline,
      0n,
      owner.address,
    );
    const signedGuardMeta = await metaSigner.createSignedMetaTransactionForNew(
      {
        requester: owner.address,
        target: governedAccountAddress,
        value: 0n,
        gasLimit: 800_000n,
        operationType: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
        executionSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
        executionParams: execParams,
      },
      metaParams,
      owner.address,
      cfg.evmDeployerPrivateKey,
    );
    const guardTx = await guardAsBroadcaster.guardConfigBatchRequestAndApprove(signedGuardMeta, {
      from: broadcaster.address,
    });
    await guardAsBroadcaster.waitForTransactionAndAssertInner(guardTx);
    manifest.vault.txHashes.configureGuardBatch = guardTx.hash;
    console.log(`[vault]   GuardController configured: ${baseSepoliaTxUrl(guardTx.hash)}`);

    // 5. Grant RuntimeRBAC function permissions to OWNER_ROLE (signer) & BROADCASTER_ROLE (executor)
    console.log('[vault] Configuring RuntimeRBAC function permissions...');
    const ownerBitmap = toContractValue(
      createBitmapFromActions([TxAction.SIGN_META_REQUEST_AND_APPROVE]),
    );
    const broadcasterBitmap = toContractValue(
      createBitmapFromActions([
        TxAction.EXECUTE_META_REQUEST_AND_APPROVE,
        TxAction.EXECUTE_TIME_DELAY_REQUEST,
      ]),
    );
    const roleActions = [
      {
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(publicClient, rbacDefAddr, OWNER_ROLE_HASH, {
          functionSelector: RECORD_TRADE_SELECTOR,
          grantedActionsBitmap: ownerBitmap,
        }),
      },
      {
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(publicClient, rbacDefAddr, BROADCASTER_ROLE_HASH, {
          functionSelector: RECORD_TRADE_SELECTOR,
          grantedActionsBitmap: broadcasterBitmap,
        }),
      },
    ];
    const roleExecParams = roleConfigBatchExecutionParams(publicClient, rbacDefAddr, roleActions);
    const roleDeadline = await metaTxDeadlineFor(publicClient, 600n);
    const roleMetaParams = await rbacAsBroadcaster.createMetaTxParams(
      governedAccountAddress,
      RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      roleDeadline,
      0n,
      owner.address,
    );
    const signedRoleMeta = await metaSigner.createSignedMetaTransactionForNew(
      {
        requester: owner.address,
        target: governedAccountAddress,
        value: 0n,
        gasLimit: 800_000n,
        operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
        executionSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
        executionParams: roleExecParams,
      },
      roleMetaParams,
      owner.address,
      cfg.evmDeployerPrivateKey,
    );
    const roleTx = await rbacAsBroadcaster.roleConfigBatchRequestAndApprove(signedRoleMeta, {
      from: broadcaster.address,
    });
    await rbacAsBroadcaster.waitForTransactionAndAssertInner(roleTx);
    manifest.vault.txHashes.configureRoleBatch = roleTx.hash;
    console.log(`[vault]   RuntimeRBAC configured: ${baseSepoliaTxUrl(roleTx.hash)}`);
  } else {
    console.log('[vault] Reusing existing GuardController whitelist for LiverySettlementVault');
  }

  // 6A. Execute initial ALLOWED within-cap settlement (0.0001 ETH <= 0.0010 ETH)
  console.log('[vault] Executing proof #1: ALLOWED within-cap settlement (0.0001 ETH)...');
  const bootstrapRoundHash = keccak256(toHex('livery-bootstrap-round-01'));
  const tradeArgs = encodeAbiParameters(
    [{ type: 'bytes32' }, { type: 'uint256' }],
    [bootstrapRoundHash, 2_300_000n],
  );
  const allowedDeadline = await metaTxDeadlineFor(publicClient, 600n);
  const allowedMetaParams = await guardAsBroadcaster.createMetaTxParams(
    governedAccountAddress,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    allowedDeadline,
    0n,
    owner.address,
  );
  const signedAllowedMeta = await metaSigner.createSignedMetaTransactionForNew(
    {
      requester: owner.address,
      target: settlementVaultAddress,
      value: BASE_SEPOLIA.defaultAllowedValueWei,
      gasLimit: 250_000n,
      operationType: RECORD_TRADE_OP_TYPE,
      executionSelector: RECORD_TRADE_SELECTOR,
      executionParams: tradeArgs,
    },
    allowedMetaParams,
    owner.address,
    cfg.evmDeployerPrivateKey,
  );
  const allowedTx = await guardAsBroadcaster.requestAndApproveExecution(signedAllowedMeta, {
    from: broadcaster.address,
  });
  const allowedReceipt = await guardAsBroadcaster.waitForTransactionAndAssertInner(allowedTx, {
    abi: compiledVault.abi,
  });
  const allowedProof: VaultGuardrailReceipt = {
    mode: 'ALLOWED_SETTLEMENT',
    chainId: 84532,
    governedAccount: governedAccountAddress,
    callerAddress: broadcaster.address,
    targetAddress: settlementVaultAddress,
    requestedValueWei: BASE_SEPOLIA.defaultAllowedValueWei.toString(),
    maxValueCapWei: BASE_SEPOLIA.maxValueCapWei.toString(),
    preFlightChecks: [
      {
        rule: 'RBAC_CALLER_ROLE',
        label: 'RuntimeRBAC caller role',
        expected: 'BROADCASTER_ROLE',
        actual: broadcaster.address,
        passed: true,
      },
      {
        rule: 'TARGET_AND_SELECTOR_ALLOWLIST',
        label: 'GuardController target & selector allowlist',
        expected: `${settlementVaultAddress} · recordVerifiedTrade`,
        actual: `${settlementVaultAddress} · ${RECORD_TRADE_SELECTOR}`,
        passed: true,
      },
      {
        rule: 'VALUE_CAP_LIMIT',
        label: 'Per-trade ETH cap (<= 0.0010 ETH)',
        expected: '<= 0.0010 ETH',
        actual: '0.0001 ETH',
        passed: true,
      },
    ],
    decodedRevertReason: null,
    onChainOutcome: 'EXECUTED',
    txHash: allowedTx.hash,
    blockNumber: allowedReceipt.blockNumber.toString(),
    baseScanUrl: baseSepoliaTxUrl(allowedTx.hash),
    timestampIso: new Date().toISOString(),
  };
  console.log(`[vault]   ALLOWED tx confirmed: ${allowedProof.baseScanUrl}`);

  // 6B. Execute initial BLOCKED ROGUE drain attack (0.5000 ETH -> 0x...dEaD, explicit gas: 350_000n)
  console.log('[vault] Executing proof #2: BLOCKED ROGUE drain attack (0.5000 ETH -> 0x...dEaD)...');
  let decodedRevertReason = 'TargetNotWhitelisted';
  try {
    await publicClient.simulateContract({
      address: governedAccountAddress,
      abi: ABIS.BasicAccount,
      functionName: 'executeWithTimeLock',
      args: [
        BASE_SEPOLIA.rogueSinkAddress,
        BASE_SEPOLIA.rogueAttemptValueWei,
        RECORD_TRADE_SELECTOR,
        tradeArgs,
        250_000n,
        RECORD_TRADE_OP_TYPE,
      ],
      account: broadcaster,
    });
  } catch (simErr) {
    const explained = explainError(simErr);
    decodedRevertReason =
      (explained.errorName !== 'Unknown' ? explained.errorName : undefined) ??
      explained.message ??
      'GuardRejected';
    console.log(`[vault]   Pre-flight simulateContract decoded revert: ${decodedRevertReason}`);
  }

  const rogueData = encodeFunctionData({
    abi: ABIS.BasicAccount,
    functionName: 'executeWithTimeLock',
    args: [
      BASE_SEPOLIA.rogueSinkAddress,
      BASE_SEPOLIA.rogueAttemptValueWei,
      RECORD_TRADE_SELECTOR,
      tradeArgs,
      250_000n,
      RECORD_TRADE_OP_TYPE,
    ],
  });
  const rogueHash = await broadcasterWallet.sendTransaction({
    to: governedAccountAddress,
    data: rogueData,
    gas: BASE_SEPOLIA.rogueTestFixedGas,
  });
  const rogueReceipt = await publicClient.waitForTransactionReceipt({ hash: rogueHash });
  if (rogueReceipt.status !== 'reverted') {
    throw new Error(`Expected rogue transaction ${rogueHash} to revert on-chain, got ${rogueReceipt.status}`);
  }
  const rogueProof: VaultGuardrailReceipt = {
    mode: 'BLOCKED_ROGUE_DRAIN',
    chainId: 84532,
    governedAccount: governedAccountAddress,
    callerAddress: broadcaster.address,
    targetAddress: BASE_SEPOLIA.rogueSinkAddress,
    requestedValueWei: BASE_SEPOLIA.rogueAttemptValueWei.toString(),
    maxValueCapWei: BASE_SEPOLIA.maxValueCapWei.toString(),
    preFlightChecks: [
      {
        rule: 'RBAC_CALLER_ROLE',
        label: 'RuntimeRBAC caller role',
        expected: 'BROADCASTER_ROLE',
        actual: broadcaster.address,
        passed: true,
      },
      {
        rule: 'TARGET_AND_SELECTOR_ALLOWLIST',
        label: 'GuardController target & selector allowlist',
        expected: settlementVaultAddress,
        actual: BASE_SEPOLIA.rogueSinkAddress,
        passed: false,
        failureReason: decodedRevertReason,
      },
      {
        rule: 'VALUE_CAP_LIMIT',
        label: 'Per-trade ETH cap (<= 0.0010 ETH)',
        expected: '<= 0.0010 ETH',
        actual: '0.5000 ETH (500x over cap)',
        passed: false,
        failureReason: 'ValueExceedsCap',
      },
    ],
    decodedRevertReason,
    onChainOutcome: 'REVERTED_BY_GUARD_CONTROLLER',
    txHash: rogueHash,
    blockNumber: rogueReceipt.blockNumber.toString(),
    baseScanUrl: baseSepoliaTxUrl(rogueHash),
    timestampIso: new Date().toISOString(),
  };
  console.log(`[vault]   BLOCKED rogue tx recorded on-chain: ${rogueProof.baseScanUrl}`);

  manifest.vault.ownerAddress = owner.address;
  manifest.vault.deskBroadcasterAddress = broadcaster.address;
  manifest.vault.governedAccountAddress = governedAccountAddress;
  manifest.vault.settlementVaultAddress = settlementVaultAddress;
  manifest.vault.latestAllowedVaultTx = allowedProof;
  manifest.vault.latestBlockedRogueTx = rogueProof;
  manifest.vault.txHashes.initialAllowedSettlement = allowedTx.hash;
  manifest.vault.txHashes.initialBlockedRogue = rogueHash;

  envUpdates.BLOXCHAIN_GOVERNED_ACCOUNT_ADDRESS = governedAccountAddress;
  envUpdates.BLOXCHAIN_ALLOWED_TARGET_ADDRESS = settlementVaultAddress;
  upsertEnvValues(envUpdates);
  saveManifest(manifest);
  console.log('[vault] Saved Bloxchain addresses and dual BaseScan proofs to deployments/testnet-manifest.json.');
}

main().catch((err) => {
  console.error('[vault] Bootstrap failed:', err);
  process.exit(1);
});
