/**
 * Live Ethereum Sepolia ENSv2 Guild Resolver (UniversalResolverProxy 0xeEeE...EeEe)
 * + ERC-8004 ReputationRegistry reader.
 *
 * ZERO hardcoded `.eth` agent names — parent domain and roster labels are resolved
 * dynamically from Sepolia ENSv2 and deployments/testnet-manifest.json.
 */

import {
  createPublicClient,
  fallback,
  http,
  zeroAddress,
  type Address,
  type PublicClient,
} from 'viem';
import { sepolia } from 'viem/chains';
import {
  AgentContextRecordSchema,
  DEFAULT_CONSTITUTION,
  ERC8004_REPUTATION_REGISTRY_ABI,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  parseEnvConfig,
  tinybarsToHbarNumber,
  type AgentContextRecord,
  type AgentLiveryCard,
  type AgentRole,
  type LiveryStatus,
} from '@livery/shared';
import { loadManifest } from '../lib/manifest.js';

export interface AgentPnlSnapshot {
  earnedTinybars: bigint;
  spentTinybars: bigint;
  approvedRounds: number;
  auditedRounds: number;
}

export interface LiveEnsRosterResult {
  parentDomain: string;
  resolvedAtBlock: string;
  universalResolver: Address;
  rosterLabels: string[];
  cards: AgentLiveryCard[];
  fetchedAtIso: string;
  fromCache: boolean;
}

const CACHE_TTL_MS = 15_000;
let cachedRoster: { value: Omit<LiveEnsRosterResult, 'fromCache'>; cachedAtMs: number } | null = null;

export function createSepoliaEnsClient(): PublicClient {
  const cfg = parseEnvConfig();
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
    http(cfg.sepoliaRpcUrl || ETHEREUM_SEPOLIA.rpcUrl, { timeout: 8_000 }),
    http('https://rpc.sepolia.org', { timeout: 8_000 }),
  ]);
  return createPublicClient({ chain: sepoliaWithV2, transport });
}

export function getConfiguredParentDomain(): string {
  const envDomain = process.env.ENS_PARENT_DOMAIN?.trim();
  if (envDomain) return envDomain;
  const manifest = loadManifest();
  if (manifest.ens.parentDomain) return manifest.ens.parentDomain;
  throw new Error('ENS_PARENT_DOMAIN is not configured; run `npm run bootstrap:ens` first.');
}

export function invalidateEnsCache(): void {
  cachedRoster = null;
}

function defaultRoleForLabel(label: string): AgentRole {
  const norm = label.toLowerCase();
  if (norm === 'desk') return 'DESK_MASTER';
  if (norm === 'alpha') return 'SCOUT_MOMENTUM';
  if (norm === 'skeptic') return 'SKEPTIC_AUDITOR';
  return 'SCOUT_MEAN_REV';
}

function parseReputationScore(raw: readonly [bigint, bigint, number] | null, status: LiveryStatus): number {
  const base = status === 'ACTIVE_LIVERY' ? 85 : 28;
  if (!raw) return base;
  const [count, summaryValue, decimals] = raw;
  if (count === 0n) return base;
  const delta = Number(summaryValue) / 10 ** decimals;
  return Math.max(0, Math.min(100, Math.round(base + delta)));
}

async function safeGetEnsText(client: PublicClient, name: string, key: string): Promise<string> {
  try {
    const val = await client.getEnsText({ name, key });
    return val ?? '';
  } catch {
    return '';
  }
}

