'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BASE_SEPOLIA,
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  hashScanContractUrl,
  hashScanTxUrl,
  shortenHex,
} from '@livery/shared/browser';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import { GlobalFooter } from '@/components/layout/GlobalFooter';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { SolarIcon, UuiIcon, Web3Icon, type Web3BrandName } from '@/components/ui/LiveryIcons';
import {
  apiClient,
  type VaultItemDto,
  type VaultOperationRecord,
  type VaultOperationResponse,
  type VaultPositionDto,
} from '@/lib/api-client';
import { useMarketplace } from '@/lib/marketplace-store';
import { sendBaseSepoliaDeposit } from '@/lib/wallet-live';

type NetworkFilter = 'all' | 'hedera' | 'base';
type DrawerKind = 'deposit' | 'detail' | 'withdraw' | null;

interface VaultPermissionRow {
  action: string;
  caller: string;
  limit: string;
  selector?: string;
  allowed: boolean;
}

interface VaultManagerRow {
  label: string;
  ensName: string;
  creatorName: string;
  creatorHandle: string;
  avatarUrl: string;
  maxSlippageBps: number;
  status: string;
}

interface ExtendedVaultPosition extends VaultPositionDto {
  shareSymbol?: string;
  accruedYield?: number;
}

interface RawLiveVault extends VaultItemDto {
  subtitle?: string;
  secondaryAsset?: 'SAUCE' | 'USDC' | null;
  pair?: string;
  shareSymbol?: string;
  sharePrice?: number;
  netApyPct?: number;
  perTxCapLabel?: string;
  featured?: boolean;
  liveBalanceNative?: number;
  liveBalanceLabel?: string;
  sauceBalance?: number;
  recordedTradeCount?: number;
  settlementVaultAddress?: string | null;
  allowedSelector?: string | null;
  bannerUrl?: string;
  managers?: VaultManagerRow[];
  permissions?: VaultPermissionRow[];
  navHistory30d?: number[];
  userPosition?: ExtendedVaultPosition | null;
}

interface NormalizedVault {
  id: string;
  name: string;
  subtitle: string;
  network: string;
  chainId: number;
  asset: 'ETH' | 'HBAR';
  secondaryAsset: 'SAUCE' | 'USDC' | null;
  shareSymbol: string;
  sharePrice: number;
  apyPct: number;
  tvlUsd: number;
  liveBalanceLabel: string;
  maxSlippageBps: number;
  perTxCapLabel: string;
  maxValueCapEth: string | null;
  featured: boolean;
  contractAddress: `0x${string}`;
  settlementVaultAddress: string | null;
  allowedSelector: string | null;
  explorerUrl: string;
  recordedTradeCount: number;
  navHistory: number[];
  managers: VaultManagerRow[];
  permissions: VaultPermissionRow[];
  position: {
    depositedAmount: number;
    accruedYield: number;
    shares: number;
    shareSymbol: string;
    updatedAtIso: string;
  };
}

interface RawVaultOperation extends VaultOperationRecord {
  vaultName?: string;
  source?: string;
  sharesDelta?: number;
  chainId?: number;
}

const DEFAULT_GOVERNED_VAULT: `0x${string}` = '0xB97758C473e4c7879C33a5647E2663Ef22BEc5c1';
const DEFAULT_SETTLEMENT_VAULT: `0x${string}` = '0x0be532da8f58e79059c1d1fec953067ad1860d05';

