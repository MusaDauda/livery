'use client';

/**
 * Typed REST & Server-Sent Events client for the Livery Guild Engine (:4020).
 */

import type {
  AgentLiveryCard,
  EvolutionPruningReceipt,
  LiveMarketSnapshot,
  RoundAuditBundle,
  SseEvent,
  TestnetManifest,
  VaultGuardrailReceipt,
} from '@livery/shared/browser';

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return 'http://localhost:4020';
}

export interface MarketHistoryPoint {
  tsIso: string;
  hbarUsd: number;
  sauceUsd: number;
  supraPriceUsdt: number | null;
  poolSaucePerWhbar: number;
  estimatedSlippageBps: number;
}

export interface ApiHealthResponse {
  status: string;
  manifestStatus: string;
  ensParentDomain: string | null;
  partnerSlot3: 'BLOXCHAIN' | 'UNISWAP';
  hederaNetwork: string;
  hederaCompliance: string;
  facilitator: { url: string; feePayer: string };
  llmRouter: {
    provider: string;
    baseUrl: string;
    momentumModel: string;
    meanRevAndSkepticModel: string;
  };
  agentKitV4: {
    initialized: boolean;
    hookName?: string;
    policyName?: string;
    maxTinybars?: string;
    hcsTopicId?: string;
  };
  pricing: {
    regime: 'HEALTHY_STANDARD' | 'HIGH_DEMAND_SURGE' | 'LOW_BALANCE_SURVIVAL';
    externalPriceTinybars: string;
    recentCallsIn10Min: number;
  };
  sseClients: number;
  timestampIso: string;
}

export interface HcsLedgerRecordDto {
  topicId: string;
  sequenceNumber: number;
  transactionId?: string;
  consensusTimestamp?: string;
  consensusStatus: 'CONSENSUS_FINALIZED' | 'MIRROR_INDEXED';
  hashScanTopicUrl: string;
  hashScanTxUrl?: string;
  envelope: Record<string, unknown>;
}

export interface LedgerSummaryResponse {
  audited: {
    deskAccountId: string;
    deskBalanceHbar: number;
    hcsLedgerTopicId: string;
    hcsDebateTopicId: string;
    roundCount: number;
    uniqueExternalBuyers: number;
    grossRevenueTinybars: string;
    totalSubcontractCostTinybars: string;
    networkFeeTinybars: string;
    grossProfitTinybars: string;
    netProfitTinybars: string;
    grossMarginPct: number;
    netMarginPct: number;
    hcsMessages: HcsLedgerRecordDto[];
    rounds: RoundAuditBundle[];
  };
  sandbox: {
    sandboxCallerAccountId: string;
    sandboxDeskAccountId: string;
    sandboxDeskBalanceHbar: number;
    hcsTopicId: string;
    roundCount: number;
    grossRevenueTinybars: string;
    totalSubcontractCostTinybars: string;
    networkFeeTinybars: string;
    netProfitTinybars: string;
    netMarginPct: number;
    hcsMessages: HcsLedgerRecordDto[];
    rounds: RoundAuditBundle[];
  };
  pricing: {
    regime: 'HEALTHY_STANDARD' | 'HIGH_DEMAND_SURGE' | 'LOW_BALANCE_SURVIVAL';
    externalPriceHbar: string;
    externalPriceTinybars: string;
    recentCallsIn10Min: number;
  };
  updatedAtIso: string;
}

export interface StrongroomStatusResponse {
  partnerSlot3: 'BLOXCHAIN' | 'UNISWAP';
  chainId: number;
  network: string;
  governedAccountAddress: `0x${string}`;
  governedAccountExplorerUrl: string;
  settlementVaultAddress: `0x${string}`;
  settlementVaultExplorerUrl: string;
  ownerAddress?: `0x${string}`;
  deskBroadcasterAddress?: `0x${string}`;
  governedBalanceEth: string;
  broadcasterBalanceEth: string;
  recordedTradeCount: number;
  maxValueCapWei: string;
  maxValueCapEth: string;
  allowedSelector: `0x${string}`;
  allowedSignature: string;
  whitelistedTargets: `0x${string}`[];
  latestAllowedVaultTx: VaultGuardrailReceipt | null;
  latestBlockedRogueTx: VaultGuardrailReceipt | null;
  fetchedAtIso: string;
}

