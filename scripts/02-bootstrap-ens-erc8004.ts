/**
 * Milestone M2 — Script 02: Ethereum Sepolia ENSv2 Guild Subtree & ERC-8004 Bootstrap
 *
 * Pure `viem` implementation using verified Sepolia ENSv2 ABIs (no runtime dependency on
 * preview CLI tarballs). Dynamically checks availability (`livery` -> `liveryguild` ->
 * `liveryhouse` -> `liveryhq`), mints Sepolia `MockUSDC` (`0x240b0316...`), registers
 * the parent `.eth` name via commit-reveal on `ETHRegistrar` (`0xf633e7fc...`), deploys
 * `OwnedResolver` and `UserRegistry` via `VerifiableFactory`, registers the 4 founding
 * subnames (`desk`, `alpha`, `beta`, `skeptic`), mints `ERC-8004` Identity NFTs, and
 * writes `ENSIP-25`, `ENSIP-26`, `ENSIP-28` (EIP-712 signed consent), and `ENSIP-31` records.
 *
 * Usage:
 *   npm run bootstrap:ens
 *   npx tsx scripts/02-bootstrap-ens-erc8004.ts --check
 */

import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import {
  bytesToHex,
  concat,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  encodeFunctionData,
  fallback,
  formatEther,
  formatUnits,
  getContractAddress,
  http,
  keccak256,
  stringToBytes,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { packetToBytes } from 'viem/ens';
import {
  CHAIN_IDS,
  DEFAULT_CONSTITUTION,
  ENSIP28_CONSENT_TYPES,
  ENSV2_ADMIN_ROLE_BITMAP,
  ENSV2_ETH_REGISTRAR_ABI,
  ENSV2_MOCK_USDC_ABI,
  ENSV2_OWNED_RESOLVER_ABI,
  ENSV2_PERMISSIONED_REGISTRY_ABI,
  ENSV2_VERIFIABLE_FACTORY_ABI,
  ERC8004_IDENTITY_REGISTRY_ABI,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  parseEnvConfig,
  sepoliaTxUrl,
  type AgentContextRecord,
  type AgentRole,
} from '@livery/shared';
import { hasFlag, loadManifest, saveManifest, upsertEnvValues } from './lib/env-manifest.js';

const ONE_YEAR_SEC = 365n * 24n * 60n * 60n;

interface FoundingAgentSpec {
  label: 'desk' | 'alpha' | 'beta' | 'skeptic';
  role: AgentRole;
  displayName: string;
  endpointPath: string;
  hederaEnvIdKey: string;
  hederaEnvPkKey: string;
}

const FOUNDING_AGENTS: readonly FoundingAgentSpec[] = [
  {
    label: 'desk',
    role: 'DESK_MASTER',
    displayName: 'House Master',
    endpointPath: '/api/x402/market-call',
    hederaEnvIdKey: 'DESK_HEDERA_ACCOUNT_ID',
    hederaEnvPkKey: 'DESK_HEDERA_PRIVATE_KEY',
  },
  {
    label: 'alpha',
    role: 'SCOUT_MOMENTUM',
    displayName: 'Momentum Scout',
    endpointPath: '/api/x402/scout/alpha',
    hederaEnvIdKey: 'ALPHA_SCOUT_HEDERA_ACCOUNT_ID',
    hederaEnvPkKey: 'ALPHA_SCOUT_HEDERA_PRIVATE_KEY',
  },
  {
    label: 'beta',
    role: 'SCOUT_MEAN_REV',
    displayName: 'Mean-Reversion Scout',
    endpointPath: '/api/x402/scout/beta',
    hederaEnvIdKey: 'BETA_SCOUT_HEDERA_ACCOUNT_ID',
    hederaEnvPkKey: 'BETA_SCOUT_HEDERA_PRIVATE_KEY',
  },
  {
    label: 'skeptic',
    role: 'SKEPTIC_AUDITOR',
    displayName: 'Skeptic Auditor',
    endpointPath: '/api/x402/skeptic/audit',
    hederaEnvIdKey: 'SKEPTIC_HEDERA_ACCOUNT_ID',
    hederaEnvPkKey: 'SKEPTIC_HEDERA_PRIVATE_KEY',
  },
] as const;

function dnsEncodeHex(name: string): Hex {
  return bytesToHex(packetToBytes(name));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function predictVerifiableProxy(params: {
  publicClient: PublicClient;
  factory: Address;
  deployer: Address;
  salt: bigint;
}): Promise<Address> {
  const proxyLogic = await params.publicClient.readContract({
    address: params.factory,
    abi: ENSV2_VERIFIABLE_FACTORY_ABI,
    functionName: 'proxyLogic',
  });
  const outerSalt = keccak256(
    encodeAbiParameters(
      [{ type: 'address' }, { type: 'uint256' }],
      [params.deployer, params.salt],
    ),
  );
  const initCode = concat([
    '0x3d604d80600a3d3981f3363d3d373d3d3d363d73',
    proxyLogic,
    '0x5af43d82803e903d91602b57fd5bf3',
    outerSalt,
  ]);
  return getContractAddress({
    bytecode: initCode,
    from: params.factory,
    opcode: 'CREATE2',
    salt: outerSalt,
  });
}

function buildAgentCardDataUri(params: {
  ensName: string;
  displayName: string;
  role: AgentRole;
  hederaAccountId: string;
  evmAddress: Address;
  apiBaseUrl: string;
  endpointPath: string;
}): string {
  const card = {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: `Livery ${params.displayName} (${params.ensName})`,
    description: `Autonomous ${params.role} licensed under the Livery trading guild (${params.ensName}), settling x402 payments in HBAR on Hedera testnet (a public, proof-of-stake distributed ledger using hashgraph consensus).`,
    services: [
      { name: 'web', endpoint: `${params.apiBaseUrl}${params.endpointPath}` },
      { name: 'mcp', endpoint: `${params.apiBaseUrl}/mcp/agents/${params.ensName.split('.')[0]}` },
    ],
    active: true,
    supportedTrust: ['reputation'],
    guild: 'Livery',
    ensName: params.ensName,
    hederaAccountId: params.hederaAccountId,
    evmAddress: params.evmAddress,
  };
  return `data:application/json;base64,${Buffer.from(JSON.stringify(card)).toString('base64')}`;
}

function extractMintedTokenId(logs: readonly { address: string; data: Hex; topics: readonly Hex[] }[]): string {
  const registryLower = ERC8004_TESTNET.identityRegistry.toLowerCase();
  for (const log of logs) {
    if (log.address.toLowerCase() !== registryLower) continue;
    try {
      const decoded = decodeEventLog({
        abi: ERC8004_IDENTITY_REGISTRY_ABI,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (decoded.eventName === 'Registered') {
        return decoded.args.agentId.toString();
      }
      if (decoded.eventName === 'Transfer' && decoded.args.from === zeroAddress) {
        return decoded.args.tokenId.toString();
      }
    } catch {
      // Skip non-matching logs
    }
  }
  throw new Error('Could not parse minted ERC-8004 agentId from transaction receipt logs');
}

async function main(): Promise<void> {
  const checkOnly = hasFlag('--check');
  const force = hasFlag('--force');
  const cfg = parseEnvConfig();

  const sepoliaWithV2Resolver = {
    ...sepolia,
    contracts: {
      ...sepolia.contracts,
      ensUniversalResolver: {
        address: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
      },
    },
  };

  const transport = fallback([
    http(cfg.sepoliaRpcUrl, { timeout: 8_000 }),
    http('https://rpc.sepolia.org', { timeout: 8_000 }),
  ]);

  const publicClient = createPublicClient({
    chain: sepoliaWithV2Resolver,
    transport,
  });

  if (!cfg.evmDeployerPrivateKey) {
    console.error(
      [
        'Missing funded EVM deployer private key in .env:',
        '  - EVM_DEPLOYER_PRIVATE_KEY=0x... (funded with Ethereum Sepolia ETH + Base Sepolia ETH)',
        'Faucet: https://www.alchemy.com/faucets/ethereum-sepolia',
      ].join('\n'),
    );
    process.exit(1);
  }

  const deployer = privateKeyToAccount(cfg.evmDeployerPrivateKey);
  const walletClient = createWalletClient({
    account: deployer,
    chain: sepoliaWithV2Resolver,
    transport,
  });

  const ethBalance = await publicClient.getBalance({ address: deployer.address });
  console.log(
    `[ens] Deployer ${deployer.address} Sepolia balance: ${formatEther(ethBalance)} ETH`,
  );

  const candidates = Array.from(
    new Set([cfg.preferredEnsLabel, ...ETHEREUM_SEPOLIA.preferredParentLabels]),
  );

  const manifest = loadManifest();
  let chosenLabel: string | null = !force && manifest.ens.parentLabel ? manifest.ens.parentLabel : null;
  let needsRegistration = !chosenLabel;

  if (!chosenLabel) {
    for (const label of candidates) {
      const avail = await publicClient.readContract({
        address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
        abi: ENSV2_ETH_REGISTRAR_ABI,
        functionName: 'isAvailable',
        args: [label],
      });
      console.log(`[ens] Availability check: ${label}.eth -> ${avail ? 'AVAILABLE' : 'TAKEN'}`);
      if (avail) {
        chosenLabel = label;
        needsRegistration = true;
        break;
      }
    }
  }

  if (!chosenLabel) {
    throw new Error(`None of the candidate labels are available on Sepolia ENSv2: ${candidates.join(', ')}`);
  }

  const parentDomain = `${chosenLabel}.eth`;
  const [basePrice, premiumPrice] = await publicClient.readContract({
    address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
    abi: ENSV2_ETH_REGISTRAR_ABI,
    functionName: 'getRegisterPrice',
    args: [chosenLabel, ONE_YEAR_SEC, ETHEREUM_SEPOLIA.ensv2.mockUsdc],
  });
  const totalUsdcPrice = basePrice + premiumPrice;
  const minCommitAgeSec = await publicClient.readContract({
    address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
    abi: ENSV2_ETH_REGISTRAR_ABI,
    functionName: 'MIN_COMMITMENT_AGE',
  });

  console.log(
    `[ens] Target parent domain: ${parentDomain} (1yr price: ${formatUnits(totalUsdcPrice, 6)} MockUSDC, minCommitmentAge: ${minCommitAgeSec}s)`,
  );

  if (checkOnly) {
    console.log('[ens] --check mode passed; exiting without submitting transactions.');
    return;
  }

  // 1. Deploy (or reuse) deterministic OwnedResolver via VerifiableFactory
  const resolverSalt = BigInt(
    keccak256(
      encodeAbiParameters(
        [{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }],
        [keccak256(stringToBytes('OwnedResolver')), deployer.address, 0n],
      ),
    ),
  );
  const resolverAddress =
    (!force && manifest.ens.resolverAddress) ||
    (await predictVerifiableProxy({
      publicClient,
      factory: ETHEREUM_SEPOLIA.ensv2.verifiableFactory,
      deployer: deployer.address,
      salt: resolverSalt,
    }));

  const resolverCode = await publicClient.getCode({ address: resolverAddress });
  if (!resolverCode || resolverCode === '0x') {
    console.log(`[ens] Deploying OwnedResolver proxy -> ${resolverAddress}...`);
    const initData = encodeFunctionData({
      abi: ENSV2_OWNED_RESOLVER_ABI,
      functionName: 'initialize',
      args: [[{ account: deployer.address, roleBitmap: ENSV2_ADMIN_ROLE_BITMAP }], []],
    });
    const hash = await walletClient.writeContract({
      address: ETHEREUM_SEPOLIA.ensv2.verifiableFactory,
      abi: ENSV2_VERIFIABLE_FACTORY_ABI,
      functionName: 'deployProxy',
      args: [ETHEREUM_SEPOLIA.ensv2.permissionedResolverImpl, resolverSalt, initData],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    manifest.ens.txHashes.deployResolver = hash;
    console.log(`[ens]   Deployed OwnedResolver: ${sepoliaTxUrl(hash)}`);
  } else {
    console.log(`[ens] Reusing existing OwnedResolver proxy at ${resolverAddress}`);
  }

  // 2. Deploy (or reuse) deterministic UserRegistry subregistry via VerifiableFactory
  const subregistrySalt = BigInt(
    keccak256(
      encodeAbiParameters(
        [{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }],
        [keccak256(stringToBytes('UserRegistry')), keccak256(stringToBytes(chosenLabel)), 0n],
      ),
    ),
  );
  const subregistryAddress =
    (!force && manifest.ens.subregistryAddress) ||
    (await predictVerifiableProxy({
      publicClient,
      factory: ETHEREUM_SEPOLIA.ensv2.verifiableFactory,
      deployer: deployer.address,
      salt: subregistrySalt,
    }));

  const subregCode = await publicClient.getCode({ address: subregistryAddress });
  if (!subregCode || subregCode === '0x') {
    console.log(`[ens] Deploying UserRegistry subregistry -> ${subregistryAddress}...`);
    const initData = encodeFunctionData({
      abi: ENSV2_PERMISSIONED_REGISTRY_ABI,
      functionName: 'initialize',
      args: [[{ account: deployer.address, roleBitmap: ENSV2_ADMIN_ROLE_BITMAP }]],
    });
    const hash = await walletClient.writeContract({
      address: ETHEREUM_SEPOLIA.ensv2.verifiableFactory,
      abi: ENSV2_VERIFIABLE_FACTORY_ABI,
      functionName: 'deployProxy',
      args: [ETHEREUM_SEPOLIA.ensv2.userRegistryImpl, subregistrySalt, initData],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    manifest.ens.txHashes.deploySubregistry = hash;
    console.log(`[ens]   Deployed UserRegistry: ${sepoliaTxUrl(hash)}`);
  } else {
    console.log(`[ens] Reusing existing UserRegistry proxy at ${subregistryAddress}`);
  }

  // 3. Register parent `<chosenLabel>.eth` on ETHRegistrar using MockUSDC commit-reveal
  if (needsRegistration) {
    const secret = bytesToHex(randomBytes(32));
    const commitment = await publicClient.readContract({
      address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
      abi: ENSV2_ETH_REGISTRAR_ABI,
      functionName: 'makeCommitment',
      args: [
        chosenLabel,
        deployer.address,
        secret,
        subregistryAddress,
        resolverAddress,
        ONE_YEAR_SEC,
        zeroHash,
      ],
    });

    console.log(`[ens] Submitting ENSv2 commitment for ${parentDomain}...`);
    const commitHash = await walletClient.writeContract({
      address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
      abi: ENSV2_ETH_REGISTRAR_ABI,
      functionName: 'commit',
      args: [commitment],
    });
    await publicClient.waitForTransactionReceipt({ hash: commitHash });
    const committedAtMs = Date.now();
    manifest.ens.txHashes.commitParent = commitHash;
    console.log(`[ens]   Commit confirmed: ${sepoliaTxUrl(commitHash)}`);

    // Mint & approve MockUSDC during the 60s commitment waiting window
    const neededWithBuffer = (totalUsdcPrice * 110n) / 100n;
    const usdcBal = await publicClient.readContract({
      address: ETHEREUM_SEPOLIA.ensv2.mockUsdc,
      abi: ENSV2_MOCK_USDC_ABI,
      functionName: 'balanceOf',
      args: [deployer.address],
    });
    if (usdcBal < neededWithBuffer) {
      const mintAmount = neededWithBuffer - usdcBal + 5_000_000n; // +5 MockUSDC margin
      console.log(`[ens] Minting ${formatUnits(mintAmount, 6)} Sepolia MockUSDC...`);
      const mintHash = await walletClient.writeContract({
        address: ETHEREUM_SEPOLIA.ensv2.mockUsdc,
        abi: ENSV2_MOCK_USDC_ABI,
        functionName: 'mint',
        args: [deployer.address, mintAmount],
      });
      await publicClient.waitForTransactionReceipt({ hash: mintHash });
      manifest.ens.txHashes.mintMockUsdc = mintHash;
    }

    const allowance = await publicClient.readContract({
      address: ETHEREUM_SEPOLIA.ensv2.mockUsdc,
      abi: ENSV2_MOCK_USDC_ABI,
      functionName: 'allowance',
      args: [deployer.address, ETHEREUM_SEPOLIA.ensv2.ethRegistrar],
    });
    if (allowance < neededWithBuffer) {
      console.log('[ens] Approving ETHRegistrar to spend MockUSDC...');
      const approveHash = await walletClient.writeContract({
        address: ETHEREUM_SEPOLIA.ensv2.mockUsdc,
        abi: ENSV2_MOCK_USDC_ABI,
        functionName: 'approve',
        args: [ETHEREUM_SEPOLIA.ensv2.ethRegistrar, neededWithBuffer],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
      manifest.ens.txHashes.approveMockUsdc = approveHash;
    }

    const waitMs = Number(minCommitAgeSec + 8n) * 1_000 - (Date.now() - committedAtMs);
    if (waitMs > 0) {
      console.log(`[ens] Waiting ${Math.ceil(waitMs / 1_000)}s for ENSv2 commitment age...`);
      await sleep(waitMs);
    }

    console.log(`[ens] Registering ${parentDomain} on ETHRegistrar...`);
    const regHash = await walletClient.writeContract({
      address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
      abi: ENSV2_ETH_REGISTRAR_ABI,
      functionName: 'register',
      args: [
        chosenLabel,
        deployer.address,
        secret,
        subregistryAddress,
        resolverAddress,
        ONE_YEAR_SEC,
        ETHEREUM_SEPOLIA.ensv2.mockUsdc,
        zeroHash,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: regHash });
    manifest.ens.txHashes.registerParent = regHash;
    console.log(`[ens]   Registered ${parentDomain}: ${sepoliaTxUrl(regHash)}`);
  }

  manifest.ens.parentLabel = chosenLabel;
  manifest.ens.parentDomain = parentDomain;
  manifest.ens.resolverAddress = resolverAddress;
  manifest.ens.subregistryAddress = subregistryAddress;

  // 4. Write parent `<parent>.eth` roster index for live browser discovery
  const rosterLabels = FOUNDING_AGENTS.map((a) => a.label);
  const rosterTx = await walletClient.writeContract({
    address: resolverAddress,
    abi: ENSV2_OWNED_RESOLVER_ABI,
    functionName: 'setText',
    args: [dnsEncodeHex(parentDomain), 'livery.roster', rosterLabels.join(',')],
  });
  await publicClient.waitForTransactionReceipt({ hash: rosterTx });
  manifest.ens.roster = rosterLabels;
  manifest.ens.txHashes.setParentRoster = rosterTx;

  const subnameExpiry = BigInt(Math.floor(Date.now() / 1_000)) + ONE_YEAR_SEC;
  const consentExpiresAt = subnameExpiry;

  // 5. Register 4 subnames, mint ERC-8004 NFTs, and publish ENSIP-25/26/28/31 records
  for (const agent of FOUNDING_AGENTS) {
    const fullEns = `${agent.label}.${parentDomain}`;
    const hederaAccountId =
      process.env[agent.hederaEnvIdKey]?.trim() ||
      manifest.hedera.accounts[agent.label]?.accountId ||
      '0.0.0';
    const agentPkRaw = process.env[agent.hederaEnvPkKey]?.trim();
    const agentSigner =
      agentPkRaw && /^(0x)?[a-fA-F0-9]{64}$/.test(agentPkRaw)
        ? privateKeyToAccount(
            (agentPkRaw.startsWith('0x') ? agentPkRaw : `0x${agentPkRaw}`) as Hex,
          )
        : deployer;
    const evmAddress = agentSigner.address;

    let subnameTxHash = manifest.ens.agents[agent.label]?.subnameTxHash;
    const currentOwner = await publicClient
      .readContract({
        address: subregistryAddress,
        abi: ENSV2_PERMISSIONED_REGISTRY_ABI,
        functionName: 'findOwner',
        args: [agent.label],
      })
      .catch(() => zeroAddress);

    if (currentOwner === zeroAddress) {
      console.log(`[ens] Creating subname ${fullEns}...`);
      const tx = await walletClient.writeContract({
        address: subregistryAddress,
        abi: ENSV2_PERMISSIONED_REGISTRY_ABI,
        functionName: 'register',
        args: [
          agent.label,
          deployer.address,
          zeroAddress,
          resolverAddress,
          ENSV2_ADMIN_ROLE_BITMAP,
          subnameExpiry,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash: tx });
      subnameTxHash = tx;
      console.log(`[ens]   Minted ${fullEns}: ${sepoliaTxUrl(tx)}`);
    } else {
      console.log(`[ens] Reusing subname ${fullEns} (owner ${currentOwner})`);
    }

    let erc8004AgentId = manifest.ens.agents[agent.label]?.erc8004AgentId;
    let erc8004MintTxHash = manifest.ens.agents[agent.label]?.erc8004MintTxHash;

    if (!erc8004AgentId || force) {
      const agentUri = buildAgentCardDataUri({
        ensName: fullEns,
        displayName: agent.displayName,
        role: agent.role,
        hederaAccountId,
        evmAddress,
        apiBaseUrl: cfg.publicApiBaseUrl,
        endpointPath: agent.endpointPath,
      });
      console.log(`[ens] Minting ERC-8004 Identity NFT for ${fullEns}...`);
      const mintTx = await walletClient.writeContract({
        address: ERC8004_TESTNET.identityRegistry,
        abi: ERC8004_IDENTITY_REGISTRY_ABI,
        functionName: 'register',
        args: [agentUri],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: mintTx });
      erc8004AgentId = extractMintedTokenId(receipt.logs);
      erc8004MintTxHash = mintTx;
      console.log(`[ens]   ERC-8004 agentId=#${erc8004AgentId}: ${sepoliaTxUrl(mintTx)}`);
    }

    // ENSIP-28 EIP-712 cross-chain account consent signatures (Hedera 296 + Base Sepolia 84532)
    const sigHedera = await agentSigner.signTypedData({
      domain: {
        name: 'ENSIP-28 Owned Accounts',
        version: '1',
        chainId: CHAIN_IDS.ETHEREUM_SEPOLIA,
        verifyingContract: resolverAddress,
      },
      types: ENSIP28_CONSENT_TYPES,
      primaryType: 'AccountConsent',
      message: {
        ensName: fullEns,
        chainId: BigInt(CHAIN_IDS.HEDERA_TESTNET),
        account: evmAddress,
        hederaAccountId,
        expiresAt: consentExpiresAt,
      },
    });
    const sigBase = await agentSigner.signTypedData({
      domain: {
        name: 'ENSIP-28 Owned Accounts',
        version: '1',
        chainId: CHAIN_IDS.ETHEREUM_SEPOLIA,
        verifyingContract: resolverAddress,
      },
      types: ENSIP28_CONSENT_TYPES,
      primaryType: 'AccountConsent',
      message: {
        ensName: fullEns,
        chainId: BigInt(CHAIN_IDS.BASE_SEPOLIA),
        account: evmAddress,
        hederaAccountId,
        expiresAt: consentExpiresAt,
      },
    });

    const contextPayload: AgentContextRecord = {
      version: '1.1',
      guild: 'Livery',
      role: agent.role,
      status: 'ACTIVE_LIVERY',
      generation: 1,
      hederaAccountId,
      constitution: {
        maxSlippageBps: DEFAULT_CONSTITUTION.maxSlippageBps,
        maxSpendTinybars: DEFAULT_CONSTITUTION.maxSpendTinybars,
        minReputationFloor: DEFAULT_CONSTITUTION.minReputationFloor,
        zScoreEntryThreshold: DEFAULT_CONSTITUTION.zScoreEntryThreshold,
      },
    };

    const paymentPreference = JSON.stringify({
      version: 'ensip-31.v1',
      preferred: {
        network: 'hedera:testnet',
        chainId: CHAIN_IDS.HEDERA_TESTNET,
        rail: 'x402',
        asset: '0.0.0',
        symbol: 'HBAR',
        accountId: hederaAccountId,
      },
      fallback: {
        network: 'eip155:84532',
        chainId: CHAIN_IDS.BASE_SEPOLIA,
        address: evmAddress,
      },
    });

    const dnsName = dnsEncodeHex(fullEns);
    const registryAddrLower = ERC8004_TESTNET.identityRegistry.toLowerCase();
    const textEntries: Array<[string, string]> = [
      // ENSIP-25 ERC-8004 binding
      [`agent-registration[erc7930-sepolia-${registryAddrLower}][${erc8004AgentId}]`, '1'],
      ['livery.erc8004.agentId', erc8004AgentId],
      // ENSIP-26 Agent Context & Endpoints
      ['agent-context', JSON.stringify(contextPayload)],
      ['agent-endpoint[web]', `${cfg.publicApiBaseUrl}${agent.endpointPath}`],
      ['agent-endpoint[mcp]', `${cfg.publicApiBaseUrl}/mcp/agents/${agent.label}`],
      ['agent-endpoint[a2a]', `${cfg.publicApiBaseUrl}/.well-known/agent-${agent.label}.json`],
      // ENSIP-28 Cross-chain EIP-712 consent
      [
        'ensip28.accounts.296',
        JSON.stringify({
          chainId: CHAIN_IDS.HEDERA_TESTNET,
          hederaAccountId,
          evmAddress,
          expiresAt: consentExpiresAt.toString(),
          signature: sigHedera,
        }),
      ],
      [
        'ensip28.accounts.84532',
        JSON.stringify({
          chainId: CHAIN_IDS.BASE_SEPOLIA,
          evmAddress,
          expiresAt: consentExpiresAt.toString(),
          signature: sigBase,
        }),
      ],
      // ENSIP-31 Payment Preference
      ['payment-preference', paymentPreference],
      // Evolutionary lineage
      ['livery.predecessor', ''],
      ['livery.replacedBy', ''],
    ];

    const calls: Hex[] = [
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setAddress',
        args: [dnsName, 60n, evmAddress],
      }),
      ...textEntries.map(([key, value]) =>
        encodeFunctionData({
          abi: ENSV2_OWNED_RESOLVER_ABI,
          functionName: 'setText',
          args: [dnsName, key, value],
        }),
      ),
    ];

    console.log(`[ens] Publishing ENSIP-25/26/28/31 records for ${fullEns} (${calls.length} calls)...`);
    let recordsTxHash: Hex;
    try {
      recordsTxHash = await walletClient.writeContract({
        address: resolverAddress,
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'multicall',
        args: [calls],
      });
      await publicClient.waitForTransactionReceipt({ hash: recordsTxHash });
    } catch {
      console.log(`[ens]   multicall unavailable; sending individual setAddress + setText calls for ${fullEns}...`);
      let lastHash: Hex = await walletClient.writeContract({
        address: resolverAddress,
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setAddress',
        args: [dnsName, 60n, evmAddress],
      });
      await publicClient.waitForTransactionReceipt({ hash: lastHash });
      for (const [key, value] of textEntries) {
        lastHash = await walletClient.writeContract({
          address: resolverAddress,
          abi: ENSV2_OWNED_RESOLVER_ABI,
          functionName: 'setText',
          args: [dnsName, key, value],
        });
        await publicClient.waitForTransactionReceipt({ hash: lastHash });
      }
      recordsTxHash = lastHash;
    }
    console.log(`[ens]   Records live: ${sepoliaTxUrl(recordsTxHash)}`);

    manifest.ens.agents[agent.label] = {
      label: agent.label,
      ensName: fullEns,
      role: agent.role,
      hederaAccountId: hederaAccountId === '0.0.0' ? undefined : hederaAccountId,
      evmAddress,
      erc8004AgentId,
      status: 'ACTIVE_LIVERY',
      generation: 1,
      subnameTxHash,
      erc8004MintTxHash,
      recordsTxHash,
    };
  }

  // 6. Verify live dynamic resolution via UniversalResolverProxy (0xeEeE...)
  const deskName = `desk.${parentDomain}`;
  const [resolvedCtx, resolvedWeb] = await Promise.all([
    publicClient.getEnsText({ name: deskName, key: 'agent-context' }),
    publicClient.getEnsText({ name: deskName, key: 'agent-endpoint[web]' }),
  ]);
  console.log(`[ens] Live UniversalResolver readback for ${deskName}:`);
  console.log(`      agent-endpoint[web] = ${resolvedWeb ?? '(null)'}`);
  console.log(`      agent-context len   = ${resolvedCtx?.length ?? 0} chars`);

  upsertEnvValues({
    ENS_PARENT_DOMAIN: parentDomain,
    ENS_SUBREGISTRY_ADDRESS: subregistryAddress,
    ENS_RESOLVER_ADDRESS: resolverAddress,
  });
  saveManifest(manifest);
  console.log('[ens] Updated .env and deployments/testnet-manifest.json successfully.');
}

main().catch((err) => {
  console.error('[ens] Bootstrap failed:', err);
  process.exit(1);
});
