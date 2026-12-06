/**
 * Live Creator Studio Agent Minting & ENSv2 Handle Availability Service.
 *
 * Mints genuine multi-chain licensed agents:
 *  1. Hedera Testnet (296) ECDSA account via @hiero-ledger/sdk (1 HBAR initial balance)
 *  2. Ethereum Sepolia (11155111) ERC-8004 Identity NFT (`0x8004A818...BD9e`)
 *  3. Ethereum Sepolia ENSv2 subname (`<label>.<parentDomain>`) on `UserRegistry`
 *  4. EIP-712 ENSIP-28 cross-chain consent (Hedera 296 + Base Sepolia 84532)
 *  5. `OwnedResolver.multicall` writing ENSIP-25/26/28/31 + custom creator metadata + parent `livery.roster`
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 */

import {
  encodeFunctionData,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { z } from 'zod';
import {
  AgentContextRecordSchema,
  AgentRoleSchema,
  CHAIN_IDS,
  DEFAULT_CONSTITUTION,
  ENSIP28_CONSENT_TYPES,
  ENSV2_ADMIN_ROLE_BITMAP,
  ENSV2_OWNED_RESOLVER_ABI,
  ENSV2_PERMISSIONED_REGISTRY_ABI,
  ERC8004_IDENTITY_REGISTRY_ABI,
  ERC8004_TESTNET,
  hashScanAccountUrl,
  hashScanTxUrl,
  parseEnvConfig,
  sepoliaAddressUrl,
  sepoliaTxUrl,
  type AgentContextRecord,
  type AgentLiveryCard,
  type AgentRole,
} from '@livery/shared';
import {
  getAgentHederaEnvKeys,
  loadManifest,
  saveManifest,
  upsertEnvValues,
} from '../lib/manifest.js';
import { sseHub } from '../lib/sse.js';
import { createReplacementAgentHederaAccount } from '../hedera/client.js';
import {
  createSepoliaEnsClient,
  getConfiguredParentDomain,
  invalidateEnsCache,
} from './resolver.js';
import {
  createSepoliaWallet,
  dnsEncodeHex,
  extractMintedAgentId,
  sepoliaWriteMutex,
} from './evolution.js';
import {
  CREATOR_ROYALTY_SHARE_PCT,
  enrichAgentCardWithProfile,
  getSeededAgentProfile,
  upsertAgentProfile,
  type EnrichedAgentProfileCard,
} from '../vault/marketplace-state.js';

const ONE_YEAR_SEC = 365n * 24n * 60n * 60n;
const LABEL_PATTERN = /^[a-z0-9-]{2,24}$/;

export class CreatorApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'CreatorApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const MintCreatorAgentInputSchema = z.object({
  label: z.string().trim().min(2).max(64),
  creatorName: z.string().trim().min(1).max(80),
  creatorEns: z.string().trim().min(1).max(80),
  pitch: z.string().trim().min(4).max(240),
  category: z.string().trim().min(2).max(60),
  pair: z.string().trim().min(3).max(40).default('HBAR / SAUCE'),
  role: AgentRoleSchema.optional(),
  maxSlippageBps: z.coerce.number().int().min(10).max(500),
  zScoreThreshold: z.coerce.number().finite().min(0.5).max(5).optional(),
  callFeeHbar: z.coerce.number().finite().min(0.005).max(10).optional(),
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'accentColor must be a 6-digit hex color')
    .optional(),
});

export type MintCreatorAgentInput = z.input<typeof MintCreatorAgentInputSchema>;

export interface EnsAvailabilityResult {
  available: boolean;
  label: string;
  ensName: string;
  parentDomain: string;
  resolvedAddress: Address | null;
  resolvedAtBlock: string;
  reason?: string;
}

export interface MintCreatorAgentResult {
  agent: EnrichedAgentProfileCard;
  txHashes: {
    hederaCreateTxId: string;
    erc8004MintTxHash: Hex;
    subnameTxHash: Hex;
    recordsTxHash: Hex;
  };
  explorerUrls: {
    hederaAccount: string;
    hederaCreateTx: string;
    erc8004MintTx: string;
    subnameTx: string;
    recordsTx: string;
    evmAddress: string;
  };
}

export function normalizeEnsLabel(raw: string, parentDomain: string): string {
  const lower = raw.trim().toLowerCase();
  const suffix = `.${parentDomain.toLowerCase()}`;
  const stripped = lower.endsWith(suffix)
    ? lower.slice(0, -suffix.length)
    : lower.endsWith('.livery.eth')
      ? lower.slice(0, -'.livery.eth'.length)
      : lower;
  return stripped.trim();
}

