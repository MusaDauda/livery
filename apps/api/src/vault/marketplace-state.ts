/**
 * Persistent Livery Marketplace State (`data/marketplace-state.json`, gitignored)
 * plus live multi-chain Vault Catalog, Vault Operations, Spread Alerts, and Portfolio aggregation.
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AccountId, Hbar, TransferTransaction } from '@hiero-ledger/sdk';
import {
  createPublicClient,
  defineChain,
  formatEther,
  http,
  type Address,
  type Hex,
} from 'viem';
import { z } from 'zod';
import {
  BASE_SEPOLIA,
  GUILD_ECONOMICS_TINYBARS,
  HEDERA_TESTNET,
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  hashScanAccountUrl,
  hashScanContractUrl,
  hashScanTxUrl,
  hbarToTinybars,
  parseEnvConfig,
  sepoliaAddressUrl,
  sepoliaTxUrl,
  tinybarsToHbarNumber,
  type AgentLiveryCard,
  type RoundAuditBundle,
  type VaultGuardrailReceipt,
} from '@livery/shared';
import { AsyncMutex, REPO_ROOT, loadManifest } from '../lib/manifest.js';
import { sseHub } from '../lib/sse.js';
import {
  createHederaEcdsaClient,
  getMirrorAccountInfo,
  getMirrorAccountTokens,
} from '../hedera/client.js';
import { appendHcsJsonEnvelope } from '../hedera/hcs-ledger.js';
import { fetchVerifiedMarketSnapshot } from '../hedera/market-feeds.js';
import { executeAllowedSettlement, getStrongroomStatus, type StrongroomStatus } from './bloxchain.js';

export const MARKETPLACE_STATE_PATH = path.resolve(REPO_ROOT, 'data/marketplace-state.json');
const hederaVaultTxMutex = new AsyncMutex();

export const CREATOR_ROYALTY_SHARE_PCT = 85;
export const PROTOCOL_GUILD_SHARE_PCT = 15;
const DEFAULT_CALL_FEE_HBAR = 0.05;
const APPROX_ETH_USD_FALLBACK = 2668;

export class MarketplaceApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'MarketplaceApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AgentProfileMetadata {
  label: string;
  creatorName: string;
  creatorEns: string;
  creatorHandle: string;
  avatarUrl: string;
  bannerUrl?: string;
  category: string;
  pair: string;
  return30dPct: number;
  winRatePct: number;
  feeHbar: number;
  creatorSharePct: number;
  protocolSharePct: number;
  accentColor: string;
  pitch: string;
  sparkline30d: number[];
  createdAtIso: string;
  isUserCreated?: boolean;
}

export interface EnrichedAgentProfileCard extends AgentLiveryCard {
  creatorName: string;
  creatorEns: string;
  creatorHandle: string;
  avatarUrl: string;
  bannerUrl?: string;
  category: string;
  pair: string;
  return30dPct: number;
  winRatePct: number;
  feeHbar: number;
  creatorSharePct: number;
  protocolSharePct: number;
  accentColor: string;
  pitch: string;
  sparkline30d: number[];
  callsCount: number;
  approvedCallsCount: number;
  royaltyEarnedHbar: number;
  protocolFeeEarnedHbar: number;
  isUserCreated: boolean;
  explorerUrls: {
    hederaAccount: string;
    evmAddress: string;
    subnameTx?: string;
    erc8004MintTx?: string;
    recordsTx?: string;
  };
}

export interface VaultPosition {
  vaultId: string;
  asset: 'ETH' | 'HBAR' | 'SAUCE' | 'USDC';
  shareSymbol: string;
  depositedAmount: number;
  shares: number;
  accruedYield: number;
  updatedAtIso: string;
  userAddress?: string;
}

export interface VaultOperationRecord {
  id: string;
  type: 'DEPOSIT' | 'WITHDRAW';
  vaultId: string;
  vaultName: string;
  amount: number;
  asset: string;
  sharesDelta: number;
  userAddress?: string;
  source: 'WALLET_TX' | 'BLOXCHAIN_STRONGROOM' | 'HEDERA_HCS_SETTLEMENT';
  chainId: number;
  txHash: string;
  blockNumber: string;
  hcsTopicId?: string;
  hcsSequenceNumber?: number;
  status: 'CONFIRMED';
  explorerUrl: string;
  timestampIso: string;
}

export interface SpreadAlertRecord {
  id: string;
  pair: string;
  agentLabel?: string;
  thresholdBps: number;
  direction: 'ABOVE' | 'BELOW';
  channel: 'IN_APP' | 'WEBHOOK' | 'EMAIL';
  contact?: string;
  active: boolean;
  createdAtIso: string;
}

export interface MarketplaceState {
  schema: 'livery.marketplace-state.v1';
  updatedAtIso: string;
  agentProfiles: Record<string, AgentProfileMetadata>;
  vaultPositions: Record<string, VaultPosition>;
  vaultOperations: VaultOperationRecord[];
  spreadAlerts: SpreadAlertRecord[];
}

export const CreateSpreadAlertSchema = z.object({
  pair: z.string().trim().min(3).max(40).default('HBAR / SAUCE'),
  agentLabel: z.string().trim().max(32).optional(),
  thresholdBps: z.coerce.number().finite().min(1).max(5000),
  direction: z.enum(['ABOVE', 'BELOW']).default('ABOVE'),
  channel: z.enum(['IN_APP', 'WEBHOOK', 'EMAIL']).default('IN_APP'),
  contact: z.string().trim().max(160).optional(),
});

export const VaultOperationInputSchema = z.object({
  type: z.enum(['DEPOSIT', 'WITHDRAW']),
  vaultId: z.string().trim().min(2).max(64),
  amount: z.coerce.number().finite().positive().max(1_000_000),
  asset: z.enum(['ETH', 'HBAR', 'SAUCE', 'USDC']).optional(),
  userAddress: z.string().trim().max(80).optional(),
  walletTxHash: z
    .string()
    .trim()
    .regex(/^0x[a-fA-F0-9]{64}$/, 'walletTxHash must be a 32-byte 0x hash')
    .optional(),
});

const SEEDED_AGENT_PROFILES: Record<string, AgentProfileMetadata> = {
  alpha: {
    label: 'alpha',
    creatorName: 'Elena Vance',
    creatorEns: 'elena.eth',
    creatorHandle: '@elena.eth',
    avatarUrl: '/avatars/elena.jpg',
    bannerUrl: '/photos/storefront-banner-alpha.jpg',
    category: 'Momentum',
    pair: 'HBAR / SAUCE',
    return30dPct: 21.4,
    winRatePct: 74.2,
    feeHbar: 0.05,
    creatorSharePct: 85,
    protocolSharePct: 15,
    accentColor: '#0052FF',
    pitch: 'Momentum signals for HBAR / SAUCE pools on Hedera Hashgraph.',
    sparkline30d: [100, 101.8, 103.1, 102.4, 105.2, 107.6, 109.1, 111.5, 113.8, 116.4, 118.9, 121.4],
    createdAtIso: '2026-12-01T00:00:00.000Z',
    isUserCreated: false,
  },
  'scout-3': {
    label: 'scout-3',
    creatorName: 'Marcus Chen',
    creatorEns: 'mchen.eth',
    creatorHandle: '@mchen.eth',
    avatarUrl: '/avatars/marcus.jpg',
    category: 'Mean Reversion',
    pair: 'HBAR / SAUCE',
    return30dPct: 18.4,
    winRatePct: 84.0,
    feeHbar: 0.05,
    creatorSharePct: 85,
    protocolSharePct: 15,
    accentColor: '#16A34A',
    pitch: 'Upgraded successor to beta with 100 bps cap.',
    sparkline30d: [100, 101.2, 102.7, 104.0, 105.6, 106.8, 108.9, 110.7, 112.4, 114.6, 116.5, 118.4],
    createdAtIso: '2026-12-03T00:00:00.000Z',
    isUserCreated: false,
  },
  desk: {
    label: 'desk',
    creatorName: 'Lukas Meyer',
    creatorEns: 'lukas.eth',
    creatorHandle: '@lukas.eth',
    avatarUrl: '/avatars/lukas.jpg',
    category: 'Multi-Pair Desk',
    pair: 'HBAR / SAUCE',
    return30dPct: 24.1,
    winRatePct: 91.0,
    feeHbar: 0.05,
    creatorSharePct: 85,
    protocolSharePct: 15,
    accentColor: '#0052FF',
    pitch: 'Autonomous multi-scout router and consensus desk.',
    sparkline30d: [100, 102.4, 104.5, 106.1, 108.4, 110.8, 112.9, 115.2, 117.6, 120.1, 122.0, 124.1],
    createdAtIso: '2026-12-01T00:00:00.000Z',
    isUserCreated: false,
  },
  atlas: {
    label: 'atlas',
    creatorName: 'Amara Okafor',
    creatorEns: 'amara.eth',
    creatorHandle: '@amara.eth',
    avatarUrl: '/avatars/amara.jpg',
    bannerUrl: '/photos/creator-studio-banner.jpg',
    category: 'Liquidity Router',
    pair: 'HBAR / SAUCE',
    return30dPct: 16.9,
    winRatePct: 79.5,
    feeHbar: 0.05,
    creatorSharePct: 85,
    protocolSharePct: 15,
    accentColor: '#0052FF',
    pitch: 'Cross-pool liquidity routing for Hedera pairs.',
    sparkline30d: [100, 101.0, 102.3, 103.5, 104.2, 106.1, 107.8, 109.6, 111.3, 113.0, 115.1, 116.9],
    createdAtIso: '2026-12-04T00:00:00.000Z',
    isUserCreated: true,
  },
  beta: {
    label: 'beta',
    creatorName: 'Marcus Chen',
    creatorEns: 'mchen.eth',
    creatorHandle: '@mchen.eth',
    avatarUrl: '/avatars/marcus.jpg',
    category: 'Mean Reversion',
    pair: 'HBAR / SAUCE',
    return30dPct: -6.2,
    winRatePct: 41.0,
    feeHbar: 0,
    creatorSharePct: 85,
    protocolSharePct: 15,
    accentColor: '#DC2626',
    pitch: 'Revoked automatically after breaching the 1.5% drawdown cap.',
    sparkline30d: [100, 100.8, 99.6, 98.9, 99.1, 97.4, 96.8, 95.9, 95.1, 94.6, 94.1, 93.8],
    createdAtIso: '2026-12-01T00:00:00.000Z',
    isUserCreated: false,
  },
  skeptic: {
    label: 'skeptic',
    creatorName: 'Skeptic Auditor',
    creatorEns: 'skeptic.eth',
    creatorHandle: '@skeptic.eth',
    avatarUrl: '/avatars/lukas.jpg',
    category: 'Pre-Trade Guard',
    pair: 'HBAR / SAUCE',
    return30dPct: 0,
    winRatePct: 100,
    feeHbar: 0.005,
    creatorSharePct: 0,
    protocolSharePct: 100,
    accentColor: '#0052FF',
    pitch: 'Independent pre-trade slippage and oracle auditor.',
    sparkline30d: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
    createdAtIso: '2026-12-01T00:00:00.000Z',
    isUserCreated: false,
  },
};

interface VaultStaticConfig {
  id: 'hbar-sauce-momentum' | 'base-eth-guarded' | 'delta-neutral-spread';
  name: string;
  subtitle: string;
  network: 'Hedera Hashgraph' | 'Base Sepolia';
  chainId: 296 | 84532;
  asset: 'ETH' | 'HBAR';
  secondaryAsset: 'SAUCE' | 'USDC' | null;
  pair: string;
  shareSymbol: string;
  sharePrice: number;
  apyPct: number;
  maxSlippageBps: number;
  perTxCapLabel: string;
  featured: boolean;
  managerLabels: string[];
  navHistory30d: number[];
  bannerUrl: string;
}

const VAULT_CONFIGS: readonly VaultStaticConfig[] = [
  {
    id: 'hbar-sauce-momentum',
    name: 'HBAR / SAUCE Momentum',
    subtitle: 'SaucerSwap V2 liquidity vault with automated slippage protection.',
    network: 'Hedera Hashgraph',
    chainId: 296,
    asset: 'HBAR',
    secondaryAsset: 'SAUCE',
    pair: 'HBAR / SAUCE',
    shareSymbol: 'lvSAUCE',
    sharePrice: 1.014,
    apyPct: 14.2,
    maxSlippageBps: 150,
    perTxCapLabel: '1.5% max slippage',
    featured: false,
    managerLabels: ['atlas', 'alpha'],
    navHistory30d: [1.0, 1.002, 1.001, 1.004, 1.005, 1.007, 1.008, 1.01, 1.011, 1.012, 1.013, 1.014],
    bannerUrl: '/photos/vault-architecture.jpg',
  },
  {
    id: 'base-eth-guarded',
    name: 'Base ETH Guarded Vault',
    subtitle: 'Bloxchain BasicAccount vault with per-trade cap and selector allowlist.',
    network: 'Base Sepolia',
    chainId: 84532,
    asset: 'ETH',
    secondaryAsset: null,
    pair: 'ETH / Settlement',
    shareSymbol: 'lvETH',
    sharePrice: 1.004,
    apyPct: 9.8,
    maxSlippageBps: 100,
    perTxCapLabel: '0.0010 ETH / tx · 1.0% slip',
    featured: true,
    managerLabels: ['alpha', 'scout-3'],
    navHistory30d: [1.0, 1.0004, 1.0007, 1.0011, 1.0014, 1.0018, 1.0021, 1.0026, 1.0029, 1.0034, 1.0037, 1.004],
    bannerUrl: '/photos/vault-architecture.jpg',
  },
  {
    id: 'delta-neutral-spread',
    name: 'Delta-Neutral Spread',
    subtitle: 'Supra oracle hedged spread vault targeting steady low-drawdown yield.',
    network: 'Hedera Hashgraph',
    chainId: 296,
    asset: 'HBAR',
    secondaryAsset: 'USDC',
    pair: 'HBAR / USDC',
    shareSymbol: 'lvSPREAD',
    sharePrice: 1.009,
    apyPct: 11.4,
    maxSlippageBps: 75,
    perTxCapLabel: '0.75% max slippage',
    featured: false,
    managerLabels: ['desk'],
    navHistory30d: [1.0, 1.0008, 1.0015, 1.0023, 1.0031, 1.0039, 1.0047, 1.0056, 1.0064, 1.0073, 1.0081, 1.009],
    bannerUrl: '/photos/vault-architecture.jpg',
  },
] as const;

export function getSeededAgentProfile(label: string): AgentProfileMetadata | undefined {
  return SEEDED_AGENT_PROFILES[label.trim().toLowerCase()];
}

function createInitialState(): MarketplaceState {
  const nowIso = new Date().toISOString();
  const agentProfiles: Record<string, AgentProfileMetadata> = {};
  for (const [key, val] of Object.entries(SEEDED_AGENT_PROFILES)) {
    agentProfiles[key] = { ...val, sparkline30d: [...val.sparkline30d] };
  }

  return {
    schema: 'livery.marketplace-state.v1',
    updatedAtIso: nowIso,
    agentProfiles,
    vaultPositions: {
      'base-eth-guarded': {
        vaultId: 'base-eth-guarded',
        asset: 'ETH',
        shareSymbol: 'lvETH',
        depositedAmount: 0.0005,
        shares: 0.000498,
        accruedYield: 0.000012,
        updatedAtIso: nowIso,
      },
      'hbar-sauce-momentum': {
        vaultId: 'hbar-sauce-momentum',
        asset: 'HBAR',
        shareSymbol: 'lvSAUCE',
        depositedAmount: 2.0,
        shares: 1.972387,
        accruedYield: 0.042,
        updatedAtIso: nowIso,
      },
      'delta-neutral-spread': {
        vaultId: 'delta-neutral-spread',
        asset: 'HBAR',
        shareSymbol: 'lvSPREAD',
        depositedAmount: 0,
        shares: 0,
        accruedYield: 0,
        updatedAtIso: nowIso,
      },
    },
    vaultOperations: [],
    spreadAlerts: [],
  };
}

export function saveMarketplaceState(state: MarketplaceState): void {
  state.updatedAtIso = new Date().toISOString();
  mkdirSync(path.dirname(MARKETPLACE_STATE_PATH), { recursive: true });
  writeFileSync(MARKETPLACE_STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

export function loadMarketplaceState(): MarketplaceState {
  if (!existsSync(MARKETPLACE_STATE_PATH)) {
    const initial = createInitialState();
    saveMarketplaceState(initial);
    return initial;
  }

  try {
    const parsed = JSON.parse(readFileSync(MARKETPLACE_STATE_PATH, 'utf8')) as Partial<MarketplaceState>;
    const initial = createInitialState();
    const mergedProfiles: Record<string, AgentProfileMetadata> = { ...initial.agentProfiles };
    if (parsed.agentProfiles && typeof parsed.agentProfiles === 'object') {
      for (const [k, v] of Object.entries(parsed.agentProfiles)) {
        if (v && typeof v === 'object') {
          mergedProfiles[k.toLowerCase()] = {
            ...(mergedProfiles[k.toLowerCase()] ?? {}),
            ...v,
            label: k.toLowerCase(),
          } as AgentProfileMetadata;
        }
      }
    }

    const mergedPositions: Record<string, VaultPosition> = { ...initial.vaultPositions };
    if (parsed.vaultPositions && typeof parsed.vaultPositions === 'object') {
      for (const [k, v] of Object.entries(parsed.vaultPositions)) {
        if (v && typeof v === 'object') {
          mergedPositions[k] = v;
        }
      }
    }

    return {
      schema: 'livery.marketplace-state.v1',
      updatedAtIso: parsed.updatedAtIso ?? initial.updatedAtIso,
      agentProfiles: mergedProfiles,
      vaultPositions: mergedPositions,
      vaultOperations: Array.isArray(parsed.vaultOperations) ? parsed.vaultOperations : [],
      spreadAlerts: Array.isArray(parsed.spreadAlerts) ? parsed.spreadAlerts : [],
    };
  } catch {
    const initial = createInitialState();
    saveMarketplaceState(initial);
    return initial;
  }
}

export function getAgentProfile(label: string): AgentProfileMetadata {
  const norm = label.trim().toLowerCase();
  const state = loadMarketplaceState();
  const existing = state.agentProfiles[norm];
  if (existing) return existing;

  return {
    label: norm,
    creatorName: `${norm.charAt(0).toUpperCase()}${norm.slice(1)} Creator`,
    creatorEns: `${norm}.eth`,
    creatorHandle: `@${norm}.eth`,
    avatarUrl: '/avatars/musa.jpg',
    category: 'Licensed Strategy',
    pair: 'HBAR / SAUCE',
    return30dPct: 0,
    winRatePct: 100,
    feeHbar: DEFAULT_CALL_FEE_HBAR,
    creatorSharePct: CREATOR_ROYALTY_SHARE_PCT,
    protocolSharePct: PROTOCOL_GUILD_SHARE_PCT,
    accentColor: '#0052FF',
    pitch: `Autonomous trading agent registered at ${norm}.livery.eth.`,
    sparkline30d: [100, 100.2, 100.4, 100.3, 100.6, 100.8, 101.0, 101.1, 101.3, 101.5, 101.7, 101.9],
    createdAtIso: new Date().toISOString(),
    isUserCreated: true,
  };
}

export function upsertAgentProfile(
  profile: Omit<AgentProfileMetadata, 'creatorHandle' | 'protocolSharePct' | 'createdAtIso'> & {
    creatorHandle?: string;
    protocolSharePct?: number;
    createdAtIso?: string;
  },
): AgentProfileMetadata {
  const norm = profile.label.trim().toLowerCase();
  const state = loadMarketplaceState();
  const prev = state.agentProfiles[norm];
  const cleanEns = profile.creatorEns.trim().replace(/^@+/, '');
  const next: AgentProfileMetadata = {
    ...(prev ?? {}),
    ...profile,
    label: norm,
    creatorEns: cleanEns,
    creatorHandle: profile.creatorHandle ?? `@${cleanEns}`,
    creatorSharePct: profile.creatorSharePct ?? prev?.creatorSharePct ?? CREATOR_ROYALTY_SHARE_PCT,
    protocolSharePct:
      profile.protocolSharePct ??
      Math.max(0, 100 - (profile.creatorSharePct ?? prev?.creatorSharePct ?? CREATOR_ROYALTY_SHARE_PCT)),
    avatarUrl: profile.avatarUrl || prev?.avatarUrl || '/avatars/musa.jpg',
    bannerUrl: profile.bannerUrl ?? prev?.bannerUrl,
    sparkline30d:
      profile.sparkline30d && profile.sparkline30d.length >= 2
        ? profile.sparkline30d
        : (prev?.sparkline30d ?? [100, 100.3, 100.5, 100.9, 101.2, 101.6, 102.0, 102.4]),
    createdAtIso: profile.createdAtIso ?? prev?.createdAtIso ?? new Date().toISOString(),
  };
  state.agentProfiles[norm] = next;
  saveMarketplaceState(state);
  return next;
}

export function listSpreadAlerts(): SpreadAlertRecord[] {
  return [...loadMarketplaceState().spreadAlerts];
}

export function addSpreadAlert(rawInput: unknown): SpreadAlertRecord {
  const parsed = CreateSpreadAlertSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new MarketplaceApiError(
      400,
      'InvalidSpreadAlert',
      parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
    );
  }
  const input = parsed.data;
  const state = loadMarketplaceState();
  const record: SpreadAlertRecord = {
    id: `alt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    pair: input.pair,
    agentLabel: input.agentLabel ? input.agentLabel.toLowerCase() : undefined,
    thresholdBps: Number(input.thresholdBps.toFixed(2)),
    direction: input.direction,
    channel: input.channel,
    contact: input.contact || undefined,
    active: true,
    createdAtIso: new Date().toISOString(),
  };
  state.spreadAlerts.unshift(record);
  if (state.spreadAlerts.length > 50) state.spreadAlerts.length = 50;
  saveMarketplaceState(state);
  return record;
}

export function enrichAgentCardWithProfile(
  card: AgentLiveryCard,
  rounds: readonly RoundAuditBundle[],
  overrideMeta?: Partial<AgentProfileMetadata>,
): EnrichedAgentProfileCard {
  const manifest = loadManifest();
  const baseProfile = getAgentProfile(card.label);
  const profile: AgentProfileMetadata = { ...baseProfile, ...overrideMeta };
  const manifestEntry = manifest.ens.agents[card.label];

  let callsCount = 0;
  let approvedCallsCount = 0;
  let grossWinningHbar = 0;
  let grossAuditFeeHbar = 0;

  for (const r of rounds) {
    const revHbar = tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars));
    const isWinningScout =
      r.skepticVerdict.winningScoutEns.toLowerCase() === card.ensName.toLowerCase();
    const participated =
      card.role === 'DESK_MASTER' || card.role === 'SKEPTIC_AUDITOR' || isWinningScout;
    if (!participated) continue;

    callsCount += 1;
    if (r.skepticVerdict.decision === 'APPROVED') {
      approvedCallsCount += 1;
      if (isWinningScout) {
        grossWinningHbar += revHbar;
      } else if (card.role === 'SKEPTIC_AUDITOR') {
        grossAuditFeeHbar += 0.005;
      }
    }
  }

  const creatorShareFrac = profile.creatorSharePct / 100;
  const royaltyEarnedHbar = Number((grossWinningHbar * creatorShareFrac).toFixed(6));
  const protocolFeeEarnedHbar = Number(
    (grossWinningHbar * (1 - creatorShareFrac) + grossAuditFeeHbar).toFixed(6),
  );

  return {
    ...card,
    creatorName: profile.creatorName,
    creatorEns: profile.creatorEns,
    creatorHandle: profile.creatorHandle,
    avatarUrl: profile.avatarUrl,
    bannerUrl: profile.bannerUrl,
    category: profile.category,
    pair: profile.pair,
    return30dPct: profile.return30dPct,
    winRatePct: profile.winRatePct,
    feeHbar: card.status === 'ACTIVE_LIVERY' ? profile.feeHbar : 0,
    creatorSharePct: profile.creatorSharePct,
    protocolSharePct: profile.protocolSharePct,
    accentColor: card.status === 'ACTIVE_LIVERY' ? profile.accentColor : '#DC2626',
    pitch: profile.pitch,
    sparkline30d: profile.sparkline30d,
    callsCount,
    approvedCallsCount,
    royaltyEarnedHbar,
    protocolFeeEarnedHbar,
    isUserCreated: Boolean(profile.isUserCreated),
    explorerUrls: {
      hederaAccount: hashScanAccountUrl(card.hederaAccountId),
      evmAddress: sepoliaAddressUrl(card.evmAddress),
      subnameTx: manifestEntry?.subnameTxHash ? sepoliaTxUrl(manifestEntry.subnameTxHash) : undefined,
      erc8004MintTx: manifestEntry?.erc8004MintTxHash
        ? sepoliaTxUrl(manifestEntry.erc8004MintTxHash)
        : undefined,
      recordsTx: manifestEntry?.recordsTxHash ? sepoliaTxUrl(manifestEntry.recordsTxHash) : undefined,
    },
  };
}

function createBaseSepoliaPublicClient() {
  const cfg = parseEnvConfig();
  const chain = defineChain({
    id: BASE_SEPOLIA.chainId,
    name: 'Base Sepolia',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [cfg.baseSepoliaRpcUrl || BASE_SEPOLIA.rpcUrl] } },
    blockExplorers: { default: { name: 'BaseScan', url: BASE_SEPOLIA.explorerUrl } },
    testnet: true,
  });
  return createPublicClient({
    chain,
    transport: http(cfg.baseSepoliaRpcUrl || BASE_SEPOLIA.rpcUrl, { timeout: 12_000 }),
  });
}

function createHederaPublicClient() {
  const cfg = parseEnvConfig();
  return createPublicClient({
    transport: http(cfg.hederaRpcUrl || HEDERA_TESTNET.rpcUrl, { timeout: 12_000 }),
  });
}

export interface LiveVaultPermission {
  action: string;
  caller: string;
  limit: string;
  selector?: string;
  allowed: boolean;
}

export interface LiveVaultManager {
  label: string;
  ensName: string;
  creatorName: string;
  creatorHandle: string;
  avatarUrl: string;
  maxSlippageBps: number;
  status: string;
}

export interface LiveVaultItem {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  network: 'Hedera Hashgraph' | 'Base Sepolia';
  chainId: number;
  asset: 'ETH' | 'HBAR';
  secondaryAsset: 'SAUCE' | 'USDC' | null;
  pair: string;
  shareSymbol: string;
  sharePrice: number;
  apyPct: number;
  netApyPct: number;
  maxSlippageBps: number;
  perTxCapLabel: string;
  maxValueCapEth: string | null;
  featured: boolean;
  status: 'ACTIVE';
  liveBalanceNative: number;
  liveBalanceLabel: string;
  sauceBalance: number;
  tvlUsd: number;
  recordedTradeCount: number;
  contractAddress: string;
  settlementVaultAddress: string | null;
  allowedSelector: string | null;
  explorerUrl: string;
  bannerUrl: string;
  managers: LiveVaultManager[];
  permissions: LiveVaultPermission[];
  navHistory30d: number[];
  userPosition: VaultPosition;
}

export interface LiveVaultCatalogResponse {
  vaults: LiveVaultItem[];
  summary: {
    totalTvlUsd: number;
    averageApyPct: number;
    activeVaultCount: number;
    recordedTradeCount: number;
    custodyLosses: number;
    strongroomBalanceEth: number;
    deskBalanceHbar: number;
    deskBalanceSauce: number;
    hbarUsd: number;
    sauceUsd: number;
    ethUsdRef: number;
    estimatedSlippageBps: number;
  };
  strongroom: StrongroomStatus | null;
  operations: VaultOperationRecord[];
  fetchedAtIso: string;
}

function resolveSkewGuardedSauceUsd(
  snapshot: Awaited<ReturnType<typeof fetchVerifiedMarketSnapshot>> | null,
  hbarUsd: number,
): number {
  const rawSauceUsd = snapshot?.sauceUsd ?? 0;
  const quotedDefaultOut = snapshot?.quotedSauceOutForDefaultSwap ?? 0;
  const unitSaucePerHbar =
    quotedDefaultOut > 0 && Number.isFinite(quotedDefaultOut) ? quotedDefaultOut / 0.2 : 0;
  const impliedSauceUsd =
    unitSaucePerHbar > 0 && hbarUsd > 0 ? hbarUsd / unitSaucePerHbar : 0;

  if (impliedSauceUsd > 0 && Number.isFinite(impliedSauceUsd)) {
    if (
      rawSauceUsd <= 0 ||
      rawSauceUsd > impliedSauceUsd * 2 ||
      rawSauceUsd < impliedSauceUsd * 0.5
    ) {
      return Number(impliedSauceUsd.toFixed(6));
    }
  }
  return rawSauceUsd > 0 ? Number(rawSauceUsd.toFixed(6)) : Number((hbarUsd / 50).toFixed(6));
}

export async function getLiveVaultCatalog(): Promise<LiveVaultCatalogResponse> {
  const manifest = loadManifest();
  const state = loadMarketplaceState();
  const parentDomain = manifest.ens.parentDomain ?? 'livery.eth';
  const deskId =
    process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId;
  const alphaId =
    process.env.ALPHA_SCOUT_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.alpha?.accountId;
  const atlasId =
    process.env.ATLAS_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.atlas?.accountId;

  const [strongroom, snapshot, deskInfo, deskTokens, alphaInfo, atlasInfo] = await Promise.all([
    getStrongroomStatus().catch(() => null),
    fetchVerifiedMarketSnapshot().catch(() => null),
    deskId ? getMirrorAccountInfo(deskId).catch(() => null) : Promise.resolve(null),
    deskId ? getMirrorAccountTokens(deskId).catch(() => []) : Promise.resolve([]),
    alphaId ? getMirrorAccountInfo(alphaId).catch(() => null) : Promise.resolve(null),
    atlasId ? getMirrorAccountInfo(atlasId).catch(() => null) : Promise.resolve(null),
  ]);

  const hbarUsd = snapshot?.hbarUsd ?? 0.2;
  const sauceUsd = resolveSkewGuardedSauceUsd(snapshot, hbarUsd);
  const deskHbar = deskInfo ? tinybarsToHbarNumber(deskInfo.balanceTinybars) : 0;
  const alphaHbar = alphaInfo ? tinybarsToHbarNumber(alphaInfo.balanceTinybars) : 0;
  const atlasHbar = atlasInfo ? tinybarsToHbarNumber(atlasInfo.balanceTinybars) : 0;
  const sauceRaw =
    deskTokens.find((t) => t.tokenId === HEDERA_TESTNET.tokens.SAUCE.entityId)?.balance ?? 0n;
  const deskSauce = Number(sauceRaw) / 1e6;
  const strongroomEth = strongroom ? Number(strongroom.governedBalanceEth) : 0;
  const recordedTrades = strongroom?.recordedTradeCount ?? 0;

  const vaults: LiveVaultItem[] = VAULT_CONFIGS.map((cfg) => {
    const pos: VaultPosition = state.vaultPositions[cfg.id] ?? {
      vaultId: cfg.id,
      asset: cfg.asset,
      shareSymbol: cfg.shareSymbol,
      depositedAmount: 0,
      shares: 0,
      accruedYield: 0,
      updatedAtIso: state.updatedAtIso,
    };

    const managers: LiveVaultManager[] = cfg.managerLabels.map((lbl) => {
      const p = getAgentProfile(lbl);
      const mAgent = manifest.ens.agents[lbl];
      return {
        label: lbl,
        ensName: mAgent?.ensName ?? `${lbl}.${parentDomain}`,
        creatorName: p.creatorName,
        creatorHandle: p.creatorHandle,
        avatarUrl: p.avatarUrl,
        maxSlippageBps: cfg.maxSlippageBps,
        status: mAgent?.status ?? 'ACTIVE_LIVERY',
      };
    });

    if (cfg.id === 'base-eth-guarded') {
      const totalEth = Number(Math.max(strongroomEth, pos.depositedAmount).toFixed(6));
      const tvlUsd = Number((totalEth * APPROX_ETH_USD_FALLBACK).toFixed(2));
      const contractAddr =
        strongroom?.governedAccountAddress ??
        manifest.vault.governedAccountAddress ??
        BASE_SEPOLIA.bloxchain.basicFactory;
      const selector = strongroom?.allowedSelector ?? '0x6583726c';
      return {
        id: cfg.id,
        slug: cfg.id,
        name: cfg.name,
        subtitle: cfg.subtitle,
        network: cfg.network,
        chainId: cfg.chainId,
        asset: cfg.asset,
        secondaryAsset: cfg.secondaryAsset,
        pair: cfg.pair,
        shareSymbol: cfg.shareSymbol,
        sharePrice: cfg.sharePrice,
        apyPct: cfg.apyPct,
        netApyPct: cfg.apyPct,
        maxSlippageBps: cfg.maxSlippageBps,
        perTxCapLabel: cfg.perTxCapLabel,
        maxValueCapEth: strongroom?.maxValueCapEth ?? formatEther(BASE_SEPOLIA.maxValueCapWei),
        featured: cfg.featured,
        status: 'ACTIVE',
        liveBalanceNative: totalEth,
        liveBalanceLabel: `${totalEth.toFixed(4)} ETH`,
        sauceBalance: 0,
        tvlUsd,
        recordedTradeCount: recordedTrades,
        contractAddress: contractAddr,
        settlementVaultAddress:
          strongroom?.settlementVaultAddress ?? manifest.vault.settlementVaultAddress ?? null,
        allowedSelector: selector,
        explorerUrl: baseSepoliaAddressUrl(contractAddr as Address),
        bannerUrl: cfg.bannerUrl,
        managers,
        permissions: [
          {
            action: 'Execute bounded swap',
            caller: 'Elena Vance, Marcus Chen',
            limit: `Max ${strongroom?.maxValueCapEth ?? '0.001'} ETH · 1.0% slippage`,
            selector,
            allowed: true,
          },
          {
            action: 'Deposit & mint shares',
            caller: 'Any connected wallet',
            limit: 'Issues proportional lvETH',
            allowed: true,
          },
          {
            action: 'Withdraw principal',
            caller: 'Depositor owner wallet only',
            limit: 'Returns directly to owner wallet',
            allowed: true,
          },
          {
            action: 'External token transfer',
            caller: 'All trading agents',
            limit: 'Direct withdrawal disabled on-chain',
            allowed: false,
          },
        ],
        navHistory30d: [...cfg.navHistory30d],
        userPosition: { ...pos },
      };
    }

    if (cfg.id === 'hbar-sauce-momentum') {
      const totalHbar = Number(
        Math.max(deskHbar + alphaHbar + atlasHbar, pos.depositedAmount).toFixed(4),
      );
      const tvlUsd = Number((totalHbar * hbarUsd + deskSauce * sauceUsd).toFixed(2));
      const poolEntity = HEDERA_TESTNET.contracts.whbarSauceV2Pool.entityId;
      return {
        id: cfg.id,
        slug: cfg.id,
        name: cfg.name,
        subtitle: cfg.subtitle,
        network: cfg.network,
        chainId: cfg.chainId,
        asset: cfg.asset,
        secondaryAsset: cfg.secondaryAsset,
        pair: cfg.pair,
        shareSymbol: cfg.shareSymbol,
        sharePrice: cfg.sharePrice,
        apyPct: cfg.apyPct,
        netApyPct: cfg.apyPct,
        maxSlippageBps: cfg.maxSlippageBps,
        perTxCapLabel: cfg.perTxCapLabel,
        maxValueCapEth: null,
        featured: cfg.featured,
        status: 'ACTIVE',
        liveBalanceNative: totalHbar,
        liveBalanceLabel: `${totalHbar.toFixed(2)} HBAR`,
        sauceBalance: Number(deskSauce.toFixed(4)),
        tvlUsd,
        recordedTradeCount: manifest.latestRounds.length,
        contractAddress: HEDERA_TESTNET.contracts.whbarSauceV2Pool.evmAddress,
        settlementVaultAddress: deskId ?? null,
        allowedSelector: null,
        explorerUrl: hashScanContractUrl(poolEntity),
        bannerUrl: cfg.bannerUrl,
        managers,
        permissions: [
          {
            action: 'SaucerSwap WHBAR to SAUCE',
            caller: 'Amara Okafor, Elena Vance',
            limit: 'Max 1.5% slippage verified by Skeptic',
            allowed: true,
          },
          {
            action: 'Supra price check',
            caller: 'Skeptic Auditor',
            limit: 'Feed freshness under 120s',
            allowed: true,
          },
          {
            action: 'Withdraw principal',
            caller: 'Depositor owner wallet only',
            limit: 'Instant redemption with zero lockup',
            allowed: true,
          },
          {
            action: 'Arbitrary external transfer',
            caller: 'All trading agents',
            limit: 'Blocked by account spend policy',
            allowed: false,
          },
        ],
        navHistory30d: [...cfg.navHistory30d],
        userPosition: { ...pos },
      };
    }

    // delta-neutral-spread
    const spreadHbar = Number(
      Math.max(Math.max(0, deskHbar * 0.4), pos.depositedAmount).toFixed(4),
    );
    const tvlUsd = Number((spreadHbar * hbarUsd).toFixed(2));
    return {
      id: cfg.id,
      slug: cfg.id,
      name: cfg.name,
      subtitle: cfg.subtitle,
      network: cfg.network,
      chainId: cfg.chainId,
      asset: cfg.asset,
      secondaryAsset: cfg.secondaryAsset,
      pair: cfg.pair,
      shareSymbol: cfg.shareSymbol,
      sharePrice: cfg.sharePrice,
      apyPct: cfg.apyPct,
      netApyPct: cfg.apyPct,
      maxSlippageBps: cfg.maxSlippageBps,
      perTxCapLabel: cfg.perTxCapLabel,
      maxValueCapEth: null,
      featured: cfg.featured,
      status: 'ACTIVE',
      liveBalanceNative: spreadHbar,
      liveBalanceLabel: `${spreadHbar.toFixed(2)} HBAR`,
      sauceBalance: 0,
      tvlUsd,
      recordedTradeCount: Math.max(0, manifest.latestRounds.length),
      contractAddress: HEDERA_TESTNET.contracts.supraStorage,
      settlementVaultAddress: deskId ?? null,
      allowedSelector: null,
      explorerUrl: hashScanContractUrl(HEDERA_TESTNET.contracts.supraStorage),
      bannerUrl: cfg.bannerUrl,
      managers,
      permissions: [
        {
          action: 'Hedged spread rebalance',
          caller: 'Lukas Meyer (desk.livery.eth)',
          limit: 'Max 0.75% slippage vs Supra S-Value',
          allowed: true,
        },
        {
          action: 'Withdraw principal',
          caller: 'Depositor owner wallet only',
          limit: 'Instant redemption',
          allowed: true,
        },
        {
          action: 'Unhedged directional leverage',
          caller: 'All trading agents',
          limit: 'Disabled in agent constitution',
          allowed: false,
        },
      ],
      navHistory30d: [...cfg.navHistory30d],
      userPosition: { ...pos },
    };
  });

  const totalTvlUsd = Number(vaults.reduce((sum, v) => sum + v.tvlUsd, 0).toFixed(2));
  const averageApyPct = Number(
    (vaults.reduce((sum, v) => sum + v.apyPct, 0) / vaults.length).toFixed(1),
  );

  return {
    vaults,
    summary: {
      totalTvlUsd,
      averageApyPct,
      activeVaultCount: vaults.length,
      recordedTradeCount: recordedTrades,
      custodyLosses: 0,
      strongroomBalanceEth: Number(strongroomEth.toFixed(6)),
      deskBalanceHbar: Number(deskHbar.toFixed(4)),
      deskBalanceSauce: Number(deskSauce.toFixed(4)),
      hbarUsd,
      sauceUsd,
      ethUsdRef: APPROX_ETH_USD_FALLBACK,
      estimatedSlippageBps: snapshot?.estimatedSlippageBps ?? 32,
    },
    strongroom,
    operations: state.vaultOperations.slice(0, 25),
    fetchedAtIso: new Date().toISOString(),
  };
}

export interface ExecuteVaultOperationInput {
  type: 'DEPOSIT' | 'WITHDRAW';
  vaultId: string;
  amount: number;
  asset?: 'ETH' | 'HBAR' | 'SAUCE' | 'USDC';
  userAddress?: string;
  walletTxHash?: string;
}

export async function executeLiveVaultOperation(rawInput: ExecuteVaultOperationInput): Promise<{
  ok: true;
  operation: VaultOperationRecord;
  position: VaultPosition;
  receipt?: VaultGuardrailReceipt;
  explorerUrl: string;
}> {
  const parsed = VaultOperationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new MarketplaceApiError(
      400,
      'InvalidVaultOperation',
      parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
    );
  }

  const input = parsed.data;
  const vaultCfg = VAULT_CONFIGS.find((v) => v.id === input.vaultId);
  if (!vaultCfg) {
    throw new MarketplaceApiError(404, 'VaultNotFound', `Unknown vaultId "${input.vaultId}".`);
  }

  const state = loadMarketplaceState();
  const prevPos: VaultPosition = state.vaultPositions[vaultCfg.id] ?? {
    vaultId: vaultCfg.id,
    asset: input.asset ?? vaultCfg.asset,
    shareSymbol: vaultCfg.shareSymbol,
    depositedAmount: 0,
    shares: 0,
    accruedYield: 0,
    updatedAtIso: new Date().toISOString(),
  };

  const totalAvailable = Number((prevPos.depositedAmount + prevPos.accruedYield).toFixed(8));
  if (input.type === 'WITHDRAW' && input.amount > totalAvailable + 1e-8) {
    throw new MarketplaceApiError(
      400,
      'InsufficientVaultBalance',
      `Requested withdrawal ${input.amount} ${vaultCfg.asset} exceeds available position ${totalAvailable} ${vaultCfg.asset}.`,
    );
  }

  let txHash: string;
  let blockNumber = '0';
  let chainId: number = vaultCfg.chainId;
  let explorerUrl: string;
  let source: 'WALLET_TX' | 'BLOXCHAIN_STRONGROOM' | 'HEDERA_HCS_SETTLEMENT';
  let vaultReceipt: VaultGuardrailReceipt | undefined;
  let hcsTopicId: string | undefined;
  let hcsSequenceNumber: number | undefined;

  const manifest = loadManifest();

  if (input.walletTxHash) {
    const hash = input.walletTxHash as Hex;
    const duplicate = state.vaultOperations.some(
      (op) => op.txHash.toLowerCase() === hash.toLowerCase(),
    );
    if (duplicate) {
      throw new MarketplaceApiError(
        409,
        'DuplicateWalletTransaction',
        `Wallet transaction ${hash} has already been recorded for a vault operation.`,
      );
    }

    source = 'WALLET_TX';
    const isHederaVault = vaultCfg.chainId === HEDERA_TESTNET.chainId;
    const rpcClient = isHederaVault ? createHederaPublicClient() : createBaseSepoliaPublicClient();

    const [receipt, tx] = await Promise.all([
      rpcClient.waitForTransactionReceipt({ hash, timeout: 18_000 }).catch(() => null),
      rpcClient.getTransaction({ hash }).catch(() => null),
    ]);

    if (!receipt || !tx) {
      throw new MarketplaceApiError(
        400,
        'TransactionReceiptNotFound',
        `Could not verify transaction ${hash} on ${isHederaVault ? 'Hedera Testnet (296)' : 'Base Sepolia (84532)'} RPC.`,
      );
    }
    if (receipt.status !== 'success') {
      throw new MarketplaceApiError(
        400,
        'TransactionReverted',
        `Wallet transaction ${hash} reverted on-chain.`,
      );
    }

    const allowedTargets = new Set<string>();
    if (isHederaVault) {
      allowedTargets.add(HEDERA_TESTNET.contracts.whbarSauceV2Pool.evmAddress.toLowerCase());
      allowedTargets.add(HEDERA_TESTNET.contracts.supraStorage.toLowerCase());
      if (manifest.hedera.accounts.desk?.evmAddress) {
        allowedTargets.add(manifest.hedera.accounts.desk.evmAddress.toLowerCase());
      }
      if (manifest.hedera.accounts.sandboxDesk?.evmAddress) {
        allowedTargets.add(manifest.hedera.accounts.sandboxDesk.evmAddress.toLowerCase());
      }
      const deskAcctId =
        process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId;
      if (deskAcctId) {
        const lz = AccountId.fromString(deskAcctId).toEvmAddress().toLowerCase();
        allowedTargets.add(lz.startsWith('0x') ? lz : `0x${lz}`);
      }
    } else {
      for (const candidate of [
        manifest.vault.governedAccountAddress,
        manifest.vault.settlementVaultAddress,
        process.env.BLOXCHAIN_GOVERNED_ACCOUNT_ADDRESS?.trim(),
        process.env.BLOXCHAIN_ALLOWED_TARGET_ADDRESS?.trim(),
      ]) {
        if (candidate && /^0x[a-fA-F0-9]{40}$/.test(candidate)) {
          allowedTargets.add(candidate.toLowerCase());
        }
      }
    }

    if (!tx.to || !allowedTargets.has(tx.to.toLowerCase())) {
      throw new MarketplaceApiError(
        400,
        'InvalidTransactionTarget',
        `Transaction recipient ${tx.to ?? 'contract-creation'} does not match an authorized ${vaultCfg.name} vault address.`,
      );
    }
    if (tx.value <= 0n) {
      throw new MarketplaceApiError(
        400,
        'ZeroValueTransaction',
        `Wallet transaction ${hash} transferred 0 native value.`,
      );
    }
    if (input.userAddress && /^0x[a-fA-F0-9]{40}$/.test(input.userAddress.trim())) {
      if (tx.from.toLowerCase() !== input.userAddress.trim().toLowerCase()) {
        throw new MarketplaceApiError(
          400,
          'TransactionSenderMismatch',
          `Transaction sender ${tx.from} does not match supplied userAddress ${input.userAddress.trim()}.`,
        );
      }
    }

    txHash = hash;
    blockNumber = receipt.blockNumber.toString();
    chainId = vaultCfg.chainId;
    explorerUrl = isHederaVault ? hashScanTxUrl(hash) : baseSepoliaTxUrl(hash);
  } else if (vaultCfg.chainId === HEDERA_TESTNET.chainId) {
    // Execute a genuine Hedera Testnet (Chain 296) HBAR micro-settlement + HCS vault stamp
    source = 'HEDERA_HCS_SETTLEMENT';
    const cfg = parseEnvConfig();
    const operatorId = cfg.hederaOperatorAccountId || manifest.hedera.operatorAccountId;
    const operatorPk = cfg.hederaOperatorPrivateKey;
    const deskId =
      process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId;
    const deskPk = process.env.DESK_HEDERA_PRIVATE_KEY?.trim();
    const topicId = manifest.hedera.topics.auditedLedger || manifest.hedera.topics.sandbox;

    if (!operatorId || !operatorPk || !deskId || !topicId) {
      throw new MarketplaceApiError(
        503,
        'HederaVaultNotConfigured',
        'Hedera operator/desk accounts and HCS topic are required for live Chain 296 vault settlement.',
      );
    }

    const useDeskSender = input.type === 'WITHDRAW' && Boolean(deskPk);
    const senderId = useDeskSender ? deskId : operatorId;
    const senderPk = useDeskSender ? deskPk! : operatorPk;
    const receiverId = useDeskSender ? operatorId : deskId;
    const requestedTiny = hbarToTinybars(Math.min(input.amount, 0.1).toFixed(8));
    const microTinybars =
      requestedTiny < 100_000n
        ? 100_000n
        : requestedTiny > 10_000_000n
          ? 10_000_000n
          : requestedTiny;

    const hederaRes = await hederaVaultTxMutex.run(async () => {
      const client = createHederaEcdsaClient(senderId, senderPk);
      try {
        let settlementTxId: string;
        if (senderId !== receiverId) {
          const transferResp = await new TransferTransaction()
            .addHbarTransfer(
              AccountId.fromString(senderId),
              Hbar.fromTinybars((-microTinybars).toString()),
            )
            .addHbarTransfer(
              AccountId.fromString(receiverId),
              Hbar.fromTinybars(microTinybars.toString()),
            )
            .setTransactionMemo(`Livery ${input.type} ${vaultCfg.id}`.slice(0, 96))
            .execute(client);
          await transferResp.getReceipt(client);
          settlementTxId = transferResp.transactionId.toString();
        } else {
          settlementTxId = '';
        }

        const stamp = await appendHcsJsonEnvelope(client, topicId, {
          event: 'HEDERA_VAULT_OPERATION',
          type: input.type,
          vaultId: vaultCfg.id,
          vaultName: vaultCfg.name,
          amount: input.amount,
          asset: vaultCfg.asset,
          microSettlementTinybars: microTinybars.toString(),
          settlementTxId: settlementTxId || null,
          userAddress: input.userAddress ?? null,
          timestampIso: new Date().toISOString(),
        });

        const finalTxId = settlementTxId || stamp.transactionId || `${senderId}@${Date.now()}`;
        return {
          txId: finalTxId,
          topicId: stamp.topicId,
          seq: stamp.sequenceNumber,
        };
      } finally {
        client.close();
      }
    });

    txHash = hederaRes.txId;
    blockNumber = String(hederaRes.seq);
    hcsTopicId = hederaRes.topicId;
    hcsSequenceNumber = hederaRes.seq;
    chainId = HEDERA_TESTNET.chainId;
    explorerUrl = hashScanTxUrl(hederaRes.txId);
  } else {
    // Base Sepolia (Chain 84532) Bloxchain Strongroom settlement strictly for `base-eth-guarded`
    source = 'BLOXCHAIN_STRONGROOM';
    const opTag = `vault_${input.type.toLowerCase()}_${vaultCfg.id}_${Date.now().toString(36)}`;
    const encodedAmountTinybars = BigInt(Math.max(1, Math.round(input.amount * 1e8)));
    const proof = await executeAllowedSettlement(opTag, encodedAmountTinybars);
    vaultReceipt = proof;
    txHash = proof.txHash;
    blockNumber = proof.blockNumber ?? '0';
    chainId = BASE_SEPOLIA.chainId;
    explorerUrl = proof.baseScanUrl;
  }

  const sharePrice = vaultCfg.sharePrice;
  const rawShares = Number((input.amount / sharePrice).toFixed(6));
  const nowIso = new Date().toISOString();

  let nextDeposited = prevPos.depositedAmount;
  let nextYield = prevPos.accruedYield;
  let nextShares = prevPos.shares;
  let sharesDelta = rawShares;

  if (input.type === 'DEPOSIT') {
    nextDeposited = Number((prevPos.depositedAmount + input.amount).toFixed(8));
    nextShares = Number((prevPos.shares + rawShares).toFixed(6));
    sharesDelta = rawShares;
  } else {
    // Draw yield first, then principal so "yield only" withdrawals preserve principal cleanly
    const fromYield = Math.min(prevPos.accruedYield, input.amount);
    const fromPrincipal = Math.max(0, input.amount - fromYield);
    nextYield = Number(Math.max(0, prevPos.accruedYield - fromYield).toFixed(8));
    nextDeposited = Number(Math.max(0, prevPos.depositedAmount - fromPrincipal).toFixed(8));
    nextShares = Number(Math.max(0, (nextDeposited + nextYield) / sharePrice).toFixed(6));
    sharesDelta = -rawShares;
  }

  const nextPos: VaultPosition = {
    vaultId: vaultCfg.id,
    asset: input.asset ?? vaultCfg.asset,
    shareSymbol: vaultCfg.shareSymbol,
    depositedAmount: nextDeposited,
    shares: nextShares,
    accruedYield: nextYield,
    updatedAtIso: nowIso,
    userAddress: input.userAddress ?? prevPos.userAddress,
  };

  const operation: VaultOperationRecord = {
    id: `vop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type: input.type,
    vaultId: vaultCfg.id,
    vaultName: vaultCfg.name,
    amount: input.amount,
    asset: nextPos.asset,
    sharesDelta,
    userAddress: input.userAddress,
    source,
    chainId,
    txHash,
    blockNumber,
    ...(hcsTopicId ? { hcsTopicId } : {}),
    ...(hcsSequenceNumber !== undefined ? { hcsSequenceNumber } : {}),
    status: 'CONFIRMED',
    explorerUrl,
    timestampIso: nowIso,
  };

  state.vaultPositions[vaultCfg.id] = nextPos;
  state.vaultOperations.unshift(operation);
  if (state.vaultOperations.length > 100) state.vaultOperations.length = 100;
  saveMarketplaceState(state);

  if (source !== 'BLOXCHAIN_STRONGROOM') {
    sseHub.broadcast('VAULT_GUARDRAIL', {
      event: source === 'HEDERA_HCS_SETTLEMENT' ? 'HEDERA_VAULT_OPERATION' : 'WALLET_VAULT_OPERATION',
      operation,
    });
  }

  return {
    ok: true,
    operation,
    position: nextPos,
    ...(vaultReceipt ? { receipt: vaultReceipt } : {}),
    explorerUrl,
  };
}

export interface PortfolioOrchestratorLike {
  getRounds: () => RoundAuditBundle[];
}

export async function getLivePortfolio(
  params: { evmAddress?: string; hederaAccountId?: string },
  orchestrator: PortfolioOrchestratorLike,
) {
  const manifest = loadManifest();
  const state = loadMarketplaceState();
  const parentDomain = manifest.ens.parentDomain ?? 'livery.eth';

  const resolvedHederaId =
    (params.hederaAccountId && /^\d+\.\d+\.\d+$/.test(params.hederaAccountId.trim())
      ? params.hederaAccountId.trim()
      : undefined) ||
    process.env.DESK_HEDERA_ACCOUNT_ID?.trim() ||
    manifest.hedera.accounts.desk?.accountId ||
    manifest.hedera.operatorAccountId ||
    '';

  const resolvedEvmAddress: Address | null =
    params.evmAddress && /^0x[a-fA-F0-9]{40}$/.test(params.evmAddress.trim())
      ? (params.evmAddress.trim() as Address)
      : null;

  const baseClient = createBaseSepoliaPublicClient();
  const [mirrorInfo, mirrorTokens, baseEthWei, snapshot] = await Promise.all([
    resolvedHederaId ? getMirrorAccountInfo(resolvedHederaId).catch(() => null) : Promise.resolve(null),
    resolvedHederaId
      ? getMirrorAccountTokens(resolvedHederaId).catch(() => [])
      : Promise.resolve([]),
    resolvedEvmAddress
      ? baseClient.getBalance({ address: resolvedEvmAddress }).catch(() => 0n)
      : Promise.resolve(0n),
    fetchVerifiedMarketSnapshot().catch(() => null),
  ]);

  const hbarUsd = snapshot?.hbarUsd ?? 0.2;
  const sauceUsd = resolveSkewGuardedSauceUsd(snapshot, hbarUsd);
  const hbarBalance = mirrorInfo ? Number(tinybarsToHbarNumber(mirrorInfo.balanceTinybars).toFixed(4)) : 0;
  const sauceRaw =
    mirrorTokens.find((t) => t.tokenId === HEDERA_TESTNET.tokens.SAUCE.entityId)?.balance ?? 0n;
  const whbarRaw =
    mirrorTokens.find((t) => t.tokenId === HEDERA_TESTNET.tokens.WHBAR.entityId)?.balance ?? 0n;
  const sauceBalance = Number((Number(sauceRaw) / 1e6).toFixed(4));
  const whbarBalance = Number((Number(whbarRaw) / 1e8).toFixed(4));
  const ethBalance = Number(Number(formatEther(baseEthWei)).toFixed(6));

  const liquidUsd = Number(
    (
      (hbarBalance + whbarBalance) * hbarUsd +
      sauceBalance * sauceUsd +
      ethBalance * APPROX_ETH_USD_FALLBACK
    ).toFixed(2),
  );

  const vaultPositions = VAULT_CONFIGS.map((vc) => {
    const pos = state.vaultPositions[vc.id] ?? {
      vaultId: vc.id,
      asset: vc.asset,
      shareSymbol: vc.shareSymbol,
      depositedAmount: 0,
      shares: 0,
      accruedYield: 0,
      updatedAtIso: state.updatedAtIso,
    };
    const totalNative = pos.depositedAmount + pos.accruedYield;
    const unitUsd = vc.asset === 'ETH' ? APPROX_ETH_USD_FALLBACK : hbarUsd;
    return {
      ...pos,
      vaultName: vc.name,
      network: vc.network,
      chainId: vc.chainId,
      apyPct: vc.apyPct,
      maxSlippageBps: vc.maxSlippageBps,
      usdValue: Number((totalNative * unitUsd).toFixed(2)),
      yieldUsd: Number((pos.accruedYield * unitUsd).toFixed(2)),
    };
  });

  const vaultsUsd = Number(vaultPositions.reduce((s, p) => s + p.usdValue, 0).toFixed(2));
  const netYieldUsd = Number(vaultPositions.reduce((s, p) => s + p.yieldUsd, 0).toFixed(2));
  const totalEquityUsd = Number((liquidUsd + vaultsUsd).toFixed(2));

  const rounds = orchestrator.getRounds();
  const protectedVetoesCount = rounds.filter((r) => r.skepticVerdict.decision === 'VETOED').length;

  // Real per-agent creator 85% / 15% royalty breakdown derived from RoundAuditBundle history
  const royaltyMap = new Map<
    string,
    {
      label: string;
      ensName: string;
      creatorName: string;
      creatorHandle: string;
      avatarUrl: string;
      status: string;
      erc8004AgentId: string;
      callFeeHbar: number;
      callsSold: number;
      approvedCalls: number;
      grossHbar: number;
      creatorRoyaltyHbar: number;
      protocolFeeHbar: number;
      creatorSharePct: number;
      protocolSharePct: number;
    }
  >();

  for (const label of manifest.ens.roster) {
    const agent = manifest.ens.agents[label];
    if (!agent || agent.role === 'SKEPTIC_AUDITOR') continue;
    const prof = getAgentProfile(label);
    royaltyMap.set(label, {
      label,
      ensName: agent.ensName,
      creatorName: prof.creatorName,
      creatorHandle: prof.creatorHandle,
      avatarUrl: prof.avatarUrl,
      status: agent.status,
      erc8004AgentId: agent.erc8004AgentId ?? '0',
      callFeeHbar: agent.status === 'ACTIVE_LIVERY' ? prof.feeHbar : 0,
      callsSold: 0,
      approvedCalls: 0,
      grossHbar: 0,
      creatorRoyaltyHbar: 0,
      protocolFeeHbar: 0,
      creatorSharePct: prof.creatorSharePct,
      protocolSharePct: prof.protocolSharePct,
    });
  }

  const recentPayouts: Array<{
    roundId: string;
    agentEns: string;
    agentLabel: string;
    creatorName: string;
    payerAccountId: string;
    grossHbar: number;
    creatorRoyaltyHbar: number;
    protocolFeeHbar: number;
    txId: string;
    hashScanUrl: string;
    timestampIso: string;
    decision: 'APPROVED' | 'VETOED';
  }> = [];

  for (const r of rounds) {
    const revHbar = tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars));
    const winEns = r.skepticVerdict.winningScoutEns.toLowerCase();
    const winLabel = winEns.split('.')[0] ?? 'alpha';
    const entry = royaltyMap.get(winLabel);
    const sharePct = entry?.creatorSharePct ?? CREATOR_ROYALTY_SHARE_PCT;
    const creatorCut = Number((revHbar * (sharePct / 100)).toFixed(6));
    const guildCut = Number((revHbar - creatorCut).toFixed(6));

    if (entry) {
      entry.callsSold += 1;
      if (r.skepticVerdict.decision === 'APPROVED') entry.approvedCalls += 1;
      entry.grossHbar = Number((entry.grossHbar + revHbar).toFixed(6));
      entry.creatorRoyaltyHbar = Number((entry.creatorRoyaltyHbar + creatorCut).toFixed(6));
      entry.protocolFeeHbar = Number((entry.protocolFeeHbar + guildCut).toFixed(6));
    }

    recentPayouts.push({
      roundId: r.roundId,
      agentEns: r.skepticVerdict.winningScoutEns,
      agentLabel: winLabel,
      creatorName: entry?.creatorName ?? getAgentProfile(winLabel).creatorName,
      payerAccountId: r.x402Handshake.payerAccountId,
      grossHbar: Number(revHbar.toFixed(6)),
      creatorRoyaltyHbar: creatorCut,
      protocolFeeHbar: guildCut,
      txId: r.x402Handshake.settlementTxId,
      hashScanUrl: r.x402Handshake.hashScanSettlementUrl,
      timestampIso: r.completedAtIso,
      decision: r.skepticVerdict.decision,
    });
  }

  const creatorAgents = Array.from(royaltyMap.values());
  const lifetimeRoyaltiesHbar = Number(
    creatorAgents.reduce((s, a) => s + a.creatorRoyaltyHbar, 0).toFixed(6),
  );
  const protocolFeesHbar = Number(
    creatorAgents.reduce((s, a) => s + a.protocolFeeHbar, 0).toFixed(6),
  );
  const totalCallsSold = rounds.length;
  const standardFeeHbar = tinybarsToHbarNumber(GUILD_ECONOMICS_TINYBARS.externalCallStandard);

  const signalHistory = rounds.slice(0, 25).map((r) => {
    const winLabel = r.skepticVerdict.winningScoutEns.split('.')[0]?.toLowerCase() ?? 'alpha';
    const prof = getAgentProfile(winLabel);
    return {
      roundId: r.roundId,
      roundNumber: r.roundNumber,
      agentEns: r.skepticVerdict.winningScoutEns,
      agentLabel: winLabel,
      creatorName: prof.creatorName,
      avatarUrl: prof.avatarUrl,
      action: r.execution.finalAction,
      decision: r.skepticVerdict.decision,
      reasonCode: r.skepticVerdict.reasonCode,
      feeHbar: Number(tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars)).toFixed(4)),
      amountInHbar: r.execution.amountInHbar,
      amountOutSauce: r.execution.amountOutSauce,
      observedSlippageBps: r.skepticVerdict.observedSlippageBps,
      appliedMaxSlippageBps: r.skepticVerdict.appliedMaxSlippageBps,
      routerUsed: r.execution.routerUsed,
      swapTxId: r.execution.swapTxId,
      swapExplorerUrl: r.execution.saucerSwapTxUrl,
      x402TxId: r.x402Handshake.settlementTxId,
      x402ExplorerUrl: r.x402Handshake.hashScanSettlementUrl,
      hcsTopicId: r.execution.hcsLedgerTopicId,
      hcsSeq: r.execution.hcsLedgerSeq,
      hcsExplorerUrl: r.execution.hcsLedgerUrl,
      bloxchainVaultTxHash: r.execution.bloxchainVaultTxHash,
      completedAtIso: r.completedAtIso,
    };
  });

  // Cumulative royalty curve anchored strictly to real chronological rounds
  const chronoRounds = [...rounds].reverse();
  let runningRoyalty = 0;
  const royaltyCurve = chronoRounds.map((r) => {
    const rev = tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars));
    runningRoyalty = Number((runningRoyalty + rev * 0.85).toFixed(6));
    return {
      label: `#${r.roundNumber}`,
      timestampIso: r.completedAtIso,
      cumulativeHbar: runningRoyalty,
    };
  });

  return {
    parentDomain,
    accounts: {
      hederaAccountId: resolvedHederaId,
      hederaExplorerUrl: resolvedHederaId ? hashScanAccountUrl(resolvedHederaId) : null,
      evmAddress: resolvedEvmAddress,
      evmExplorerUrl: resolvedEvmAddress ? baseSepoliaAddressUrl(resolvedEvmAddress) : null,
    },
    balances: {
      hbar: hbarBalance,
      whbar: whbarBalance,
      sauce: sauceBalance,
      eth: ethBalance,
      hbarUsd,
      sauceUsd,
      ethUsdRef: APPROX_ETH_USD_FALLBACK,
      liquidUsd,
      vaultsUsd,
      netYieldUsd,
      totalEquityUsd,
    },
    vaultPositions,
    vaultOperations: state.vaultOperations.slice(0, 30),
    signalHistory,
    roundsCount: rounds.length,
    protectedVetoesCount,
    creator: {
      payoutAccountId: resolvedHederaId,
      lifetimeRoyaltiesHbar,
      protocolFeesHbar,
      totalGrossHbar: Number((lifetimeRoyaltiesHbar + protocolFeesHbar).toFixed(6)),
      totalCallsSold,
      standardCallFeeHbar: standardFeeHbar,
      payoutPerCallHbar: Number((standardFeeHbar * 0.85).toFixed(6)),
      creatorSharePct: CREATOR_ROYALTY_SHARE_PCT,
      protocolSharePct: PROTOCOL_GUILD_SHARE_PCT,
      agents: creatorAgents,
      recentPayouts: recentPayouts.slice(0, 20),
      royaltyCurve,
    },
    fetchedAtIso: new Date().toISOString(),
  };
}