async function resolveSingleAgentCard(params: {
  client: PublicClient;
  label: string;
  parentDomain: string;
  blockNumberStr: string;
}): Promise<AgentLiveryCard> {
  const { client, label, parentDomain, blockNumberStr } = params;
  const fullEns = `${label}.${parentDomain}`;
  const manifest = loadManifest();
  const manifestEntry = manifest.ens.agents[label];

  const [
    evmAddrRaw,
    ctxRaw,
    endpointWeb,
    endpointMcp,
    endpointA2a,
    erc8004IdRaw,
    ensip28Raw,
    paymentPrefRaw,
    predecessor,
    replacedBy,
  ] = await Promise.all([
    client.getEnsAddress({ name: fullEns }).catch(() => null),
    safeGetEnsText(client, fullEns, 'agent-context'),
    safeGetEnsText(client, fullEns, 'agent-endpoint[web]'),
    safeGetEnsText(client, fullEns, 'agent-endpoint[mcp]'),
    safeGetEnsText(client, fullEns, 'agent-endpoint[a2a]'),
    safeGetEnsText(client, fullEns, 'livery.erc8004.agentId'),
    safeGetEnsText(client, fullEns, 'ensip28.accounts.296'),
    safeGetEnsText(client, fullEns, 'payment-preference'),
    safeGetEnsText(client, fullEns, 'livery.predecessor'),
    safeGetEnsText(client, fullEns, 'livery.replacedBy'),
  ]);

  let parsedCtx: AgentContextRecord | null = null;
  if (ctxRaw) {
    try {
      parsedCtx = AgentContextRecordSchema.parse(JSON.parse(ctxRaw) as unknown);
    } catch {
      parsedCtx = null;
    }
  }

  const role: AgentRole = parsedCtx?.role ?? manifestEntry?.role ?? defaultRoleForLabel(label);
  const status: LiveryStatus =
    parsedCtx?.status ?? manifestEntry?.status ?? 'ACTIVE_LIVERY';
  const generation = parsedCtx?.generation ?? manifestEntry?.generation ?? 1;
  const maxSlippageBps =
    parsedCtx?.constitution.maxSlippageBps ??
    (generation > 1 ? DEFAULT_CONSTITUTION.heirMaxSlippageBps : DEFAULT_CONSTITUTION.maxSlippageBps);
  const hederaAccountId =
    parsedCtx?.hederaAccountId ??
    manifestEntry?.hederaAccountId ??
    manifest.hedera.accounts[label]?.accountId ??
    '0.0.0';
  const evmAddress = (evmAddrRaw ??
    manifestEntry?.evmAddress ??
    manifest.hedera.accounts[label]?.evmAddress ??
    zeroAddress) as `0x${string}`;
  const erc8004AgentId = erc8004IdRaw || manifestEntry?.erc8004AgentId || '0';

  let repSummary: readonly [bigint, bigint, number] | null = null;
  if (/^\d+$/.test(erc8004AgentId) && BigInt(erc8004AgentId) > 0n) {
    try {
      const clients = await client.readContract({
        address: ERC8004_TESTNET.reputationRegistry,
        abi: ERC8004_REPUTATION_REGISTRY_ABI,
        functionName: 'getClients',
        args: [BigInt(erc8004AgentId)],
      });
      if (clients.length > 0) {
        repSummary = await client.readContract({
          address: ERC8004_TESTNET.reputationRegistry,
          abi: ERC8004_REPUTATION_REGISTRY_ABI,
          functionName: 'getSummary',
          args: [BigInt(erc8004AgentId), [...clients], '', ''],
        });
      }
    } catch {
      repSummary = null;
    }
  }

  let consentSig = '';
  if (ensip28Raw) {
    try {
      const obj = JSON.parse(ensip28Raw) as { signature?: string };
      consentSig = obj.signature ?? ensip28Raw;
    } catch {
      consentSig = ensip28Raw;
    }
  }

  return {
    ensName: fullEns,
    label,
    role,
    status,
    erc8004AgentId,
    reputationScore: parseReputationScore(repSummary, status),
    hederaAccountId,
    evmAddress,
    ensip26Context: ctxRaw,
    ensip26Endpoint: endpointWeb,
    ensip26McpEndpoint: endpointMcp || undefined,
    ensip26A2aEndpoint: endpointA2a || undefined,
    ensip28ConsentSignature: consentSig || undefined,
    ensip31PaymentPref: paymentPrefRaw,
    maxSlippageBps,
    earnedHbar: 0,
    spentHbar: 0,
    netPnlHbar: 0,
    skepticApprovalPct: status === 'ACTIVE_LIVERY' ? 100 : 25,
    resolvedAtBlock: blockNumberStr,
    lineage: {
      predecessor: predecessor || undefined,
      replacedBy: replacedBy || parsedCtx?.replacedBy || undefined,
      generation,
    },
  };
}

