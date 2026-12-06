/**
 * Evolutionary Referee ("Strip the Livery" & Multi-Generation Replacement Regrowth)
 * on Ethereum Sepolia ENSv2 + ERC-8004 + Hedera testnet.
 *
 * Supports repeated multi-generation pruning (beta -> scout-3 -> scout-4 -> ...) so
 * multiple judges can trigger live badge revocations and inspect real Sepolia diffs.
 */

import {
  bytesToHex,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  fallback,
  http,
  keccak256,
  parseEther,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { packetToBytes } from 'viem/ens';
import {
  AgentContextRecordSchema,
  CHAIN_IDS,
  DEFAULT_CONSTITUTION,
  ENSIP28_CONSENT_TYPES,
  ENSV2_ADMIN_ROLE_BITMAP,
  ENSV2_OWNED_RESOLVER_ABI,
  ENSV2_PERMISSIONED_REGISTRY_ABI,
  ERC8004_IDENTITY_REGISTRY_ABI,
  ERC8004_REPUTATION_REGISTRY_ABI,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  evaluateScoutInsolvency,
  formatHbar,
  hbarToTinybars,
  parseEnvConfig,
  sepoliaTxUrl,
  type AgentContextRecord,
  type AgentLiveryCard,
  type EvolutionPruningReceipt,
  type ResolverDiffEntry,
} from '@livery/shared';
import {
  AsyncMutex,
  getAgentHederaEnvKeys,
  loadManifest,
  saveManifest,
  upsertEnvValues,
} from '../lib/manifest.js';
import { sseHub } from '../lib/sse.js';
import { createReplacementAgentHederaAccount } from '../hedera/client.js';
import {
  createSepoliaEnsClient,
  invalidateEnsCache,
  resolveLiveEnsRoster,
  type AgentPnlSnapshot,
} from './resolver.js';

const ONE_YEAR_SEC = 365n * 24n * 60n * 60n;
export const sepoliaWriteMutex = new AsyncMutex();

export function dnsEncodeHex(name: string): Hex {
  return bytesToHex(packetToBytes(name));
}

export function createSepoliaWallet() {
  const cfg = parseEnvConfig();
  if (!cfg.evmDeployerPrivateKey) {
    throw new Error('EVM_DEPLOYER_PRIVATE_KEY is missing in .env');
  }
  const account = privateKeyToAccount(cfg.evmDeployerPrivateKey);
  const sepoliaWithV2 = {
    ...sepolia,
    contracts: {
      ...sepolia.contracts,
      ensUniversalResolver: {
        address: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
      },
    },
  };
  const transport = fallback([
    http(cfg.sepoliaRpcUrl || ETHEREUM_SEPOLIA.rpcUrl, { timeout: 10_000 }),
    http('https://rpc.sepolia.org', { timeout: 10_000 }),
  ]);
  return {
    account,
    walletClient: createWalletClient({ account, chain: sepoliaWithV2, transport }),
  };
}

export function extractMintedAgentId(
  logs: readonly { address: string; data: Hex; topics: readonly Hex[] }[],
): string {
  const target = ERC8004_TESTNET.identityRegistry.toLowerCase();
  for (const log of logs) {
    if (log.address.toLowerCase() !== target) continue;
    try {
      const decoded = decodeEventLog({
        abi: ERC8004_IDENTITY_REGISTRY_ABI,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (decoded.eventName === 'Registered') return decoded.args.agentId.toString();
      if (decoded.eventName === 'Transfer' && decoded.args.from === zeroAddress) {
        return decoded.args.tokenId.toString();
      }
    } catch {
      // Skip non-matching logs
    }
  }
  throw new Error('Could not decode minted ERC-8004 agentId from transaction receipt');
}

export function computeNextHeirLabel(existingLabels: readonly string[]): string {
  let maxNum = 2;
  for (const label of existingLabels) {
    const match = /^scout-(\d+)$/i.exec(label.trim());
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isInteger(n) && n > maxNum) maxNum = n;
    }
  }
  return `scout-${maxNum + 1}`;
}

export interface PruningPreview {
  parentDomain: string;
  candidate: AgentLiveryCard | null;
  qualifiesStrictly: boolean;
  reasons: string[];
  nextHeirLabel: string;
  nextHeirEns: string;
  proposedConstitution: {
    maxSlippageBps: number;
    zScoreEntryThreshold: number;
    maxSpendTinybars: number;
    minReputationFloor: number;
  };
  activeScoutCount: number;
  generation: number;
}

export async function previewPruningCandidate(
  pnlByEns?: Map<string, AgentPnlSnapshot>,
): Promise<PruningPreview> {
  const roster = await resolveLiveEnsRoster({ pnlByEns });
  const activeScouts = roster.cards.filter(
    (c) =>
      c.status === 'ACTIVE_LIVERY' &&
      (c.role === 'SCOUT_MOMENTUM' || c.role === 'SCOUT_MEAN_REV'),
  );

  // Rank lowest P&L first; break ties preferring SCOUT_MEAN_REV (e.g. beta -> scout-3 -> ...)
  const sorted = [...activeScouts].sort((a, b) => {
    if (a.netPnlHbar !== b.netPnlHbar) return a.netPnlHbar - b.netPnlHbar;
    if (a.reputationScore !== b.reputationScore) return a.reputationScore - b.reputationScore;
    if (a.role === 'SCOUT_MEAN_REV' && b.role !== 'SCOUT_MEAN_REV') return -1;
    if (b.role === 'SCOUT_MEAN_REV' && a.role !== 'SCOUT_MEAN_REV') return 1;
    return a.label.localeCompare(b.label);
  });

  const candidate = sorted[0] ?? null;
  const nextHeirLabel = computeNextHeirLabel(roster.rosterLabels);
  const nextHeirEns = `${nextHeirLabel}.${roster.parentDomain}`;
  const candidateGen = candidate?.lineage?.generation ?? 1;

  let qualifiesStrictly = false;
  let reasons: string[] = [];
  if (candidate) {
    const netTiny = hbarToTinybars(candidate.netPnlHbar.toFixed(8));
    const audit = evaluateScoutInsolvency({
      netPnlTinybars: netTiny,
      reputationScore: candidate.reputationScore,
      skepticApprovalPct: candidate.skepticApprovalPct,
    });
    qualifiesStrictly = audit.qualifiesForPruning;
    reasons =
      audit.reasons.length > 0
        ? audit.reasons
        : [
            `Lowest-ranked active Scout (${formatHbar(netTiny, { signed: true })}, rep ${candidate.reputationScore}/100) selected for evolutionary constitution tightening.`,
          ];
  }

  return {
    parentDomain: roster.parentDomain,
    candidate,
    qualifiesStrictly,
    reasons,
    nextHeirLabel,
    nextHeirEns,
    proposedConstitution: {
      maxSlippageBps: Math.max(
        50,
        candidateGen === 1
          ? DEFAULT_CONSTITUTION.heirMaxSlippageBps
          : Math.min(candidate?.maxSlippageBps ?? 100, DEFAULT_CONSTITUTION.heirMaxSlippageBps) - 10,
      ),
      zScoreEntryThreshold: Number(
        (DEFAULT_CONSTITUTION.heirZScoreEntryThreshold + (candidateGen - 1) * 0.2).toFixed(1),
      ),
      maxSpendTinybars: DEFAULT_CONSTITUTION.maxSpendTinybars,
      minReputationFloor: DEFAULT_CONSTITUTION.minReputationFloor,
    },
    activeScoutCount: activeScouts.length,
    generation: candidateGen + 1,
  };
}

/**
 * Canonical ERC-8004 ReputationRegistry enforces `Self-feedback not allowed` when the
 * Identity NFT owner calls `giveFeedback`. Use `skeptic.livery.eth`'s distinct ECDSA
 * key (cryptographically bound via ENSIP-28) as the independent on-chain referee signer,
 * auto-topping up Sepolia gas (0.005 ETH) from the deployer when below 0.001 ETH.
 */
async function createSkepticFeedbackWallet() {
  const cfg = parseEnvConfig();
  const publicClient = createSepoliaEnsClient();
  const { account: deployer, walletClient: deployerWallet } = createSepoliaWallet();

  const rawRefKey =
    process.env.SKEPTIC_HEDERA_PRIVATE_KEY?.trim() ||
    process.env.DESK_BASE_SEPOLIA_PRIVATE_KEY?.trim();
  if (!rawRefKey) {
    throw new Error('Missing SKEPTIC_HEDERA_PRIVATE_KEY for independent ERC-8004 feedback signer');
  }
  const normHex = (rawRefKey.startsWith('0x') ? rawRefKey : `0x${rawRefKey}`) as Hex;
  const referee = privateKeyToAccount(normHex);
  if (referee.address.toLowerCase() === deployer.address.toLowerCase()) {
    throw new Error('ERC-8004 referee address must differ from Identity NFT owner');
  }

  const refBal = await publicClient.getBalance({ address: referee.address });
  if (refBal < parseEther('0.001')) {
    const fundHash = await deployerWallet.sendTransaction({
      to: referee.address,
      value: parseEther('0.005'),
    });
    await publicClient.waitForTransactionReceipt({ hash: fundHash });
  }

  const sepoliaWithV2 = {
    ...sepolia,
    contracts: {
      ...sepolia.contracts,
      ensUniversalResolver: {
        address: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
      },
    },
  };
  const transport = fallback([
    http(cfg.sepoliaRpcUrl || ETHEREUM_SEPOLIA.rpcUrl, { timeout: 10_000 }),
    http('https://rpc.sepolia.org', { timeout: 10_000 }),
  ]);
  return {
    referee,
    refereeWallet: createWalletClient({ account: referee, chain: sepoliaWithV2, transport }),
  };
}

/**
 * Submit a non-blocking positive ERC-8004 reputation feedback entry on Ethereum Sepolia
 * for an approved winning Scout round, signed by `skeptic.livery.eth`.
 */
export async function submitPositiveErc8004Feedback(params: {
  agentId: string;
  endpoint: string;
  roundId: string;
  scoreDelta?: bigint;
}): Promise<Hex | null> {
  if (!/^\d+$/.test(params.agentId) || BigInt(params.agentId) <= 0n) return null;
  return sepoliaWriteMutex.run(async () => {
    const publicClient = createSepoliaEnsClient();
    const { refereeWallet } = await createSkepticFeedbackWallet();
    const hash = await refereeWallet.writeContract({
      address: ERC8004_TESTNET.reputationRegistry,
      abi: ERC8004_REPUTATION_REGISTRY_ABI,
      functionName: 'giveFeedback',
      args: [
        BigInt(params.agentId),
        params.scoreDelta ?? 5n,
        0,
        'livery-round-win',
        'skeptic-approved',
        params.endpoint,
        '',
        keccak256(toHex(`livery:${params.roundId}:approved`)),
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    invalidateEnsCache();
    return hash;
  });
}

/**
 * Execute the full on-chain "Strip the Livery" revocation & replacement Scout spawn:
 *  1. Record negative ERC-8004 ReputationRegistry feedback (-25) for the fired Scout.
 *  2. Revoke the fired Scout's ENSv2 badge on Sepolia OwnedResolver (`STRIPPED_INSOLVENT`,
 *     clear `agent-endpoint[web]`, set `livery.replacedBy`).
 *  3. Allocate a fresh Hedera testnet ECDSA account (2 HBAR) for `scout-N`.
 *  4. Mint a fresh ERC-8004 Identity NFT on Sepolia for `scout-N`.
 *  5. Register `scout-N.<parent>.eth` on `UserRegistry` + publish tightened ENSIP-25/26/28/31
 *     records + append `scout-N` to `<parent>.eth`'s `livery.roster` record.
 */
export async function stripLiveryAndSpawnReplacement(options?: {
  forceEvaluate?: boolean;
  pnlByEns?: Map<string, AgentPnlSnapshot>;
}): Promise<EvolutionPruningReceipt> {
  return sepoliaWriteMutex.run(async () => {
    const cfg = parseEnvConfig();
    if (!cfg.hederaOperatorAccountId || !cfg.hederaOperatorPrivateKey) {
      throw new Error('Missing HEDERA_OPERATOR_ACCOUNT_ID / PRIVATE_KEY for spawning heir account');
    }

    const manifest = loadManifest();
    const resolverAddress = (process.env.ENS_RESOLVER_ADDRESS?.trim() ||
      manifest.ens.resolverAddress) as Address | undefined;
    const subregistryAddress = (process.env.ENS_SUBREGISTRY_ADDRESS?.trim() ||
      manifest.ens.subregistryAddress) as Address | undefined;
    if (!resolverAddress || !subregistryAddress) {
      throw new Error('Missing ENS_RESOLVER_ADDRESS / ENS_SUBREGISTRY_ADDRESS in manifest/.env');
    }

    const preview = await previewPruningCandidate(options?.pnlByEns);
    if (!preview.candidate) {
      throw new Error('No active Scout found on Sepolia ENSv2 roster to prune.');
    }
    if (!preview.qualifiesStrictly && options?.forceEvaluate === false) {
      throw new Error(
        `${preview.candidate.ensName} has not breached strict insolvency criteria yet. Pass { "forceEvaluate": true } to run an immediate evolutionary audit.`,
      );
    }

    const loser = preview.candidate;
    const heirLabel = preview.nextHeirLabel;
    const heirEns = preview.nextHeirEns;
    const parentDomain = preview.parentDomain;
    const reason = preview.reasons.join('; ');

    const publicClient = createSepoliaEnsClient();
    const { account: deployer, walletClient } = createSepoliaWallet();

    // Step 1: Negative ERC-8004 Reputation feedback (-25) signed by independent skeptic.livery.eth key
    const loserAgentIdBig = BigInt(loser.erc8004AgentId || '0');
    if (loserAgentIdBig <= 0n) {
      throw new Error(`Invalid ERC-8004 agentId on ${loser.ensName}: ${loser.erc8004AgentId}`);
    }
    const { refereeWallet } = await createSkepticFeedbackWallet();
    const erc8004FeedbackTxHash = await refereeWallet.writeContract({
      address: ERC8004_TESTNET.reputationRegistry,
      abi: ERC8004_REPUTATION_REGISTRY_ABI,
      functionName: 'giveFeedback',
      args: [
        loserAgentIdBig,
        -25n,
        0,
        'livery-insolvency',
        'pruned',
        loser.ensip26Endpoint || `${cfg.publicApiBaseUrl}/api/x402/scout/${loser.label}`,
        '',
        keccak256(toHex(reason)),
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: erc8004FeedbackTxHash });

    // Step 2: Revoke fired Scout on Sepolia OwnedResolver
    let prevCtx: AgentContextRecord | null = null;
    try {
      prevCtx = AgentContextRecordSchema.parse(JSON.parse(loser.ensip26Context) as unknown);
    } catch {
      prevCtx = null;
    }
    const revokedCtx: AgentContextRecord = {
      version: '1.1',
      guild: 'Livery',
      role: loser.role,
      status: 'STRIPPED_INSOLVENT',
      generation: loser.lineage?.generation ?? 1,
      hederaAccountId: loser.hederaAccountId,
      constitution: prevCtx?.constitution ?? {
        maxSlippageBps: loser.maxSlippageBps,
        maxSpendTinybars: DEFAULT_CONSTITUTION.maxSpendTinybars,
        minReputationFloor: DEFAULT_CONSTITUTION.minReputationFloor,
        zScoreEntryThreshold: DEFAULT_CONSTITUTION.zScoreEntryThreshold,
      },
      replacedBy: heirEns,
      revocationReason: reason,
    };

    const loserDns = dnsEncodeHex(loser.ensName);
    const revokeCalls: Hex[] = [
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [loserDns, 'agent-context', JSON.stringify(revokedCtx)],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [loserDns, 'agent-endpoint[web]', ''],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [loserDns, 'livery.replacedBy', heirEns],
      }),
    ];

    const revokeSepoliaTxHash = await walletClient.writeContract({
      address: resolverAddress,
      abi: ENSV2_OWNED_RESOLVER_ABI,
      functionName: 'multicall',
      args: [revokeCalls],
    });
    await publicClient.waitForTransactionReceipt({ hash: revokeSepoliaTxHash });

    // Step 3: Allocate fresh Hedera testnet ECDSA account (2 HBAR) for replacement heir
    const heirHedera = await createReplacementAgentHederaAccount(
      cfg.hederaOperatorAccountId,
      cfg.hederaOperatorPrivateKey,
      2,
    );
    const heirSigner = privateKeyToAccount(heirHedera.privateKeyHex);
    const heirEndpoint = `${cfg.publicApiBaseUrl}/api/x402/scout/${heirLabel}`;

    // Step 4: Mint fresh ERC-8004 Identity NFT on Sepolia
    const heirCardUri = `data:application/json;base64,${Buffer.from(
      JSON.stringify({
        type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
        name: `Livery Upgraded Scout (${heirEns})`,
        description: `Generation-${preview.generation} replacement ${loser.role} spawned automatically after revoking ${loser.ensName} on Ethereum Sepolia ENSv2.`,
        services: [
          { name: 'web', endpoint: heirEndpoint },
          { name: 'mcp', endpoint: `${cfg.publicApiBaseUrl}/mcp/agents/${heirLabel}` },
        ],
        active: true,
        supportedTrust: ['reputation'],
        guild: 'Livery',
        ensName: heirEns,
        predecessor: loser.ensName,
        hederaAccountId: heirHedera.accountId,
        evmAddress: heirSigner.address,
      }),
    ).toString('base64')}`;

    const mintTxHash = await walletClient.writeContract({
      address: ERC8004_TESTNET.identityRegistry,
      abi: ERC8004_IDENTITY_REGISTRY_ABI,
      functionName: 'register',
      args: [heirCardUri],
    });
    const mintReceipt = await publicClient.waitForTransactionReceipt({ hash: mintTxHash });
    const heirErc8004Id = extractMintedAgentId(mintReceipt.logs);

    // Step 5: Register `scout-N.<parent>.eth` subname on Sepolia ENSv2 UserRegistry
    const subnameExpiry = BigInt(Math.floor(Date.now() / 1_000)) + ONE_YEAR_SEC;
    const subnameTxHash = await walletClient.writeContract({
      address: subregistryAddress,
      abi: ENSV2_PERMISSIONED_REGISTRY_ABI,
      functionName: 'register',
      args: [
        heirLabel,
        deployer.address,
        zeroAddress,
        resolverAddress,
        ENSV2_ADMIN_ROLE_BITMAP,
        subnameExpiry,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: subnameTxHash });

    // Sign ENSIP-28 EIP-712 cross-chain consent
    const sigHedera = await heirSigner.signTypedData({
      domain: {
        name: 'ENSIP-28 Owned Accounts',
        version: '1',
        chainId: CHAIN_IDS.ETHEREUM_SEPOLIA,
        verifyingContract: resolverAddress,
      },
      types: ENSIP28_CONSENT_TYPES,
      primaryType: 'AccountConsent',
      message: {
        ensName: heirEns,
        chainId: BigInt(CHAIN_IDS.HEDERA_TESTNET),
        account: heirSigner.address,
        hederaAccountId: heirHedera.accountId,
        expiresAt: subnameExpiry,
      },
    });
    const sigBase = await heirSigner.signTypedData({
      domain: {
        name: 'ENSIP-28 Owned Accounts',
        version: '1',
        chainId: CHAIN_IDS.ETHEREUM_SEPOLIA,
        verifyingContract: resolverAddress,
      },
      types: ENSIP28_CONSENT_TYPES,
      primaryType: 'AccountConsent',
      message: {
        ensName: heirEns,
        chainId: BigInt(CHAIN_IDS.BASE_SEPOLIA),
        account: heirSigner.address,
        hederaAccountId: heirHedera.accountId,
        expiresAt: subnameExpiry,
      },
    });

    const heirCtx: AgentContextRecord = {
      version: '1.1',
      guild: 'Livery',
      role: loser.role,
      status: 'ACTIVE_LIVERY',
      generation: preview.generation,
      hederaAccountId: heirHedera.accountId,
      constitution: preview.proposedConstitution,
    };

    const paymentPreference = JSON.stringify({
      version: 'ensip-31.v1',
      preferred: {
        network: 'hedera:testnet',
        chainId: CHAIN_IDS.HEDERA_TESTNET,
        rail: 'x402',
        asset: '0.0.0',
        symbol: 'HBAR',
        accountId: heirHedera.accountId,
      },
      fallback: {
        network: 'eip155:84532',
        chainId: CHAIN_IDS.BASE_SEPOLIA,
        address: heirSigner.address,
      },
    });

    const nextRoster = Array.from(new Set([...manifest.ens.roster, heirLabel]));
    const heirDns = dnsEncodeHex(heirEns);
    const parentDns = dnsEncodeHex(parentDomain);
    const regAddrLower = ERC8004_TESTNET.identityRegistry.toLowerCase();

    const heirCalls: Hex[] = [
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setAddress',
        args: [heirDns, 60n, heirSigner.address],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, `agent-registration[erc7930-sepolia-${regAddrLower}][${heirErc8004Id}]`, '1'],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'livery.erc8004.agentId', heirErc8004Id],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'agent-context', JSON.stringify(heirCtx)],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'agent-endpoint[web]', heirEndpoint],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'agent-endpoint[mcp]', `${cfg.publicApiBaseUrl}/mcp/agents/${heirLabel}`],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'agent-endpoint[a2a]', `${cfg.publicApiBaseUrl}/.well-known/agent-${heirLabel}.json`],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [
          heirDns,
          'ensip28.accounts.296',
          JSON.stringify({
            chainId: CHAIN_IDS.HEDERA_TESTNET,
            hederaAccountId: heirHedera.accountId,
            evmAddress: heirSigner.address,
            expiresAt: subnameExpiry.toString(),
            signature: sigHedera,
          }),
        ],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [
          heirDns,
          'ensip28.accounts.84532',
          JSON.stringify({
            chainId: CHAIN_IDS.BASE_SEPOLIA,
            evmAddress: heirSigner.address,
            expiresAt: subnameExpiry.toString(),
            signature: sigBase,
          }),
        ],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'payment-preference', paymentPreference],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'livery.predecessor', loser.ensName],
      }),
      encodeFunctionData({
        abi: ENSV2_OWNED_RESOLVER_ABI,
        functionName: 'setText',
        args: [heirDns, 'livery.replacedBy', ''],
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
      args: [heirCalls],
    });
    await publicClient.waitForTransactionReceipt({ hash: recordsTxHash });

    const resolverDiff: ResolverDiffEntry[] = [
      {
        key: `${loser.ensName} · agent-context.status`,
        before: 'ACTIVE_LIVERY',
        after: 'STRIPPED_INSOLVENT',
      },
      {
        key: `${loser.ensName} · agent-endpoint[web]`,
        before: loser.ensip26Endpoint || '(set)',
        after: '(cleared — revoked)',
      },
      {
        key: `${loser.ensName} · livery.replacedBy`,
        before: '(empty)',
        after: heirEns,
      },
      {
        key: `${heirEns} · constitution.maxSlippageBps`,
        before: `${loser.maxSlippageBps} bps`,
        after: `${preview.proposedConstitution.maxSlippageBps} bps (tightened)`,
      },
      {
        key: `${heirEns} · constitution.zScoreEntryThreshold`,
        before: `${DEFAULT_CONSTITUTION.zScoreEntryThreshold}`,
        after: `${preview.proposedConstitution.zScoreEntryThreshold} (stricter)`,
      },
      {
        key: `${parentDomain} · livery.roster`,
        before: manifest.ens.roster.join(','),
        after: nextRoster.join(','),
      },
    ];

    const receipt: EvolutionPruningReceipt = {
      generation: preview.generation,
      firedScoutEns: loser.ensName,
      reason,
      revokeSepoliaTxHash,
      spawnedHeirEns: heirEns,
      spawnedHeirHederaAccountId: heirHedera.accountId,
      spawnedHeirErc8004Id: heirErc8004Id,
      spawnSepoliaTxHash: subnameTxHash,
      erc8004FeedbackTxHash,
      sepoliaExplorerUrls: [
        sepoliaTxUrl(erc8004FeedbackTxHash),
        sepoliaTxUrl(revokeSepoliaTxHash),
        sepoliaTxUrl(mintTxHash),
        sepoliaTxUrl(subnameTxHash),
        sepoliaTxUrl(recordsTxHash),
      ],
      resolverDiff,
      timestampIso: new Date().toISOString(),
    };

    // Persist spawned heir credentials to .env + public IDs/receipt to testnet-manifest.json
    const envKeys = getAgentHederaEnvKeys(heirLabel);
    upsertEnvValues({
      [envKeys.idKey]: heirHedera.accountId,
      [envKeys.pkKey]: heirHedera.privateKeyHex,
    });

    manifest.hedera.accounts[heirLabel] = {
      accountId: heirHedera.accountId,
      evmAddress: heirHedera.evmAddress,
      createdTxId: heirHedera.createdTxId,
      associatedTokens: [],
    };
    manifest.ens.roster = nextRoster;
    if (manifest.ens.agents[loser.label]) {
      manifest.ens.agents[loser.label] = {
        ...manifest.ens.agents[loser.label]!,
        status: 'STRIPPED_INSOLVENT',
        recordsTxHash: revokeSepoliaTxHash,
      };
    }
    manifest.ens.agents[heirLabel] = {
      label: heirLabel,
      ensName: heirEns,
      role: loser.role,
      hederaAccountId: heirHedera.accountId,
      evmAddress: heirSigner.address,
      erc8004AgentId: heirErc8004Id,
      status: 'ACTIVE_LIVERY',
      generation: preview.generation,
      subnameTxHash,
      erc8004MintTxHash: mintTxHash,
      recordsTxHash,
    };
    manifest.evolutionHistory.push(receipt);
    saveManifest(manifest);

    invalidateEnsCache();
    sseHub.broadcast('LIVERY_EVOLUTION', receipt);
    return receipt;
  });
}