export interface EvolutionPreviewResponse {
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
  history: EvolutionPruningReceipt[];
}

export interface Raw402ProbeResult {
  status: number;
  endpoint: string;
  latencyMs: number;
  paymentRequiredHeader: string | null;
  body: Record<string, unknown>;
  probedAtIso: string;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? (JSON.parse(text) as unknown) : {};
  } catch {
    parsed = { message: text };
  }
  if (!res.ok) {
    const msg =
      (parsed as { message?: string; error?: string })?.message ??
      (parsed as { error?: string })?.error ??
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return parsed as T;
}

export const apiClient = {
  getHealth: () => fetchJson<ApiHealthResponse>('/api/health'),
  getManifest: () => fetchJson<TestnetManifest>('/api/manifest'),
  getRoster: (refresh = false) =>
    fetchJson<{
      parentDomain: string;
      resolvedAtBlock: string;
      rosterLabels: string[];
      cards: AgentLiveryCard[];
      fetchedAtIso: string;
    }>(`/api/roster${refresh ? '?refresh=1' : ''}`),
  getMarketSnapshot: (refresh = false) =>
    fetchJson<{ snapshot: LiveMarketSnapshot; history: MarketHistoryPoint[] }>(
      `/api/market/snapshot${refresh ? '?refresh=1' : ''}`,
    ),
  getLedger: () => fetchJson<LedgerSummaryResponse>('/api/ledger/audited'),
  getRounds: () => fetchJson<{ rounds: RoundAuditBundle[]; total: number }>('/api/rounds'),
  getVaultStatus: () => fetchJson<StrongroomStatusResponse>('/api/vault/status'),
  getEvolutionPreview: () => fetchJson<EvolutionPreviewResponse>('/api/evolution/preview'),

  runSandboxRound: (simulateSlippageStress = false) =>
    fetchJson<RoundAuditBundle>('/api/sandbox/demo-round', {
      method: 'POST',
      body: JSON.stringify({ simulateSlippageStress }),
    }),

  testAllowedVault: () =>
    fetchJson<VaultGuardrailReceipt>('/api/vault/test-allowed', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  testRogueVault: () =>
    fetchJson<VaultGuardrailReceipt>('/api/vault/test-rogue', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  triggerEvolutionPrune: (forceEvaluate = true) =>
    fetchJson<EvolutionPruningReceipt>('/api/evolution/prune', {
      method: 'POST',
      body: JSON.stringify({ forceEvaluate }),
    }),

  probeLive402Challenge: async (): Promise<Raw402ProbeResult> => {
    const endpoint = `${getApiBaseUrl()}/api/x402/market-call`;
    const t0 = performance.now();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ pair: 'WHBAR/SAUCE', probe: true }),
    });
    const paymentRequiredHeader = res.headers.get('payment-required');
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      status: res.status,
      endpoint,
      latencyMs: Math.round(performance.now() - t0),
      paymentRequiredHeader,
      body,
      probedAtIso: new Date().toISOString(),
    };
  },
};

export function subscribeToGuildEvents(
  onEvent: (event: SseEvent) => void,
  onStatus?: (connected: boolean) => void,
): () => void {
  const es = new EventSource(`${getApiBaseUrl()}/api/events/stream`);
  const eventTypes = [
    'HEARTBEAT',
    'X402_CHALLENGE',
    'X402_SETTLED',
    'ENS_ROSTER_RESOLVED',
    'SCOUT_PROPOSAL',
    'SKEPTIC_VERDICT',
    'SAUCERSWAP_EXECUTED',
    'CIRCUIT_BREAKER_HOLD',
    'HCS_LEDGER_STAMPED',
    'VAULT_GUARDRAIL',
    'ERC8004_CONFIRMED',
    'ROUND_COMPLETED',
    'LIVERY_EVOLUTION',
  ];

  es.onopen = () => onStatus?.(true);
  es.onerror = () => onStatus?.(false);

  const handler = (raw: MessageEvent<string>) => {
    try {
      const parsed = JSON.parse(raw.data) as SseEvent;
      onEvent(parsed);
    } catch {
      // Skip malformed event
    }
  };

  for (const t of eventTypes) {
    es.addEventListener(t, handler as EventListener);
  }

  return () => {
    for (const t of eventTypes) {
      es.removeEventListener(t, handler as EventListener);
    }
    es.close();
  };
}
