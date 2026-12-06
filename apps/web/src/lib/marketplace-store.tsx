'use client';

/**
 * Unified Studio v4 live marketplace state provider.
 * Hydrates from Fastify engine (:4020), direct browser Ethereum Sepolia ENSv2
 * resolution, live Hedera Mirror Node balances, and real-time SSE events.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  shortenHex,
  type AgentLiveryCard,
  type AgentRole,
  type LiveMarketSnapshot,
  type LiveryStatus,
  type RoundAuditBundle,
  type SseEvent,
  type TestnetManifest,
} from '@livery/shared/browser';
import {
  apiClient,
  subscribeToGuildEvents,
  type AgentProfileCardDto,
  type EvolutionPreviewResponse,
  type ExecuteSignalRequest,
  type MarketHistoryPoint,
  type PortfolioResponse,
  type StrongroomStatusResponse,
  type VaultItemDto,
  type VaultOperationRecord,
  type VaultPositionDto,
} from './api-client';
import { resolveGuildDirectlyFromSepolia, type BrowserEnsResolution } from './ens-live';
import {
  addBrowserChain,
  clearActiveWalletProvider,
  connectBrowserWallet,
  fetchLiveAccountBalances,
  getChainLabel,
  getPreferredDetectedBrand,
  getWalletDisplayLabel,
  hasInjectedEvmProvider,
  isUserRejectedError,
  signBrowserSignalMandate,
  subscribeWalletProviderEvents,
  switchBrowserChain,
  type InjectedWalletBrand,
  type SupportedChainId,
} from './wallet-live';

export type ThemeMode = 'light' | 'dark';

export interface MarketplaceAgent {
  label: string;
  ensName: string;
  role: AgentRole;
  status: LiveryStatus;
  isRevoked: boolean;
  erc8004AgentId: string;
  reputationScore: number;
  hederaAccountId: string;
  evmAddress: `0x${string}`;
  maxSlippageBps: number;
  generation: number;
  predecessor?: string;
  replacedBy?: string;
  resolvedAtBlock?: string;
  ensip26Context: string;
  ensip26Endpoint: string;
  ensip26McpEndpoint?: string;
  ensip26A2aEndpoint?: string;
  ensip28ConsentSignature?: string;
  ensip31PaymentPref: string;
  creatorName: string;
  creatorEns: string;
  avatarUrl: string;
  bannerUrl?: string;
  category: string;
  pair: string;
  return30dPct: number;
  winRatePct: number;
  feeHbar: number;
  creatorSharePct: number;
  accentColor: string;
  pitch: string;
  callsCount: number;
  royaltiesHbar: number;
  earnedHbar: number;
  spentHbar: number;
  netPnlHbar: number;
  skepticApprovalPct: number;
  sparkline: number[];
}

export interface WalletState {
  connected: boolean;
  displayName: string;
  avatarUrl: string;
  brand: InjectedWalletBrand | 'HederaID';
  evmAddress: `0x${string}` | null;
  hederaAccountId: string | undefined;
  chainId: number;
  hbarBalance: number;
  sauceBalance: number;
  baseEthBalance: number;
  balanceLive: boolean;
  connecting: boolean;
  switchingChain: SupportedChainId | null;
  error: string | null;
  connectInjected: (brand?: InjectedWalletBrand) => Promise<void>;
  connectHederaId: (accountId: string) => Promise<void>;
  switchChain: (chainId: SupportedChainId) => Promise<void>;
  addChainToWallet: (chainId: SupportedChainId) => Promise<void>;
  refreshBalances: () => Promise<void>;
  disconnect: () => void;
}

export interface UnlockModalOptions {
  amountInHbar?: number;
  maxSlippageBps?: number;
  simulateSlippageStress?: boolean;
  signalOnly?: boolean;
  onSettled?: (bundle: RoundAuditBundle) => void;
}

export interface ToastInput {
  kind: 'success' | 'info' | 'error';
  title: string;
  detail?: string;
  linkUrl?: string;
  linkLabel?: string;
  avatarUrl?: string;
  durationMs?: number;
}

export interface ToastItem extends ToastInput {
  id: string;
}

export interface LiveryMarketplaceContextValue {
  parentDomain: string;
  universalResolver: string;
  resolvedAtBlock: string;
  browserEns: BrowserEnsResolution | null;
  agents: MarketplaceAgent[];
  getAgentBySlug: (slug: string) => MarketplaceAgent | undefined;
  snapshot: LiveMarketSnapshot | null;
  marketHistory: MarketHistoryPoint[];
  vaults: VaultItemDto[];
  vaultPositions: VaultPositionDto[];
  vaultOperations: VaultOperationRecord[];
  strongroom: StrongroomStatusResponse | null;
  portfolio: PortfolioResponse | null;
  rounds: RoundAuditBundle[];
  evolution: EvolutionPreviewResponse | null;
  manifest: TestnetManifest | null;
  loading: boolean;
  apiOnline: boolean;
  sseConnected: boolean;
  activeStage: number;
  liveStageMessage: string;
  executingSignal: boolean;
  recentEvents: SseEvent[];
  lastBundle: RoundAuditBundle | null;
  refreshAll: (forceEnsRefresh?: boolean) => Promise<void>;
  executeSignalWithProgress: (params?: ExecuteSignalRequest) => Promise<RoundAuditBundle>;
  wallet: WalletState;
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  walletDrawerOpen: boolean;
  connectModalOpen: boolean;
  searchModalOpen: boolean;
  unlockTarget: { agent: MarketplaceAgent; options?: UnlockModalOptions } | null;
  openWalletDrawer: () => void;
  closeWalletDrawer: () => void;
  openConnectModal: () => void;
  closeConnectModal: () => void;
  openUnlockModal: (agent: MarketplaceAgent, options?: UnlockModalOptions) => void;
  closeUnlockModal: () => void;
  openSearchModal: () => void;
  closeSearchModal: () => void;
  toasts: ToastItem[];
  showToast: (toast: ToastInput) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_HEDERA_ACCOUNT_ID = '0.0.11756362';
const DEFAULT_PARENT_DOMAIN = 'livery.eth';
const DEFAULT_UNIVERSAL_RESOLVER = '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe';
const THEME_STORAGE_KEY = 'livery.studio.theme';
const WALLET_STORAGE_KEY = 'livery.studio.wallet';

const SEED_SPARKLINES = {
  alpha: [100, 102.4, 101.8, 105.2, 108.1, 107.6, 111.4, 114.8, 117.2, 121.4],
  'scout-3': [100, 101.2, 103.5, 104.1, 106.8, 109.4, 112.0, 113.8, 116.1, 118.4],
  desk: [100, 103.1, 105.4, 106.9, 110.2, 113.6, 116.8, 119.5, 121.9, 124.1],
  atlas: [100, 101.6, 102.9, 104.8, 106.2, 108.5, 110.9, 113.2, 115.0, 116.9],
  beta: [100, 102.1, 103.2, 101.4, 99.6, 97.8, 96.1, 94.9, 94.2, 93.8],
  skeptic: [100, 100, 100.1, 100, 100.2, 100.1, 100, 100.1, 100, 100],
};

const SEED_AGENTS: MarketplaceAgent[] = [
  {
    label: 'alpha',
    ensName: 'alpha.livery.eth',
    role: 'SCOUT_MOMENTUM',
    status: 'ACTIVE_LIVERY',
    isRevoked: false,
    erc8004AgentId: '11968',
    reputationScore: 94,
    hederaAccountId: '0.0.11758394',
    evmAddress: '0xe8a1C77BAE15a79D7DeC1434D32099FD31cFdBE9',
    maxSlippageBps: 100,
    generation: 1,
    ensip26Context: '',
    ensip26Endpoint: 'http://localhost:4020/api/x402/scout/alpha',
    ensip31PaymentPref: 'hedera:testnet/native:0.0.0',
    creatorName: 'Elena Vance',
    creatorEns: '@elena.eth',
    avatarUrl: '/avatars/elena.jpg',
    bannerUrl: '/photos/storefront-banner-alpha.jpg',
    category: 'Momentum',
    pair: 'HBAR / SAUCE',
    return30dPct: 21.4,
    winRatePct: 74.2,
    feeHbar: 0.05,
    creatorSharePct: 85,
    accentColor: '#0052FF',
    pitch: 'Momentum signals for HBAR / SAUCE pools on Hedera Hashgraph.',
    callsCount: 1420,
    royaltiesHbar: 60.35,
    earnedHbar: 60.35,
    spentHbar: 1.42,
    netPnlHbar: 58.93,
    skepticApprovalPct: 96,
    sparkline: SEED_SPARKLINES.alpha,
  },
  {
    label: 'scout-3',
    ensName: 'scout-3.livery.eth',
    role: 'SCOUT_MEAN_REV',
    status: 'ACTIVE_LIVERY',
    isRevoked: false,
    erc8004AgentId: '11988',
    reputationScore: 91,
    hederaAccountId: '0.0.11759065',
    evmAddress: '0x2807d7989dAf225C0C3E82EB46BCd55E2E20a958',
    maxSlippageBps: 100,
    generation: 2,
    predecessor: 'beta.livery.eth',
    ensip26Context: '',
    ensip26Endpoint: 'http://localhost:4020/api/x402/scout/scout-3',
    ensip31PaymentPref: 'hedera:testnet/native:0.0.0',
    creatorName: 'Marcus Chen',
    creatorEns: '@mchen.eth',
    avatarUrl: '/avatars/marcus.jpg',
    category: 'Mean Reversion',
    pair: 'HBAR / SAUCE',
    return30dPct: 18.4,
    winRatePct: 84.0,
    feeHbar: 0.05,
    creatorSharePct: 85,
    accentColor: '#16A34A',
    pitch: 'Upgraded successor to beta with 100 bps cap.',
    callsCount: 980,
    royaltiesHbar: 41.65,
    earnedHbar: 41.65,
    spentHbar: 0.98,
    netPnlHbar: 40.67,
    skepticApprovalPct: 98,
    sparkline: SEED_SPARKLINES['scout-3'],
  },
  {
    label: 'desk',
    ensName: 'desk.livery.eth',
    role: 'DESK_MASTER',
    status: 'ACTIVE_LIVERY',
    isRevoked: false,
    erc8004AgentId: '11967',
    reputationScore: 97,
    hederaAccountId: '0.0.11758393',
    evmAddress: '0x139e5e379A2bb33faf89CAa89a2B16357194B07C',
    maxSlippageBps: 100,
    generation: 1,
    ensip26Context: '',
    ensip26Endpoint: 'http://localhost:4020/api/x402/market-call',
    ensip31PaymentPref: 'hedera:testnet/native:0.0.0',
    creatorName: 'Lukas Meyer',
    creatorEns: '@lukas.eth',
    avatarUrl: '/avatars/lukas.jpg',
    category: 'Multi-Pair Desk',
    pair: 'HBAR / SAUCE',
    return30dPct: 24.1,
    winRatePct: 91.0,
    feeHbar: 0.05,
    creatorSharePct: 85,
    accentColor: '#0052FF',
    pitch: 'Autonomous multi-scout router and consensus desk.',
    callsCount: 2110,
    royaltiesHbar: 89.68,
    earnedHbar: 89.68,
    spentHbar: 12.1,
    netPnlHbar: 77.58,
    skepticApprovalPct: 99,
    sparkline: SEED_SPARKLINES.desk,
  },
  {
    label: 'atlas',
    ensName: 'atlas.livery.eth',
    role: 'SCOUT_MOMENTUM',
    status: 'ACTIVE_LIVERY',
    isRevoked: false,
    erc8004AgentId: '12076',
    reputationScore: 89,
    hederaAccountId: '0.0.11763341',
    evmAddress: '0x735d545c7b7f7e27Aa28b1e2175618782F0C234e',
    maxSlippageBps: 100,
    generation: 1,
    ensip26Context: '',
    ensip26Endpoint: 'http://localhost:4020/api/x402/scout/atlas',
    ensip31PaymentPref: 'hedera:testnet/native:0.0.0',
    creatorName: 'Amara Okafor',
    creatorEns: '@amara.eth',
    avatarUrl: '/avatars/amara.jpg',
    bannerUrl: '/photos/creator-studio-banner.jpg',
    category: 'Liquidity Router',
    pair: 'HBAR / SAUCE',
    return30dPct: 16.9,
    winRatePct: 79.5,
    feeHbar: 0.05,
    creatorSharePct: 85,
    accentColor: '#0052FF',
    pitch: 'Cross-pool liquidity routing for Hedera pairs.',
    callsCount: 0,
    royaltiesHbar: 0,
    earnedHbar: 0,
    spentHbar: 0,
    netPnlHbar: 0,
    skepticApprovalPct: 100,
    sparkline: SEED_SPARKLINES.atlas,
  },
  {
    label: 'beta',
    ensName: 'beta.livery.eth',
    role: 'SCOUT_MEAN_REV',
    status: 'STRIPPED_INSOLVENT',
    isRevoked: true,
    erc8004AgentId: '11969',
    reputationScore: 28,
    hederaAccountId: '0.0.11758395',
    evmAddress: '0xF58998253dB305d788336d7C028ae31A4682225C',
    maxSlippageBps: 150,
    generation: 1,
    replacedBy: 'scout-3.livery.eth',
    ensip26Context: '',
    ensip26Endpoint: 'http://localhost:4020/api/x402/scout/beta',
    ensip31PaymentPref: 'hedera:testnet/native:0.0.0',
    creatorName: 'Marcus Chen',
    creatorEns: '@mchen.eth',
    avatarUrl: '/avatars/marcus.jpg',
    category: 'Mean Reversion',
    pair: 'HBAR / SAUCE',
    return30dPct: -6.2,
    winRatePct: 41.0,
    feeHbar: 0,
    creatorSharePct: 85,
    accentColor: '#DC2626',
    pitch: 'Revoked automatically after breaching the 1.5% drawdown cap.',
    callsCount: 412,
    royaltiesHbar: 17.51,
    earnedHbar: 17.51,
    spentHbar: 22.9,
    netPnlHbar: -5.39,
    skepticApprovalPct: 38,
    sparkline: SEED_SPARKLINES.beta,
  },
  {
    label: 'skeptic',
    ensName: 'skeptic.livery.eth',
    role: 'SKEPTIC_AUDITOR',
    status: 'ACTIVE_LIVERY',
    isRevoked: false,
    erc8004AgentId: '11970',
    reputationScore: 99,
    hederaAccountId: '0.0.11758396',
    evmAddress: '0xd0529129AcbA3BCA049b319f40D96d236307ffd5',
    maxSlippageBps: 100,
    generation: 1,
    ensip26Context: '',
    ensip26Endpoint: 'http://localhost:4020/api/x402/skeptic',
    ensip31PaymentPref: 'hedera:testnet/native:0.0.0',
    creatorName: 'Skeptic Auditor',
    creatorEns: '@skeptic.eth',
    avatarUrl: '/avatars/lukas.jpg',
    category: 'Pre-Trade Guard',
    pair: 'HBAR / SAUCE',
    return30dPct: 0,
    winRatePct: 100,
    feeHbar: 0.005,
    creatorSharePct: 0,
    accentColor: '#0052FF',
    pitch: 'Independent pre-trade slippage and oracle auditor.',
    callsCount: 4920,
    royaltiesHbar: 24.6,
    earnedHbar: 24.6,
    spentHbar: 0,
    netPnlHbar: 24.6,
    skepticApprovalPct: 100,
    sparkline: SEED_SPARKLINES.skeptic,
  },
];

const SEED_BY_LABEL = new Map<string, MarketplaceAgent>(SEED_AGENTS.map((a) => [a.label, a]));

function buildAccountIdenticonDataUri(seedKey: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const palette = ['#0052FF', '#1D4ED8', '#0F766E', '#4338CA', '#0369A1', '#15803D'];
  const bg = palette[Math.abs(hash) % palette.length] ?? '#0052FF';
  const label = seedKey.startsWith('0x')
    ? seedKey.slice(2, 4).toUpperCase()
    : seedKey.split('.').pop()?.slice(-2) ?? 'ID';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="32" fill="${bg}"/>` +
    `<circle cx="48" cy="16" r="10" fill="#FFFFFF" fill-opacity="0.22"/>` +
    `<text x="32" y="38" text-anchor="middle" font-family="ui-monospace,monospace" font-weight="700" font-size="18" fill="#FFFFFF">${label}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
function normalizeAvatarUrl(raw: string | undefined, label: string): string {
  if (raw && (raw.startsWith('/') || raw.startsWith('https://'))) return raw;
  return SEED_BY_LABEL.get(label)?.avatarUrl ?? '/avatars/musa.jpg';
}

function mergeProfileCard(raw: AgentProfileCardDto, prev?: MarketplaceAgent): MarketplaceAgent {
  const label = raw.label.trim().toLowerCase();
  const seed = SEED_BY_LABEL.get(label);
  const p = raw.profile;
  const status: LiveryStatus = raw.status ?? prev?.status ?? seed?.status ?? 'ACTIVE_LIVERY';
  const isRevoked = status !== 'ACTIVE_LIVERY';

  return {
    label,
    ensName: raw.ensName || prev?.ensName || seed?.ensName || `${label}.${DEFAULT_PARENT_DOMAIN}`,
    role: raw.role ?? prev?.role ?? seed?.role ?? 'SCOUT_MOMENTUM',
    status,
    isRevoked,
    erc8004AgentId: raw.erc8004AgentId && raw.erc8004AgentId !== '0'
      ? raw.erc8004AgentId
      : (prev?.erc8004AgentId ?? seed?.erc8004AgentId ?? '0'),
    reputationScore: typeof raw.reputationScore === 'number'
      ? raw.reputationScore
      : (prev?.reputationScore ?? seed?.reputationScore ?? 85),
    hederaAccountId: raw.hederaAccountId && raw.hederaAccountId !== '0.0.0'
      ? raw.hederaAccountId
      : (prev?.hederaAccountId ?? seed?.hederaAccountId ?? '0.0.0'),
    evmAddress: raw.evmAddress && raw.evmAddress !== '0x0000000000000000000000000000000000000000'
      ? raw.evmAddress
      : (prev?.evmAddress ?? seed?.evmAddress ?? '0x0000000000000000000000000000000000000000'),
    maxSlippageBps: raw.maxSlippageBps ?? prev?.maxSlippageBps ?? seed?.maxSlippageBps ?? 100,
    generation: raw.lineage?.generation ?? prev?.generation ?? seed?.generation ?? 1,
    predecessor: raw.lineage?.predecessor ?? prev?.predecessor ?? seed?.predecessor,
    replacedBy: raw.lineage?.replacedBy ?? prev?.replacedBy ?? seed?.replacedBy,
    resolvedAtBlock: raw.resolvedAtBlock ?? prev?.resolvedAtBlock,
    ensip26Context: raw.ensip26Context || prev?.ensip26Context || '',
    ensip26Endpoint: raw.ensip26Endpoint || prev?.ensip26Endpoint || seed?.ensip26Endpoint || '',
    ensip26McpEndpoint: raw.ensip26McpEndpoint ?? prev?.ensip26McpEndpoint,
    ensip26A2aEndpoint: raw.ensip26A2aEndpoint ?? prev?.ensip26A2aEndpoint,
    ensip28ConsentSignature: raw.ensip28ConsentSignature ?? prev?.ensip28ConsentSignature,
    ensip31PaymentPref: raw.ensip31PaymentPref || prev?.ensip31PaymentPref || seed?.ensip31PaymentPref || '',
    creatorName: p?.creatorName ?? raw.creatorName ?? prev?.creatorName ?? seed?.creatorName ?? 'Livery Creator',
    creatorEns:
      p?.creatorHandle ??
      raw.creatorHandle ??
      p?.creatorEns ??
      raw.creatorEns ??
      prev?.creatorEns ??
      seed?.creatorEns ??
      `@${label}.eth`,
    avatarUrl: normalizeAvatarUrl(p?.avatarUrl ?? raw.avatarUrl ?? prev?.avatarUrl, label),
    bannerUrl: p?.bannerUrl ?? raw.bannerUrl ?? prev?.bannerUrl ?? seed?.bannerUrl,
    category: p?.category ?? raw.category ?? prev?.category ?? seed?.category ?? 'Momentum',
    pair: p?.pair ?? raw.pair ?? prev?.pair ?? seed?.pair ?? 'HBAR / SAUCE',
    return30dPct: p?.return30dPct ?? raw.return30dPct ?? prev?.return30dPct ?? seed?.return30dPct ?? 0,
    winRatePct: p?.winRatePct ?? raw.winRatePct ?? prev?.winRatePct ?? seed?.winRatePct ?? 75,
    feeHbar: p?.feeHbar ?? raw.feeHbar ?? prev?.feeHbar ?? seed?.feeHbar ?? (isRevoked ? 0 : 0.05),
    creatorSharePct: p?.creatorSharePct ?? raw.creatorSharePct ?? prev?.creatorSharePct ?? seed?.creatorSharePct ?? 85,
    accentColor: p?.accentColor ?? raw.accentColor ?? prev?.accentColor ?? seed?.accentColor ?? '#0052FF',
    pitch: p?.pitch ?? raw.pitch ?? prev?.pitch ?? seed?.pitch ?? 'Licensed trading agent on Hedera Hashgraph.',
    callsCount: p?.callsCount ?? raw.callsCount ?? prev?.callsCount ?? seed?.callsCount ?? 0,
    royaltiesHbar:
      p?.royaltiesHbar ??
      p?.royaltyEarnedHbar ??
      raw.royaltiesHbar ??
      raw.royaltyEarnedHbar ??
      prev?.royaltiesHbar ??
      raw.earnedHbar ??
      seed?.royaltiesHbar ??
      0,
    earnedHbar: raw.earnedHbar ?? prev?.earnedHbar ?? seed?.earnedHbar ?? 0,
    spentHbar: raw.spentHbar ?? prev?.spentHbar ?? seed?.spentHbar ?? 0,
    netPnlHbar: raw.netPnlHbar ?? prev?.netPnlHbar ?? seed?.netPnlHbar ?? 0,
    skepticApprovalPct: raw.skepticApprovalPct ?? prev?.skepticApprovalPct ?? seed?.skepticApprovalPct ?? 100,
    sparkline:
      (p?.sparkline && p.sparkline.length >= 2 ? p.sparkline : null) ??
      (p?.sparkline30d && p.sparkline30d.length >= 2 ? p.sparkline30d : null) ??
      (raw.sparkline && raw.sparkline.length >= 2 ? raw.sparkline : null) ??
      (raw.sparkline30d && raw.sparkline30d.length >= 2 ? raw.sparkline30d : null) ??
      prev?.sparkline ??
      seed?.sparkline ?? [100, 101.5, 102.8, 104.2, 105.9, 107.4],
  };
}

function mergeBrowserEnsCard(card: AgentLiveryCard, prev?: MarketplaceAgent): MarketplaceAgent {
  const label = card.label.trim().toLowerCase();
  const seed = SEED_BY_LABEL.get(label);
  return mergeProfileCard(
    {
      ...card,
      earnedHbar: prev?.earnedHbar ?? seed?.earnedHbar ?? 0,
      spentHbar: prev?.spentHbar ?? seed?.spentHbar ?? 0,
      netPnlHbar: prev?.netPnlHbar ?? seed?.netPnlHbar ?? 0,
      callsCount: prev?.callsCount ?? seed?.callsCount ?? 0,
      royaltiesHbar: prev?.royaltiesHbar ?? seed?.royaltiesHbar ?? 0,
    },
    prev,
  );
}

function stageFromSseEvent(event: SseEvent): { stage: number; message: string } | null {
  switch (event.type) {
    case 'X402_CHALLENGE':
      return { stage: 1, message: 'HTTP 402 payment challenge issued on Hedera Hashgraph' };
    case 'X402_SETTLED':
      return { stage: 2, message: 'x402 HBAR micropayment settled via facilitator' };
    case 'ENS_ROSTER_RESOLVED':
      return { stage: 3, message: 'ENSv2 subname license resolved on Ethereum Sepolia' };
    case 'SCOUT_PROPOSAL':
      return { stage: 4, message: 'Dual-AI strategist thesis generated' };
    case 'SKEPTIC_VERDICT':
      return { stage: 5, message: 'Skeptic slippage check stamped to Hedera HCS' };
    case 'SAUCERSWAP_EXECUTED':
      return { stage: 6, message: 'Swap executed on SaucerSwap within slippage cap' };
    case 'CIRCUIT_BREAKER_HOLD':
      return { stage: 6, message: 'Trade held by slippage guard · 0 HBAR lost' };
    case 'HCS_LEDGER_STAMPED':
      return { stage: 6, message: 'Immutable audit receipt logged on HCS' };
    case 'VAULT_GUARDRAIL':
      return { stage: 6, message: 'Bloxchain Vault guardrail verified on Base Sepolia' };
    case 'ERC8004_CONFIRMED':
      return { stage: 6, message: 'ERC-8004 reputation feedback recorded on Sepolia' };
    case 'ROUND_COMPLETED':
      return { stage: 6, message: 'Signal settled and creator royalty streamed' };
    default:
      return null;
  }
}

const MarketplaceContext = createContext<LiveryMarketplaceContextValue | null>(null);

export function LiveryMarketplaceProvider({ children }: { children: React.ReactNode }) {
  const [parentDomain, setParentDomain] = useState<string>(DEFAULT_PARENT_DOMAIN);
  const [universalResolver, setUniversalResolver] = useState<string>(DEFAULT_UNIVERSAL_RESOLVER);
  const [resolvedAtBlock, setResolvedAtBlock] = useState<string>('live');
  const [browserEns, setBrowserEns] = useState<BrowserEnsResolution | null>(null);

  const [agents, setAgents] = useState<MarketplaceAgent[]>(SEED_AGENTS);
  const [snapshot, setSnapshot] = useState<LiveMarketSnapshot | null>(null);
  const [marketHistory, setMarketHistory] = useState<MarketHistoryPoint[]>([]);
  const [vaults, setVaults] = useState<VaultItemDto[]>([]);
  const [vaultPositions, setVaultPositions] = useState<VaultPositionDto[]>([]);
  const [vaultOperations, setVaultOperations] = useState<VaultOperationRecord[]>([]);
  const [strongroom, setStrongroom] = useState<StrongroomStatusResponse | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);
  const [rounds, setRounds] = useState<RoundAuditBundle[]>([]);
  const [evolution, setEvolution] = useState<EvolutionPreviewResponse | null>(null);
  const [manifest, setManifest] = useState<TestnetManifest | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [apiOnline, setApiOnline] = useState<boolean>(true);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [activeStage, setActiveStage] = useState<number>(0);
  const [liveStageMessage, setLiveStageMessage] = useState<string>('');
  const [executingSignal, setExecutingSignal] = useState<boolean>(false);
  const [recentEvents, setRecentEvents] = useState<SseEvent[]>([]);
  const [lastBundle, setLastBundle] = useState<RoundAuditBundle | null>(null);

  // Studio v4 defaults to crisp light theme (#FFFFFF)
  const [theme, setThemeState] = useState<ThemeMode>('light');

  // Connected wallet state (defaults to musa.eth + official /avatars/musa.jpg + live Mirror Node balance)
  const [walletConnected, setWalletConnected] = useState<boolean>(true);
  const [walletBrand, setWalletBrand] = useState<InjectedWalletBrand | 'HederaID'>('HederaID');
  const [walletEvm, setWalletEvm] = useState<`0x${string}` | null>(null);
  const [walletHederaId, setWalletHederaId] = useState<string | null>(DEFAULT_HEDERA_ACCOUNT_ID);
  const [walletChainId, setWalletChainId] = useState<number>(296);
  const [walletHbar, setWalletHbar] = useState<number>(482.5);
  const [walletSauce, setWalletSauce] = useState<number>(1375.46);
  const [walletBaseEth, setWalletBaseEth] = useState<number>(0.12);
  const [balanceLive, setBalanceLive] = useState<boolean>(false);
  const [walletConnecting, setWalletConnecting] = useState<boolean>(false);
  const [switchingChain, setSwitchingChain] = useState<SupportedChainId | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);

  // Global overlays
  const [walletDrawerOpen, setWalletDrawerOpen] = useState<boolean>(false);
  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);
  const [searchModalOpen, setSearchModalOpen] = useState<boolean>(false);
  const [unlockTarget, setUnlockTarget] = useState<{
    agent: MarketplaceAgent;
    options?: UnlockModalOptions;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const next: ToastItem = { ...input, id };
      setToasts((prev) => [...prev.slice(-3), next]);
      const ms = input.durationMs ?? 5200;
      const timer = setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        toastTimers.current.delete(id);
      }, ms);
      toastTimers.current.set(id, timer);
    },
    [],
  );

  // Cleanup toast timers on unmount
  useEffect(() => {
    const map = toastTimers.current;
    return () => {
      for (const timer of map.values()) clearTimeout(timer);
      map.clear();
    };
  }, []);

  // Theme initialization & persistence
  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in private mode
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  }, [theme, setTheme]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        setTheme(saved);
      } else {
        setTheme('light');
      }
      const savedWallet = window.localStorage.getItem(WALLET_STORAGE_KEY);
      if (savedWallet) {
        const parsed = JSON.parse(savedWallet) as {
          connected?: boolean;
          hederaAccountId?: string | null;
          evmAddress?: `0x${string}` | null;
          brand?: InjectedWalletBrand | 'HederaID';
        };
        if (typeof parsed.connected === 'boolean') {
          setWalletConnected(parsed.connected);
          if (!parsed.connected) {
            setWalletHederaId(null);
            setWalletEvm(null);
            setWalletHbar(0);
            setWalletSauce(0);
            setWalletBaseEth(0);
            setBalanceLive(false);
          }
        }
        if (parsed.hederaAccountId === null) {
          setWalletHederaId(null);
        } else if (parsed.hederaAccountId && /^\d+\.\d+\.\d+$/.test(parsed.hederaAccountId)) {
          setWalletHederaId(parsed.hederaAccountId);
        }
        if (parsed.evmAddress && /^0x[a-fA-F0-9]{40}$/.test(parsed.evmAddress)) {
          setWalletEvm(parsed.evmAddress);
        }
        if (parsed.brand) setWalletBrand(parsed.brand);
      }
    } catch {
      setTheme('light');
    }
  }, [setTheme]);

  const persistWallet = useCallback(
    (next: {
      connected: boolean;
      hederaAccountId: string | null;
      evmAddress: `0x${string}` | null;
      brand: InjectedWalletBrand | 'HederaID';
    }) => {
      try {
        window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    },
    [],
  );

  const refreshBalances = useCallback(
    async (override?: { evmAddress?: string | null; hederaAccountId?: string | null }) => {
      const targetEvm = override?.evmAddress !== undefined ? override.evmAddress : walletEvm;
      const targetHedera =
        override?.hederaAccountId !== undefined ? override.hederaAccountId : walletHederaId;
      if (!targetEvm && !targetHedera) {
        setWalletHbar(0);
        setWalletSauce(0);
        setWalletBaseEth(0);
        setBalanceLive(false);
        return;
      }
      const res = await fetchLiveAccountBalances({
        evmAddress: targetEvm,
        hederaAccountId: targetHedera,
      });
      if (res.hbarBalance !== null) {
        setWalletHbar(res.hbarBalance);
        setBalanceLive(true);
      }
      if (res.sauceBalance !== null) {
        setWalletSauce(res.sauceBalance);
      }
      if (res.baseEthBalance !== null) {
        setWalletBaseEth(res.baseEthBalance);
      }
      if (res.hederaAccountId && !override?.hederaAccountId) {
        setWalletHederaId(res.hederaAccountId);
      }
    },
    [walletEvm, walletHederaId],
  );

  const connectInjected = useCallback(
    async (brand?: InjectedWalletBrand) => {
      setWalletConnecting(true);
      setWalletError(null);
      try {
        const conn = await connectBrowserWallet(brand);
        setWalletConnected(true);
        setWalletBrand(conn.brand);
        setWalletEvm(conn.address);
        setWalletChainId(conn.chainId);
        persistWallet({
          connected: true,
          hederaAccountId: walletHederaId,
          evmAddress: conn.address,
          brand: conn.brand,
        });
        await refreshBalances({ evmAddress: conn.address, hederaAccountId: walletHederaId });
        showToast({
          kind: 'success',
          title: `${getWalletDisplayLabel(conn.brand)} connected`,
          detail: `${conn.address.slice(0, 6)}...${conn.address.slice(-4)}`,
          avatarUrl: buildAccountIdenticonDataUri(conn.address),
        });
        setConnectModalOpen(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Wallet connection canceled.';
        setWalletError(msg);
        showToast({ kind: 'error', title: 'Connection failed', detail: msg });
      } finally {
        setWalletConnecting(false);
      }
    },
    [persistWallet, refreshBalances, showToast, walletHederaId],
  );

  const connectHederaId = useCallback(
    async (rawId: string) => {
      const cleaned = rawId.trim();
      if (!/^\d+\.\d+\.\d+$/.test(cleaned)) {
        const msg = 'Enter a valid Hedera account ID (example: 0.0.11756362).';
        setWalletError(msg);
        throw new Error(msg);
      }
      setWalletConnecting(true);
      setWalletError(null);
      try {
        setWalletConnected(true);
        setWalletBrand('HederaID');
        setWalletEvm(null);
        setWalletHederaId(cleaned);
        setWalletChainId(296);
        if (cleaned !== DEFAULT_HEDERA_ACCOUNT_ID) {
          setWalletHbar(0);
          setWalletSauce(0);
          setWalletBaseEth(0);
        }
        persistWallet({
          connected: true,
          hederaAccountId: cleaned,
          evmAddress: null,
          brand: 'HederaID',
        });
        await refreshBalances({ hederaAccountId: cleaned, evmAddress: null });
        showToast({
          kind: 'success',
          title: `Connected ${cleaned}`,
          detail: 'Live balance synced from Hedera Hashgraph Mirror Node',
          avatarUrl:
            cleaned === DEFAULT_HEDERA_ACCOUNT_ID
              ? '/avatars/musa.jpg'
              : buildAccountIdenticonDataUri(cleaned),
        });
        setConnectModalOpen(false);
      } finally {
        setWalletConnecting(false);
      }
    },
    [persistWallet, refreshBalances, showToast, walletEvm],
  );

  const ensureInjectedBrandForChain = useCallback(async (): Promise<InjectedWalletBrand> => {
    if (walletEvm) {
      return walletBrand === 'HederaID' ? getPreferredDetectedBrand() : walletBrand;
    }
    const preferred =
      walletBrand !== 'HederaID' ? walletBrand : getPreferredDetectedBrand();
    const conn = await connectBrowserWallet(preferred);
    setWalletConnected(true);
    setWalletBrand(conn.brand);
    setWalletEvm(conn.address);
    persistWallet({
      connected: true,
      hederaAccountId: walletHederaId,
      evmAddress: conn.address,
      brand: conn.brand,
    });
    void refreshBalances({ evmAddress: conn.address, hederaAccountId: walletHederaId });
    return conn.brand;
  }, [persistWallet, refreshBalances, walletBrand, walletEvm, walletHederaId]);

  const switchChain = useCallback(
    async (chainId: SupportedChainId) => {
      if (!hasInjectedEvmProvider()) {
        setWalletChainId(chainId);
        showToast({
          kind: 'info',
          title: `Viewing ${getChainLabel(chainId)}`,
          detail: 'No browser wallet detected to prompt EIP-3085 add/switch.',
        });
        return;
      }
      setSwitchingChain(chainId);
      try {
        const activeBrand = await ensureInjectedBrandForChain();
        await switchBrowserChain(chainId, activeBrand, { forceAdd: true });
        setWalletChainId(chainId);
        void refreshBalances();
        showToast({
          kind: 'success',
          title: `Switched to ${getChainLabel(chainId)}`,
          detail: `Chain ${chainId} · ${getWalletDisplayLabel(activeBrand)}`,
        });
      } catch (err) {
        if (isUserRejectedError(err)) {
          showToast({
            kind: 'info',
            title: 'Network prompt canceled',
            detail: getChainLabel(chainId),
          });
        } else {
          const msg = err instanceof Error ? err.message : 'Wallet rejected network request.';
          showToast({ kind: 'error', title: 'Network switch failed', detail: msg });
        }
      } finally {
        setSwitchingChain(null);
      }
    },
    [ensureInjectedBrandForChain, refreshBalances, showToast],
  );

  const addChainToWallet = useCallback(
    async (chainId: SupportedChainId) => {
      if (!hasInjectedEvmProvider()) {
        showToast({
          kind: 'error',
          title: 'No browser wallet detected',
          detail: 'Install Rabby or MetaMask to add this RPC.',
        });
        return;
      }
      setSwitchingChain(chainId);
      try {
        const activeBrand = await ensureInjectedBrandForChain();
        const res = await addBrowserChain(chainId, activeBrand);
        setWalletChainId(chainId);
        void refreshBalances();
        showToast({
          kind: 'success',
          title: res.alreadyExists
            ? `${getChainLabel(chainId)} already in ${getWalletDisplayLabel(res.brand)}`
            : `Added ${getChainLabel(chainId)} RPC`,
          detail: `Active on Chain ${chainId}`,
        });
      } catch (err) {
        if (isUserRejectedError(err)) {
          showToast({
            kind: 'info',
            title: 'Add network canceled',
            detail: getChainLabel(chainId),
          });
        } else {
          const msg = err instanceof Error ? err.message : 'Wallet rejected custom RPC request.';
          showToast({ kind: 'error', title: 'Add network failed', detail: msg });
        }
      } finally {
        setSwitchingChain(null);
      }
    },
    [ensureInjectedBrandForChain, refreshBalances, showToast],
  );

  const disconnect = useCallback(() => {
    clearActiveWalletProvider();
    setWalletConnected(false);
    setWalletBrand('HederaID');
    setWalletEvm(null);
    setWalletHederaId(null);
    setWalletError(null);
    setWalletHbar(0);
    setWalletSauce(0);
    setWalletBaseEth(0);
    setBalanceLive(false);
    setPortfolio((prev) =>
      prev
        ? {
            ...prev,
            accounts: {
              ...prev.accounts,
              hederaAccountId: null,
              hederaExplorerUrl: null,
              evmAddress: null,
              evmExplorerUrl: null,
            },
            balances: {
              ...prev.balances,
              hederaAccountId: null,
              evmAddress: null,
              hbar: 0,
              whbar: 0,
              sauce: 0,
              eth: 0,
              baseEth: 0,
              liquidUsd: 0,
              totalUsd: prev.balances.vaultsUsd ?? 0,
              totalEquityUsd: prev.balances.vaultsUsd ?? 0,
            },
          }
        : null,
    );
    persistWallet({
      connected: false,
      hederaAccountId: null,
      evmAddress: null,
      brand: 'HederaID',
    });
    setWalletDrawerOpen(false);
    showToast({ kind: 'info', title: 'Wallet disconnected' });
  }, [persistWallet, showToast]);

  // Listen to browser wallet account/chain updates
  useEffect(() => {
    if (!walletEvm) return;
    return subscribeWalletProviderEvents({
      preferredBrand: walletBrand === 'HederaID' ? undefined : walletBrand,
      onAccountsChanged: (accounts) => {
        const first = accounts[0];
        if (!first) {
          setWalletEvm(null);
        } else {
          setWalletEvm(first);
          void refreshBalances({ evmAddress: first });
        }
      },
      onChainChanged: (chainId) => {
        setWalletChainId(chainId);
      },
    });
  }, [walletEvm, walletBrand, refreshBalances]);

  // Core live progressive hydration across Fastify (:4020) + Sepolia ENSv2 browser resolution.
  // Each endpoint commits to React state as soon as it resolves so fast routes never block behind slow RPCs.
  const refreshAll = useCallback(
    async (forceEnsRefresh = false) => {
      let anyApiOk = false;
      let resolvedDomain = DEFAULT_PARENT_DOMAIN;
      let fallbackLabels: string[] = ['alpha', 'scout-3', 'desk', 'atlas', 'beta', 'skeptic'];

      const markOnline = () => {
        anyApiOk = true;
        setApiOnline(true);
        setLoading(false);
      };

      const mergeCardsIntoState = (cards: AgentProfileCardDto[]) => {
        if (!Array.isArray(cards) || cards.length === 0) return;
        setAgents((prev) => {
          const byLabel = new Map(prev.map((a) => [a.label, a]));
          const incomingLabels = new Set<string>();
          const merged: MarketplaceAgent[] = [];
          for (const c of cards) {
            const key = c.label.trim().toLowerCase();
            incomingLabels.add(key);
            merged.push(mergeProfileCard(c, byLabel.get(key)));
          }
          for (const s of SEED_AGENTS) {
            if (!incomingLabels.has(s.label)) {
              merged.push(byLabel.get(s.label) ?? s);
            }
          }
          return merged;
        });
      };

      const manifestTask = apiClient.getManifest().then((m) => {
        markOnline();
        setManifest(m);
        if (m.ens.parentDomain) {
          resolvedDomain = m.ens.parentDomain;
          setParentDomain(m.ens.parentDomain);
        }
        if (m.ens.universalResolver) {
          setUniversalResolver(m.ens.universalResolver);
        }
        if (m.ens.roster?.length > 0) {
          fallbackLabels = m.ens.roster;
        }
      });

      const profilesTask = apiClient
        .getAgentProfiles(forceEnsRefresh)
        .then((data) => {
          markOnline();
          if (data.parentDomain) {
            resolvedDomain = data.parentDomain;
            setParentDomain(data.parentDomain);
          }
          if (data.universalResolver) setUniversalResolver(data.universalResolver);
          if (data.resolvedAtBlock) setResolvedAtBlock(data.resolvedAtBlock);
          mergeCardsIntoState(data.cards);
        })
        .catch(async () => {
          const legacyRoster = await apiClient.getRoster(forceEnsRefresh);
          markOnline();
          if (legacyRoster.parentDomain) {
            resolvedDomain = legacyRoster.parentDomain;
            setParentDomain(legacyRoster.parentDomain);
          }
          if (legacyRoster.resolvedAtBlock) setResolvedAtBlock(legacyRoster.resolvedAtBlock);
          mergeCardsIntoState(legacyRoster.cards);
        });

      const snapshotTask = apiClient.getMarketSnapshot(forceEnsRefresh).then((res) => {
        markOnline();
        setSnapshot(res.snapshot);
        setMarketHistory(res.history ?? []);
      });

      const vaultsTask = apiClient.getVaults().then((res) => {
        markOnline();
        setVaults(
          (res.vaults ?? []).map((v) => ({
            ...v,
            sparkline: v.sparkline ?? v.navHistory30d,
          })),
        );
        if (res.positions) setVaultPositions(res.positions);
        if (res.operations) setVaultOperations(res.operations);
        if (res.strongroom) setStrongroom(res.strongroom);
      });

      const strongroomTask = apiClient.getVaultStatus().then((res) => {
        markOnline();
        setStrongroom(res);
      });

      const portfolioTask = apiClient
        .getPortfolio({
          evmAddress: walletConnected ? walletEvm : null,
          hederaAccountId: walletConnected ? walletHederaId : null,
        })
        .then((res) => {
          markOnline();
          if (walletConnected) {
            setPortfolio(res);
            const liveHbar = res.balances?.hbar;
            if (typeof liveHbar === 'number' && Number.isFinite(liveHbar)) {
              setWalletHbar(liveHbar);
              setBalanceLive(true);
            }
            const liveSauce = res.balances?.sauce;
            if (typeof liveSauce === 'number' && Number.isFinite(liveSauce)) {
              setWalletSauce(liveSauce);
            }
            const liveEth = res.balances?.baseEth ?? res.balances?.eth;
            if (typeof liveEth === 'number' && Number.isFinite(liveEth)) {
              setWalletBaseEth(liveEth);
            }
          } else {
            setPortfolio({
              ...res,
              accounts: {
                ...res.accounts,
                hederaAccountId: null,
                hederaExplorerUrl: null,
                evmAddress: null,
                evmExplorerUrl: null,
              },
              balances: {
                ...res.balances,
                hederaAccountId: null,
                evmAddress: null,
                hbar: 0,
                whbar: 0,
                sauce: 0,
                eth: 0,
                baseEth: 0,
                liquidUsd: 0,
                totalUsd: res.balances?.vaultsUsd ?? 0,
                totalEquityUsd: res.balances?.vaultsUsd ?? 0,
              },
            });
          }
          if (res.vaultPositions) setVaultPositions(res.vaultPositions);
          if (res.vaultOperations) setVaultOperations(res.vaultOperations);
        });

      const roundsTask = apiClient.getRounds().then((res) => {
        markOnline();
        const nextRounds = res.rounds ?? [];
        setRounds(nextRounds);
        const latest = nextRounds[0];
        if (latest) {
          setLastBundle((prev) => prev ?? latest);
        }
      });

      const evoTask = apiClient.getEvolutionPreview().then((res) => {
        markOnline();
        setEvolution(res);
      });

      // Kick off live Mirror Node / Base Sepolia RPC balance sync in parallel
      void refreshBalances();

      await Promise.allSettled([
        manifestTask,
        profilesTask,
        snapshotTask,
        vaultsTask,
        strongroomTask,
        portfolioTask,
        roundsTask,
        evoTask,
      ]);

      if (!anyApiOk) {
        setApiOnline(false);
      }
      setLoading(false);

      // Direct browser ENSv2 verification on Ethereum Sepolia (non-blocking)
      void resolveGuildDirectlyFromSepolia({
        parentDomain: resolvedDomain,
        fallbackLabels,
      })
        .then((res) => {
          setBrowserEns(res);
          setResolvedAtBlock(res.resolvedAtBlock);
          setAgents((prev) => {
            const byLabel = new Map(prev.map((a) => [a.label, a]));
            const next = [...prev];
            for (const c of res.cards) {
              const key = c.label.trim().toLowerCase();
              const existingIdx = next.findIndex((a) => a.label === key);
              const merged = mergeBrowserEnsCard(c, byLabel.get(key));
              if (existingIdx >= 0) next[existingIdx] = merged;
              else next.push(merged);
            }
            return next;
          });
        })
        .catch(() => {
          // Keep API/seed state if browser RPC is rate-limited
        });
    },
    [refreshBalances, walletConnected, walletEvm, walletHederaId],
  );

  // Initial hydration + SSE live stream
  useEffect(() => {
    void refreshAll(false);
    const unsub = subscribeToGuildEvents(
      (event) => {
        if (event.type !== 'HEARTBEAT') {
          setRecentEvents((prev) => [event, ...prev].slice(0, 40));
        }
        const mapped = stageFromSseEvent(event);
        if (mapped) {
          setActiveStage((prev) => Math.max(prev, mapped.stage));
          setLiveStageMessage(mapped.message);
        }
        if (event.type === 'ROUND_COMPLETED' || event.type === 'LIVERY_EVOLUTION') {
          void refreshAll(false);
        }
      },
      (connected) => setSseConnected(connected),
    );
    return () => unsub();
  }, [refreshAll]);

  // Global keyboard shortcuts (Cmd/Ctrl+K search, Escape close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((open) => !open);
        return;
      }
      if (e.key === 'Escape') {
        setSearchModalOpen(false);
        setConnectModalOpen(false);
        setWalletDrawerOpen(false);
        if (!executingSignal) setUnlockTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [executingSignal]);

  const getAgentBySlug = useCallback(
    (rawSlug: string): MarketplaceAgent | undefined => {
      const cleaned = rawSlug
        .trim()
        .toLowerCase()
        .replace(/\.livery\.eth$/, '')
        .replace(/\.eth$/, '');
      return agents.find(
        (a) =>
          a.label.toLowerCase() === cleaned ||
          a.ensName.toLowerCase() === rawSlug.trim().toLowerCase(),
      );
    },
    [agents],
  );

  const executeSignalWithProgress = useCallback(
    async (params: ExecuteSignalRequest = {}): Promise<RoundAuditBundle> => {
      setExecutingSignal(true);
      setActiveStage(1);
      const scoutLabel = params.scoutLabel?.toLowerCase() ?? 'alpha';
      const matched = getAgentBySlug(scoutLabel);
      try {
        if (walletConnected && walletEvm && walletBrand !== 'HederaID') {
          const walletLabel = getWalletDisplayLabel(walletBrand);
          setLiveStageMessage(`Confirm EIP-712 signal mandate in ${walletLabel}...`);
          const isSignalOnly = Boolean(params.signalOnly || params.skipSwap);
          const mandate = await signBrowserSignalMandate({
            agent: matched?.ensName ?? `${scoutLabel}.${parentDomain}`,
            feeHbar: matched?.feeHbar ?? 0.05,
            amountInHbar: isSignalOnly ? 0 : (params.amountInHbar ?? 0.2),
            maxSlippageBps: params.maxSlippageBps ?? matched?.maxSlippageBps ?? 100,
            mode: isSignalOnly
              ? 'SIGNAL_ONLY_X402'
              : params.simulateSlippageStress
                ? 'SWAP_SLIPPAGE_STRESS'
                : 'SIGNAL_AND_SAUCERSWAP',
            preferredBrand: walletBrand,
          });
          showToast({
            kind: 'info',
            title: `Mandate signed in ${getWalletDisplayLabel(mandate.brand)}`,
            detail: `${shortenHex(mandate.signature, 8, 6)} · Chain ${mandate.chainId}`,
            durationMs: 3200,
          });
        }

        setLiveStageMessage('Negotiating x402 payment header on Hedera Hashgraph...');
        const bundle = await apiClient.executeLiveSignal(params);
        setActiveStage(6);
        setLiveStageMessage(
          bundle.skepticVerdict.decision === 'APPROVED'
            ? bundle.execution.finalAction === 'HOLD_WHBAR' || params.signalOnly
              ? 'Signal unlocked and audited on Hedera HCS'
              : 'Signal verified and swap settled on Hedera Hashgraph'
            : 'Slippage guard held trade · 0 HBAR lost',
        );
        setLastBundle(bundle);
        setRounds((prev) => [bundle, ...prev.filter((r) => r.roundId !== bundle.roundId)]);

        const creatorShort = matched?.creatorName.split(' ')[0] ?? 'Elena';

        if (bundle.skepticVerdict.decision === 'APPROVED') {
          showToast({
            kind: 'success',
            title: `0.0425 HBAR (85%) streamed to ${creatorShort} · Instant x402`,
            detail:
              bundle.execution.amountOutSauce > 0
                ? `+${bundle.execution.amountOutSauce.toFixed(2)} SAUCE settled`
                : 'Receipt finalized on Hedera Consensus Service',
            linkUrl: bundle.execution.saucerSwapTxUrl ?? bundle.x402Handshake.hashScanSettlementUrl,
            linkLabel: 'HashScan',
            avatarUrl: matched?.avatarUrl ?? '/avatars/elena.jpg',
            durationMs: 6500,
          });
        } else {
          showToast({
            kind: 'info',
            title: 'Slippage protection held swap · 0 HBAR lost',
            detail: `Observed ${(bundle.skepticVerdict.observedSlippageBps / 100).toFixed(2)}% > ${(bundle.skepticVerdict.appliedMaxSlippageBps / 100).toFixed(2)}% cap`,
            linkUrl: bundle.skepticVerdict.hashScanTxUrl ?? bundle.skepticVerdict.hashScanTopicUrl,
            linkLabel: 'HCS Audit',
            durationMs: 6500,
          });
        }

        void refreshAll(false);
        return bundle;
      } catch (err) {
        if (isUserRejectedError(err)) {
          setActiveStage(0);
          setLiveStageMessage('Signature declined in browser wallet.');
          showToast({
            kind: 'info',
            title: 'Signal unlock canceled',
            detail: 'EIP-712 mandate signature was declined in wallet.',
          });
          throw err;
        }
        const msg = err instanceof Error ? err.message : 'Live execution failed.';
        setLiveStageMessage(msg);
        showToast({ kind: 'error', title: 'Signal unlock failed', detail: msg });
        throw err;
      } finally {
        setExecutingSignal(false);
      }
    },
    [getAgentBySlug, parentDomain, refreshAll, showToast, walletBrand, walletConnected, walletEvm],
  );

  const openWalletDrawer = useCallback(() => setWalletDrawerOpen(true), []);
  const closeWalletDrawer = useCallback(() => setWalletDrawerOpen(false), []);
  const openConnectModal = useCallback(() => {
    setWalletError(null);
    setConnectModalOpen(true);
  }, []);
  const closeConnectModal = useCallback(() => setConnectModalOpen(false), []);
  const openUnlockModal = useCallback((agent: MarketplaceAgent, options?: UnlockModalOptions) => {
    setActiveStage(0);
    setLiveStageMessage('');
    setUnlockTarget({ agent, options });
  }, []);
  const closeUnlockModal = useCallback(() => {
    setUnlockTarget(null);
  }, []);
  const openSearchModal = useCallback(() => setSearchModalOpen(true), []);
  const closeSearchModal = useCallback(() => setSearchModalOpen(false), []);

  const wallet: WalletState = useMemo(() => {
    const trimmedHedera = walletHederaId?.trim() ?? null;
    const isDefaultMusa = !walletEvm && trimmedHedera === DEFAULT_HEDERA_ACCOUNT_ID;
    const computedDisplayName = !walletConnected
      ? 'Not connected'
      : isDefaultMusa
        ? 'musa.eth'
        : walletEvm
          ? shortenHex(walletEvm, 6, 4)
          : (trimmedHedera ?? 'Connected');
    const computedAvatarUrl =
      !walletConnected || isDefaultMusa
        ? '/avatars/musa.jpg'
        : buildAccountIdenticonDataUri(walletEvm ?? trimmedHedera ?? 'wallet');

    return {
      connected: walletConnected,
      displayName: computedDisplayName,
      avatarUrl: computedAvatarUrl,
      brand: walletBrand,
      evmAddress: walletConnected ? walletEvm : null,
      hederaAccountId: walletConnected ? (trimmedHedera ?? undefined) : undefined,
      chainId: walletChainId,
      hbarBalance: walletConnected ? walletHbar : 0,
      sauceBalance: walletConnected ? walletSauce : 0,
      baseEthBalance: walletConnected ? walletBaseEth : 0,
      balanceLive: walletConnected ? balanceLive : false,
      connecting: walletConnecting,
      switchingChain,
      error: walletError,
      connectInjected,
      connectHederaId,
      switchChain,
      addChainToWallet,
      refreshBalances: () => refreshBalances(),
      disconnect,
    };
  }, [
    walletConnected,
    walletBrand,
    walletEvm,
    walletHederaId,
    walletChainId,
    walletHbar,
    walletSauce,
    walletBaseEth,
    balanceLive,
    walletConnecting,
    switchingChain,
    walletError,
    connectInjected,
    connectHederaId,
    switchChain,
    addChainToWallet,
    refreshBalances,
    disconnect,
  ]);

  const value: LiveryMarketplaceContextValue = useMemo(
    () => ({
      parentDomain,
      universalResolver,
      resolvedAtBlock,
      browserEns,
      agents,
      getAgentBySlug,
      snapshot,
      marketHistory,
      vaults,
      vaultPositions,
      vaultOperations,
      strongroom,
      portfolio,
      rounds,
      evolution,
      manifest,
      loading,
      apiOnline,
      sseConnected,
      activeStage,
      liveStageMessage,
      executingSignal,
      recentEvents,
      lastBundle,
      refreshAll,
      executeSignalWithProgress,
      wallet,
      theme,
      setTheme,
      toggleTheme,
      walletDrawerOpen,
      connectModalOpen,
      searchModalOpen,
      unlockTarget,
      openWalletDrawer,
      closeWalletDrawer,
      openConnectModal,
      closeConnectModal,
      openUnlockModal,
      closeUnlockModal,
      openSearchModal,
      closeSearchModal,
      toasts,
      showToast,
      dismissToast,
    }),
    [
      parentDomain,
      universalResolver,
      resolvedAtBlock,
      browserEns,
      agents,
      getAgentBySlug,
      snapshot,
      marketHistory,
      vaults,
      vaultPositions,
      vaultOperations,
      strongroom,
      portfolio,
      rounds,
      evolution,
      manifest,
      loading,
      apiOnline,
      sseConnected,
      activeStage,
      liveStageMessage,
      executingSignal,
      recentEvents,
      lastBundle,
      refreshAll,
      executeSignalWithProgress,
      wallet,
      theme,
      setTheme,
      toggleTheme,
      walletDrawerOpen,
      connectModalOpen,
      searchModalOpen,
      unlockTarget,
      openWalletDrawer,
      closeWalletDrawer,
      openConnectModal,
      closeConnectModal,
      openUnlockModal,
      closeUnlockModal,
      openSearchModal,
      closeSearchModal,
      toasts,
      showToast,
      dismissToast,
    ],
  );

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
}

export function useMarketplace(): LiveryMarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace must be used inside <LiveryMarketplaceProvider>.');
  }
  return ctx;
}
