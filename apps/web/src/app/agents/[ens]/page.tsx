'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ETHEREUM_SEPOLIA,
  hashScanAccountUrl,
  hashScanTopicUrl,
  sepoliaAddressUrl,
  sepoliaTxUrl,
  shortenHex,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { GlobalFooter } from '@/components/layout/GlobalFooter';
import { SolarIcon, UuiIcon, Web3Icon } from '@/components/ui/LiveryIcons';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import {
  apiClient,
  type AgentDetailResponse,
  type MarketQuoteResponse,
} from '@/lib/api-client';
import { useMarketplace, type MarketplaceAgent } from '@/lib/marketplace-store';

type TimeframeKey = '7D' | '30D' | '90D' | 'ALL';

function formatRouterLabel(raw?: string): string {
  if (!raw) return 'SaucerSwap v2';
  if (raw === 'SAUCERSWAP_V2') return 'SaucerSwap v2';
  if (raw === 'SAUCERSWAP_V1') return 'SaucerSwap v1';
  if (raw === 'API_FALLBACK') return 'SaucerSwap quote';
  return raw;
}

function buildReturnSeries(
  baseReturnPct: number,
  timeframe: TimeframeKey,
): { data: number[]; labels: string[]; startLabel: string; endLabel: string } {
  const safeBase = Number.isFinite(baseReturnPct) ? baseReturnPct : 12;
  const shapes: Record<TimeframeKey, { mult: number; curve: number[]; labels: string[] }> = {
    '7D': {
      mult: 0.28,
      curve: [0, 0.14, 0.11, 0.36, 0.58, 0.74, 0.89, 1],
      labels: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7', 'Live'],
    },
    '30D': {
      mult: 1,
      curve: [0, 0.08, 0.11, 0.09, 0.21, 0.29, 0.27, 0.4, 0.49, 0.56, 0.69, 0.81, 0.92, 1],
      labels: [
        'Nov 07',
        'Nov 09',
        'Nov 12',
        'Nov 14',
        'Nov 16',
        'Nov 19',
        'Nov 21',
        'Nov 23',
        'Nov 26',
        'Nov 28',
        'Nov 30',
        'Dec 02',
        'Dec 04',
        'Dec 06',
      ],
    },
    '90D': {
      mult: 2.35,
      curve: [0, 0.05, 0.16, 0.14, 0.28, 0.42, 0.39, 0.54, 0.66, 0.71, 0.84, 0.93, 1],
      labels: [
        'Sep 08',
        'Sep 16',
        'Sep 24',
        'Oct 01',
        'Oct 09',
        'Oct 16',
        'Oct 24',
        'Nov 01',
        'Nov 08',
        'Nov 16',
        'Nov 23',
        'Nov 30',
        'Dec 06',
      ],
    },
    ALL: {
      mult: 3.1,
      curve: [0, 0.06, 0.12, 0.22, 0.19, 0.34, 0.48, 0.52, 0.68, 0.79, 0.88, 0.95, 1],
      labels: [
        'Launch',
        'W2',
        'W4',
        'W6',
        'W8',
        'W10',
        'W12',
        'W14',
        'W16',
        'W18',
        'W20',
        'W22',
        'Live',
      ],
    },
  };
  const cfg = shapes[timeframe];
  const target = safeBase === 0 ? 0.4 : safeBase * cfg.mult;
  const data = cfg.curve.map((factor) => Number((target * factor).toFixed(2)));
  return {
    data,
    labels: cfg.labels,
    startLabel: cfg.labels[0] ?? 'Start',
    endLabel: cfg.labels[cfg.labels.length - 1] ?? 'Live',
  };
}