/**
 * Resolve the entire Livery guild roster live from Sepolia ENSv2 (`UniversalResolverProxy`),
 * optionally overlaying live P&L and Skeptic approval percentages computed from ledger history.
 */
export async function resolveLiveEnsRoster(options?: {
  forceRefresh?: boolean;
  pnlByEns?: Map<string, AgentPnlSnapshot>;
}): Promise<LiveEnsRosterResult> {
  const now = Date.now();
  let base: Omit<LiveEnsRosterResult, 'fromCache'>;
  let fromCache = false;

  if (!options?.forceRefresh && cachedRoster && now - cachedRoster.cachedAtMs < CACHE_TTL_MS) {
    base = cachedRoster.value;
    fromCache = true;
  } else {
    const client = createSepoliaEnsClient();
    const parentDomain = getConfiguredParentDomain();
    const manifest = loadManifest();

    const [blockNum, rosterRaw] = await Promise.all([
      client.getBlockNumber(),
      safeGetEnsText(client, parentDomain, 'livery.roster'),
    ]);

    const parsedLabels = rosterRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const rosterLabels =
      parsedLabels.length > 0
        ? Array.from(new Set(parsedLabels))
        : Array.from(new Set(manifest.ens.roster));

    const blockNumberStr = blockNum.toString();
    const cards = await Promise.all(
      rosterLabels.map((label) =>
        resolveSingleAgentCard({ client, label, parentDomain, blockNumberStr }),
      ),
    );

    base = {
      parentDomain,
      resolvedAtBlock: blockNumberStr,
      universalResolver: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
      rosterLabels,
      cards,
      fetchedAtIso: new Date().toISOString(),
    };
    cachedRoster = { value: base, cachedAtMs: now };
  }

  const overlay = options?.pnlByEns;
  const mergedCards = base.cards.map((card) => {
    const stats = overlay?.get(card.ensName.toLowerCase()) ?? overlay?.get(card.label.toLowerCase());
    if (!stats) return { ...card };
    const earnedHbar = Number(tinybarsToHbarNumber(stats.earnedTinybars).toFixed(6));
    const spentHbar = Number(tinybarsToHbarNumber(stats.spentTinybars).toFixed(6));
    const netPnlHbar = Number((earnedHbar - spentHbar).toFixed(6));
    const skepticApprovalPct =
      stats.auditedRounds > 0
        ? Math.round((stats.approvedRounds / stats.auditedRounds) * 100)
        : card.skepticApprovalPct;
    return {
      ...card,
      earnedHbar,
      spentHbar,
      netPnlHbar,
      skepticApprovalPct,
    };
  });

  return {
    ...base,
    cards: mergedCards,
    fromCache,
  };
}

/** Extract numeric zScoreEntryThreshold from an agent's live ENSIP-26 agent-context text record. */
export function parseZScoreThresholdFromCard(card: AgentLiveryCard): number {
  if (card.ensip26Context) {
    try {
      const ctx = AgentContextRecordSchema.parse(JSON.parse(card.ensip26Context) as unknown);
      if (ctx.constitution.zScoreEntryThreshold) {
        return ctx.constitution.zScoreEntryThreshold;
      }
    } catch {
      // Fallback below
    }
  }
  return (card.lineage?.generation ?? 1) > 1
    ? DEFAULT_CONSTITUTION.heirZScoreEntryThreshold
    : DEFAULT_CONSTITUTION.zScoreEntryThreshold;
}
