'use client';

/**
 * Typed REST & Server-Sent Events client for the Livery Guild Engine (:4020).
 * Preserves legacy exports while exposing all Studio v4 live multi-chain routes.
 */

import type {
  AgentLiveryCard,
  AgentRole,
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

/* ---------- Studio v4 Live Multi-Chain DTOs ---------- */

export interface MarketQuoteResponse {
  amountInHbar: number;
  estimatedOutSauce: number;
  unitSaucePerHbar?: number;
  hbarUsd: number;
  sauceUsd: number;
  hbarSauceRatio: number;
  amountInUsd: number;
  estimatedOutUsd: number;
  routerUsed: 'SAUCERSWAP_V2' | 'SAUCERSWAP_V1' | 'API_FALLBACK' | string;
  estimatedSlippageBps: number;
  maxSlippageBps: number;
  withinSlippageCap: boolean;
  supraPriceUsdt: number | null;
  supraPairLabel: string | null;
  poolAddress: string;
  fetchedAtIso: string;
}

export interface ExecuteSignalRequest {
  scoutLabel?: string;
  amountInHbar?: number;
  maxSlippageBps?: number;
  simulateSlippageStress?: boolean;
  signalOnly?: boolean;
  skipSwap?: boolean;
  externalBuyerAccountId?: string;
  externalBuyerPrivateKey?: string;
}

export interface AgentProfileMetaDto {
  creatorName: string;
  creatorEns: string;
  creatorHandle?: string;
  avatarUrl: string;
  bannerUrl?: string;
  category: string;
  pair: string;
  return30dPct: number;
  winRatePct: number;
  feeHbar: number;
  creatorSharePct: number;
  protocolSharePct?: number;
  accentColor: string;
  pitch: string;
  callsCount?: number;
  approvedCallsCount?: number;
  royaltiesHbar?: number;
  royaltyEarnedHbar?: number;
  protocolFeeEarnedHbar?: number;
  sparkline?: number[];
  sparkline30d?: number[];
  isUserCreated?: boolean;
}

export interface AgentProfileCardDto extends AgentLiveryCard {
  profile?: AgentProfileMetaDto;
  creatorName?: string;
  creatorEns?: string;
  creatorHandle?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  category?: string;
  pair?: string;
  return30dPct?: number;
  winRatePct?: number;
  feeHbar?: number;
  creatorSharePct?: number;
  protocolSharePct?: number;
  accentColor?: string;
  pitch?: string;
  callsCount?: number;
  approvedCallsCount?: number;
  royaltiesHbar?: number;
  royaltyEarnedHbar?: number;
  protocolFeeEarnedHbar?: number;
  sparkline?: number[];
  sparkline30d?: number[];
  isUserCreated?: boolean;
  explorerUrls?: Record<string, string | undefined>;
}

export interface AgentProfilesResponse {
  parentDomain: string;
  resolvedAtBlock: string;
  universalResolver: string;
  cards: AgentProfileCardDto[];
  fetchedAtIso: string;
}

export interface EnsHandleCheckResponse {
  available: boolean;
  label: string;
  ensName: string;
  parentDomain: string;
  resolvedAddress: string | null;
  resolvedAtBlock: string;
  reason?: string;
}

export interface CreateLiveAgentInput {
  label: string;
  creatorName: string;
  creatorEns: string;
  pitch: string;
  category: string;
  pair: string;
  role?: AgentRole;
  maxSlippageBps: number;
  zScoreThreshold?: number;
  callFeeHbar?: number;
  accentColor?: string;
}

export interface CreateLiveAgentResponse {
  agent: AgentProfileCardDto;
  txHashes: {
    hederaCreateTxId: string;
    erc8004MintTxHash: `0x${string}`;
    subnameTxHash: `0x${string}`;
    recordsTxHash: `0x${string}`;
  };
  explorerUrls: {
    hederaAccount?: string;
    hederaCreateTx?: string;
    erc8004Mint?: string;
    subname?: string;
    records?: string;
    [key: string]: string | undefined;
  };
}

export interface AgentDetailResponse {
  agent: AgentProfileCardDto;
  rounds: RoundAuditBundle[];
  hederaBalanceHbar: number | null;
  explorerUrls: Record<string, string | undefined>;
}

export interface VaultItemDto {
  id: string;
  slug?: string;
  name: string;
  symbol?: string;
  asset: string;
  network: string;
  chainId: number;
  apyPct: number;
  tvlUsd: number;
  tvlNative?: number;
  maxSlippageBps: number;
  maxValueCapEth?: string;
  contractAddress?: `0x${string}`;
  explorerUrl?: string;
  status: string;
  managerLabel?: string;
  managerEns?: string;
  managerName?: string;
  managerAvatar?: string;
  summary?: string;
  sparkline?: number[];
  navHistory30d?: number[];
  userPosition?: VaultPositionDto | null;
}

export interface VaultPositionDto {
  vaultId: string;
  asset: string;
  depositedAmount: number;
  shares?: number;
  currentValueUsd?: number;
  pnlPct?: number;
  updatedAtIso: string;
}

export interface VaultOperationRecord {
  id: string;
  type: 'DEPOSIT' | 'WITHDRAW';
  vaultId: string;
  amount: number;
  asset: string;
  txHash?: string;
  blockNumber?: string;
  explorerUrl?: string;
  userAddress?: string;
  status: string;
  timestampIso: string;
}

export interface VaultCatalogResponse {
  vaults: VaultItemDto[];
  positions?: VaultPositionDto[];
  operations?: VaultOperationRecord[];
  strongroom?: StrongroomStatusResponse;
  fetchedAtIso: string;
}

export interface VaultOperationInput {
  vaultId: string;
  amount: number;
  asset: string;
  userAddress?: string;
  walletTxHash?: `0x${string}`;
}

export interface VaultOperationResponse {
  ok: boolean;
  operation: VaultOperationRecord;
  position: VaultPositionDto;
  receipt?: VaultGuardrailReceipt | null;
  explorerUrl?: string;
}

export interface CreatorRoyaltyRowDto {
  label: string;
  ensName: string;
  creatorName: string;
  avatarUrl?: string;
  callsCount: number;
  grossHbar: number;
  creatorEarnedHbar: number;
  protocolFeeHbar: number;
  sharePct: number;
}

export interface PortfolioCreatorAgentDto {
  label: string;
  ensName: string;
  creatorName: string;
  creatorHandle?: string;
  avatarUrl?: string;
  status?: string;
  erc8004AgentId?: string;
  callFeeHbar?: number;
  callsSold: number;
  approvedCalls?: number;
  grossHbar: number;
  creatorRoyaltyHbar: number;
  protocolFeeHbar: number;
  creatorSharePct: number;
  protocolSharePct?: number;
}

export interface PortfolioCreatorSummaryDto {
  payoutAccountId?: string | null;
  lifetimeRoyaltiesHbar: number;
  protocolFeesHbar: number;
  totalGrossHbar: number;
  totalCallsSold: number;
  standardCallFeeHbar?: number;
  payoutPerCallHbar?: number;
  creatorSharePct: number;
  protocolSharePct: number;
  agents: PortfolioCreatorAgentDto[];
  recentPayouts: Array<Record<string, unknown>>;
  royaltyCurve: Array<{
    label: string;
    timestampIso: string;
    cumulativeHbar: number;
  }>;
}

export interface PortfolioResponse {
  parentDomain?: string;
  accounts?: {
    hederaAccountId?: string | null;
    hederaExplorerUrl?: string | null;
    evmAddress?: string | null;
    evmExplorerUrl?: string | null;
  };
  balances: {
    hederaAccountId?: string | null;
    evmAddress?: string | null;
    hbar: number;
    whbar?: number;
    sauce: number;
    eth?: number;
    baseEth?: number;
    hbarUsd?: number;
    sauceUsd?: number;
    ethUsdRef?: number;
    liquidUsd?: number;
    vaultsUsd?: number;
    netYieldUsd?: number;
    totalEquityUsd?: number;
    totalUsd?: number;
  };
  vaultPositions: VaultPositionDto[];
  vaultOperations: VaultOperationRecord[];
  rounds?: RoundAuditBundle[];
  signalHistory?: Array<Record<string, unknown>>;
  roundsCount?: number;
  protectedVetoesCount?: number;
  creator?: PortfolioCreatorSummaryDto;
  creatorRoyalties?: {
    totalEarnedHbar: number;
    totalProtocolFeeHbar: number;
    totalCalls: number;
    byAgent: CreatorRoyaltyRowDto[];
  };
  fetchedAtIso: string;
}

export interface SpreadAlertRecord {
  id: string;
  pair: string;
  thresholdBps: number;
  direction?: 'ABOVE' | 'BELOW';
  webhookOrHandle?: string;
  active: boolean;
  createdAtIso: string;
}

export interface CreateSpreadAlertInput {
  pair: string;
  thresholdBps: number;
  direction?: 'ABOVE' | 'BELOW';
  webhookOrHandle?: string;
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

  /* ---------- Studio v4 Live Endpoints ---------- */

  getMarketQuote: (amountHbar = 25, maxSlippageBps = 100) => {
    const qs = new URLSearchParams({
      amountHbar: String(amountHbar),
      maxSlippageBps: String(maxSlippageBps),
    });
    return fetchJson<MarketQuoteResponse>(`/api/market/quote?${qs.toString()}`);
  },

  executeLiveSignal: (params: ExecuteSignalRequest = {}) =>
    fetchJson<RoundAuditBundle>('/api/market/execute-signal', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getAgentProfiles: (refresh = false) =>
    fetchJson<AgentProfilesResponse>(`/api/agents/profiles${refresh ? '?refresh=1' : ''}`),

  checkAgentHandle: (label: string) =>
    fetchJson<EnsHandleCheckResponse>(
      `/api/agents/check-handle?label=${encodeURIComponent(label.trim().toLowerCase())}`,
    ),

  createLiveAgent: (input: CreateLiveAgentInput) =>
    fetchJson<CreateLiveAgentResponse>('/api/agents/create', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  getAgentDetail: (ensOrLabel: string) =>
    fetchJson<AgentDetailResponse>(`/api/agents/${encodeURIComponent(ensOrLabel)}`),

  getVaults: () => fetchJson<VaultCatalogResponse>('/api/vaults'),

  depositVault: (input: VaultOperationInput) =>
    fetchJson<VaultOperationResponse>('/api/vaults/deposit', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  withdrawVault: (input: VaultOperationInput) =>
    fetchJson<VaultOperationResponse>('/api/vaults/withdraw', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  getPortfolio: (params?: { evmAddress?: string | null; hederaAccountId?: string | null }) => {
    const qs = new URLSearchParams();
    if (params?.evmAddress) qs.set('evmAddress', params.evmAddress);
    if (params?.hederaAccountId) qs.set('hederaAccountId', params.hederaAccountId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<PortfolioResponse>(`/api/portfolio${suffix}`);
  },

  createSpreadAlert: (input: CreateSpreadAlertInput) =>
    fetchJson<{ ok?: boolean; alert: SpreadAlertRecord }>('/api/alerts/spread', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  getSpreadAlerts: () =>
    fetchJson<{ alerts: SpreadAlertRecord[] }>('/api/alerts/spread'),

  verifyAllowedVault: () =>
    fetchJson<VaultGuardrailReceipt>('/api/safety/verify-allowed', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  verifyRogueVault: () =>
    fetchJson<VaultGuardrailReceipt>('/api/safety/verify-rogue', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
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

  let closed = false;
  const closeStream = () => {
    if (closed) return;
    closed = true;
    for (const t of eventTypes) {
      es.removeEventListener(t, handler as EventListener);
    }
    es.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', closeStream);
      window.removeEventListener('pagehide', closeStream);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', closeStream);
    window.addEventListener('pagehide', closeStream);
  }

  return closeStream;
}