function validateLabelFormat(label: string): string | null {
  if (!LABEL_PATTERN.test(label)) {
    return 'Label must be 2 to 24 lowercase letters, digits, or hyphens (^[a-z0-9-]{2,24}$).';
  }
  if (label.startsWith('-') || label.endsWith('-') || label.includes('--')) {
    return 'Label cannot start or end with a hyphen or contain consecutive hyphens.';
  }
  return null;
}

/**
 * Check real-time ENSv2 subname availability against Sepolia `UniversalResolverProxy`
 * (`getEnsAddress` + `getEnsText('agent-context')`) and `loadManifest().ens.roster`.
 */
export async function checkEnsSubnameAvailability(
  labelRaw: string,
): Promise<EnsAvailabilityResult> {
  const manifest = loadManifest();
  const parentDomain = getConfiguredParentDomain();
  const label = normalizeEnsLabel(labelRaw ?? '', parentDomain);
  const ensName = label ? `${label}.${parentDomain}` : parentDomain;

  const formatError = validateLabelFormat(label);
  const client = createSepoliaEnsClient();

  if (formatError) {
    const blockNum = await client.getBlockNumber().catch(() => 0n);
    return {
      available: false,
      label,
      ensName,
      parentDomain,
      resolvedAddress: null,
      resolvedAtBlock: blockNum.toString(),
      reason: formatError,
    };
  }

  const inManifestRoster =
    manifest.ens.roster.some((r) => r.trim().toLowerCase() === label) ||
    Boolean(manifest.ens.agents[label]);

  const [blockNum, resolvedAddr, existingContext, onChainRosterRaw] = await Promise.all([
    client.getBlockNumber().catch(() => 0n),
    client.getEnsAddress({ name: ensName }).catch(() => null),
    client.getEnsText({ name: ensName, key: 'agent-context' }).catch(() => null),
    client.getEnsText({ name: parentDomain, key: 'livery.roster' }).catch(() => null),
  ]);

  const resolvedAddress =
    resolvedAddr && resolvedAddr.toLowerCase() !== zeroAddress ? resolvedAddr : null;
  const hasContext = Boolean(existingContext && existingContext.trim().length > 0);
  const onChainLabels = (onChainRosterRaw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const inOnChainRoster = onChainLabels.includes(label);

  if (inManifestRoster || inOnChainRoster || resolvedAddress !== null || hasContext) {
    const manifestAddr = manifest.ens.agents[label]?.evmAddress ?? null;
    return {
      available: false,
      label,
      ensName,
      parentDomain,
      resolvedAddress: resolvedAddress ?? manifestAddr,
      resolvedAtBlock: blockNum.toString(),
      reason: `${ensName} is already registered on Sepolia ENSv2.`,
    };
  }

  return {
    available: true,
    label,
    ensName,
    parentDomain,
    resolvedAddress: null,
    resolvedAtBlock: blockNum.toString(),
  };
}

/**
 * Read optional creator text records (`livery.creator.*`, `livery.pitch`, etc.) live from Sepolia ENSv2.
 */
export async function readEnsCreatorTextRecords(ensName: string): Promise<{
  creatorName?: string;
  creatorEns?: string;
  pitch?: string;
  category?: string;
  accentColor?: string;
}> {
  const client = createSepoliaEnsClient();
  const safeText = async (key: string) =>
    client
      .getEnsText({ name: ensName, key })
      .then((v) => v?.trim() || undefined)
      .catch(() => undefined);

  const [creatorName, creatorEns, pitch, category, accentColor] = await Promise.all([
    safeText('livery.creator.name'),
    safeText('livery.creator.ens'),
    safeText('livery.pitch'),
    safeText('livery.category'),
    safeText('livery.accent'),
  ]);

  return {
    creatorName,
    creatorEns,
    pitch,
    category,
    accentColor: accentColor && /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : undefined,
  };
}

/**
 * Execute genuine end-to-end live multi-chain minting for a new creator agent `<label>.<parentDomain>`.
 */
export async function mintCreatorAgentLive(
  rawInput: MintCreatorAgentInput,
): Promise<MintCreatorAgentResult> {
  const parsed = MintCreatorAgentInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new CreatorApiError(
      400,
      'InvalidCreatorAgentInput',
      parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
    );
  }
  const input = parsed.data;

  return sepoliaWriteMutex.run(async () => {
    const cfg = parseEnvConfig();
    if (!cfg.hederaOperatorAccountId || !cfg.hederaOperatorPrivateKey) {
      throw new CreatorApiError(
        503,
        'HederaOperatorNotConfigured',
        'HEDERA_OPERATOR_ACCOUNT_ID / HEDERA_OPERATOR_ECDSA_PRIVATE_KEY are required for live minting.',
      );
    }

    const manifest = loadManifest();
    const parentDomain = getConfiguredParentDomain();
    const resolverAddress = (process.env.ENS_RESOLVER_ADDRESS?.trim() ||
      manifest.ens.resolverAddress) as Address | undefined;
    const subregistryAddress = (process.env.ENS_SUBREGISTRY_ADDRESS?.trim() ||
      manifest.ens.subregistryAddress) as Address | undefined;
    if (!resolverAddress || !subregistryAddress) {
      throw new CreatorApiError(
        503,
        'EnsRegistryNotConfigured',
        'Missing ENS_RESOLVER_ADDRESS / ENS_SUBREGISTRY_ADDRESS in deployment manifest.',
      );
    }

    // (a) Validate format and reject existing / registered labels (409)
    const label = normalizeEnsLabel(input.label, parentDomain);
    const formatError = validateLabelFormat(label);
    if (formatError) {
      throw new CreatorApiError(400, 'InvalidEnsLabel', formatError);
    }

    const availability = await checkEnsSubnameAvailability(label);
    if (!availability.available) {
      throw new CreatorApiError(
        409,
        'EnsSubnameTaken',
        availability.reason ?? `${label}.${parentDomain} is already registered.`,
      );
    }

    const ensName = `${label}.${parentDomain}`;
    const role: AgentRole =
      input.role ??
      (input.category.toLowerCase().includes('reversion') ? 'SCOUT_MEAN_REV' : 'SCOUT_MOMENTUM');
    const accentColor = input.accentColor ?? '#0052FF';
    const callFeeHbar = Number((input.callFeeHbar ?? 0.05).toFixed(4));
    const zScoreEntryThreshold = Number(
      (input.zScoreThreshold ?? DEFAULT_CONSTITUTION.zScoreEntryThreshold).toFixed(2),
    );
    const cleanCreatorEns = input.creatorEns.replace(/^@+/, '');

    // (b) Allocate real Hedera Testnet ECDSA account (1 HBAR initial balance)
    const hederaAcct = await createReplacementAgentHederaAccount(
      cfg.hederaOperatorAccountId,
      cfg.hederaOperatorPrivateKey,
      1,
    );
    const agentSigner = privateKeyToAccount(hederaAcct.privateKeyHex);
    const webEndpoint = `${cfg.publicApiBaseUrl}/api/x402/scout/${label}`;
    const mcpEndpoint = `${cfg.publicApiBaseUrl}/mcp/agents/${label}`;
    const a2aEndpoint = `${cfg.publicApiBaseUrl}/.well-known/agent-${label}.json`;

    const publicClient = createSepoliaEnsClient();
    const { account: deployer, walletClient } = createSepoliaWallet();

    // (c) Mint real ERC-8004 Identity NFT on Ethereum Sepolia
    const cardUri = `data:application/json;base64,${Buffer.from(
      JSON.stringify({
        type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
        name: `Livery Licensed Agent (${ensName})`,
        description: input.pitch,
        services: [
          { name: 'web', endpoint: webEndpoint },
          { name: 'mcp', endpoint: mcpEndpoint },
          { name: 'a2a', endpoint: a2aEndpoint },
        ],
        active: true,
        supportedTrust: ['reputation'],
        guild: 'Livery',
        ensName,
        role,
        category: input.category,
        pair: input.pair,
        creator: {
          name: input.creatorName,
          ens: cleanCreatorEns,
          royaltySharePct: CREATOR_ROYALTY_SHARE_PCT,
        },
        pricing: {
          protocol: 'x402',
          network: 'hedera:testnet',
          asset: '0.0.0',
          symbol: 'HBAR',
          callFeeHbar,
        },
        hederaAccountId: hederaAcct.accountId,
        evmAddress: agentSigner.address,
      }),
    ).toString('base64')}`;

    const erc8004MintTxHash = await walletClient.writeContract({
      address: ERC8004_TESTNET.identityRegistry,
      abi: ERC8004_IDENTITY_REGISTRY_ABI,
      functionName: 'register',
      args: [cardUri],
    });
    const mintReceipt = await publicClient.waitForTransactionReceipt({ hash: erc8004MintTxHash });
    const erc8004AgentId = extractMintedAgentId(mintReceipt.logs);

    // (d) Register `<label>.<parentDomain>` on Sepolia ENSv2 UserRegistry
    const subnameExpiry = BigInt(Math.floor(Date.now() / 1_000)) + ONE_YEAR_SEC;
    const subnameTxHash = await walletClient.writeContract({
      address: subregistryAddress,
      abi: ENSV2_PERMISSIONED_REGISTRY_ABI,
      functionName: 'register',
      args: [
        label,
        deployer.address,
        zeroAddress,
        resolverAddress,
        ENSV2_ADMIN_ROLE_BITMAP,
        subnameExpiry,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: subnameTxHash });

    // (e) Sign EIP-712 ENSIP-28 cross-chain consent (Hedera 296 + Base Sepolia 84532)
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
        ensName,
        chainId: BigInt(CHAIN_IDS.HEDERA_TESTNET),
        account: agentSigner.address,
        hederaAccountId: hederaAcct.accountId,
        expiresAt: subnameExpiry,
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
        ensName,
        chainId: BigInt(CHAIN_IDS.BASE_SEPOLIA),
        account: agentSigner.address,
        hederaAccountId: hederaAcct.accountId,
        expiresAt: subnameExpiry,
      },
    });

    const contextRecord: AgentContextRecord = AgentContextRecordSchema.parse({
      version: '1.1',
      guild: 'Livery',
      role,
      status: 'ACTIVE_LIVERY',
      generation: 1,
      hederaAccountId: hederaAcct.accountId,
      constitution: {
        maxSlippageBps: input.maxSlippageBps,
        maxSpendTinybars: DEFAULT_CONSTITUTION.maxSpendTinybars,
        minReputationFloor: DEFAULT_CONSTITUTION.minReputationFloor,
        zScoreEntryThreshold,
      },
    });
    const contextJson = JSON.stringify(contextRecord);

    const paymentPreference = JSON.stringify({
      version: 'ensip-31.v1',
      preferred: {
        network: 'hedera:testnet',
        chainId: CHAIN_IDS.HEDERA_TESTNET,
        rail: 'x402',
        asset: '0.0.0',
        symbol: 'HBAR',
        accountId: hederaAcct.accountId,
        callFeeHbar,
        creatorSharePct: CREATOR_ROYALTY_SHARE_PCT,
      },
      fallback: {
        network: 'eip155:84532',
        chainId: CHAIN_IDS.BASE_SEPOLIA,
        address: agentSigner.address,
      },
    });

    // Preserve every existing label on-chain and in manifest (`desk`, `alpha`, `beta`, `skeptic`, `scout-3`, ...)
    const liveRosterRaw = await publicClient
      .getEnsText({ name: parentDomain, key: 'livery.roster' })
      .catch(() => '');
    const liveRosterLabels = (liveRosterRaw ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const nextRoster = Array.from(
      new Set([...manifest.ens.roster, ...liveRosterLabels, label]),
    );

    const agentDns = dnsEncodeHex(ensName);
    const parentDns = dnsEncodeHex(parentDomain);
    const regAddrLower = ERC8004_TESTNET.identityRegistry.toLowerCase();

    const calls: Hex[] = [
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setAddress',
        args: [agentDns, 60n, agentSigner.address],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, `agent-registration[erc7930-sepolia-${regAddrLower}][${erc8004AgentId}]`, '1'],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'livery.erc8004.agentId', erc8004AgentId],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'agent-context', contextJson],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'agent-endpoint[web]', webEndpoint],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'agent-endpoint[mcp]', mcpEndpoint],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'agent-endpoint[a2a]', a2aEndpoint],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [
          agentDns,
          'ensip28.accounts.296',
          JSON.stringify({
            chainId: CHAIN_IDS.HEDERA_TESTNET,
            hederaAccountId: hederaAcct.accountId,
            evmAddress: agentSigner.address,
            expiresAt: subnameExpiry.toString(),
            signature: sigHedera,
          }),
        ],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [
          agentDns,
          'ensip28.accounts.84532',
          JSON.stringify({
            chainId: CHAIN_IDS.BASE_SEPOLIA,
            evmAddress: agentSigner.address,
            expiresAt: subnameExpiry.toString(),
            signature: sigBase,
          }),
        ],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'payment-preference', paymentPreference],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'livery.creator.name', input.creatorName],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'livery.creator.ens', cleanCreatorEns],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'livery.pitch', input.pitch],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'livery.category', input.category],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [agentDns, 'livery.accent', accentColor],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [parentDns, 'livery.roster', nextRoster.join(',')],
      }),
    ];

    const recordsTxHash = await walletClient.writeContract({
      address: resolverAddress,
      abi: ENSV2_OWNED_RESOLVER_ABI,
      functionName: 'multicall',
      args: [calls],
    });
    const recordsReceipt = await publicClient.waitForTransactionReceipt({ hash: recordsTxHash });

    // (f) Persist keys to .env, public IDs to manifest (preserving all existing agents/history/rounds), and profile to marketplace-state.json
    const envKeys = getAgentHederaEnvKeys(label);
    upsertEnvValues({
      [envKeys.idKey]: hederaAcct.accountId,
      [envKeys.pkKey]: hederaAcct.privateKeyHex,
    });

    const latestManifest = loadManifest();
    latestManifest.hedera.accounts[label] = {
      accountId: hederaAcct.accountId,
      evmAddress: hederaAcct.evmAddress,
      createdTxId: hederaAcct.createdTxId,
      associatedTokens: [],
    };
    latestManifest.ens.roster = nextRoster;
    latestManifest.ens.agents[label] = {
      label,
      ensName,
      role,
      hederaAccountId: hederaAcct.accountId,
      evmAddress: agentSigner.address,
      erc8004AgentId,
      status: 'ACTIVE_LIVERY',
      generation: 1,
      subnameTxHash,
      erc8004MintTxHash,
      recordsTxHash,
    };
    saveManifest(latestManifest);

    const seeded = getSeededAgentProfile(label);
    upsertAgentProfile({
      label,
      creatorName: input.creatorName,
      creatorEns: cleanCreatorEns,
      avatarUrl: seeded?.avatarUrl ?? '/avatars/musa.jpg',
      bannerUrl: seeded?.bannerUrl ?? '/photos/creator-studio-banner.jpg',
      category: input.category,
      pair: input.pair,
      return30dPct: seeded?.return30dPct ?? 0,
      winRatePct: seeded?.winRatePct ?? 100,
      feeHbar: callFeeHbar,
      creatorSharePct: CREATOR_ROYALTY_SHARE_PCT,
      accentColor,
      pitch: input.pitch,
      sparkline30d: seeded?.sparkline30d ?? [100, 100.1, 100.2, 100.4, 100.5, 100.7, 100.9, 101.1],
      isUserCreated: true,
    });

    invalidateEnsCache();

    const baseCard: AgentLiveryCard = {
      ensName,
      label,
      role,
      status: 'ACTIVE_LIVERY',
      erc8004AgentId,
      reputationScore: 85,
      hederaAccountId: hederaAcct.accountId,
      evmAddress: agentSigner.address,
      ensip26Context: contextJson,
      ensip26Endpoint: webEndpoint,
      ensip26McpEndpoint: mcpEndpoint,
      ensip26A2aEndpoint: a2aEndpoint,
      ensip28ConsentSignature: sigHedera,
      ensip31PaymentPref: paymentPreference,
      maxSlippageBps: input.maxSlippageBps,
      earnedHbar: 0,
      spentHbar: 0,
      netPnlHbar: 0,
      skepticApprovalPct: 100,
      resolvedAtBlock: recordsReceipt.blockNumber.toString(),
      lineage: { generation: 1 },
    };

    const agent = enrichAgentCardWithProfile(baseCard, latestManifest.latestRounds);

    const txHashes = {
      hederaCreateTxId: hederaAcct.createdTxId,
      erc8004MintTxHash,
      subnameTxHash,
      recordsTxHash,
    };
    const explorerUrls = {
      hederaAccount: hashScanAccountUrl(hederaAcct.accountId),
      hederaCreateTx: hashScanTxUrl(hederaAcct.createdTxId),
      erc8004MintTx: sepoliaTxUrl(erc8004MintTxHash),
      subnameTx: sepoliaTxUrl(subnameTxHash),
      recordsTx: sepoliaTxUrl(recordsTxHash),
      evmAddress: sepoliaAddressUrl(agentSigner.address),
    };

    sseHub.broadcast('ENS_ROSTER_RESOLVED', {
      event: 'CREATOR_AGENT_MINTED',
      parentDomain,
      resolvedAtBlock: recordsReceipt.blockNumber.toString(),
      activeCount: Object.values(latestManifest.ens.agents).filter(
        (a) => a.status === 'ACTIVE_LIVERY',
      ).length,
      label,
      ensName,
      erc8004AgentId,
      hederaAccountId: hederaAcct.accountId,
      creatorName: input.creatorName,
      txHashes,
    });

    return {
      agent,
      txHashes,
      explorerUrls,
    };
  });
}