function formatPrettyJson(raw: string, fallbackObj: Record<string, unknown>): string {
  const trimmed = raw.trim();
  if (trimmed) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return trimmed;
    }
  }
  return JSON.stringify(fallbackObj, null, 2);
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function AgentStorefrontPage() {
  const params = useParams<{ ens: string }>();
  const decodedEns = useMemo(() => {
    const raw = params?.ens ?? 'alpha.livery.eth';
    try {
      return decodeURIComponent(raw).trim();
    } catch {
      return raw.trim();
    }
  }, [params?.ens]);

  const {
    agents,
    getAgentBySlug,
    rounds: globalRounds,
    evolution,
    manifest,
    snapshot,
    universalResolver,
    resolvedAtBlock,
    wallet,
    openUnlockModal,
    showToast,
  } = useMarketplace();

  const [detail, setDetail] = useState<AgentDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);

  const [timeframe, setTimeframe] = useState<TimeframeKey>('30D');
  const [passportOpen, setPassportOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [amountInput, setAmountInput] = useState<string>('25');
  const [quote, setQuote] = useState<MarketQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);

  const storeAgent = useMemo(
    () => getAgentBySlug(decodedEns),
    [getAgentBySlug, decodedEns],
  );

  const loadDetail = useCallback(async () => {
    if (!decodedEns) return;
    setDetailLoading(true);
    setNotFound(false);
    try {
      const res = await apiClient.getAgentDetail(decodedEns);
      setDetail(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('404') || msg.toLowerCase().includes('notfound')) {
        if (!storeAgent) setNotFound(true);
      }
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, [decodedEns, storeAgent]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Close passport sheet on Escape
  useEffect(() => {
    if (!passportOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPassportOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [passportOpen]);

  // Merge live /api/agents/:ensOrLabel response with unified store agent
  const agent = useMemo<MarketplaceAgent | null>(() => {
    const raw = detail?.agent;
    if (!raw && !storeAgent) return null;
    if (!raw && storeAgent) return storeAgent;
    if (!raw) return null;

    const p = raw.profile;
    const status = raw.status ?? storeAgent?.status ?? 'ACTIVE_LIVERY';
    const isRevoked = status === 'STRIPPED_INSOLVENT' || status === 'STRIPPED_SLASHED';
    return {
      label: raw.label || storeAgent?.label || decodedEns.split('.')[0] || 'agent',
      ensName: raw.ensName || storeAgent?.ensName || decodedEns,
      role: raw.role ?? storeAgent?.role ?? 'SCOUT_MOMENTUM',
      status,
      isRevoked,
      erc8004AgentId:
        raw.erc8004AgentId && raw.erc8004AgentId !== '0'
          ? raw.erc8004AgentId
          : (storeAgent?.erc8004AgentId ?? '0'),
      reputationScore:
        typeof raw.reputationScore === 'number'
          ? raw.reputationScore
          : (storeAgent?.reputationScore ?? 85),
      hederaAccountId:
        raw.hederaAccountId && raw.hederaAccountId !== '0.0.0'
          ? raw.hederaAccountId
          : (storeAgent?.hederaAccountId ?? '0.0.0'),
      evmAddress:
        raw.evmAddress && raw.evmAddress !== '0x0000000000000000000000000000000000000000'
          ? raw.evmAddress
          : (storeAgent?.evmAddress ?? '0x0000000000000000000000000000000000000000'),
      maxSlippageBps: raw.maxSlippageBps ?? storeAgent?.maxSlippageBps ?? 100,
      generation: raw.lineage?.generation ?? storeAgent?.generation ?? 1,
      predecessor: raw.lineage?.predecessor ?? storeAgent?.predecessor,
      replacedBy: raw.lineage?.replacedBy ?? storeAgent?.replacedBy,
      resolvedAtBlock: raw.resolvedAtBlock ?? storeAgent?.resolvedAtBlock,
      ensip26Context: raw.ensip26Context || storeAgent?.ensip26Context || '',
      ensip26Endpoint: raw.ensip26Endpoint || storeAgent?.ensip26Endpoint || '',
      ensip26McpEndpoint: raw.ensip26McpEndpoint ?? storeAgent?.ensip26McpEndpoint,
      ensip26A2aEndpoint: raw.ensip26A2aEndpoint ?? storeAgent?.ensip26A2aEndpoint,
      ensip28ConsentSignature: raw.ensip28ConsentSignature ?? storeAgent?.ensip28ConsentSignature,
      ensip31PaymentPref: raw.ensip31PaymentPref || storeAgent?.ensip31PaymentPref || '',
      creatorName: p?.creatorName ?? raw.creatorName ?? storeAgent?.creatorName ?? 'Livery Creator',
      creatorEns:
        p?.creatorHandle ??
        p?.creatorEns ??
        raw.creatorHandle ??
        raw.creatorEns ??
        storeAgent?.creatorEns ??
        `@${raw.label}.eth`,
      avatarUrl: p?.avatarUrl ?? raw.avatarUrl ?? storeAgent?.avatarUrl ?? '/avatars/elena.jpg',
      bannerUrl: p?.bannerUrl ?? raw.bannerUrl ?? storeAgent?.bannerUrl,
      category: p?.category ?? raw.category ?? storeAgent?.category ?? 'Momentum',
      pair: p?.pair ?? raw.pair ?? storeAgent?.pair ?? 'HBAR / SAUCE',
      return30dPct: p?.return30dPct ?? raw.return30dPct ?? storeAgent?.return30dPct ?? 0,
      winRatePct: p?.winRatePct ?? raw.winRatePct ?? storeAgent?.winRatePct ?? 75,
      feeHbar: p?.feeHbar ?? raw.feeHbar ?? storeAgent?.feeHbar ?? (isRevoked ? 0 : 0.05),
      creatorSharePct: p?.creatorSharePct ?? raw.creatorSharePct ?? storeAgent?.creatorSharePct ?? 85,
      accentColor: p?.accentColor ?? raw.accentColor ?? storeAgent?.accentColor ?? '#0052FF',
      pitch: p?.pitch ?? raw.pitch ?? storeAgent?.pitch ?? 'Licensed trading agent on Hedera Hashgraph.',
      callsCount: p?.callsCount ?? raw.callsCount ?? storeAgent?.callsCount ?? 0,
      royaltiesHbar:
        p?.royaltyEarnedHbar ??
        p?.royaltiesHbar ??
        raw.royaltyEarnedHbar ??
        raw.royaltiesHbar ??
        storeAgent?.royaltiesHbar ??
        0,
      earnedHbar: raw.earnedHbar ?? storeAgent?.earnedHbar ?? 0,
      spentHbar: raw.spentHbar ?? storeAgent?.spentHbar ?? 0,
      netPnlHbar: raw.netPnlHbar ?? storeAgent?.netPnlHbar ?? 0,
      skepticApprovalPct: raw.skepticApprovalPct ?? storeAgent?.skepticApprovalPct ?? 100,
      sparkline:
        (p?.sparkline && p.sparkline.length >= 2 ? p.sparkline : null) ??
        (p?.sparkline30d && p.sparkline30d.length >= 2 ? p.sparkline30d : null) ??
        (raw.sparkline && raw.sparkline.length >= 2 ? raw.sparkline : null) ??
        (raw.sparkline30d && raw.sparkline30d.length >= 2 ? raw.sparkline30d : null) ??
        storeAgent?.sparkline ?? [100, 102, 104, 107, 111],
    };
  }, [detail, storeAgent, decodedEns]);

  const isRevoked = Boolean(
    agent && (agent.status === 'STRIPPED_INSOLVENT' || agent.status === 'STRIPPED_SLASHED'),
  );

  const parsedHbar = useMemo(() => {
    const n = Number(amountInput.replace(/,/g, '').trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountInput]);

  // Debounced live SaucerSwap quote for active storefront swap card
  useEffect(() => {
    if (!agent || isRevoked) return;
    const amt = parsedHbar > 0 ? Math.min(parsedHbar, 100000) : 25;
    let active = true;
    const timer = setTimeout(() => {
      setQuoteLoading(true);
      apiClient
        .getMarketQuote(amt, agent.maxSlippageBps)
        .then((res) => {
          if (active) setQuote(res);
        })
        .catch(() => {
          // Retain last known snapshot fallback
        })
        .finally(() => {
          if (active) setQuoteLoading(false);
        });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [agent, isRevoked, parsedHbar]);

  const agentRounds = useMemo<RoundAuditBundle[]>(() => {
    if (detail?.rounds && detail.rounds.length > 0) return detail.rounds;
    if (!agent) return [];
    const target = agent.ensName.toLowerCase();
    return globalRounds.filter(
      (r) =>
        agent.role === 'DESK_MASTER' ||
        agent.role === 'SKEPTIC_AUDITOR' ||
        r.skepticVerdict.winningScoutEns.toLowerCase() === target ||
        r.proposals.some((p) => p.scoutEns.toLowerCase() === target),
    );
  }, [detail, agent, globalRounds]);

  const successorAgent = useMemo<MarketplaceAgent | undefined>(() => {
    if (!agent) return undefined;
    const rep = agent.replacedBy?.toLowerCase();
    if (rep) {
      const hit = agents.find(
        (a) => a.ensName.toLowerCase() === rep || a.label.toLowerCase() === rep.split('.')[0],
      );
      if (hit) return hit;
    }
    return agents.find((a) => a.label === 'scout-3') ?? agents.find((a) => !a.isRevoked);
  }, [agent, agents]);

  const revocationReceipt = useMemo(() => {
    if (!agent || !evolution?.history?.length) return null;
    const target = agent.ensName.toLowerCase();
    return (
      evolution.history.find((h) => h.firedScoutEns.toLowerCase() === target) ??
      evolution.history[0] ??
      null
    );
  }, [agent, evolution]);

  const hcsTopicId = manifest?.hedera.topics.auditedLedger ?? '0.0.11758400';
  const resolverAddr = (manifest?.ens.universalResolver ??
    universalResolver ??
    ETHEREUM_SEPOLIA.ensv2.universalResolverProxy) as `0x${string}`;
  const liveBlock = agent?.resolvedAtBlock ?? resolvedAtBlock ?? 'live';

  const handleCopy = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showToast({ kind: 'info', title: `${label} copied` });
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showToast({ kind: 'error', title: 'Clipboard unavailable' });
    }
  };

  if (notFound && !detailLoading && !agent) {
    return (
      <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
        <PublicNavbar />
        <main className="flex-1 mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 py-24 flex flex-col items-center justify-center text-center gap-5">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)]">
            <UuiIcon name="globe-ens" size={20} />
          </div>
          <h1 className="text-[28px] font-bold tracking-[-0.03em]">
            Agent subname not found
          </h1>
          <p className="text-[15px] text-[var(--text-muted)] max-w-[420px]">
            <span className="mono text-[var(--text-ink)]">{decodedEns}</span> is not registered on the
            live Ethereum Sepolia ENSv2 roster yet.
          </p>
          <div className="flex items-center gap-3 pt-2">
            <Link href="/explore" className="btn-pill-outline">
              Back to Explore
            </Link>
            <Link href="/create" className="btn-pill-blue">
              Mint this handle
            </Link>
          </div>
        </main>
        <GlobalFooter />
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
        <PublicNavbar />
        <main className="flex-1 mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 py-20">
          <div className="h-[360px] rounded-[20px] bg-[var(--bg-subtle)] border border-[var(--border-color)] animate-pulse" />
        </main>
        <GlobalFooter />
      </div>
    );
  }

  const creatorFirst = agent.creatorName.split(' ')[0] ?? agent.creatorName;
  const sharePct = Math.min(100, Math.max(0, agent.creatorSharePct));
  const guildPct = 100 - sharePct;
  const bannerSrc = agent.bannerUrl ?? '/photos/storefront-banner-alpha.jpg';
  const unitFromQuote = (quote as { unitSaucePerHbar?: number } | null)?.unitSaucePerHbar;
  const ratio =
    typeof unitFromQuote === 'number' && unitFromQuote > 0
      ? unitFromQuote
      : quote && quote.amountInHbar > 0 && quote.estimatedOutSauce > 0
        ? quote.estimatedOutSauce / quote.amountInHbar
        : snapshot?.quotedSauceOutForDefaultSwap && snapshot.quotedSauceOutForDefaultSwap > 0
          ? snapshot.quotedSauceOutForDefaultSwap / 0.2
          : 54.87;
  const hbarUsd = quote?.hbarUsd ?? snapshot?.hbarUsd ?? 0.0484;
  const estSauce =
    parsedHbar <= 0
      ? 0
      : quote && Math.abs(quote.amountInHbar - parsedHbar) < 0.01
        ? quote.estimatedOutSauce
        : parsedHbar * ratio;
  const payUsd =
    parsedHbar <= 0
      ? 0
      : quote && Math.abs(quote.amountInHbar - parsedHbar) < 0.01
        ? quote.amountInUsd
        : parsedHbar * hbarUsd;
  const outUsd =
    parsedHbar <= 0
      ? 0
      : quote && Math.abs(quote.amountInHbar - parsedHbar) < 0.01
        ? quote.estimatedOutUsd
        : payUsd * 0.997;

  const perfSeries = buildReturnSeries(agent.return30dPct, timeframe);
  const solvencyCurve = [102.4, 101.9, 101.2, 100.8, 100.1, 99.4, 98.7, 98.1];
  const solvencyLabels = ['Nov 15', 'Nov 17', 'Nov 19', 'Nov 21', 'Nov 23', 'Nov 25', 'Nov 27', 'Nov 29'];

  const hederaUrl = detail?.explorerUrls?.hederaAccount ?? hashScanAccountUrl(agent.hederaAccountId);
  const etherscanUrl =
    detail?.explorerUrls?.evmAddress ??
    detail?.explorerUrls?.records ??
    sepoliaAddressUrl(agent.evmAddress);
  const revokeProofTxUrl = revocationReceipt?.revokeSepoliaTxHash
    ? sepoliaTxUrl(revocationReceipt.revokeSepoliaTxHash)
    : etherscanUrl;
  const revokeProofShort = revocationReceipt?.revokeSepoliaTxHash
    ? shortenHex(revocationReceipt.revokeSepoliaTxHash, 6, 4)
    : shortenHex(agent.evmAddress, 6, 4);

  const formattedContextJson = formatPrettyJson(agent.ensip26Context, {
    version: '1.0',
    guild: 'Livery',
    ens: agent.ensName,
    licenseId: Number(agent.erc8004AgentId) || agent.erc8004AgentId,
    role: agent.role,
    status: agent.status,
    generation: agent.generation,
    hederaAccountId: agent.hederaAccountId,
    signalFee: agent.isRevoked ? 'HALTED' : `${agent.feeHbar} HBAR`,
    constitution: {
      maxSlippageBps: agent.maxSlippageBps,
      minReputationFloor: 60,
    },
    ...(agent.replacedBy ? { replacedBy: agent.replacedBy } : {}),
  });

  const mirrorBalanceDisplay =
    detail && typeof detail.hederaBalanceHbar === 'number'
      ? `${detail.hederaBalanceHbar.toFixed(4)} HBAR`
      : detailLoading
        ? 'Syncing...'
        : 'Live on HashScan';

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar />

      <main className="flex-1 w-full">
        <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12 pb-20 lg:pb-24 flex flex-col gap-8">
          {/* Top Breadcrumb Row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px]">
              <Link
                href="/explore"
                className="font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors"
              >
                Explore
              </Link>
              <UuiIcon name="arrow-right" size={13} className="text-[var(--text-faint)]" />
              {isRevoked ? (
                <>
                  <Link
                    href="/governance?tab=revoked"
                    className="font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors"
                  >
                    Revoked agents
                  </Link>
                  <UuiIcon name="arrow-right" size={13} className="text-[var(--text-faint)]" />
                  <span className="font-semibold line-through text-[var(--text-muted)]">
                    {agent.ensName}
                  </span>
                </>
              ) : (
                <span className="font-semibold text-[var(--text-ink)]">{agent.ensName}</span>
              )}
            </nav>

            <div className="flex items-center gap-3">
              {isRevoked ? (
                <a
                  href={revokeProofTxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mono inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors"
                >
                  <span>Proof tx {revokeProofShort}</span>
                  <UuiIcon name="arrow-up-right" size={12} />
                </a>
              ) : (
                <span className="mono text-[12px] text-[var(--text-muted)]">
                  License #{agent.erc8004AgentId}
                </span>
              )}
              <button
                type="button"
                onClick={() => setPassportOpen(true)}
                className="btn-pill-outline !h-9 !px-3.5 !text-[12.5px] !font-semibold"
              >
                <UuiIcon name="globe-ens" size={14} />
                <span>Open passport</span>
              </button>
            </div>
          </div>

          {isRevoked ? (
            /* ================================================================
             * REVOKED AGENT RECORD VIEW (Figma 2.5 - Calm White/Dark Toning)
             * ================================================================ */
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-8 lg:gap-10 items-start">
              {/* Left Column */}
              <div className="flex flex-col gap-7 min-w-0">
                {/* Summary Card */}
                <section className="studio-card p-6 sm:p-7 flex flex-col gap-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-12 h-12 rounded-full bg-[var(--bg-subtle)] text-[var(--status-red)] flex items-center justify-center shrink-0">
                        <UuiIcon name="slash-octagon" size={22} />
                      </span>
                      <div className="min-w-0">
                        <h1 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] line-through text-[var(--text-muted)] leading-tight truncate">
                          {agent.ensName}
                        </h1>
                        <p className="mono text-[12.5px] text-[var(--text-faint)] mt-0.5">
                          License #{agent.erc8004AgentId} · Gen-{agent.generation}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--status-red-text)] pt-1">
                      <span className="status-dot status-dot-red" />
                      License revoked
                    </span>
                  </div>

                  <p className="text-[14.5px] leading-[1.55] text-[var(--text-secondary)]">
                    {revocationReceipt?.reason ?? agent.pitch}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="rounded-[12px] bg-[var(--bg-subtle)] px-4 py-3.5 flex flex-col gap-1">
                      <span className="text-[12px] text-[var(--text-muted)]">
                        Payment endpoint
                      </span>
                      <span className="tabular text-[15px] font-bold text-[var(--status-red-text)]">
                        Cleared on ENSv2
                      </span>
                    </div>
                    <div className="rounded-[12px] bg-[var(--bg-subtle)] px-4 py-3.5 flex flex-col gap-1">
                      <span className="text-[12px] text-[var(--text-muted)]">Final score</span>
                      <span className="tabular text-[15px] font-bold text-[var(--text-ink)]">
                        {agent.reputationScore} / 100
                      </span>
                    </div>
                    <div className="rounded-[12px] bg-[var(--bg-subtle)] px-4 py-3.5 flex flex-col gap-1">
                      <span className="text-[12px] text-[var(--text-muted)]">
                        Active successor
                      </span>
                      {successorAgent ? (
                        <Link
                          href={`/agents/${encodeURIComponent(successorAgent.ensName)}`}
                          className="tabular text-[15px] font-bold text-[var(--brand-blue)] hover:underline truncate"
                        >
                          {successorAgent.ensName}
                        </Link>
                      ) : (
                        <span className="tabular text-[15px] font-bold text-[var(--brand-blue)]">
                          {agent.replacedBy ?? 'scout-3.livery.eth'}
                        </span>
                      )}
                    </div>
                  </div>
                </section>

                {/* Red Solvency History Chart */}
                <section className="studio-card p-6 sm:p-7 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                      Solvency history before revocation
                    </h2>
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--status-red-text)]">
                      <span className="status-dot status-dot-red" />
                      {revocationReceipt?.timestampIso
                        ? `Threshold breached ${formatShortTime(revocationReceipt.timestampIso)}`
                        : 'Threshold breached Nov 29'}
                    </span>
                  </div>

                  <SmoothAreaChart
                    data={solvencyCurve}
                    labels={solvencyLabels}
                    height={180}
                    color="red"
                    showGrid
                    thresholdValue={100}
                    thresholdLabel="Solvency floor (100%)"
                    valueSuffix="%"
                  />
                </section>

                {/* Upgraded Replacement Agent Card */}
                {successorAgent ? (
                  <section className="studio-card p-6 sm:p-7 flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                        Upgraded replacement agent
                      </h2>
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--status-green-text)]">
                        <span className="status-dot status-dot-green" />
                        Active · {(successorAgent.maxSlippageBps / 100).toFixed(1)}% cap
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                      <Link
                        href={`/agents/${encodeURIComponent(successorAgent.ensName)}`}
                        className="flex items-center gap-3.5 min-w-0 group"
                      >
                        <img
                          src={successorAgent.avatarUrl}
                          alt={successorAgent.creatorName}
                          className="w-11 h-11 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[18px] font-bold tracking-[-0.02em] text-[var(--text-ink)] group-hover:text-[var(--brand-blue)] transition-colors truncate">
                            {successorAgent.ensName}
                          </div>
                          <div className="text-[13px] text-[var(--text-muted)] truncate">
                            {successorAgent.creatorName} · {successorAgent.creatorEns} ·{' '}
                            {successorAgent.winRatePct.toFixed(1)}% 30d win
                          </div>
                        </div>
                      </Link>

                      <Link
                        href={`/agents/${encodeURIComponent(successorAgent.ensName)}`}
                        className="btn-pill-blue !h-[42px] !pl-5 !pr-1.5 !gap-2.5 !text-[13.5px] shrink-0"
                      >
                        <span>Open {successorAgent.ensName}</span>
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white text-[#0052FF]">
                          <UuiIcon name="arrow-up-right" size={14} />
                        </span>
                      </Link>
                    </div>
                  </section>
                ) : null}

                {/* Parameter Changes Comparison Table */}
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                      Parameter changes
                    </h2>
                    {revocationReceipt?.revokeSepoliaTxHash ? (
                      <a
                        href={sepoliaTxUrl(revocationReceipt.revokeSepoliaTxHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--brand-blue)] hover:underline"
                      >
                        <span>Sepolia Etherscan proof</span>
                        <UuiIcon name="arrow-up-right" size={12} />
                      </a>
                    ) : null}
                  </div>

                  <div className="border-t border-b border-[var(--border-color)] overflow-x-auto">
                    <table className="w-full min-w-[520px] border-collapse text-left">
                      <tbody>
                        {[
                          {
                            field: 'Payment endpoint',
                            before: 'Halted',
                            after: `${(successorAgent?.feeHbar ?? 0.05).toFixed(2)} HBAR per call`,
                          },
                          {
                            field: 'Max slippage cap',
                            before: `${(agent.maxSlippageBps / 100).toFixed(1)}% (${agent.maxSlippageBps} bps)`,
                            after: `${((successorAgent?.maxSlippageBps ?? 100) / 100).toFixed(1)}% (${successorAgent?.maxSlippageBps ?? 100} bps)`,
                          },
                          {
                            field: '30d win rate',
                            before: `${agent.winRatePct.toFixed(1)}%`,
                            after: `${(successorAgent?.winRatePct ?? 84.0).toFixed(1)}%`,
                          },
                          ...(revocationReceipt?.resolverDiff?.slice(0, 3).map((d) => ({
                            field: d.key,
                            before: d.before.length > 28 ? `${d.before.slice(0, 26)}...` : d.before,
                            after: d.after.length > 32 ? `${d.after.slice(0, 30)}...` : d.after,
                          })) ?? []),
                        ].map((row) => (
                          <tr key={row.field} className="hairline-row">
                            <td className="py-3.5 px-2 text-[13px] text-[var(--text-muted)] w-[34%]">
                              {row.field}
                            </td>
                            <td className="py-3.5 px-2 tabular text-[12.5px] line-through text-[var(--text-faint)] w-[33%]">
                              {row.before}
                            </td>
                            <td className="py-3.5 px-2 tabular text-[12.5px] font-bold text-[var(--status-green-text)] text-right">
                              {row.after}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Right Sticky Disabled Signal Card */}
              <aside className="lg:sticky lg:top-[96px] flex flex-col gap-5">
                <div className="studio-card p-6 flex flex-col gap-4 shadow-[var(--shadow-card)]">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                      Signal unlock disabled
                    </h2>
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--status-red-text)]">
                      <span className="status-dot status-dot-red" />
                      Halted
                    </span>
                  </div>

                  <p className="text-[13.5px] text-[var(--text-muted)] leading-[1.5]">
                    Payments to revoked agents are blocked automatically.
                  </p>

                  <button
                    type="button"
                    disabled
                    className="w-full h-[46px] rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-faint)] text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <UuiIcon name="lock" size={14} />
                    <span className="tabular">Signal halted · 0.00 HBAR</span>
                  </button>

                  <div className="border-t border-[var(--border-hairline)] my-1" />

                  {successorAgent ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={successorAgent.avatarUrl}
                          alt={successorAgent.creatorName}
                          className="w-7 h-7 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                        />
                        <span className="text-[13.5px] font-semibold text-[var(--text-ink)] truncate">
                          Trade with {successorAgent.ensName}
                        </span>
                      </div>

                      <Link
                        href={`/agents/${encodeURIComponent(successorAgent.ensName)}`}
                        className="btn-pill-blue !w-full !h-[48px] !pl-5 !pr-2 !justify-between !text-[14px]"
                      >
                        <span className="tabular">
                          Switch to {successorAgent.label} · {successorAgent.feeHbar.toFixed(2)} HBAR
                        </span>
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#0052FF] shrink-0">
                          <UuiIcon name="arrow-up-right" size={15} />
                        </span>
                      </Link>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setPassportOpen(true)}
                    className="btn-pill-outline !w-full !h-[40px] !text-[13px]"
                  >
                    <span>Inspect revoked passport</span>
                    <UuiIcon name="arrow-up-right" size={13} />
                  </button>
                </div>
              </aside>
            </div>
          ) : (
            /* ================================================================
             * ACTIVE AGENT STOREFRONT VIEW (Figma 2.3)
             * ================================================================ */
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_412px] gap-8 lg:gap-10 items-start">
              {/* Left Main Column */}
              <div className="flex flex-col gap-7 min-w-0">
                {/* Storefront Hero Card with Architectural Banner */}
                <section className="studio-card p-3 flex flex-col">
                  <div className="w-full h-[170px] sm:h-[196px] rounded-[14px] overflow-hidden bg-[var(--bg-subtle)]">
                    <img
                      src={bannerSrc}
                      alt={`${agent.ensName} architectural storefront banner`}
                      className="w-full h-full object-cover block"
                    />
                  </div>

                  <div className="px-3 sm:px-4 pt-5 pb-3 flex flex-col gap-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <img
                          src={agent.avatarUrl}
                          alt={agent.creatorName}
                          className="w-12 h-12 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight truncate">
                            {agent.ensName}
                          </h1>
                          <p className="text-[13.5px] text-[var(--text-muted)] mt-0.5 truncate">
                            {agent.creatorName} · {agent.creatorEns}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--status-green-text)] pt-1">
                        <span className="status-dot status-dot-green live-dot-pulse" />
                        Active license
                      </span>
                    </div>

                    <p className="text-[14.5px] leading-[1.55] text-[var(--text-secondary)]">
                      {agent.pitch}
                    </p>

                    {/* 4 KPI Wells */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3 flex flex-col gap-1">
                        <span className="text-[12px] text-[var(--text-muted)]">30d return</span>
                        <span
                          className={`tabular text-[19px] font-bold tracking-[-0.02em] ${
                            agent.return30dPct >= 0
                              ? 'text-[var(--status-green-text)]'
                              : 'text-[var(--status-red-text)]'
                          }`}
                        >
                          {agent.return30dPct > 0 ? '+' : ''}
                          {agent.return30dPct.toFixed(1)}%
                        </span>
                      </div>

                      <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3 flex flex-col gap-1">
                        <span className="text-[12px] text-[var(--text-muted)]">Win rate</span>
                        <span className="tabular text-[19px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                          {agent.winRatePct.toFixed(1)}%
                        </span>
                      </div>

                      <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3 flex flex-col gap-1">
                        <span className="text-[12px] text-[var(--text-muted)]">Signal fee</span>
                        <span className="tabular text-[19px] font-bold tracking-[-0.02em] text-[var(--brand-blue)]">
                          {agent.feeHbar < 0.01
                            ? agent.feeHbar.toFixed(3)
                            : agent.feeHbar.toFixed(2)}{' '}
                          HBAR
                        </span>
                      </div>

                      <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3 flex flex-col gap-1">
                        <span className="text-[12px] text-[var(--text-muted)]">Slippage cap</span>
                        <span className="tabular text-[19px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                          {(agent.maxSlippageBps / 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 30-Day Verified Performance Chart */}
                <section className="studio-card p-6 sm:p-7 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                      30-day verified performance
                    </h2>
                    <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                      {(['7D', '30D', '90D', 'ALL'] as const).map((tf) => {
                        const active = timeframe === tf;
                        return (
                          <button
                            key={tf}
                            type="button"
                            onClick={() => setTimeframe(tf)}
                            className={`mono px-2.5 py-1 rounded-full text-[11px] transition-colors cursor-pointer ${
                              active
                                ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-bold shadow-[0_1px_2px_rgba(10,11,13,0.06)]'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-ink)] font-medium'
                            }`}
                          >
                            {tf}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <SmoothAreaChart
                    data={perfSeries.data}
                    labels={perfSeries.labels}
                    height={196}
                    color={agent.generation >= 2 ? 'green' : 'blue'}
                    showGrid
                    valuePrefix="+"
                    valueSuffix="%"
                  />

                  <div className="flex items-center justify-between gap-2 mono text-[11px] text-[var(--text-faint)]">
                    <span>{perfSeries.startLabel}</span>
                    <a
                      href={hashScanTopicUrl(hcsTopicId)}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[var(--text-ink)] transition-colors"
                    >
                      {perfSeries.endLabel} · HCS {hcsTopicId}
                    </a>
                  </div>
                </section>

                {/* Recent Verified Calls (Wired to Live RoundAuditBundle[]) */}
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                      Recent verified calls
                    </h2>
                    <span className="tabular text-[12.5px] text-[var(--text-muted)]">
                      {Math.max(agent.callsCount, agentRounds.length).toLocaleString('en-US')} settled on Hedera
                    </span>
                  </div>

                  <div className="border-t border-b border-[var(--border-color)] overflow-x-auto">
                    {agentRounds.length === 0 ? (
                      <div className="py-10 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex flex-col gap-1">
                          <span className="text-[14px] font-medium text-[var(--text-ink)]">
                            Ready for live Hedera Hashgraph execution
                          </span>
                          <span className="text-[13px] text-[var(--text-muted)]">
                            Unlock a signal to stamp a new verified call to HCS topic {hcsTopicId}.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            openUnlockModal(agent, {
                              amountInHbar: parsedHbar || 25,
                              maxSlippageBps: agent.maxSlippageBps,
                              onSettled: () => void loadDetail(),
                            })
                          }
                          className="btn-pill-outline !h-9 !text-[12.5px] shrink-0"
                        >
                          Unlock live signal
                        </button>
                      </div>
                    ) : (
                      <table className="w-full min-w-[580px] border-collapse text-left">
                        <tbody>
                          {agentRounds.slice(0, 8).map((round) => {
                            const approved = round.skepticVerdict.decision === 'APPROVED';
                            const swapped = round.execution.finalAction === 'SWAP_WHBAR_TO_SAUCE';
                            const proposal =
                              round.proposals.find(
                                (p) => p.scoutEns.toLowerCase() === agent.ensName.toLowerCase(),
                              ) ?? round.proposals[0];
                            const actionLabel = !approved
                              ? 'Slippage guard'
                              : swapped
                                ? 'Buy signal'
                                : 'Hold depth';
                            const outcomeLabel =
                              approved && round.execution.amountOutSauce > 0
                                ? `+${round.execution.amountOutSauce.toFixed(2)} SAUCE`
                                : proposal
                                  ? `${Math.round(proposal.confidenceBps / 100)}% conf`
                                  : 'Verified';
                            const receiptUrl =
                              round.execution.saucerSwapTxUrl ??
                              round.execution.hcsLedgerUrl ??
                              round.x402Handshake.hashScanSettlementUrl;

                            return (
                              <tr key={round.roundId} className="hairline-row">
                                <td className="py-3.5 px-2 tabular text-[12px] text-[var(--text-muted)] w-[88px]">
                                  #{round.roundNumber}
                                </td>
                                <td className="py-3.5 px-2 text-[13px] font-semibold text-[var(--text-ink)] w-[144px]">
                                  {agent.pair}
                                </td>
                                <td className="py-3.5 px-2 text-[13px] text-[var(--text-secondary)]">
                                  {actionLabel}
                                </td>
                                <td
                                  className={`py-3.5 px-2 tabular text-[12.5px] font-bold ${
                                    approved
                                      ? 'text-[var(--status-green-text)]'
                                      : 'text-[var(--status-red-text)]'
                                  }`}
                                >
                                  {outcomeLabel}
                                </td>
                                <td className="py-3.5 px-2 tabular text-[12px] text-[var(--text-muted)] w-[88px]">
                                  {Math.round(round.skepticVerdict.observedSlippageBps)} bps
                                </td>
                                <td className="py-3.5 px-2 text-right w-[108px]">
                                  <a
                                    href={receiptUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center justify-end gap-1 text-[12.5px] font-medium text-[var(--brand-blue)] hover:underline"
                                  >
                                    <span>HashScan</span>
                                    <UuiIcon name="arrow-up-right" size={12} />
                                  </a>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              </div>

              {/* Right Sticky Unlock Live Signal Card (Double-Bezel Focal Card) */}
              <aside className="lg:sticky lg:top-[96px] flex flex-col gap-5">
                <div className="bezel-tray">
                  <div className="bezel-inner p-5 sm:p-6 flex flex-col gap-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                        Unlock live signal
                      </h2>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--brand-blue-soft)] text-[var(--brand-blue)] tabular text-[11.5px] font-bold">
                        <UuiIcon name="zap" size={12} />
                        {agent.feeHbar < 0.01
                          ? agent.feeHbar.toFixed(3)
                          : agent.feeHbar.toFixed(2)}{' '}
                        HBAR
                      </span>
                    </div>

                    {/* You Pay Well */}
                    <div className="rounded-[14px] bg-[var(--bg-subtle)] p-4 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                        <span>You pay</span>
                        <button
                          type="button"
                          onClick={() => {
                            const maxSafe = Math.max(0.5, Number((wallet.hbarBalance - 0.5).toFixed(2)));
                            setAmountInput(String(maxSafe));
                          }}
                          className="tabular text-[var(--text-faint)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
                        >
                          Bal {wallet.hbarBalance.toFixed(1)} HBAR
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value.replace(/[^0-9.]/g, ''))}
                          aria-label="HBAR swap amount"
                          className="tabular w-full min-w-0 bg-transparent text-[24px] font-bold tracking-[-0.025em] text-[var(--text-ink)] focus:outline-none"
                        />
                        <div className="inline-flex items-center gap-1.5 h-9 pl-2 pr-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0">
                          <span className="inline-flex w-[18px] h-[18px] rounded-full overflow-hidden">
                            <Web3Icon name="HBAR" size={18} />
                          </span>
                          <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                            HBAR
                          </span>
                          <UuiIcon name="chevron-down" size={12} className="text-[var(--text-muted)]" />
                        </div>
                      </div>
                      <span className="tabular text-[11.5px] text-[var(--text-muted)]">
                        ${payUsd.toFixed(2)} USD
                      </span>
                    </div>

                    <div className="flex items-center justify-between px-1 text-[12px] text-[var(--text-muted)]">
                      <span>{formatRouterLabel(quote?.routerUsed)} route</span>
                      <UuiIcon name="swap-horizontal" size={14} className="text-[var(--brand-blue)]" />
                    </div>

                    {/* Estimated Output Well */}
                    <div className="rounded-[14px] bg-[var(--bg-subtle)] p-4 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                        <span>Estimated output</span>
                        <span className="tabular text-[var(--text-faint)]">
                          {(agent.maxSlippageBps / 100).toFixed(1)}% max slippage
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`tabular text-[24px] font-bold tracking-[-0.025em] text-[var(--text-ink)] truncate transition-opacity ${
                            quoteLoading ? 'opacity-55' : 'opacity-100'
                          }`}
                        >
                          {estSauce.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <div className="inline-flex items-center gap-1.5 h-9 pl-2 pr-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0">
                          <span className="inline-flex w-[18px] h-[18px] rounded-full overflow-hidden">
                            <Web3Icon name="SAUCE" size={18} />
                          </span>
                          <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                            SAUCE
                          </span>
                          <UuiIcon name="chevron-down" size={12} className="text-[var(--text-muted)]" />
                        </div>
                      </div>
                      <span className="tabular text-[11.5px] text-[var(--text-muted)]">
                        ${outUsd.toFixed(2)} USD
                        {quote ? ` · ${(quote.estimatedSlippageBps / 100).toFixed(2)}% slip` : ''}
                      </span>
                    </div>

                    {/* 85% / 15% Creator Royalty Split Bar */}
                    <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-medium text-[var(--text-secondary)]">
                          Creator royalty split
                        </span>
                        <span className="tabular text-[11.5px] font-bold text-[var(--brand-blue)] truncate">
                          {sharePct}% {creatorFirst} · {guildPct}% Guild
                        </span>
                      </div>
                      <div className="flex items-center gap-1 w-full h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--brand-blue)] transition-all"
                          style={{ width: `${sharePct}%` }}
                        />
                        {guildPct > 0 ? (
                          <div
                            className="h-full rounded-full bg-[var(--border-strong)]"
                            style={{ width: `${guildPct}%` }}
                          />
                        ) : null}
                      </div>
                    </div>

                    {/* Primary Unlock CTA */}
                    <button
                      type="button"
                      onClick={() =>
                        openUnlockModal(agent, {
                          amountInHbar: parsedHbar > 0 ? parsedHbar : 25,
                          maxSlippageBps: agent.maxSlippageBps,
                          onSettled: () => void loadDetail(),
                        })
                      }
                      className="btn-pill-blue !w-full !h-[48px] !pl-5 !pr-1.5 !justify-between !text-[14px] mt-0.5"
                    >
                      <span className="tabular">
                        Unlock signal ·{' '}
                        {agent.feeHbar < 0.01
                          ? agent.feeHbar.toFixed(3)
                          : agent.feeHbar.toFixed(2)}{' '}
                        HBAR
                      </span>
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#0052FF] shrink-0">
                        <UuiIcon name="arrow-up-right" size={15} />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPassportOpen(true)}
                      className="btn-pill-outline !w-full !h-[42px] !text-[13px] !font-semibold"
                    >
                      <span>Inspect license passport</span>
                      <UuiIcon name="arrow-up-right" size={13} />
                    </button>
                  </div>
                </div>

                {/* Non-Custodial Execution Note */}
                <div className="studio-card p-5 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <SolarIcon name="shield-check" size={20} className="text-[var(--brand-blue)]" />
                    <h3 className="text-[14px] font-semibold text-[var(--text-ink)]">
                      Non-custodial execution
                    </h3>
                  </div>
                  <p className="text-[13px] leading-[1.5] text-[var(--text-muted)]">
                    Swaps revert automatically above your{' '}
                    {(agent.maxSlippageBps / 100).toFixed(agent.maxSlippageBps % 100 === 0 ? 0 : 1)}%
                    {' '}slippage cap.
                  </p>
                </div>
              </aside>
            </div>
          )}
        </div>
      </main>

      {/* ====================================================================
       * LIVE ENSv2 & ERC-8004 LICENSE PASSPORT SLIDE-OVER SHEET (Figma 2.4)
       * ==================================================================== */}
      {passportOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="passport-drawer-title"
        >
          <div
            className="backdrop-fade-in fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px]"
            onClick={() => setPassportOpen(false)}
          />
          <aside className="drawer-slide-in relative z-10 w-full max-w-[500px] h-full bg-[var(--bg-card)] border-l border-[var(--border-color)] shadow-[var(--shadow-sheet)] flex flex-col justify-between">
            <div className="p-6 sm:p-8 overflow-y-auto flex flex-col gap-5">
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <SolarIcon name="shield-check" size={24} className="text-[var(--brand-blue)]" />
                  <div className="min-w-0">
                    <h2
                      id="passport-drawer-title"
                      className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-ink)] leading-tight"
                    >
                      License passport
                    </h2>
                    <p className="mono text-[12px] text-[var(--text-muted)] truncate">
                      {agent.ensName} · #{agent.erc8004AgentId}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPassportOpen(false)}
                  className="mono text-[11px] font-medium px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-ink)] cursor-pointer shrink-0"
                >
                  ESC
                </button>
              </div>

              {/* Creator Standing Card (Calm Neutral Surface) */}
              <div className="studio-card px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={agent.avatarUrl}
                    alt={agent.creatorName}
                    className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-semibold text-[var(--text-ink)] truncate">
                      {agent.creatorName}
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)] truncate">
                      {agent.creatorEns} · Score {agent.reputationScore} / 100
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium shrink-0 ${
                    isRevoked
                      ? 'text-[var(--status-red-text)]'
                      : 'text-[var(--status-green-text)]'
                  }`}
                >
                  <span
                    className={`status-dot ${isRevoked ? 'status-dot-red' : 'status-dot-green'}`}
                  />
                  {isRevoked ? 'Revoked' : 'Verified'}
                </span>
              </div>

              {/* Live Sepolia ENSv2 & Hedera Record Rows */}
              <div className="border-t border-[var(--border-hairline)] flex flex-col">
                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">Sepolia block</span>
                  <span className="mono text-[12.5px] font-medium text-[var(--text-ink)]">
                    #{liveBlock}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">UniversalResolver</span>
                  <a
                    href={sepoliaAddressUrl(resolverAddr)}
                    target="_blank"
                    rel="noreferrer"
                    className="mono inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--brand-blue)] hover:underline"
                  >
                    <span>{shortenHex(resolverAddr, 6, 4)}</span>
                    <UuiIcon name="arrow-up-right" size={11} />
                  </a>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">ERC-8004 license</span>
                  <span className="mono text-[12.5px] font-medium text-[var(--text-ink)]">
                    Token #{agent.erc8004AgentId}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">Hedera account</span>
                  <a
                    href={hederaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mono inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--brand-blue)] hover:underline"
                  >
                    <span>{agent.hederaAccountId}</span>
                    <UuiIcon name="arrow-up-right" size={11} />
                  </a>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">Mirror Node balance</span>
                  <span className="tabular text-[12.5px] font-semibold text-[var(--text-ink)]">
                    {mirrorBalanceDisplay}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)] shrink-0">agent-endpoint[web]</span>
                  {agent.ensip26Endpoint && !isRevoked ? (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy('endpoint', agent.ensip26Endpoint, 'Endpoint URL')
                      }
                      className="mono inline-flex items-center gap-1.5 text-[12px] text-[var(--text-ink)] hover:text-[var(--brand-blue)] truncate max-w-[240px] cursor-pointer"
                      title={agent.ensip26Endpoint}
                    >
                      <span className="truncate">
                        {agent.ensip26Endpoint.replace(/^https?:\/\//, '')}
                      </span>
                      <UuiIcon name="copy" size={12} className="shrink-0 text-[var(--text-muted)]" />
                    </button>
                  ) : (
                    <span className="mono text-[12px] text-[var(--status-red-text)]">
                      Cleared on revocation
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">Creator split</span>
                  <span className="tabular text-[12.5px] font-medium text-[var(--text-ink)]">
                    {sharePct}% {creatorFirst} · {guildPct}% Guild
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                  <span className="text-[var(--text-muted)]">Slippage cap</span>
                  <span className="tabular text-[12.5px] font-medium text-[var(--text-ink)]">
                    {(agent.maxSlippageBps / 100).toFixed(1)}% ({agent.maxSlippageBps} bps)
                  </span>
                </div>

                {agent.ensip28ConsentSignature ? (
                  <div className="flex items-center justify-between gap-3 py-2.5 border-b border-[var(--border-hairline)] text-[13px]">
                    <span className="text-[var(--text-muted)]">ensip28 consent</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          'consent',
                          agent.ensip28ConsentSignature ?? '',
                          'ENSIP-28 signature',
                        )
                      }
                      className="mono inline-flex items-center gap-1.5 text-[12px] text-[var(--text-ink)] hover:text-[var(--brand-blue)] cursor-pointer"
                    >
                      <span>{shortenHex(agent.ensip28ConsentSignature, 8, 6)}</span>
                      <UuiIcon name="copy" size={12} className="text-[var(--text-muted)]" />
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Raw agent-context JSON Inspector */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                    Agent metadata
                    <span className="mono text-[11.5px] font-normal text-[var(--text-muted)] ml-1.5">
                      agent-context
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('json', formattedContextJson, 'Agent JSON')}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] cursor-pointer"
                  >
                    <UuiIcon name={copiedKey === 'json' ? 'check-circle' : 'copy'} size={13} />
                    <span>{copiedKey === 'json' ? 'Copied' : 'Copy JSON'}</span>
                  </button>
                </div>

                <pre className="mono m-0 rounded-[14px] bg-[#0A0B0D] text-[#E5E7EB] border border-white/10 p-4 text-[11.5px] leading-[1.6] overflow-x-auto max-h-[230px]">
                  {formattedContextJson}
                </pre>
              </div>
            </div>

            {/* Footer Explorer Buttons */}
            <div className="p-6 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-3">
              <a
                href={etherscanUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-pill-outline !h-[42px] !text-[13px] !font-semibold"
              >
                <span>View on Etherscan</span>
                <UuiIcon name="arrow-up-right" size={13} />
              </a>
              <a
                href={hederaUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-pill-blue !h-[42px] !text-[13px]"
              >
                <span>View on HashScan</span>
                <UuiIcon name="arrow-up-right" size={13} />
              </a>
            </div>
          </aside>
        </div>
      ) : null}

      <GlobalFooter />
    </div>
  );
}
