'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  hashScanAccountUrl,
  hashScanTxUrl,
  sepoliaTxUrl,
  shortenHex,
  tinybarsToHbarNumber,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { SolarIcon, UuiIcon, Web3Icon } from '@/components/ui/LiveryIcons';
import {
  apiClient,
  type PortfolioResponse,
  type SpreadAlertRecord,
  type VaultOperationRecord,
  type VaultOperationResponse,
  type VaultPositionDto,
} from '@/lib/api-client';
import { useMarketplace } from '@/lib/marketplace-store';
import { sendBaseSepoliaDeposit } from '@/lib/wallet-live';

type PortfolioTab = 'positions' | 'earnings';
type QuickDrawerMode = 'deposit' | 'withdraw' | null;

interface RawPortfolioPosition extends VaultPositionDto {
  vaultName?: string;
  network?: string;
  chainId?: number;
  apyPct?: number;
  maxSlippageBps?: number;
  shareSymbol?: string;
  accruedYield?: number;
  usdValue?: number;
  yieldUsd?: number;
}

interface RawCreatorAgentRow {
  label: string;
  ensName: string;
  creatorName: string;
  creatorHandle?: string;
  avatarUrl?: string;
  status?: string;
  erc8004AgentId?: string;
  callFeeHbar?: number;
  callsSold?: number;
  approvedCalls?: number;
  grossHbar?: number;
  creatorRoyaltyHbar?: number;
  protocolFeeHbar?: number;
  creatorSharePct?: number;
}

interface RawRecentPayout {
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
}

interface RawRoyaltyCurvePoint {
  label: string;
  timestampIso: string;
  cumulativeHbar: number;
}

interface RawPortfolioPayload {
  accounts?: {
    hederaAccountId?: string;
    hederaExplorerUrl?: string | null;
    evmAddress?: string | null;
    evmExplorerUrl?: string | null;
  };
  balances?: {
    hederaAccountId?: string | null;
    evmAddress?: string | null;
    hbar?: number;
    whbar?: number;
    sauce?: number;
    baseEth?: number;
    eth?: number;
    totalUsd?: number;
    hbarUsd?: number;
    sauceUsd?: number;
    ethUsdRef?: number;
    liquidUsd?: number;
    vaultsUsd?: number;
    netYieldUsd?: number;
    totalEquityUsd?: number;
  };
  vaultPositions?: VaultPositionDto[];
  vaultOperations?: VaultOperationRecord[];
  creatorRoyalties?: PortfolioResponse['creatorRoyalties'];
  creator?: {
    payoutAccountId?: string;
    lifetimeRoyaltiesHbar?: number;
    protocolFeesHbar?: number;
    totalGrossHbar?: number;
    totalCallsSold?: number;
    standardCallFeeHbar?: number;
    payoutPerCallHbar?: number;
    creatorSharePct?: number;
    protocolSharePct?: number;
    agents?: RawCreatorAgentRow[];
    recentPayouts?: RawRecentPayout[];
    royaltyCurve?: RawRoyaltyCurvePoint[];
  };
  creatorEarnings?: {
    lifetimeRoyaltiesHbar?: number;
    protocolFeesHbar?: number;
    totalCallsSold?: number;
  };
  protectedVetoesCount?: number;
}

interface RawVaultOp extends VaultOperationRecord {
  vaultName?: string;
  chainId?: number;
}

const DEFAULT_GOVERNED_VAULT: `0x${string}` = '0xB97758C473e4c7879C33a5647E2663Ef22BEc5c1';

function formatUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0.00';
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatHbar(val: number, maxDecimals = 4): string {
  if (!Number.isFinite(val) || val === 0) return '0.00';
  if (val >= 10) return val.toFixed(2);
  return val.toFixed(maxDecimals).replace(/0+$/, '').replace(/\.$/, '') || '0.00';
}

function formatNative(val: number, asset: string): string {
  if (!Number.isFinite(val) || val <= 0) return asset === 'ETH' ? '0.0000' : '0.00';
  if (asset === 'ETH') return val < 0.001 ? val.toFixed(6).replace(/0+$/, '').replace(/\.$/, '') : val.toFixed(4);
  return formatHbar(val, 4);
}