const FALLBACK_VAULTS: NormalizedVault[] = [
  {
    id: 'hbar-sauce-momentum',
    name: 'HBAR / SAUCE Momentum',
    subtitle: 'SaucerSwap V2 liquidity vault with automated slippage protection.',
    network: 'Hedera Hashgraph',
    chainId: 296,
    asset: 'HBAR',
    secondaryAsset: 'SAUCE',
    shareSymbol: 'lvSAUCE',
    sharePrice: 1.014,
    apyPct: 14.2,
    tvlUsd: 0,
    liveBalanceLabel: 'Syncing Hedera',
    maxSlippageBps: 150,
    perTxCapLabel: '1.5% max slippage',
    maxValueCapEth: null,
    featured: false,
    contractAddress: '0x000000000000000000000000000000000048e81d',
    settlementVaultAddress: '0.0.11758393',
    allowedSelector: null,
    explorerUrl: hashScanContractUrl('0.0.11758393'),
    recordedTradeCount: 3,
    navHistory: [1.0, 1.002, 1.001, 1.004, 1.005, 1.007, 1.008, 1.01, 1.011, 1.012, 1.013, 1.014],
    managers: [
      {
        label: 'atlas',
        ensName: 'atlas.livery.eth',
        creatorName: 'Amara Okafor',
        creatorHandle: '@amara.eth',
        avatarUrl: '/avatars/amara.jpg',
        maxSlippageBps: 150,
        status: 'ACTIVE_LIVERY',
      },
      {
        label: 'alpha',
        ensName: 'alpha.livery.eth',
        creatorName: 'Elena Vance',
        creatorHandle: '@elena.eth',
        avatarUrl: '/avatars/elena.jpg',
        maxSlippageBps: 150,
        status: 'ACTIVE_LIVERY',
      },
    ],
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
    position: {
      depositedAmount: 2.0,
      accruedYield: 0.042,
      shares: 1.972387,
      shareSymbol: 'lvSAUCE',
      updatedAtIso: '',
    },
  },
  {
    id: 'base-eth-guarded',
    name: 'Base ETH Guarded Vault',
    subtitle: 'Bloxchain BasicAccount vault with per-trade cap and selector allowlist.',
    network: 'Base Sepolia',
    chainId: 84532,
    asset: 'ETH',
    secondaryAsset: null,
    shareSymbol: 'lvETH',
    sharePrice: 1.004,
    apyPct: 9.8,
    tvlUsd: 0,
    liveBalanceLabel: 'Syncing Base',
    maxSlippageBps: 100,
    perTxCapLabel: '0.0010 ETH / tx · 1.0% slip',
    maxValueCapEth: '0.001',
    featured: true,
    contractAddress: DEFAULT_GOVERNED_VAULT,
    settlementVaultAddress: DEFAULT_SETTLEMENT_VAULT,
    allowedSelector: '0x6583726c',
    explorerUrl: baseSepoliaAddressUrl(DEFAULT_GOVERNED_VAULT),
    recordedTradeCount: 4,
    navHistory: [1.0, 1.0004, 1.0007, 1.0011, 1.0014, 1.0018, 1.0021, 1.0026, 1.0029, 1.0034, 1.0037, 1.004],
    managers: [
      {
        label: 'alpha',
        ensName: 'alpha.livery.eth',
        creatorName: 'Elena Vance',
        creatorHandle: '@elena.eth',
        avatarUrl: '/avatars/elena.jpg',
        maxSlippageBps: 100,
        status: 'ACTIVE_LIVERY',
      },
      {
        label: 'scout-3',
        ensName: 'scout-3.livery.eth',
        creatorName: 'Marcus Chen',
        creatorHandle: '@mchen.eth',
        avatarUrl: '/avatars/marcus.jpg',
        maxSlippageBps: 100,
        status: 'ACTIVE_LIVERY',
      },
    ],
    permissions: [
      {
        action: 'Execute bounded swap',
        caller: 'Elena Vance, Marcus Chen',
        limit: 'Max 0.001 ETH · 1.0% slippage',
        selector: '0x6583726c',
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
    position: {
      depositedAmount: 0.0005,
      accruedYield: 0.000012,
      shares: 0.000498,
      shareSymbol: 'lvETH',
      updatedAtIso: '',
    },
  },
  {
    id: 'delta-neutral-spread',
    name: 'Delta-Neutral Spread',
    subtitle: 'Supra oracle hedged spread vault targeting steady low-drawdown yield.',
    network: 'Hedera Hashgraph',
    chainId: 296,
    asset: 'HBAR',
    secondaryAsset: 'USDC',
    shareSymbol: 'lvSPREAD',
    sharePrice: 1.009,
    apyPct: 11.4,
    tvlUsd: 0,
    liveBalanceLabel: 'Syncing Hedera',
    maxSlippageBps: 75,
    perTxCapLabel: '0.75% max slippage',
    maxValueCapEth: null,
    featured: false,
    contractAddress: '0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0',
    settlementVaultAddress: '0.0.11758393',
    allowedSelector: null,
    explorerUrl: hashScanContractUrl('0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0'),
    recordedTradeCount: 3,
    navHistory: [1.0, 1.0008, 1.0015, 1.0023, 1.0031, 1.0039, 1.0047, 1.0056, 1.0064, 1.0073, 1.0081, 1.009],
    managers: [
      {
        label: 'desk',
        ensName: 'desk.livery.eth',
        creatorName: 'Lukas Meyer',
        creatorHandle: '@lukas.eth',
        avatarUrl: '/avatars/lukas.jpg',
        maxSlippageBps: 75,
        status: 'ACTIVE_LIVERY',
      },
    ],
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
    position: {
      depositedAmount: 0,
      accruedYield: 0,
      shares: 0,
      shareSymbol: 'lvSPREAD',
      updatedAtIso: '',
    },
  },
];

const NAV_DAY_LABELS = [
  'D1', 'D3', 'D6', 'D9', 'D12', 'D15', 'D18', 'D21', 'D24', 'D26', 'D28', 'D30',
];

function formatUsdCompact(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0.00';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 10_000) return `$${(val / 1_000).toFixed(1)}k`;
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatCapPercent(bps: number): string {
  const pct = bps / 100;
  return `${pct % 1 === 0 ? pct.toFixed(1) : pct.toString()}% cap`;
}

function formatNativeAmount(val: number, asset: 'ETH' | 'HBAR'): string {
  if (!Number.isFinite(val) || val <= 0) return asset === 'ETH' ? '0.0000' : '0.00';
  if (asset === 'ETH') return val < 0.001 ? val.toFixed(6).replace(/0+$/, '').replace(/\.$/, '') : val.toFixed(4);
  return val.toFixed(val >= 10 ? 2 : 4).replace(/0+$/, '').replace(/\.$/, '');
}

function getVaultBrandIcons(vault: NormalizedVault): Web3BrandName[] {
  if (vault.chainId === 84532) return ['Base', 'ETH'];
  if (vault.secondaryAsset === 'SAUCE') return ['Hedera', 'HBAR', 'SAUCE'];
  if (vault.secondaryAsset === 'USDC') return ['Hedera', 'HBAR', 'USDC'];
  return ['Hedera', 'HBAR'];
}

function normalizeVaultList(
  rawList: VaultItemDto[],
  positions: VaultPositionDto[],
): NormalizedVault[] {
  const posById = new Map<string, ExtendedVaultPosition>();
  for (const p of positions) {
    posById.set(p.vaultId, p as ExtendedVaultPosition);
  }

  if (rawList.length === 0) {
    return FALLBACK_VAULTS.map((fb) => {
      const p = posById.get(fb.id);
      if (!p) return fb;
      return {
        ...fb,
        position: {
          depositedAmount: p.depositedAmount ?? fb.position.depositedAmount,
          accruedYield: p.accruedYield ?? fb.position.accruedYield,
          shares: p.shares ?? fb.position.shares,
          shareSymbol: p.shareSymbol ?? fb.shareSymbol,
          updatedAtIso: p.updatedAtIso ?? fb.position.updatedAtIso,
        },
      };
    });
  }

  return rawList.map((item) => {
    const raw = item as RawLiveVault;
    const fb = FALLBACK_VAULTS.find((f) => f.id === raw.id) ?? FALLBACK_VAULTS[1]!;
    const asset: 'ETH' | 'HBAR' = raw.asset === 'ETH' ? 'ETH' : 'HBAR';
    const rawPos = (raw.userPosition ?? posById.get(raw.id)) as ExtendedVaultPosition | undefined;
    const rawNav =
      raw.navHistory30d && raw.navHistory30d.length >= 2
        ? raw.navHistory30d
        : raw.sparkline && raw.sparkline.length >= 2
          ? raw.sparkline
          : fb.navHistory;

    const managers: VaultManagerRow[] =
      raw.managers && raw.managers.length > 0
        ? raw.managers
        : raw.managerEns
          ? [
              {
                label: raw.managerLabel ?? raw.managerEns.split('.')[0] ?? 'alpha',
                ensName: raw.managerEns,
                creatorName: raw.managerName ?? fb.managers[0]?.creatorName ?? 'Elena Vance',
                creatorHandle: `@${raw.managerLabel ?? 'alpha'}.eth`,
                avatarUrl: raw.managerAvatar ?? fb.managers[0]?.avatarUrl ?? '/avatars/elena.jpg',
                maxSlippageBps: raw.maxSlippageBps ?? fb.maxSlippageBps,
                status: 'ACTIVE_LIVERY',
              },
            ]
          : fb.managers;

    const shareSymbol = raw.shareSymbol ?? raw.symbol ?? fb.shareSymbol;
    const contractAddr = (raw.contractAddress ?? fb.contractAddress) as `0x${string}`;

    return {
      id: raw.id,
      name: raw.name || fb.name,
      subtitle: raw.subtitle || raw.summary || fb.subtitle,
      network: raw.network || fb.network,
      chainId: raw.chainId || fb.chainId,
      asset,
      secondaryAsset: raw.secondaryAsset !== undefined ? raw.secondaryAsset : fb.secondaryAsset,
      shareSymbol,
      sharePrice: raw.sharePrice ?? fb.sharePrice,
      apyPct: raw.netApyPct ?? raw.apyPct ?? fb.apyPct,
      tvlUsd: typeof raw.tvlUsd === 'number' ? raw.tvlUsd : fb.tvlUsd,
      liveBalanceLabel:
        raw.liveBalanceLabel ??
        (typeof raw.tvlNative === 'number'
          ? `${formatNativeAmount(raw.tvlNative, asset)} ${asset}`
          : fb.liveBalanceLabel),
      maxSlippageBps: raw.maxSlippageBps ?? fb.maxSlippageBps,
      perTxCapLabel: raw.perTxCapLabel ?? fb.perTxCapLabel,
      maxValueCapEth: raw.maxValueCapEth ?? fb.maxValueCapEth,
      featured: raw.featured ?? raw.id === 'base-eth-guarded',
      contractAddress: contractAddr,
      settlementVaultAddress: raw.settlementVaultAddress ?? fb.settlementVaultAddress,
      allowedSelector: raw.allowedSelector ?? fb.allowedSelector,
      explorerUrl: raw.explorerUrl || fb.explorerUrl,
      recordedTradeCount: raw.recordedTradeCount ?? fb.recordedTradeCount,
      navHistory: rawNav,
      managers,
      permissions: raw.permissions && raw.permissions.length > 0 ? raw.permissions : fb.permissions,
      position: {
        depositedAmount: rawPos?.depositedAmount ?? 0,
        accruedYield: rawPos?.accruedYield ?? 0,
        shares: rawPos?.shares ?? 0,
        shareSymbol: rawPos?.shareSymbol ?? shareSymbol,
        updatedAtIso: rawPos?.updatedAtIso ?? '',
      },
    };
  });
}

function formatRelativeTime(iso: string): string {
  if (!iso) return 'Just now';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function resolveVaultExplorerMeta(params: {
  explorerUrl?: string | null;
  txHash?: string | null;
  chainId?: number | null;
  vaultId?: string | null;
  asset?: string | null;
}): {
  url: string | undefined;
  explorerName: 'HashScan' | 'BaseScan';
  networkLabel: 'Hedera Hashgraph' | 'Base Sepolia';
  shortRef: string;
} {
  const rawUrl = params.explorerUrl?.trim() || '';
  const lowerUrl = rawUrl.toLowerCase();
  const tx = params.txHash?.trim() || '';
  const isHedera =
    lowerUrl.includes('hashscan.io') ||
    (!lowerUrl.includes('basescan.org') &&
      (params.chainId === 296 ||
        (tx.length > 0 && !tx.startsWith('0x')) ||
        (params.vaultId ? params.vaultId !== 'base-eth-guarded' : params.asset === 'HBAR')));

  const url =
    rawUrl ||
    (tx
      ? isHedera
        ? hashScanTxUrl(tx)
        : tx.startsWith('0x')
          ? baseSepoliaTxUrl(tx as `0x${string}`)
          : undefined
      : undefined);

  const shortRef = tx
    ? tx.startsWith('0x')
      ? shortenHex(tx, 8, 6)
      : tx.length > 22
        ? `${tx.slice(0, 12)}...${tx.slice(-6)}`
        : tx
    : '';

  return {
    url,
    explorerName: isHedera ? 'HashScan' : 'BaseScan',
    networkLabel: isHedera ? 'Hedera Hashgraph' : 'Base Sepolia',
    shortRef,
  };
}

function VaultsPageContent() {
  const searchParams = useSearchParams();
  const {
    vaults: rawVaults,
    vaultPositions,
    vaultOperations,
    strongroom,
    wallet,
    refreshAll,
    openConnectModal,
    showToast,
  } = useMarketplace();

  const [filter, setFilter] = useState<NetworkFilter>('all');
  const [drawerKind, setDrawerKind] = useState<DrawerKind>(null);
  const [selectedVaultId, setSelectedVaultId] = useState<string>('base-eth-guarded');

  // Deposit & Withdraw interactive state
  const [depositAmount, setDepositAmount] = useState<string>('0.0002');
  const [useBrowserWalletTx, setUseBrowserWalletTx] = useState<boolean>(false);
  const [withdrawAmount, setWithdrawAmount] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [opError, setOpError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<VaultOperationResponse | null>(null);

  const normalizedVaults = useMemo(
    () => normalizeVaultList(rawVaults, vaultPositions),
    [rawVaults, vaultPositions],
  );

  // Sync deep link query params (?vault=...&action=deposit|withdraw|detail)
  useEffect(() => {
    const qVault = searchParams.get('vault');
    const qAction = searchParams.get('action');
    if (qVault && normalizedVaults.some((v) => v.id === qVault)) {
      setSelectedVaultId(qVault);
    }
    if (qAction === 'deposit' || qAction === 'withdraw' || qAction === 'detail') {
      setDrawerKind(qAction);
    }
  }, [searchParams, normalizedVaults]);

  const selectedVault = useMemo(
    () => normalizedVaults.find((v) => v.id === selectedVaultId) ?? normalizedVaults[0]!,
    [normalizedVaults, selectedVaultId],
  );

  const visibleVaults = useMemo(() => {
    if (filter === 'hedera') return normalizedVaults.filter((v) => v.chainId === 296);
    if (filter === 'base') return normalizedVaults.filter((v) => v.chainId === 84532);
    return normalizedVaults;
  }, [filter, normalizedVaults]);

  const totalTvlUsd = useMemo(
    () => normalizedVaults.reduce((sum, v) => sum + (v.tvlUsd || 0), 0),
    [normalizedVaults],
  );

  const avgNetApyPct = useMemo(() => {
    if (normalizedVaults.length === 0) return 0;
    const sum = normalizedVaults.reduce((acc, v) => acc + v.apyPct, 0);
    return Number((sum / normalizedVaults.length).toFixed(1));
  }, [normalizedVaults]);

  const canSignDirectBaseEth = Boolean(wallet.evmAddress && selectedVault.chainId === 84532);

  // Auto-enable direct browser wallet signing if opened via deep link or connected while open
  useEffect(() => {
    if (drawerKind === 'deposit' && canSignDirectBaseEth) {
      setUseBrowserWalletTx(true);
    } else if (!canSignDirectBaseEth) {
      setUseBrowserWalletTx(false);
    }
  }, [drawerKind, canSignDirectBaseEth]);

  const openDrawer = useCallback(
    (kind: Exclude<DrawerKind, null>, vault: NormalizedVault) => {
      setSelectedVaultId(vault.id);
      setDrawerKind(kind);
      setOpError(null);
      setLastReceipt(null);
      if (kind === 'deposit') {
        setDepositAmount(vault.asset === 'ETH' ? '0.0002' : '1.0');
        setUseBrowserWalletTx(Boolean(wallet.evmAddress && vault.chainId === 84532));
      } else if (kind === 'withdraw') {
        const available = vault.position.depositedAmount + vault.position.accruedYield;
        const suggested = available > 0 ? Number((available * 0.5).toFixed(vault.asset === 'ETH' ? 6 : 4)) : 0;
        setWithdrawAmount(suggested > 0 ? String(suggested) : '');
      }
    },
    [wallet.evmAddress],
  );

  const closeDrawer = useCallback(() => {
    if (submitting) return;
    setDrawerKind(null);
    setOpError(null);
  }, [submitting]);

  useEffect(() => {
    if (!drawerKind) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setDrawerKind(null);
        setOpError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerKind, submitting]);

  const parsedDeposit = Number(depositAmount);
  const estimatedDepositShares =
    Number.isFinite(parsedDeposit) && parsedDeposit > 0
      ? parsedDeposit / selectedVault.sharePrice
      : 0;

  const availableToWithdraw = Number(
    (selectedVault.position.depositedAmount + selectedVault.position.accruedYield).toFixed(8),
  );
  const parsedWithdraw = Number(withdrawAmount);

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedDeposit) || parsedDeposit <= 0) {
      setOpError(`Enter a valid ${selectedVault.asset} amount above zero.`);
      return;
    }

    setSubmitting(true);
    setOpError(null);
    setLastReceipt(null);

    try {
      let walletTxHash: `0x${string}` | undefined;
      if (useBrowserWalletTx && canSignDirectBaseEth) {
        const target = (strongroom?.governedAccountAddress ??
          selectedVault.contractAddress ??
          DEFAULT_GOVERNED_VAULT) as `0x${string}`;
        const sent = await sendBaseSepoliaDeposit(
          target,
          parsedDeposit,
          wallet.brand === 'HederaID' ? undefined : wallet.brand,
        );
        walletTxHash = sent.txHash;
      }

      const res = await apiClient.depositVault({
        vaultId: selectedVault.id,
        amount: parsedDeposit,
        asset: selectedVault.asset,
        userAddress: wallet.evmAddress ?? wallet.hederaAccountId ?? undefined,
        ...(walletTxHash ? { walletTxHash } : {}),
      });

      setLastReceipt(res);
      await refreshAll(false);

      const opChainId = (res.operation as RawVaultOperation).chainId ?? selectedVault.chainId;
      const meta = resolveVaultExplorerMeta({
        explorerUrl: res.explorerUrl ?? res.operation.explorerUrl,
        txHash: res.operation.txHash,
        chainId: opChainId,
        vaultId: selectedVault.id,
        asset: selectedVault.asset,
      });

      showToast({
        kind: 'success',
        title: `Deposited ${formatNativeAmount(parsedDeposit, selectedVault.asset)} ${selectedVault.asset}`,
        detail: `${selectedVault.name} verified on ${meta.networkLabel}`,
        linkUrl: meta.url,
        linkLabel: meta.explorerName,
        durationMs: 6500,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Deposit could not be settled on-chain.';
      setOpError(msg);
      showToast({ kind: 'error', title: 'Deposit failed', detail: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedWithdraw) || parsedWithdraw <= 0) {
      setOpError(`Enter a valid ${selectedVault.asset} withdrawal amount.`);
      return;
    }
    if (parsedWithdraw > availableToWithdraw + 1e-8) {
      setOpError(
        `Amount exceeds your available balance (${formatNativeAmount(availableToWithdraw, selectedVault.asset)} ${selectedVault.asset}).`,
      );
      return;
    }

    setSubmitting(true);
    setOpError(null);
    setLastReceipt(null);

    try {
      const res = await apiClient.withdrawVault({
        vaultId: selectedVault.id,
        amount: parsedWithdraw,
        asset: selectedVault.asset,
        userAddress: wallet.evmAddress ?? wallet.hederaAccountId ?? undefined,
      });

      setLastReceipt(res);
      setWithdrawAmount('');
      await refreshAll(false);

      const opChainId = (res.operation as RawVaultOperation).chainId ?? selectedVault.chainId;
      const meta = resolveVaultExplorerMeta({
        explorerUrl: res.explorerUrl ?? res.operation.explorerUrl,
        txHash: res.operation.txHash,
        chainId: opChainId,
        vaultId: selectedVault.id,
        asset: selectedVault.asset,
      });

      showToast({
        kind: 'success',
        title: `Withdrew ${formatNativeAmount(parsedWithdraw, selectedVault.asset)} ${selectedVault.asset}`,
        detail:
          meta.explorerName === 'HashScan'
            ? `Returned to ${wallet.hederaAccountId ? `${wallet.displayName} (${wallet.hederaAccountId})` : wallet.displayName}`
            : `Returned to ${wallet.evmAddress ? shortenHex(wallet.evmAddress, 6, 4) : wallet.displayName}`,
        linkUrl: meta.url,
        linkLabel: meta.explorerName,
        durationMs: 6500,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Withdrawal could not be settled on-chain.';
      setOpError(msg);
      showToast({ kind: 'error', title: 'Withdrawal failed', detail: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const featuredVault =
    normalizedVaults.find((v) => v.id === 'base-eth-guarded') ?? normalizedVaults[0]!;

  const strongroomAddr = (strongroom?.governedAccountAddress ?? DEFAULT_GOVERNED_VAULT) as `0x${string}`;
  const strongroomBalanceEth = strongroom?.governedBalanceEth
    ? Number(strongroom.governedBalanceEth).toFixed(4)
    : null;
  const strongroomTradeCount =
    typeof strongroom?.recordedTradeCount === 'number'
      ? strongroom.recordedTradeCount
      : featuredVault.recordedTradeCount;

  const lastReceiptMeta = useMemo(() => {
    if (!lastReceipt) return null;
    const rawOp = lastReceipt.operation as RawVaultOperation;
    return resolveVaultExplorerMeta({
      explorerUrl: lastReceipt.explorerUrl ?? lastReceipt.operation.explorerUrl,
      txHash: lastReceipt.operation.txHash,
      chainId: rawOp.chainId ?? selectedVault.chainId,
      vaultId: lastReceipt.operation.vaultId || selectedVault.id,
      asset: lastReceipt.operation.asset || selectedVault.asset,
    });
  }, [lastReceipt, selectedVault.asset, selectedVault.chainId, selectedVault.id]);
  const strongroomCapEth = strongroom?.maxValueCapEth ?? '0.0010';
  const whitelistedTargets =
    strongroom?.whitelistedTargets && strongroom.whitelistedTargets.length > 0
      ? strongroom.whitelistedTargets
      : [DEFAULT_SETTLEMENT_VAULT];

  const recentOps = (vaultOperations as RawVaultOperation[]).slice(0, 6);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar />

      <main className="flex-1 w-full">
        <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-20 space-y-16">
          {/* 5.1 Hero Split */}
          <section className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-10 lg:gap-12 items-center">
            <div className="space-y-6">
              <p className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--brand-blue)] reveal-up">
                Non-custodial strategy vaults
              </p>

              <h1 className="text-[40px] sm:text-[50px] lg:text-[54px] font-bold tracking-[-0.038em] leading-[1.06] text-[var(--text-ink)]">
                {['Earn', 'yield', 'with', 'capped', 'AI.'].map((word, idx) => (
                  <React.Fragment key={word}>
                    <span
                      className="word-reveal"
                      style={{ animationDelay: `${idx * 55}ms` }}
                    >
                      {word}
                    </span>
                    {idx < 4 ? ' ' : ''}
                  </React.Fragment>
                ))}
              </h1>

              <p className="text-[16px] sm:text-[17px] leading-[1.55] text-[var(--text-secondary)] max-w-[490px] reveal-up stagger-2">
                Licensed agents trade within your slippage cap and never hold withdrawal custody.
              </p>

              {/* Live Metrics Trio */}
              <div className="flex flex-wrap items-start gap-x-10 gap-y-4 pt-1 reveal-up stagger-3">
                <div>
                  <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                    {totalTvlUsd > 0 ? formatUsdCompact(totalTvlUsd) : strongroomBalanceEth ? `${strongroomBalanceEth} ETH` : '$0.00'}
                  </div>
                  <div className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                    Total value locked
                  </div>
                </div>
                <div>
                  <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                    {avgNetApyPct.toFixed(1)}%
                  </div>
                  <div className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                    Average net APY
                  </div>
                </div>
                <div>
                  <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                    0
                  </div>
                  <div className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                    Custody losses
                  </div>
                </div>
              </div>

              {/* Hero CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1 reveal-up stagger-4">
                <button
                  type="button"
                  onClick={() => openDrawer('deposit', featuredVault)}
                  className="btn-pill-blue !h-[46px] !pl-5 !pr-1.5 !gap-3"
                >
                  <span>Deposit ETH</span>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0052FF]">
                    <UuiIcon name="arrow-up-right" size={15} />
                  </span>
                </button>
                <Link
                  href="/governance"
                  className="btn-pill-outline !h-[46px] !px-5 !font-semibold"
                >
                  Explore safety rules
                </Link>
              </div>
            </div>

            {/* Right Architectural Photo */}
            <div className="reveal-up stagger-3">
              <div className="overflow-hidden rounded-[22px] border border-[var(--border-color)] bg-[var(--bg-subtle)] shadow-[var(--shadow-card)]">
                <img
                  src="/photos/vault-architecture.jpg"
                  alt="Concrete architectural vault gallery representing non-custodial Bloxchain vaults"
                  className="block w-full aspect-[16/10] object-cover"
                />
              </div>
            </div>
          </section>

          {/* Strategy Vaults 3-Card Equal-Height Grid */}
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <h2 className="text-[24px] sm:text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)]">
                Strategy vaults
              </h2>

              <div
                role="tablist"
                aria-label="Filter vaults by network"
                className="inline-flex items-center gap-1.5"
              >
                {(
                  [
                    { id: 'all', label: 'All vaults' },
                    { id: 'hedera', label: 'Hedera' },
                    { id: 'base', label: 'Base' },
                  ] as const
                ).map((pill) => {
                  const active = filter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(pill.id)}
                      className={`h-8 px-3.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] font-semibold'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--text-ink)]'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              {visibleVaults.map((vault) => {
                const leadManager = vault.managers[0];
                const brandIcons = getVaultBrandIcons(vault);
                const chartColor = vault.featured ? 'blue' : 'green';
                const totalUserBal = vault.position.depositedAmount + vault.position.accruedYield;

                const liveVaultTrades =
                  vault.chainId === 84532 ? strongroomTradeCount : vault.recordedTradeCount;

                const cardBody = (
                  <div
                    className={
                      vault.featured
                        ? 'bezel-inner h-full flex flex-col justify-between p-6'
                        : 'studio-card studio-card-hover h-full flex flex-col justify-between p-6'
                    }
                  >
                    <div>
                      {/* Top Network/Asset Icons + Cap Status Dot */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1.5">
                          {brandIcons.map((iconName) => (
                            <span
                              key={iconName}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md overflow-hidden"
                              title={iconName}
                            >
                              <Web3Icon name={iconName} size={22} />
                            </span>
                          ))}
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                          <span className="status-dot status-dot-green" />
                          <span className="tabular">{formatCapPercent(vault.maxSlippageBps)}</span>
                        </span>
                      </div>

                      {/* Vault Title & Net APY + TVL */}
                      <h3 className="mt-4 text-[18px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                        {vault.name}
                      </h3>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px] tabular">
                        <span
                          className={`font-semibold ${
                            vault.featured
                              ? 'text-[var(--brand-blue)]'
                              : 'text-[var(--status-green-text)]'
                          }`}
                        >
                          {vault.apyPct.toFixed(1)}% net APY
                        </span>
                        <span className="text-[var(--text-faint)]">·</span>
                        <span className="text-[var(--text-muted)]">
                          {vault.tvlUsd > 0
                            ? `${formatUsdCompact(vault.tvlUsd)} TVL`
                            : vault.liveBalanceLabel}
                        </span>
                        <span className="text-[var(--text-faint)]">·</span>
                        <span className="text-[var(--text-muted)]">
                          {liveVaultTrades} {liveVaultTrades === 1 ? 'trade' : 'trades'}
                        </span>
                      </div>

                      {/* Smooth 30D NAV Area Sparkline */}
                      <div className="mt-6 mb-4">
                        <SmoothAreaChart
                          data={vault.navHistory}
                          labels={NAV_DAY_LABELS}
                          height={96}
                          color={chartColor}
                          valueSuffix=" NAV"
                          interactive
                          animate
                        />
                      </div>
                    </div>

                    {/* Bottom Aligned Manager & Action Row */}
                    <div className="pt-4 border-t border-[var(--border-hairline)] space-y-4">
                      <div className="flex items-center justify-between gap-2 min-h-[28px]">
                        {leadManager ? (
                          <Link
                            href={`/agents/${encodeURIComponent(leadManager.ensName)}`}
                            className="inline-flex items-center gap-2.5 min-w-0 group"
                          >
                            <img
                              src={leadManager.avatarUrl}
                              alt={leadManager.creatorName}
                              className="h-7 w-7 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                            />
                            <span className="text-[12.5px] text-[var(--text-secondary)] truncate group-hover:text-[var(--text-ink)] transition-colors">
                              <span className="font-medium text-[var(--text-ink)]">
                                {leadManager.creatorName}
                              </span>{' '}
                              · {leadManager.ensName}
                            </span>
                          </Link>
                        ) : null}

                        {totalUserBal > 0 ? (
                          <span className="tabular text-[11.5px] font-medium text-[var(--text-muted)] shrink-0">
                            {formatNativeAmount(totalUserBal, vault.asset)} {vault.asset}
                          </span>
                        ) : null}
                      </div>

                      {vault.featured ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openDrawer('deposit', vault)}
                            className="btn-pill-blue flex-1 !h-[44px] !pl-5 !pr-1.5 !justify-between"
                          >
                            <span>Deposit {vault.asset}</span>
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0052FF]">
                              <UuiIcon name="arrow-up-right" size={14} />
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDrawer('detail', vault)}
                            className="btn-pill-outline !h-[44px] !w-[44px] !p-0 shrink-0"
                            title="Inspect vault guardrails"
                            aria-label={`Inspect ${vault.name} guardrails`}
                          >
                            <UuiIcon name="shield-check" size={16} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openDrawer('detail', vault)}
                            className="btn-pill-outline flex-1 !h-[44px] !font-semibold !rounded-xl"
                          >
                            View vault
                          </button>
                          <button
                            type="button"
                            onClick={() => openDrawer('deposit', vault)}
                            className="btn-pill-outline !h-[44px] !px-4 !font-semibold !rounded-xl"
                          >
                            Deposit
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );

                return vault.featured ? (
                  <div key={vault.id} className="bezel-tray h-full">
                    {cardBody}
                  </div>
                ) : (
                  <div key={vault.id} className="h-full">
                    {cardBody}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Live Recent Vault Receipts (renders when user executes real deposits/withdrawals) */}
          {recentOps.length > 0 ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[19px] font-bold tracking-[-0.025em] text-[var(--text-ink)]">
                  Recent on-chain vault activity
                </h2>
                <Link
                  href="/portfolio"
                  className="text-[13px] font-medium text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1"
                >
                  <span>View portfolio</span>
                  <UuiIcon name="arrow-right" size={13} />
                </Link>
              </div>
              <div className="studio-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-muted)]">
                        <th className="py-3 px-5">Action</th>
                        <th className="py-3 px-5">Vault</th>
                        <th className="py-3 px-5">Amount</th>
                        <th className="py-3 px-5">Status</th>
                        <th className="py-3 px-5 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentOps.map((op) => {
                        const opMeta = resolveVaultExplorerMeta({
                          explorerUrl: op.explorerUrl,
                          txHash: op.txHash,
                          chainId: op.chainId,
                          vaultId: op.vaultId,
                          asset: op.asset,
                        });
                        return (
                          <tr key={op.id} className="hairline-row text-[13.5px]">
                            <td className="py-3.5 px-5 font-semibold text-[var(--text-ink)]">
                              {op.type === 'DEPOSIT' ? 'Deposit' : 'Withdraw'}
                            </td>
                            <td className="py-3.5 px-5 text-[var(--text-secondary)]">
                              {op.vaultName ?? op.vaultId}
                            </td>
                            <td className="py-3.5 px-5 tabular font-semibold text-[var(--text-ink)]">
                              {op.type === 'DEPOSIT' ? '+' : '-'}
                              {op.amount} {op.asset}
                            </td>
                            <td className="py-3.5 px-5">
                              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--status-green-text)]">
                                <span className="status-dot status-dot-green" />
                                Confirmed · {formatRelativeTime(op.timestampIso)}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right">
                              {opMeta.url ? (
                                <a
                                  href={opMeta.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mono inline-flex items-center gap-1 text-[12px] text-[var(--brand-blue)] hover:underline"
                                >
                                  <span>
                                    View on {opMeta.explorerName}
                                    {opMeta.shortRef ? ` · ${opMeta.shortRef}` : ''}
                                  </span>
                                  <UuiIcon name="external-link" size={12} />
                                </a>
                              ) : (
                                <span className="text-[12px] text-[var(--text-faint)]">Pending</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          ) : null}

          {/* Built-in Account Safety 3-Column Row */}
          <section className="space-y-5">
            <h2 className="text-[22px] sm:text-[24px] font-bold tracking-[-0.03em] text-[var(--text-ink)]">
              Built-in account safety
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-[18px] border border-[var(--border-color)] bg-[var(--bg-subtle)] p-6 space-y-2.5">
                <SolarIcon name="shield-check" size={20} className="text-[var(--brand-blue)]" />
                <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text-ink)]">
                  Capped per trade
                </h3>
                <p className="text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
                  Every swap stays inside your chosen slippage cap.
                </p>
              </div>
              <div className="rounded-[18px] border border-[var(--border-color)] bg-[var(--bg-subtle)] p-6 space-y-2.5">
                <UuiIcon name="verified" size={19} className="text-[var(--text-ink)]" />
                <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text-ink)]">
                  Oracle verified
                </h3>
                <p className="text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
                  Live Supra feeds reject stale or manipulated prices.
                </p>
              </div>
              <div className="rounded-[18px] border border-[var(--border-color)] bg-[var(--bg-subtle)] p-6 space-y-2.5">
                <UuiIcon name="lock" size={19} className="text-[var(--text-ink)]" />
                <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text-ink)]">
                  Owner-only exit
                </h3>
                <p className="text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
                  Only your connected wallet can withdraw deposited funds.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      <GlobalFooter />

      {/* Interactive Slide-Over Drawers: 5.2 Deposit | 5.3 Vault Detail & Guardrail | 5.4 Withdraw */}
      {drawerKind ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={
            drawerKind === 'deposit'
              ? `Deposit into ${selectedVault.name}`
              : drawerKind === 'withdraw'
                ? `Withdraw from ${selectedVault.name}`
                : `${selectedVault.name} guardrails`
          }
        >
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
            onClick={closeDrawer}
          />

          <aside className="relative z-10 w-full max-w-[468px] h-full bg-[var(--bg-card)] border-l border-[var(--border-color)] shadow-[var(--shadow-sheet)] flex flex-col drawer-slide-in">
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[var(--border-hairline)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Web3Icon
                    name={selectedVault.chainId === 84532 ? 'Base' : 'Hedera'}
                    size={18}
                  />
                  <span className="text-[12px] font-medium text-[var(--text-muted)]">
                    {selectedVault.network} · {formatCapPercent(selectedVault.maxSlippageBps)}
                  </span>
                </div>
                <h2 className="mt-1 text-[20px] font-bold tracking-[-0.025em] text-[var(--text-ink)] truncate">
                  {drawerKind === 'deposit'
                    ? `Deposit ${selectedVault.asset}`
                    : drawerKind === 'withdraw'
                      ? `Withdraw ${selectedVault.asset}`
                      : selectedVault.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={closeDrawer}
                disabled={submitting}
                className="mono inline-flex h-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:border-[var(--border-strong)] transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Close drawer"
              >
                Esc
              </button>
            </div>

            {/* Quick Mode Switcher inside Drawer */}
            <div className="px-6 pt-4">
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-hairline)]">
                {(
                  [
                    { id: 'detail', label: 'Guardrails' },
                    { id: 'deposit', label: 'Deposit' },
                    { id: 'withdraw', label: 'Withdraw' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => openDrawer(tab.id, selectedVault)}
                    disabled={submitting}
                    className={`h-8 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                      drawerKind === tab.id
                        ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold shadow-xs border border-[var(--border-color)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Drawer Scroll Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {/* 5.2 Deposit Form */}
              {drawerKind === 'deposit' ? (
                <form id="vault-deposit-form" onSubmit={handleDepositSubmit} className="space-y-5">
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-3">
                    <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                      <span>Amount ({selectedVault.asset})</span>
                      <span className="tabular">
                        Wallet:{' '}
                        {selectedVault.asset === 'ETH'
                          ? `${wallet.baseEthBalance.toFixed(4)} ETH`
                          : `${wallet.hbarBalance.toFixed(2)} HBAR`}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={depositAmount}
                        onChange={(e) => {
                          setDepositAmount(e.target.value);
                          setOpError(null);
                        }}
                        placeholder={selectedVault.asset === 'ETH' ? '0.0002' : '1.0'}
                        className="tabular w-full bg-transparent text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] outline-none placeholder:text-[var(--text-faint)]"
                        aria-label={`Deposit amount in ${selectedVault.asset}`}
                      />
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-semibold shrink-0">
                        <Web3Icon name={selectedVault.asset} size={18} />
                        {selectedVault.asset}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      {(selectedVault.asset === 'ETH'
                        ? ['0.0001', '0.0002', '0.0005', '0.001']
                        : ['0.5', '1.0', '2.5', '5.0']
                      ).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setDepositAmount(preset);
                            setOpError(null);
                          }}
                          className={`tabular flex-1 h-7 rounded-lg text-[11.5px] font-medium border transition-colors cursor-pointer ${
                            depositAmount === preset
                              ? 'border-[var(--brand-blue)] bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {preset} {selectedVault.asset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Summary Hairline Rows */}
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 divide-y divide-[var(--border-hairline)] text-[13px]">
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Target vault</span>
                      <span className="font-semibold text-[var(--text-ink)]">{selectedVault.name}</span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Estimated shares</span>
                      <span className="tabular font-semibold text-[var(--text-ink)]">
                        {estimatedDepositShares > 0
                          ? `${estimatedDepositShares.toFixed(selectedVault.asset === 'ETH' ? 6 : 4)} ${selectedVault.shareSymbol}`
                          : `0 ${selectedVault.shareSymbol}`}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Current net APY</span>
                      <span className="tabular font-semibold text-[var(--status-green-text)]">
                        {selectedVault.apyPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">
                        {selectedVault.chainId === 296
                          ? 'Slippage & HCS policy'
                          : 'Bloxchain per-trade cap'}
                      </span>
                      <span className="tabular text-[var(--text-secondary)]">
                        {selectedVault.chainId === 296
                          ? `${selectedVault.perTxCapLabel} · HCS audited`
                          : `${strongroomCapEth} ETH · ${formatCapPercent(selectedVault.maxSlippageBps)}`}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Withdrawal custody</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-ink)]">
                        <span className="status-dot status-dot-green" />
                        Owner wallet only
                      </span>
                    </div>
                  </div>

                  {/* Optional Direct Browser Wallet Base Sepolia Transfer */}
                  {selectedVault.chainId === 84532 ? (
                    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[13px] font-semibold text-[var(--text-ink)]">
                            Settlement signing mode
                          </div>
                          <p className="mt-0.5 text-[12px] leading-[1.45] text-[var(--text-muted)]">
                            {canSignDirectBaseEth
                              ? 'Send a direct Base Sepolia ETH transfer via your browser wallet, or settle via the live Bloxchain vault contract.'
                              : 'Settles live on Base Sepolia (Chain 84532) via the Bloxchain BasicAccount vault and returns a BaseScan tx hash.'}
                          </p>
                        </div>
                      </div>
                      {canSignDirectBaseEth ? (
                        <label className="flex items-center gap-2.5 text-[12.5px] font-medium text-[var(--text-ink)] cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={useBrowserWalletTx}
                            onChange={(e) => setUseBrowserWalletTx(e.target.checked)}
                            className="h-4 w-4 accent-[#0052FF] rounded"
                          />
                          <span>
                            Sign with {wallet.brand} on Base Sepolia (84532)
                          </span>
                        </label>
                      ) : (
                        <button
                          type="button"
                          onClick={openConnectModal}
                          className="text-[12px] font-semibold text-[var(--brand-blue)] hover:underline cursor-pointer"
                        >
                          Connect MetaMask or Coinbase Wallet for direct signing
                        </button>
                      )}
                    </div>
                  ) : null}

                  {opError ? (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5 text-[12.5px] text-[var(--status-red-text)] flex items-start gap-2">
                      <span className="status-dot status-dot-red mt-1.5" />
                      <span>{opError}</span>
                    </div>
                  ) : null}

                  {lastReceipt ? (
                    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--status-green-text)]">
                          <span className="status-dot status-dot-green" />
                          Deposit confirmed on-chain
                        </span>
                        {lastReceipt.operation.blockNumber && lastReceipt.operation.blockNumber !== '0' ? (
                          <span className="mono text-[11px] text-[var(--text-muted)]">
                            Block #{lastReceipt.operation.blockNumber}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[12.5px] text-[var(--text-secondary)]">
                        Updated position:{' '}
                        <span className="tabular font-semibold text-[var(--text-ink)]">
                          {formatNativeAmount(lastReceipt.position.depositedAmount, selectedVault.asset)}{' '}
                          {selectedVault.asset}
                        </span>
                      </p>
                      {lastReceiptMeta?.url ? (
                        <a
                          href={lastReceiptMeta.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mono inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--brand-blue)] hover:underline"
                        >
                          <span>
                            View on {lastReceiptMeta.explorerName}
                            {lastReceiptMeta.shortRef ? ` · ${lastReceiptMeta.shortRef}` : ''}
                          </span>
                          <UuiIcon name="external-link" size={12} />
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </form>
              ) : null}

              {/* 5.3 Vault Detail & Guardrail Sheet */}
              {drawerKind === 'detail' ? (
                <div className="space-y-5">
                  <p className="text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
                    {selectedVault.subtitle}
                  </p>

                  {/* 4 Guardrail Metric Pills */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5">
                      <div className="text-[11.5px] text-[var(--text-muted)]">Net APY</div>
                      <div className="mt-1 tabular text-[19px] font-bold text-[var(--status-green-text)]">
                        {selectedVault.apyPct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5">
                      <div className="text-[11.5px] text-[var(--text-muted)]">Vault balance</div>
                      <div className="mt-1 tabular text-[19px] font-bold text-[var(--text-ink)]">
                        {selectedVault.chainId === 84532 && strongroomBalanceEth
                          ? `${strongroomBalanceEth} ETH`
                          : selectedVault.liveBalanceLabel}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5">
                      <div className="text-[11.5px] text-[var(--text-muted)]">Recorded trades</div>
                      <div className="mt-1 tabular text-[19px] font-bold text-[var(--text-ink)]">
                        {selectedVault.chainId === 84532
                          ? strongroomTradeCount
                          : selectedVault.recordedTradeCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5">
                      <div className="text-[11.5px] text-[var(--text-muted)]">Your position</div>
                      <div className="mt-1 tabular text-[19px] font-bold text-[var(--text-ink)]">
                        {formatNativeAmount(availableToWithdraw, selectedVault.asset)}{' '}
                        <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                          {selectedVault.asset}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 30D NAV Curve */}
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                        30-day share NAV
                      </span>
                      <span className="tabular text-[12px] text-[var(--text-muted)]">
                        1 {selectedVault.shareSymbol} = {selectedVault.sharePrice.toFixed(4)} {selectedVault.asset}
                      </span>
                    </div>
                    <SmoothAreaChart
                      data={selectedVault.navHistory}
                      labels={NAV_DAY_LABELS}
                      height={140}
                      color={selectedVault.featured ? 'blue' : 'green'}
                      showGrid
                      showAxes
                      interactive
                    />
                  </div>

                  {/* Live Network Contract Anchors (HashScan on Chain 296, BaseScan on Chain 84532) */}
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 divide-y divide-[var(--border-hairline)] text-[12.5px]">
                    {selectedVault.chainId === 296 ? (
                      <>
                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">Hedera Hashgraph contract</span>
                          <a
                            href={selectedVault.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mono inline-flex items-center gap-1 font-medium text-[var(--brand-blue)] hover:underline"
                          >
                            View on HashScan · {shortenHex(selectedVault.contractAddress, 6, 4)}
                            <UuiIcon name="external-link" size={11} />
                          </a>
                        </div>
                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">Slippage &amp; HCS policy</span>
                          <span className="mono font-semibold text-[var(--text-ink)]">
                            {selectedVault.perTxCapLabel}
                          </span>
                        </div>
                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">Settlement account</span>
                          <span className="mono text-[var(--text-secondary)]">
                            {selectedVault.settlementVaultAddress ?? '0.0.11758393'}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">Governed vault (Base Sepolia)</span>
                          <a
                            href={strongroom?.governedAccountExplorerUrl ?? baseSepoliaAddressUrl(strongroomAddr)}
                            target="_blank"
                            rel="noreferrer"
                            className="mono inline-flex items-center gap-1 font-medium text-[var(--brand-blue)] hover:underline"
                          >
                            View on BaseScan · {shortenHex(strongroomAddr, 6, 4)}
                            <UuiIcon name="external-link" size={11} />
                          </a>
                        </div>
                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">Per-trade spend cap</span>
                          <span className="mono font-semibold text-[var(--text-ink)]">
                            {strongroomCapEth} ETH
                          </span>
                        </div>
                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-muted)]">Allowed function</span>
                          <span className="mono text-[var(--text-secondary)]">
                            {strongroom?.allowedSelector ?? selectedVault.allowedSelector ?? '0x6583726c'}
                          </span>
                        </div>
                        <div className="py-3 flex items-start justify-between gap-2">
                          <span className="text-[var(--text-muted)] shrink-0">Whitelisted targets</span>
                          <div className="flex flex-col items-end gap-1">
                            {whitelistedTargets.map((target) => (
                              <a
                                key={target}
                                href={baseSepoliaAddressUrl(target)}
                                target="_blank"
                                rel="noreferrer"
                                className="mono inline-flex items-center gap-1 text-[var(--text-ink)] hover:text-[var(--brand-blue)]"
                              >
                                {shortenHex(target, 6, 4)}
                                <UuiIcon name="external-link" size={11} />
                              </a>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Authorized Strategy Managers */}
                  <div className="space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-[var(--text-ink)]">
                      Licensed managers
                    </h3>
                    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] divide-y divide-[var(--border-hairline)]">
                      {selectedVault.managers.map((mgr) => (
                        <Link
                          key={mgr.ensName}
                          href={`/agents/${encodeURIComponent(mgr.ensName)}`}
                          className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-subtle)] transition-colors first:rounded-t-2xl last:rounded-b-2xl"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={mgr.avatarUrl}
                              alt={mgr.creatorName}
                              className="h-8 w-8 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-[var(--text-ink)] truncate">
                                {mgr.ensName}
                              </div>
                              <div className="text-[12px] text-[var(--text-muted)] truncate">
                                {mgr.creatorName} · {mgr.creatorHandle}
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)] shrink-0">
                            <span className="status-dot status-dot-green" />
                            Active
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {/* Clean Hairline Permissions Table */}
                  <div className="space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-[var(--text-ink)]">
                      On-chain permissions
                    </h3>
                    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] divide-y divide-[var(--border-hairline)]">
                      {selectedVault.permissions.map((perm) => (
                        <div key={perm.action} className="px-4 py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--text-ink)]">
                              {perm.action}
                            </div>
                            <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                              {perm.caller} · {perm.limit}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 text-[12px] font-medium shrink-0 pt-0.5 ${
                              perm.allowed
                                ? 'text-[var(--status-green-text)]'
                                : 'text-[var(--status-red-text)]'
                            }`}
                          >
                            <span
                              className={`status-dot ${
                                perm.allowed ? 'status-dot-green' : 'status-dot-red'
                              }`}
                            />
                            {perm.allowed ? 'Allowed' : 'Blocked'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* 5.4 Owner-Only Withdraw Form */}
              {drawerKind === 'withdraw' ? (
                <form id="vault-withdraw-form" onSubmit={handleWithdrawSubmit} className="space-y-5">
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-3">
                    <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                      <span>Available to withdraw</span>
                      <span className="tabular font-semibold text-[var(--text-ink)]">
                        {formatNativeAmount(availableToWithdraw, selectedVault.asset)} {selectedVault.asset}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        max={availableToWithdraw}
                        value={withdrawAmount}
                        onChange={(e) => {
                          setWithdrawAmount(e.target.value);
                          setOpError(null);
                        }}
                        placeholder="0.0"
                        disabled={availableToWithdraw <= 0}
                        className="tabular w-full bg-transparent text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] outline-none placeholder:text-[var(--text-faint)] disabled:opacity-45"
                        aria-label={`Withdraw amount in ${selectedVault.asset}`}
                      />
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-semibold shrink-0">
                        <Web3Icon name={selectedVault.asset} size={18} />
                        {selectedVault.asset}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      {[
                        { label: '25%', frac: 0.25 },
                        { label: '50%', frac: 0.5 },
                        { label: '75%', frac: 0.75 },
                        { label: 'Max', frac: 1 },
                      ].map((pct) => (
                        <button
                          key={pct.label}
                          type="button"
                          disabled={availableToWithdraw <= 0}
                          onClick={() => {
                            const val =
                              pct.frac === 1
                                ? availableToWithdraw
                                : Number(
                                    (availableToWithdraw * pct.frac).toFixed(
                                      selectedVault.asset === 'ETH' ? 6 : 4,
                                    ),
                                  );
                            setWithdrawAmount(val > 0 ? String(val) : '');
                            setOpError(null);
                          }}
                          className="tabular flex-1 h-7 rounded-lg text-[11.5px] font-medium border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer disabled:opacity-40"
                        >
                          {pct.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 divide-y divide-[var(--border-hairline)] text-[13px]">
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Principal deposited</span>
                      <span className="tabular font-medium text-[var(--text-ink)]">
                        {formatNativeAmount(selectedVault.position.depositedAmount, selectedVault.asset)}{' '}
                        {selectedVault.asset}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Accrued yield</span>
                      <span className="tabular font-medium text-[var(--status-green-text)]">
                        +{formatNativeAmount(selectedVault.position.accruedYield, selectedVault.asset)}{' '}
                        {selectedVault.asset}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Vault shares</span>
                      <span className="tabular text-[var(--text-secondary)]">
                        {selectedVault.position.shares.toFixed(selectedVault.asset === 'ETH' ? 6 : 4)}{' '}
                        {selectedVault.shareSymbol}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Owner destination</span>
                      <span className="mono text-[12px] font-medium text-[var(--text-ink)]">
                        {wallet.evmAddress
                          ? shortenHex(wallet.evmAddress, 6, 4)
                          : wallet.hederaAccountId
                            ? `${wallet.displayName} (${wallet.hederaAccountId})`
                            : wallet.displayName}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">Exit lockup</span>
                      <span className="font-medium text-[var(--text-ink)]">Instant · 0% exit fee</span>
                    </div>
                  </div>

                  {availableToWithdraw <= 0 ? (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 text-[13px] text-[var(--text-secondary)]">
                      No active balance in {selectedVault.name} yet. Deposit first to mint{' '}
                      {selectedVault.shareSymbol} shares.
                    </div>
                  ) : null}

                  {opError ? (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5 text-[12.5px] text-[var(--status-red-text)] flex items-start gap-2">
                      <span className="status-dot status-dot-red mt-1.5" />
                      <span>{opError}</span>
                    </div>
                  ) : null}

                  {lastReceipt ? (
                    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--status-green-text)]">
                          <span className="status-dot status-dot-green" />
                          Withdrawal settled on-chain
                        </span>
                        {lastReceipt.operation.blockNumber && lastReceipt.operation.blockNumber !== '0' ? (
                          <span className="mono text-[11px] text-[var(--text-muted)]">
                            Block #{lastReceipt.operation.blockNumber}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[12.5px] text-[var(--text-secondary)]">
                        Remaining balance:{' '}
                        <span className="tabular font-semibold text-[var(--text-ink)]">
                          {formatNativeAmount(lastReceipt.position.depositedAmount, selectedVault.asset)}{' '}
                          {selectedVault.asset}
                        </span>
                      </p>
                      {lastReceiptMeta?.url ? (
                        <a
                          href={lastReceiptMeta.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mono inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--brand-blue)] hover:underline"
                        >
                          <span>
                            View on {lastReceiptMeta.explorerName}
                            {lastReceiptMeta.shortRef ? ` · ${lastReceiptMeta.shortRef}` : ''}
                          </span>
                          <UuiIcon name="external-link" size={12} />
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </form>
              ) : null}
            </div>

            {/* Sticky Drawer Footer */}
            <div className="px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--bg-card)]">
              {drawerKind === 'deposit' ? (
                <button
                  type="submit"
                  form="vault-deposit-form"
                  disabled={submitting || !Number.isFinite(parsedDeposit) || parsedDeposit <= 0}
                  className="btn-pill-blue w-full !h-[46px] !pl-5 !pr-1.5 !justify-between"
                >
                  <span>
                    {submitting
                      ? useBrowserWalletTx && canSignDirectBaseEth
                        ? `Confirm in ${wallet.brand}...`
                        : selectedVault.chainId === 296
                          ? 'Settling on Hedera Hashgraph...'
                          : 'Settling on Base Sepolia...'
                      : useBrowserWalletTx && canSignDirectBaseEth
                        ? `Send ${depositAmount || '0'} ETH via ${wallet.brand}`
                        : `Deposit ${depositAmount || '0'} ${selectedVault.asset}`}
                  </span>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0052FF]">
                    <UuiIcon name="arrow-up-right" size={14} />
                  </span>
                </button>
              ) : drawerKind === 'withdraw' ? (
                <button
                  type="submit"
                  form="vault-withdraw-form"
                  disabled={
                    submitting ||
                    availableToWithdraw <= 0 ||
                    !Number.isFinite(parsedWithdraw) ||
                    parsedWithdraw <= 0
                  }
                  className="btn-pill-dark w-full !h-[46px]"
                >
                  {submitting
                    ? 'Confirming owner exit...'
                    : `Withdraw ${withdrawAmount || '0'} ${selectedVault.asset}`}
                </button>
              ) : (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openDrawer('deposit', selectedVault)}
                    className="btn-pill-blue flex-1 !h-[44px]"
                  >
                    Deposit {selectedVault.asset}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDrawer('withdraw', selectedVault)}
                    className="btn-pill-outline flex-1 !h-[44px] !font-semibold"
                  >
                    Withdraw
                  </button>
                </div>
              )}

              <p className="mt-2.5 text-center text-[11px] text-[var(--text-faint)]">
                {selectedVault.chainId === 296
                  ? 'Hedera Hashgraph (296) · HCS & SaucerSwap · Non-custodial'
                  : `Bloxchain BasicAccount · Base Sepolia (${BASE_SEPOLIA.chainId}) · Non-custodial`}
              </p>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

export default function VaultsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
          <PublicNavbar />
          <main className="flex-1 mx-auto w-full max-w-[1280px] px-6 py-16">
            <div className="h-10 w-72 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
          </main>
          <GlobalFooter />
        </div>
      }
    >
      <VaultsPageContent />
    </Suspense>
  );
}
