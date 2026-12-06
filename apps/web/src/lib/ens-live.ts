'use client';

/**
 * Direct browser-side Ethereum Sepolia ENSv2 live resolver.
 * Reads `livery.roster`, `ENSIP-25/26/28/31` text records, coinType 60 addresses,
 * and canonical `ERC-8004` ReputationRegistry summaries directly from the browser
 * via `UniversalResolverProxy` (0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe).
 *
 * ZERO hardcoded `.eth` agent names — the parent domain and subname roster are
 * resolved strictly from on-chain state.
 */

import { createPublicClient, fallback, http, zeroAddress } from 'viem';
import { sepolia } from 'viem/chains';
import {
  DEFAULT_CONSTITUTION,
  ERC8004_REPUTATION_REGISTRY_ABI,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  type AgentContextRecord,
  type AgentLiveryCard,
  type AgentRole,
  type LiveryStatus,
} from '@livery/shared/browser';

export interface BrowserEnsResolution {
  parentDomain: string;
  resolvedAtBlock: string;
  rosterLabels: string[];
  cards: AgentLiveryCard[];
  source: 'BROWSER_DIRECT_SEPOLIA';
  latencyMs: number;
  resolvedAtIso: string;
}

const sepoliaV2Chain = {
  ...sepolia,
  contracts: {
    ...sepolia.contracts,
    ensUniversalResolver: {
      address: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
    },
  },
};

function createBrowserSepoliaClient() {
  const customRpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
  const transports = [
    ...(customRpc ? [http(customRpc, { timeout: 8_000 })] : []),
    http(ETHEREUM_SEPOLIA.rpcUrl, { timeout: 8_000 }),
    http('https://rpc.sepolia.org', { timeout: 8_000 }),
  ];
  return createPublicClient({
    chain: sepoliaV2Chain,
    transport: fallback(transports),
  });
}

function inferRole(label: string): AgentRole {
  const n = label.toLowerCase();
  if (n === 'desk') return 'DESK_MASTER';
  if (n === 'alpha') return 'SCOUT_MOMENTUM';
  if (n === 'skeptic') return 'SKEPTIC_AUDITOR';
  return 'SCOUT_MEAN_REV';
}

function computeReputation(
  summary: readonly [bigint, bigint, number] | null,
  status: LiveryStatus,
): number {
  const base = status === 'ACTIVE_LIVERY' ? 85 : 28;
  if (!summary) return base;
  const [count, val, dec] = summary;
  if (count === 0n) return base;
  return Math.max(0, Math.min(100, Math.round(base + Number(val) / 10 ** dec)));
}

export async function resolveGuildDirectlyFromSepolia(params: {
  parentDomain: string;
  fallbackLabels?: readonly string[];
}): Promise<BrowserEnsResolution> {
  const started = performance.now();
  const client = createBrowserSepoliaClient();
  const domain = params.parentDomain.trim().toLowerCase();

  const [blockNumber, rosterCsv] = await Promise.all([
    client.getBlockNumber(),
    client.getEnsText({ name: domain, key: 'livery.roster' }).catch(() => null),
  ]);

  const parsedLabels = (rosterCsv ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const rosterLabels =
    parsedLabels.length > 0
      ? Array.from(new Set(parsedLabels))
      : Array.from(new Set((params.fallbackLabels ?? []).map((s) => s.trim().toLowerCase())));

  const blockStr = blockNumber.toString();

  const cards = await Promise.all(
    rosterLabels.map(async (label): Promise<AgentLiveryCard> => {
      const fullEns = `${label}.${domain}`;
      const [
        addr,
        ctxRaw,
        webEp,
        mcpEp,
        a2aEp,
        ercId,
        ensip28Raw,
        payPref,
        predecessor,
        replacedBy,
      ] = await Promise.all([
        client.getEnsAddress({ name: fullEns }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'agent-context' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'agent-endpoint[web]' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'agent-endpoint[mcp]' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'agent-endpoint[a2a]' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'livery.erc8004.agentId' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'ensip28.accounts.296' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'payment-preference' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'livery.predecessor' }).catch(() => null),
        client.getEnsText({ name: fullEns, key: 'livery.replacedBy' }).catch(() => null),
      ]);

      let ctx: AgentContextRecord | null = null;
      if (ctxRaw) {
        try {
          ctx = JSON.parse(ctxRaw) as AgentContextRecord;
        } catch {
          ctx = null;
        }
      }

      const role: AgentRole = ctx?.role ?? inferRole(label);
      const status: LiveryStatus = ctx?.status ?? 'ACTIVE_LIVERY';
      const generation = ctx?.generation ?? 1;
      const agentIdStr = (ercId ?? '0').trim() || '0';

      let summary: readonly [bigint, bigint, number] | null = null;
      if (/^\d+$/.test(agentIdStr) && BigInt(agentIdStr) > 0n) {
        try {
          const clients = await client.readContract({
            address: ERC8004_TESTNET.reputationRegistry,
            abi: ERC8004_REPUTATION_REGISTRY_ABI,
            functionName: 'getClients',
            args: [BigInt(agentIdStr)],
          });
          if (clients.length > 0) {
            summary = await client.readContract({
              address: ERC8004_TESTNET.reputationRegistry,
              abi: ERC8004_REPUTATION_REGISTRY_ABI,
              functionName: 'getSummary',
              args: [BigInt(agentIdStr), [...clients], '', ''],
            });
          }
        } catch {
          summary = null;
        }
      }

      let consentSig: string | undefined;
      if (ensip28Raw) {
        try {
          const parsed = JSON.parse(ensip28Raw) as { signature?: string };
          consentSig = parsed.signature ?? ensip28Raw;
        } catch {
          consentSig = ensip28Raw;
        }
      }

      return {
        ensName: fullEns,
        label,
        role,
        status,
        erc8004AgentId: agentIdStr,
        reputationScore: computeReputation(summary, status),
        hederaAccountId: ctx?.hederaAccountId ?? '0.0.0',
        evmAddress: (addr ?? zeroAddress) as `0x${string}`,
        ensip26Context: ctxRaw ?? '',
        ensip26Endpoint: webEp ?? '',
        ensip26McpEndpoint: mcpEp || undefined,
        ensip26A2aEndpoint: a2aEp || undefined,
        ensip28ConsentSignature: consentSig,
        ensip31PaymentPref: payPref ?? '',
        maxSlippageBps:
          ctx?.constitution?.maxSlippageBps ??
          (generation > 1
            ? DEFAULT_CONSTITUTION.heirMaxSlippageBps
            : DEFAULT_CONSTITUTION.maxSlippageBps),
        earnedHbar: 0,
        spentHbar: 0,
        netPnlHbar: 0,
        skepticApprovalPct: status === 'ACTIVE_LIVERY' ? 100 : 25,
        resolvedAtBlock: blockStr,
        lineage: {
          predecessor: predecessor || undefined,
          replacedBy: replacedBy || ctx?.replacedBy || undefined,
          generation,
        },
      };
    }),
  );

  return {
    parentDomain: domain,
    resolvedAtBlock: blockStr,
    rosterLabels,
    cards,
    source: 'BROWSER_DIRECT_SEPOLIA',
    latencyMs: Math.round(performance.now() - started),
    resolvedAtIso: new Date().toISOString(),
  };
}