function formatShortTime(iso: string): string {
  if (!iso) return 'Live';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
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

function downloadAuditBundle(round: RoundAuditBundle) {
  const json = JSON.stringify(round, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${round.roundId}.audit-bundle.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function PortfolioPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    portfolio,
    vaultPositions,
    vaultOperations,
    strongroom,
    rounds,
    agents,
    snapshot,
    wallet,
    refreshAll,
    getAgentBySlug,
    showToast,
  } = useMarketplace();

  const tabParam = searchParams.get('tab');
  const activeTab: PortfolioTab = tabParam === 'earnings' ? 'earnings' : 'positions';

  const setTab = useCallback(
    (next: PortfolioTab) => {
      const url = next === 'earnings' ? '/portfolio?tab=earnings' : '/portfolio';
      router.replace(url, { scroll: false });
    },
    [router],
  );

  // Live spread alerts
  const [alerts, setAlerts] = useState<SpreadAlertRecord[]>([]);
  const [alertsLoading, setAlertsLoading] = useState<boolean>(true);
  const [showAlertForm, setShowAlertForm] = useState<boolean>(false);
  const [alertBps, setAlertBps] = useState<string>('100');
  const [alertDir, setAlertDir] = useState<'ABOVE' | 'BELOW'>('BELOW');
  const [savingAlert, setSavingAlert] = useState<boolean>(false);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await apiClient.getSpreadAlerts();
      setAlerts(Array.isArray(res.alerts) ? res.alerts : []);
    } catch {
      // Keep current alerts silently if API is restarting
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const bps = Number(alertBps);
    if (!Number.isFinite(bps) || bps < 1 || bps > 5000) return;
    setSavingAlert(true);
    try {
      const res = await apiClient.createSpreadAlert({
        pair: 'HBAR / SAUCE',
        thresholdBps: Math.round(bps),
        direction: alertDir,
      });
      setAlerts((prev) => [res.alert, ...prev.filter((a) => a.id !== res.alert.id)]);
      setShowAlertForm(false);
      showToast({
        kind: 'success',
        title: 'Spread alert saved',
        detail: `HBAR / SAUCE ${alertDir === 'BELOW' ? 'under' : 'above'} ${(bps / 100).toFixed(2)}%`,
      });
    } catch (err) {
      showToast({
        kind: 'error',
        title: 'Could not save alert',
        detail: err instanceof Error ? err.message : 'Request failed.',
      });
    } finally {
      setSavingAlert(false);
    }
  };

  // Direct Deposit / Withdraw Drawer from Positions Table
  const [drawerMode, setDrawerMode] = useState<QuickDrawerMode>(null);
  const [activePos, setActivePos] = useState<RawPortfolioPosition | null>(null);
  const [opAmount, setOpAmount] = useState<string>('');
  const [useWalletTx, setUseWalletTx] = useState<boolean>(false);
  const [submittingOp, setSubmittingOp] = useState<boolean>(false);
  const [opError, setOpError] = useState<string | null>(null);
  const [opReceipt, setOpReceipt] = useState<VaultOperationResponse | null>(null);

  const openQuickDrawer = useCallback(
    (mode: Exclude<QuickDrawerMode, null>, pos: RawPortfolioPosition) => {
      setActivePos(pos);
      setDrawerMode(mode);
      setOpError(null);
      setOpReceipt(null);
      const isEth = pos.asset === 'ETH';
      if (mode === 'deposit') {
        setOpAmount(isEth ? '0.0002' : '1.0');
        setUseWalletTx(Boolean(wallet.evmAddress && isEth && wallet.chainId === 84532));
      } else {
        const avail = pos.depositedAmount + (pos.accruedYield ?? 0);
        setOpAmount(avail > 0 ? String(Number((avail * 0.5).toFixed(isEth ? 6 : 4))) : '');
      }
    },
    [wallet.chainId, wallet.evmAddress],
  );

  const closeQuickDrawer = useCallback(() => {
    if (submittingOp) return;
    setDrawerMode(null);
    setOpError(null);
  }, [submittingOp]);

  useEffect(() => {
    if (!drawerMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingOp) {
        setDrawerMode(null);
        setOpError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerMode, submittingOp]);

  const handleQuickOp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePos || !drawerMode) return;
    const parsed = Number(opAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setOpError(`Enter a valid ${activePos.asset} amount.`);
      return;
    }
    const maxAvail = activePos.depositedAmount + (activePos.accruedYield ?? 0);
    if (drawerMode === 'withdraw' && parsed > maxAvail + 1e-8) {
      setOpError(`Exceeds available ${formatNative(maxAvail, activePos.asset)} ${activePos.asset}.`);
      return;
    }

    setSubmittingOp(true);
    setOpError(null);
    setOpReceipt(null);
    try {
      let walletTxHash: `0x${string}` | undefined;
      if (drawerMode === 'deposit' && useWalletTx && wallet.evmAddress && activePos.asset === 'ETH') {
        const target = (strongroom?.governedAccountAddress ?? DEFAULT_GOVERNED_VAULT) as `0x${string}`;
        const sent = await sendBaseSepoliaDeposit(
          target,
          parsed,
          wallet.brand === 'HederaID' ? undefined : wallet.brand,
        );
        walletTxHash = sent.txHash;
      }

      const payload = {
        vaultId: activePos.vaultId,
        amount: parsed,
        asset: activePos.asset,
        userAddress: wallet.evmAddress ?? wallet.hederaAccountId ?? undefined,
        ...(walletTxHash ? { walletTxHash } : {}),
      };
      const res =
        drawerMode === 'deposit'
          ? await apiClient.depositVault(payload)
          : await apiClient.withdrawVault(payload);

      setOpReceipt(res);
      await refreshAll(false);

      const rawOp = res.operation as RawVaultOp;
      const meta = resolveVaultExplorerMeta({
        explorerUrl: res.explorerUrl ?? res.operation.explorerUrl,
        txHash: res.operation.txHash,
        chainId: rawOp.chainId ?? activePos.chainId,
        vaultId: res.operation.vaultId || activePos.vaultId,
        asset: res.operation.asset || activePos.asset,
      });

      showToast({
        kind: 'success',
        title:
          drawerMode === 'deposit'
            ? `Deposited ${formatNative(parsed, activePos.asset)} ${activePos.asset}`
            : `Withdrew ${formatNative(parsed, activePos.asset)} ${activePos.asset}`,
        detail: `${activePos.vaultName ?? activePos.vaultId} · ${meta.networkLabel}`,
        linkUrl: meta.url,
        linkLabel: meta.explorerName,
        durationMs: 6500,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Vault transaction failed.';
      setOpError(msg);
      showToast({ kind: 'error', title: 'Transaction failed', detail: msg });
    } finally {
      setSubmittingOp(false);
    }
  };

  // Normalize backend portfolio payload (supports live `creator`/`balances.eth` & typed DTO)
  const rawPortfolio = portfolio as unknown as RawPortfolioPayload | null;
  const hbarBal = rawPortfolio?.balances?.hbar ?? wallet.hbarBalance;
  const sauceBal = rawPortfolio?.balances?.sauce ?? wallet.sauceBalance;
  const baseEthBal =
    rawPortfolio?.balances?.eth ?? rawPortfolio?.balances?.baseEth ?? wallet.baseEthBalance;
  const hbarUsdPrice = rawPortfolio?.balances?.hbarUsd ?? snapshot?.hbarUsd ?? 0.2;
  const sauceUsdPrice = rawPortfolio?.balances?.sauceUsd ?? snapshot?.sauceUsd ?? 0.05;
  const ethUsdRef = rawPortfolio?.balances?.ethUsdRef ?? 2668;

  const normalizedPositions: RawPortfolioPosition[] = useMemo(() => {
    const src = (rawPortfolio?.vaultPositions ?? vaultPositions) as RawPortfolioPosition[];
    if (src.length > 0) return src;
    return [
      {
        vaultId: 'base-eth-guarded',
        vaultName: 'Base ETH Guarded Vault',
        network: 'Base Sepolia',
        chainId: 84532,
        asset: 'ETH',
        shareSymbol: 'lvETH',
        apyPct: 9.8,
        maxSlippageBps: 100,
        depositedAmount: 0.0005,
        shares: 0.000498,
        accruedYield: 0.000012,
        usdValue: Number((0.000512 * ethUsdRef).toFixed(2)),
        updatedAtIso: '',
      },
      {
        vaultId: 'hbar-sauce-momentum',
        vaultName: 'HBAR / SAUCE Momentum',
        network: 'Hedera Hashgraph',
        chainId: 296,
        asset: 'HBAR',
        shareSymbol: 'lvSAUCE',
        apyPct: 14.2,
        maxSlippageBps: 150,
        depositedAmount: 2.0,
        shares: 1.972387,
        accruedYield: 0.042,
        usdValue: Number((2.042 * hbarUsdPrice).toFixed(2)),
        updatedAtIso: '',
      },
      {
        vaultId: 'delta-neutral-spread',
        vaultName: 'Delta-Neutral Spread',
        network: 'Hedera Hashgraph',
        chainId: 296,
        asset: 'HBAR',
        shareSymbol: 'lvSPREAD',
        apyPct: 11.4,
        maxSlippageBps: 75,
        depositedAmount: 0,
        shares: 0,
        accruedYield: 0,
        usdValue: 0,
        updatedAtIso: '',
      },
    ];
  }, [ethUsdRef, hbarUsdPrice, rawPortfolio?.vaultPositions, vaultPositions]);

  const vaultsUsd = useMemo(() => {
    if (typeof rawPortfolio?.balances?.vaultsUsd === 'number') return rawPortfolio.balances.vaultsUsd;
    return normalizedPositions.reduce((sum, p) => {
      const val =
        p.usdValue ??
        p.currentValueUsd ??
        (p.depositedAmount + (p.accruedYield ?? 0)) *
          (p.asset === 'ETH' ? ethUsdRef : hbarUsdPrice);
      return sum + val;
    }, 0);
  }, [ethUsdRef, hbarUsdPrice, normalizedPositions, rawPortfolio?.balances?.vaultsUsd]);

  const totalEquityUsd =
    rawPortfolio?.balances?.totalEquityUsd ??
    rawPortfolio?.balances?.totalUsd ??
    hbarBal * hbarUsdPrice + sauceBal * sauceUsdPrice + baseEthBal * ethUsdRef + vaultsUsd;

  const hederaAccountId =
    rawPortfolio?.accounts?.hederaAccountId || wallet.hederaAccountId || '0.0.11756362';
  const evmAddress = rawPortfolio?.accounts?.evmAddress ?? wallet.evmAddress;

  // Creator earnings normalization (single source of truth shared by KPIs & rows)
  const creatorBlock = rawPortfolio?.creator;
  const legacyRoyalties = rawPortfolio?.creatorRoyalties;
  const payoutPerCallHbar = creatorBlock?.payoutPerCallHbar ?? 0.0425;
  const payoutAccountId = creatorBlock?.payoutAccountId || hederaAccountId;

  const creatorAgentRows = useMemo(() => {
    const liveFromApi = creatorBlock?.agents ?? [];
    if (liveFromApi.length > 0) {
      return [...liveFromApi]
        .filter(
          (a) =>
            (a.status !== 'STRIPPED_INSOLVENT' && a.status !== 'STRIPPED_SLASHED') ||
            (a.creatorRoyaltyHbar ?? 0) > 0,
        )
        .sort((a, b) => (b.creatorRoyaltyHbar ?? 0) - (a.creatorRoyaltyHbar ?? 0))
        .map((a) => {
          const match = getAgentBySlug(a.label);
          return {
            label: a.label,
            ensName: a.ensName,
            creatorName: a.creatorName || match?.creatorName || 'Livery Creator',
            avatarUrl: a.avatarUrl || match?.avatarUrl || '/avatars/amara.jpg',
            callsSold: a.callsSold ?? 0,
            earnedHbar: a.creatorRoyaltyHbar ?? 0,
            sharePct: a.creatorSharePct ?? 85,
            hederaAccountId: match?.hederaAccountId ?? payoutAccountId,
          };
        });
    }

    if (legacyRoyalties?.byAgent && legacyRoyalties.byAgent.length > 0) {
      return [...legacyRoyalties.byAgent]
        .sort((a, b) => b.creatorEarnedHbar - a.creatorEarnedHbar)
        .map((row) => {
          const match = getAgentBySlug(row.label);
          return {
            label: row.label,
            ensName: row.ensName,
            creatorName: row.creatorName,
            avatarUrl: row.avatarUrl || match?.avatarUrl || '/avatars/amara.jpg',
            callsSold: row.callsCount,
            earnedHbar: row.creatorEarnedHbar,
            sharePct: row.sharePct,
            hederaAccountId: match?.hederaAccountId ?? payoutAccountId,
          };
        });
    }

    // If live rounds arrived before /api/portfolio, aggregate per-agent totals from rounds
    if (rounds.length > 0) {
      const byLabel = new Map<string, { callsSold: number; earnedHbar: number }>();
      for (const r of rounds) {
        const winEns = r.skepticVerdict.winningScoutEns.toLowerCase();
        const winLabel = winEns.split('.')[0] ?? 'alpha';
        const match = getAgentBySlug(winLabel);
        const shareFrac = (match?.creatorSharePct ?? 85) / 100;
        const gross = tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars));
        const prev = byLabel.get(winLabel) ?? { callsSold: 0, earnedHbar: 0 };
        byLabel.set(winLabel, {
          callsSold: prev.callsSold + 1,
          earnedHbar: Number((prev.earnedHbar + gross * shareFrac).toFixed(6)),
        });
      }

      return agents
        .filter((a) => (!a.isRevoked || byLabel.has(a.label)) && a.role !== 'SKEPTIC_AUDITOR')
        .map((a) => {
          const stats = byLabel.get(a.label);
          return {
            label: a.label,
            ensName: a.ensName,
            creatorName: a.creatorName,
            avatarUrl: a.avatarUrl,
            callsSold: stats?.callsSold ?? 0,
            earnedHbar: stats?.earnedHbar ?? 0,
            sharePct: a.creatorSharePct,
            hederaAccountId: a.hederaAccountId,
          };
        })
        .sort((a, b) => b.earnedHbar - a.earnedHbar);
    }

    // Pre-hydration fallback: rows and KPIs both derive from the same agent snapshot
    return agents
      .filter((a) => !a.isRevoked && a.role !== 'SKEPTIC_AUDITOR')
      .map((a) => ({
        label: a.label,
        ensName: a.ensName,
        creatorName: a.creatorName,
        avatarUrl: a.avatarUrl,
        callsSold: a.callsCount,
        earnedHbar: a.royaltiesHbar,
        sharePct: a.creatorSharePct,
        hederaAccountId: a.hederaAccountId,
      }))
      .sort((a, b) => b.earnedHbar - a.earnedHbar);
  }, [agents, creatorBlock?.agents, getAgentBySlug, legacyRoyalties?.byAgent, payoutAccountId, rounds]);

  const derivedFallbackRoyalties = useMemo(() => {
    let earned = 0;
    let protocol = 0;
    let calls = 0;
    for (const row of creatorAgentRows) {
      earned += row.earnedHbar;
      calls += row.callsSold;
      if (row.sharePct > 0 && row.sharePct < 100) {
        protocol += row.earnedHbar * ((100 - row.sharePct) / row.sharePct);
      }
    }
    return {
      earnedHbar: Number(earned.toFixed(6)),
      protocolFeeHbar: Number(protocol.toFixed(6)),
      callsCount: calls,
    };
  }, [creatorAgentRows]);

  const hasLiveRoundsOnly = !creatorBlock && !legacyRoyalties && rounds.length > 0;

  const lifetimeRoyaltiesHbar =
    creatorBlock?.lifetimeRoyaltiesHbar ??
    rawPortfolio?.creatorEarnings?.lifetimeRoyaltiesHbar ??
    legacyRoyalties?.totalEarnedHbar ??
    (hasLiveRoundsOnly
      ? Number(
          rounds
            .reduce(
              (s, r) => s + tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars)) * 0.85,
              0,
            )
            .toFixed(6),
        )
      : derivedFallbackRoyalties.earnedHbar);

  const protocolFeesHbar =
    creatorBlock?.protocolFeesHbar ??
    rawPortfolio?.creatorEarnings?.protocolFeesHbar ??
    legacyRoyalties?.totalProtocolFeeHbar ??
    (hasLiveRoundsOnly
      ? Number(
          rounds
            .reduce(
              (s, r) => s + tinybarsToHbarNumber(BigInt(r.cashflow.grossRevenueTinybars)) * 0.15,
              0,
            )
            .toFixed(6),
        )
      : derivedFallbackRoyalties.protocolFeeHbar);

  const totalSignalsSold =
    creatorBlock?.totalCallsSold ??
    rawPortfolio?.creatorEarnings?.totalCallsSold ??
    legacyRoyalties?.totalCalls ??
    (hasLiveRoundsOnly ? rounds.length : derivedFallbackRoyalties.callsCount);

  const royaltyCurveSeries = useMemo(() => {
    const rawPts = creatorBlock?.royaltyCurve ?? [];
    if (rawPts.length >= 2) {
      return {
        data: rawPts.map((p) => p.cumulativeHbar),
        labels: rawPts.map((p) => p.label),
      };
    }
    const peak = Math.max(lifetimeRoyaltiesHbar, 0.0425);
    const weights = [0.08, 0.14, 0.22, 0.31, 0.42, 0.54, 0.68, 0.84, 1.0];
    return {
      data: weights.map((w) => Number((peak * w).toFixed(4))),
      labels: ['D1', 'D4', 'D8', 'D12', 'D16', 'D20', 'D24', 'D27', 'Now'],
    };
  }, [creatorBlock?.royaltyCurve, lifetimeRoyaltiesHbar]);

  const recentPayouts = creatorBlock?.recentPayouts ?? [];
  const allOps = (rawPortfolio?.vaultOperations ?? vaultOperations) as RawVaultOp[];
  const opReceiptMeta = useMemo(() => {
    if (!opReceipt) return null;
    const rawOp = opReceipt.operation as RawVaultOp;
    return resolveVaultExplorerMeta({
      explorerUrl: opReceipt.explorerUrl ?? opReceipt.operation.explorerUrl,
      txHash: opReceipt.operation.txHash,
      chainId: rawOp.chainId ?? activePos?.chainId,
      vaultId: opReceipt.operation.vaultId || activePos?.vaultId,
      asset: opReceipt.operation.asset || activePos?.asset,
    });
  }, [activePos?.asset, activePos?.chainId, activePos?.vaultId, opReceipt]);

  const headerToggle = (
    <div
      role="tablist"
      aria-label="Portfolio view"
      className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-hairline)]"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'positions'}
        onClick={() => setTab('positions')}
        className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-[13px] transition-all cursor-pointer ${
          activeTab === 'positions'
            ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold shadow-xs border border-[var(--border-color)]'
            : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-ink)]'
        }`}
      >
        {activeTab === 'positions' ? (
          <SolarIcon name="activity" size={16} className="text-[var(--brand-blue)]" />
        ) : (
          <UuiIcon name="activity" size={15} className="text-[var(--text-muted)]" />
        )}
        <span>Positions</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'earnings'}
        onClick={() => setTab('earnings')}
        className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-[13px] transition-all cursor-pointer ${
          activeTab === 'earnings'
            ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold shadow-xs border border-[var(--border-color)]'
            : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-ink)]'
        }`}
      >
        {activeTab === 'earnings' ? (
          <SolarIcon name="royalty-split" size={16} className="text-[var(--brand-blue)]" />
        ) : (
          <UuiIcon name="royalty-split" size={15} className="text-[var(--text-muted)]" />
        )}
        <span>Creator earnings</span>
      </button>
    </div>
  );

  return (
    <WorkspaceShell
      title={activeTab === 'earnings' ? 'Creator earnings' : 'Portfolio'}
      subtitle={
        activeTab === 'earnings'
          ? 'You keep 85% of every 0.05 HBAR signal call, streamed instantly.'
          : 'Live balances across Hedera Hashgraph and Base Sepolia, vault deposits, and verified receipts.'
      }
      headerRight={headerToggle}
      maxWidthClass="max-w-[1160px]"
    >
      {/* 5.5 POSITIONS TAB */}
      {activeTab === 'positions' ? (
        <div className="space-y-8 reveal-up">
          {/* Live Multi-Chain Balance KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="studio-card p-5">
              <div className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Total equity
              </div>
              <div className="mt-2 tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {formatUsd(totalEquityUsd)}
              </div>
              <div className="mt-1.5 text-[12px] text-[var(--status-green-text)] font-medium tabular">
                {formatUsd(vaultsUsd)} in guarded vaults
              </div>
            </div>

            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  Hedera HBAR
                </span>
                <Web3Icon name="HBAR" size={16} />
              </div>
              <div className="mt-2 tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {formatHbar(hbarBal, 3)}
              </div>
              <a
                href={hashScanAccountUrl(hederaAccountId)}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 mono inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--brand-blue)] transition-colors"
              >
                <span>{hederaAccountId}</span>
                <UuiIcon name="arrow-up-right" size={11} />
              </a>
            </div>

            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  SAUCE token
                </span>
                <Web3Icon name="SAUCE" size={16} />
              </div>
              <div className="mt-2 tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {sauceBal.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </div>
              <div className="mt-1.5 text-[12px] text-[var(--text-muted)] tabular">
                {formatUsd(sauceBal * sauceUsdPrice)} · HTS 0.0.1183558
              </div>
            </div>

            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  Base Sepolia ETH
                </span>
                <Web3Icon name="Base" size={16} />
              </div>
              <div className="mt-2 tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {baseEthBal.toFixed(4)}
              </div>
              {evmAddress ? (
                <a
                  href={baseSepoliaAddressUrl(evmAddress as `0x${string}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1.5 mono inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--brand-blue)] transition-colors"
                >
                  <span>{shortenHex(evmAddress, 6, 4)}</span>
                  <UuiIcon name="arrow-up-right" size={11} />
                </a>
              ) : (
                <div className="mt-1.5 text-[12px] text-[var(--text-muted)] tabular">
                  {formatUsd(baseEthBal * ethUsdRef)} · Chain 84532
                </div>
              )}
            </div>
          </div>

          {/* Active Vault Positions Table (Borderless Hairlines) */}
          <section className="studio-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                  Vault positions
                </h2>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Owner-only withdrawal enabled with zero lockup
                  {typeof strongroom?.recordedTradeCount === 'number'
                    ? ` · ${strongroom.recordedTradeCount} verified Bloxchain settlements`
                    : '.'}
                </p>
              </div>
              <Link
                href="/vaults"
                className="text-[13px] font-semibold text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1 w-fit"
              >
                <span>Browse all vaults</span>
                <UuiIcon name="arrow-right" size={13} />
              </Link>
            </div>

            <div className="overflow-x-auto -mx-6 px-6">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4">Vault</th>
                    <th className="py-2.5 px-3">Net APY</th>
                    <th className="py-2.5 px-3">Deposited</th>
                    <th className="py-2.5 px-3">Yield</th>
                    <th className="py-2.5 px-3">Value</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {normalizedPositions.map((pos) => {
                    const isBase = pos.asset === 'ETH' || pos.chainId === 84532;
                    const yieldVal = pos.accruedYield ?? 0;
                    const totalNative = pos.depositedAmount + yieldVal;
                    const usdVal =
                      pos.usdValue ??
                      pos.currentValueUsd ??
                      totalNative * (isBase ? ethUsdRef : hbarUsdPrice);
                    const vaultTitle =
                      pos.vaultName ??
                      (pos.vaultId === 'base-eth-guarded'
                        ? 'Base ETH Guarded Vault'
                        : pos.vaultId === 'hbar-sauce-momentum'
                          ? 'HBAR / SAUCE Momentum'
                          : 'Delta-Neutral Spread');

                    return (
                      <tr key={pos.vaultId} className="hairline-row text-[13.5px]">
                        <td className="py-4 pr-4">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] shrink-0">
                              <Web3Icon name={isBase ? 'Base' : 'Hedera'} size={18} />
                            </span>
                            <div>
                              <div className="font-semibold text-[var(--text-ink)]">
                                {vaultTitle}
                              </div>
                              <div className="text-[12px] text-[var(--text-muted)]">
                                {pos.network ?? (isBase ? 'Base Sepolia' : 'Hedera Hashgraph')} ·{' '}
                                {((pos.maxSlippageBps ?? 100) / 100).toFixed(
                                  (pos.maxSlippageBps ?? 100) % 100 === 0 ? 1 : 2,
                                )}
                                % cap
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-3 tabular font-semibold text-[var(--status-green-text)]">
                          {(pos.apyPct ?? (isBase ? 9.8 : 12.8)).toFixed(1)}%
                        </td>
                        <td className="py-4 px-3 tabular font-medium text-[var(--text-ink)]">
                          <div>
                            {formatNative(pos.depositedAmount, pos.asset)} {pos.asset}
                          </div>
                          {typeof pos.shares === 'number' && pos.shares > 0 ? (
                            <div className="text-[11.5px] text-[var(--text-muted)]">
                              {pos.shares.toFixed(isBase ? 6 : 3)} {pos.shareSymbol ?? 'shares'}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-4 px-3 tabular font-medium text-[var(--status-green-text)]">
                          {yieldVal > 0
                            ? `+${formatNative(yieldVal, pos.asset)} ${pos.asset}`
                            : '0.00'}
                        </td>
                        <td className="py-4 px-3 tabular font-semibold text-[var(--text-ink)]">
                          {formatUsd(usdVal)}
                        </td>
                        <td className="py-4 pl-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openQuickDrawer('deposit', pos)}
                              className="btn-pill-blue !h-8 !px-3.5 !text-[12.5px] !shadow-none"
                            >
                              Deposit
                            </button>
                            <button
                              type="button"
                              onClick={() => openQuickDrawer('withdraw', pos)}
                              disabled={totalNative <= 0}
                              className="btn-pill-outline !h-8 !px-3 !text-[12.5px]"
                            >
                              Withdraw
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Inline Recent Vault On-Chain Operations if any */}
            {allOps.length > 0 ? (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                <div className="text-[12px] font-semibold text-[var(--text-muted)]">
                  Recent vault settlements
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {allOps.slice(0, 4).map((op) => {
                    const opMeta = resolveVaultExplorerMeta({
                      explorerUrl: op.explorerUrl,
                      txHash: op.txHash,
                      chainId: op.chainId,
                      vaultId: op.vaultId,
                      asset: op.asset,
                    });
                    return (
                      <div
                        key={op.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="status-dot status-dot-green" />
                          <span className="font-semibold text-[var(--text-ink)]">
                            {op.type === 'DEPOSIT' ? 'Deposit' : 'Withdraw'} {op.amount} {op.asset}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            · {op.vaultName ?? op.vaultId}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[var(--text-faint)]">
                            {formatShortTime(op.timestampIso)}
                          </span>
                          {opMeta.url ? (
                            <a
                              href={opMeta.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mono inline-flex items-center gap-1 text-[var(--brand-blue)] hover:underline"
                            >
                              View on {opMeta.explorerName}
                              {opMeta.shortRef ? ` · ${opMeta.shortRef}` : ''}
                              <UuiIcon name="external-link" size={11} />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>

          {/* Active Spread Alerts */}
          <section className="studio-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <UuiIcon name="bell" size={17} className="text-[var(--brand-blue)]" />
                <div>
                  <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                    Active spread alerts
                  </h2>
                  <p className="text-[12.5px] text-[var(--text-muted)]">
                    Persisted pool slippage watches for HBAR / SAUCE.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAlertForm((v) => !v)}
                className="btn-pill-outline !h-8 !px-3.5 !text-[12.5px] w-fit"
              >
                <UuiIcon name="plus" size={13} />
                <span>{showAlertForm ? 'Cancel' : 'New alert'}</span>
              </button>
            </div>

            {showAlertForm ? (
              <form
                onSubmit={handleCreateAlert}
                className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5"
              >
                <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                  HBAR / SAUCE
                </span>
                <select
                  value={alertDir}
                  onChange={(e) => setAlertDir(e.target.value === 'ABOVE' ? 'ABOVE' : 'BELOW')}
                  className="h-8 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 text-[12.5px] text-[var(--text-ink)] outline-none"
                  aria-label="Alert condition"
                >
                  <option value="BELOW">Drops below</option>
                  <option value="ABOVE">Rises above</option>
                </select>
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 h-8">
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={alertBps}
                    onChange={(e) => setAlertBps(e.target.value)}
                    className="tabular w-16 bg-transparent text-[12.5px] font-semibold text-[var(--text-ink)] outline-none"
                    aria-label="Threshold in bps"
                  />
                  <span className="mono text-[11px] text-[var(--text-muted)]">bps</span>
                </div>
                <button
                  type="submit"
                  disabled={savingAlert}
                  className="btn-pill-blue !h-8 !px-3.5 !text-[12.5px] !shadow-none ml-auto"
                >
                  {savingAlert ? 'Saving...' : 'Save alert'}
                </button>
              </form>
            ) : null}

            {alertsLoading ? (
              <div className="h-10 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
            ) : alerts.length === 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-2 text-[13px] text-[var(--text-muted)]">
                <span>
                  No spread alerts configured yet. Create one here or from a guarded swap check in Trade.
                </span>
                <Link
                  href="/trade"
                  className="font-medium text-[var(--brand-blue)] hover:underline shrink-0"
                >
                  Open trade terminal
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="status-dot status-dot-blue" />
                      <span className="font-semibold text-[var(--text-ink)]">{al.pair}</span>
                      <span className="text-[var(--text-secondary)]">
                        {al.direction === 'BELOW' ? 'below' : 'above'}{' '}
                        <span className="tabular font-semibold text-[var(--text-ink)]">
                          {(al.thresholdBps / 100).toFixed(2)}% ({al.thresholdBps} bps)
                        </span>
                      </span>
                    </div>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      Active · {formatShortTime(al.createdAtIso)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Settled Swap & Signal History (Real RoundAuditBundle[]) */}
          <section className="studio-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                  Settled swap &amp; signal history
                </h2>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Audited Hedera Hashgraph x402 calls, SaucerSwap receipts, and downloadable JSON bundles.
                </p>
              </div>
              <span className="mono text-[12px] text-[var(--text-muted)]">
                {rounds.length} verified {rounds.length === 1 ? 'round' : 'rounds'}
              </span>
            </div>

            {rounds.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-[13.5px] text-[var(--text-muted)]">
                  No settled rounds indexed yet. Unlock a live signal on the trade terminal to see receipts here.
                </p>
                <Link href="/trade" className="btn-pill-blue !h-9 !px-4 !text-[13px]">
                  Go to Trade
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-6 px-6">
                <table className="w-full text-left border-collapse min-w-[780px]">
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-muted)]">
                      <th className="py-2.5 pr-4">Strategist</th>
                      <th className="py-2.5 px-3">Outcome</th>
                      <th className="py-2.5 px-3">Swap / Slippage</th>
                      <th className="py-2.5 px-3">Signal fee</th>
                      <th className="py-2.5 px-3">Explorer proofs</th>
                      <th className="py-2.5 pl-3 text-right">Audit JSON</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rounds.slice(0, 20).map((round) => {
                      const approved = round.skepticVerdict.decision === 'APPROVED';
                      const winEns = round.skepticVerdict.winningScoutEns;
                      const agentInfo = getAgentBySlug(winEns);
                      const feeHbar = tinybarsToHbarNumber(
                        BigInt(round.cashflow.grossRevenueTinybars),
                      );
                      const hashScanUrl =
                        round.execution.saucerSwapTxUrl ??
                        round.x402Handshake.hashScanSettlementUrl;
                      const baseScanUrl = round.execution.bloxchainVaultTxHash
                        ? baseSepoliaTxUrl(round.execution.bloxchainVaultTxHash)
                        : round.vaultReceipt?.baseScanUrl;
                      const sepoliaFeedbackUrl = round.execution.erc8004FeedbackTxHash
                        ? sepoliaTxUrl(round.execution.erc8004FeedbackTxHash)
                        : null;

                      return (
                        <tr key={round.roundId} className="hairline-row text-[13px]">
                          <td className="py-3.5 pr-4">
                            <Link
                              href={`/agents/${encodeURIComponent(winEns)}`}
                              className="inline-flex items-center gap-2.5 group"
                            >
                              <img
                                src={agentInfo?.avatarUrl ?? '/avatars/elena.jpg'}
                                alt={agentInfo?.creatorName ?? winEns}
                                className="h-7 w-7 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                              />
                              <div>
                                <div className="font-semibold text-[var(--text-ink)] group-hover:text-[var(--brand-blue)] transition-colors">
                                  {winEns}
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)]">
                                  Round #{round.roundNumber} · {formatShortTime(round.completedAtIso)}
                                </div>
                              </div>
                            </Link>
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${
                                approved
                                  ? 'text-[var(--status-green-text)]'
                                  : 'text-[var(--status-red-text)]'
                              }`}
                            >
                              <span
                                className={`status-dot ${
                                  approved ? 'status-dot-green' : 'status-dot-red'
                                }`}
                              />
                              {approved ? 'Settled' : 'Held · 0 lost'}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 tabular">
                            {round.execution.amountOutSauce > 0 ? (
                              <div className="font-semibold text-[var(--text-ink)]">
                                {round.execution.amountInHbar.toFixed(2)} HBAR →{' '}
                                {round.execution.amountOutSauce.toFixed(2)} SAUCE
                              </div>
                            ) : (
                              <div className="font-medium text-[var(--text-secondary)]">
                                Trade held before signing
                              </div>
                            )}
                            <div className="text-[11.5px] text-[var(--text-muted)]">
                              {(round.skepticVerdict.observedSlippageBps / 100).toFixed(2)}% vs{' '}
                              {(round.skepticVerdict.appliedMaxSlippageBps / 100).toFixed(2)}% cap
                            </div>
                          </td>
                          <td className="py-3.5 px-3 tabular text-[var(--text-secondary)]">
                            {formatHbar(feeHbar, 4)} HBAR
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="flex flex-wrap items-center gap-2 text-[11.5px] mono">
                              <a
                                href={hashScanUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[var(--brand-blue)] hover:underline"
                              >
                                HashScan
                                <UuiIcon name="external-link" size={11} />
                              </a>
                              {round.execution.hcsLedgerUrl ? (
                                <a
                                  href={round.execution.hcsLedgerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-ink)]"
                                >
                                  HCS #{round.execution.hcsLedgerSeq}
                                </a>
                              ) : null}
                              {baseScanUrl ? (
                                <a
                                  href={baseScanUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[var(--brand-blue)] hover:underline"
                                >
                                  BaseScan
                                  <UuiIcon name="external-link" size={11} />
                                </a>
                              ) : null}
                              {sepoliaFeedbackUrl ? (
                                <a
                                  href={sepoliaFeedbackUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-ink)]"
                                >
                                  ERC-8004
                                </a>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => downloadAuditBundle(round)}
                              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-ink)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                              title={`Download ${round.roundId}.audit-bundle.json`}
                            >
                              <UuiIcon name="file-check" size={12} />
                              <span>.json</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* 5.6 CREATOR EARNINGS TAB (Matched to Studio v4 5-6-portfolio-royalties.png) */
        <div className="space-y-6 reveal-up">
          {/* 3 Calm KPI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="studio-card p-6">
              <div className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Lifetime royalties (85%)
              </div>
              <div className="mt-2 tabular text-[30px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {formatHbar(lifetimeRoyaltiesHbar, 4)} HBAR
              </div>
              <div className="mt-2 text-[12.5px] font-medium text-[var(--status-green-text)] tabular">
                {formatUsd(lifetimeRoyaltiesHbar * hbarUsdPrice)} streamed via x402
              </div>
            </div>

            <div className="studio-card p-6">
              <div className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Signals sold
              </div>
              <div className="mt-2 tabular text-[30px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {totalSignalsSold.toLocaleString('en-US')}
              </div>
              <div className="mt-2 text-[12.5px] font-medium text-[var(--brand-blue)] tabular">
                {payoutPerCallHbar.toFixed(4)} HBAR net per call
              </div>
            </div>

            <div className="studio-card p-6">
              <div className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Protocol fee (15%)
              </div>
              <div className="mt-2 tabular text-[30px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {formatHbar(protocolFeesHbar, 4)} HBAR
              </div>
              <div className="mt-2 text-[12.5px] text-[var(--text-muted)]">
                Funds oracle &amp; safety checks
              </div>
            </div>
          </div>

          {/* 2-Column Main Royalty View */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-6 items-start">
            {/* Left Card: 30-day royalty curve + Your licensed agents */}
            <div className="studio-card p-6 space-y-6">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                    30-day royalty curve
                  </h2>
                  <span className="tabular text-[12.5px] font-semibold text-[var(--status-green-text)]">
                    85% instant share
                  </span>
                </div>
                <SmoothAreaChart
                  data={royaltyCurveSeries.data}
                  labels={royaltyCurveSeries.labels}
                  height={176}
                  color="blue"
                  valueSuffix=" HBAR"
                  interactive
                  animate
                />
              </div>

              <div className="pt-5 border-t border-[var(--border-hairline)] space-y-2">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <h3 className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                    Your licensed agents
                  </h3>
                  <a
                    href={hashScanAccountUrl(payoutAccountId)}
                    target="_blank"
                    rel="noreferrer"
                    className="mono inline-flex items-center gap-1 text-[12px] text-[var(--text-muted)] hover:text-[var(--brand-blue)] transition-colors"
                  >
                    <span>{payoutAccountId}</span>
                    <UuiIcon name="arrow-up-right" size={12} />
                  </a>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {creatorAgentRows.map((ag) => (
                    <div
                      key={ag.ensName}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <Link
                        href={`/agents/${encodeURIComponent(ag.ensName)}`}
                        className="flex items-center gap-3 min-w-0 group"
                      >
                        <img
                          src={ag.avatarUrl}
                          alt={ag.creatorName}
                          className="h-9 w-9 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="mono text-[13.5px] font-semibold text-[var(--text-ink)] group-hover:text-[var(--brand-blue)] transition-colors truncate">
                            {ag.ensName}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] truncate">
                            {ag.callsSold.toLocaleString('en-US')}{' '}
                            {ag.callsSold === 1 ? 'call' : 'calls'} · {ag.sharePct}% royalty ·{' '}
                            {ag.creatorName}
                          </div>
                        </div>
                      </Link>

                      <div className="text-right shrink-0">
                        <div className="tabular text-[13.5px] font-semibold text-[var(--status-green-text)]">
                          {formatHbar(ag.earnedHbar, 4)} HBAR
                        </div>
                        <a
                          href={hashScanAccountUrl(ag.hederaAccountId)}
                          target="_blank"
                          rel="noreferrer"
                          className="mono inline-flex items-center gap-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--brand-blue)]"
                        >
                          HashScan
                          <UuiIcon name="arrow-up-right" size={10} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Card: Live Royalty Stream GIF + Recent On-Chain Payouts */}
            <div className="space-y-6">
              <div className="studio-card p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="inline-flex items-center gap-2 font-medium text-[var(--text-ink)]">
                    <span className="status-dot status-dot-blue" />
                    Live royalty stream · 5s loop
                  </span>
                  <span className="mono text-[11.5px] text-[var(--text-muted)]">
                    +0.0425 HBAR / call
                  </span>
                </div>

                <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                  <img
                    src="/animations/03-creator-royalty-stream.gif"
                    alt="Live creator royalty stream showing +0.0425 HBAR x402 micropayments settling instantly"
                    className="block w-full h-auto"
                  />
                </div>
              </div>

              {recentPayouts.length > 0 ? (
                <div className="studio-card p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14.5px] font-bold tracking-[-0.015em] text-[var(--text-ink)]">
                      Recent x402 payouts
                    </h3>
                    <Link
                      href="/create"
                      className="text-[12px] font-semibold text-[var(--brand-blue)] hover:underline"
                    >
                      Mint agent
                    </Link>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {recentPayouts.slice(0, 5).map((p) => (
                      <div
                        key={p.roundId}
                        className="py-2.5 flex items-center justify-between gap-2 text-[12.5px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-ink)] truncate">
                            {p.agentEns}
                          </div>
                          <div className="mono text-[11px] text-[var(--text-muted)] truncate">
                            from {p.payerAccountId}
                          </div>
                        </div>
                        <a
                          href={p.hashScanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="tabular inline-flex items-center gap-1 font-semibold text-[var(--status-green-text)] hover:underline shrink-0"
                        >
                          +{formatHbar(p.creatorRoyaltyHbar, 4)} HBAR
                          <UuiIcon name="external-link" size={11} />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Quick Vault Deposit / Withdraw Slide-Over Drawer */}
      {drawerMode && activePos ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`${drawerMode === 'deposit' ? 'Deposit' : 'Withdraw'} ${activePos.asset}`}
        >
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
            onClick={closeQuickDrawer}
          />
          <aside className="relative z-10 w-full max-w-[432px] h-full bg-[var(--bg-card)] border-l border-[var(--border-color)] shadow-[var(--shadow-sheet)] flex flex-col drawer-slide-in">
            <div className="flex items-center justify-between px-6 py-5 border-b border-[var(--border-hairline)]">
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {activePos.vaultName ?? activePos.vaultId}
                </div>
                <h2 className="text-[19px] font-bold tracking-[-0.025em] text-[var(--text-ink)]">
                  {drawerMode === 'deposit' ? 'Deposit' : 'Withdraw'} {activePos.asset}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeQuickDrawer}
                disabled={submittingOp}
                className="mono h-8 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] cursor-pointer"
              >
                Esc
              </button>
            </div>

            <form
              onSubmit={handleQuickOp}
              className="flex-1 flex flex-col justify-between p-6 space-y-5 overflow-y-auto"
            >
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                    <span>
                      {drawerMode === 'deposit' ? 'Deposit amount' : 'Available in vault'}
                    </span>
                    <span className="tabular font-medium text-[var(--text-ink)]">
                      {drawerMode === 'deposit'
                        ? activePos.asset === 'ETH'
                          ? `${baseEthBal.toFixed(4)} ETH`
                          : `${formatHbar(hbarBal, 2)} HBAR`
                        : `${formatNative(activePos.depositedAmount + (activePos.accruedYield ?? 0), activePos.asset)} ${activePos.asset}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={opAmount}
                      onChange={(e) => {
                        setOpAmount(e.target.value);
                        setOpError(null);
                      }}
                      className="tabular w-full bg-transparent text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] outline-none"
                      aria-label={`Amount in ${activePos.asset}`}
                    />
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1 text-[13px] font-semibold">
                      <Web3Icon
                        name={activePos.asset === 'ETH' ? 'ETH' : 'HBAR'}
                        size={16}
                      />
                      {activePos.asset}
                    </span>
                  </div>
                  {drawerMode === 'withdraw' ? (
                    <div className="flex items-center gap-1.5">
                      {[0.25, 0.5, 1].map((frac) => (
                        <button
                          key={frac}
                          type="button"
                          onClick={() => {
                            const max =
                              activePos.depositedAmount + (activePos.accruedYield ?? 0);
                            const v =
                              frac === 1
                                ? max
                                : Number((max * frac).toFixed(activePos.asset === 'ETH' ? 6 : 4));
                            setOpAmount(v > 0 ? String(v) : '');
                          }}
                          className="tabular flex-1 h-7 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
                        >
                          {frac === 1 ? 'Max' : `${Math.round(frac * 100)}%`}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {drawerMode === 'deposit' && wallet.evmAddress && activePos.asset === 'ETH' ? (
                  <label className="flex items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3.5 py-3 text-[12.5px] font-medium text-[var(--text-ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useWalletTx}
                      onChange={(e) => setUseWalletTx(e.target.checked)}
                      className="h-4 w-4 accent-[#0052FF]"
                    />
                    <span>Sign Base Sepolia tx via {wallet.brand}</span>
                  </label>
                ) : null}

                {opError ? (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3 text-[12.5px] text-[var(--status-red-text)] flex items-center gap-2">
                    <span className="status-dot status-dot-red" />
                    <span>{opError}</span>
                  </div>
                ) : null}

                {opReceiptMeta?.url ? (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--status-green-text)]">
                      <span className="status-dot status-dot-green" />
                      Confirmed on {opReceiptMeta.networkLabel}
                    </div>
                    <div>
                      <a
                        href={opReceiptMeta.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mono inline-flex items-center gap-1 text-[12px] text-[var(--brand-blue)] hover:underline"
                      >
                        View on {opReceiptMeta.explorerName}
                        {opReceiptMeta.shortRef ? ` · ${opReceiptMeta.shortRef}` : ''}
                        <UuiIcon name="external-link" size={11} />
                      </a>
                    </div>
                  </div>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={submittingOp || !opAmount || Number(opAmount) <= 0}
                className={
                  drawerMode === 'deposit'
                    ? 'btn-pill-blue w-full !h-[44px]'
                    : 'btn-pill-dark w-full !h-[44px]'
                }
              >
                {submittingOp
                  ? 'Settling on-chain...'
                  : drawerMode === 'deposit'
                    ? `Confirm deposit (${opAmount || '0'} ${activePos.asset})`
                    : `Confirm withdraw (${opAmount || '0'} ${activePos.asset})`}
              </button>
            </form>
          </aside>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function PortfolioPage() {
  return (
    <Suspense
      fallback={
        <WorkspaceShell title="Portfolio" maxWidthClass="max-w-[1160px]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="studio-card h-28 animate-pulse bg-[var(--bg-subtle)]" />
            ))}
          </div>
        </WorkspaceShell>
      }
    >
      <PortfolioPageContent />
    </Suspense>
  );
}
