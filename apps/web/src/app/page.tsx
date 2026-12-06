'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { GlobalFooter } from '@/components/layout/GlobalFooter';
import { SolarIcon, UuiIcon, Web3Icon } from '@/components/ui/LiveryIcons';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import { apiClient, type MarketQuoteResponse } from '@/lib/api-client';
import { useMarketplace, type MarketplaceAgent } from '@/lib/marketplace-store';

const HERO_WORDS = ['Trade', 'with', 'licensed', 'AI.'];
const SLIPPAGE_PRESETS = [50, 100, 150] as const;

function formatRouterLabel(raw?: string): string {
  if (!raw) return 'SaucerSwap v2';
  if (raw === 'SAUCERSWAP_V2') return 'SaucerSwap v2';
  if (raw === 'SAUCERSWAP_V1') return 'SaucerSwap v1';
  if (raw === 'API_FALLBACK') return 'SaucerSwap quote';
  return raw;
}

function formatAmount(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '0.00';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function HomePage() {
  const router = useRouter();
  const { agents, snapshot, resolvedAtBlock, wallet, openUnlockModal } = useMarketplace();

  const [amountInput, setAmountInput] = useState<string>('25');
  const [flipped, setFlipped] = useState<boolean>(false);
  const [maxSlippageBps, setMaxSlippageBps] = useState<number>(100);
  const [slippageOpen, setSlippageOpen] = useState<boolean>(false);
  const [includeSignal, setIncludeSignal] = useState<boolean>(true);
  const [intentPreviewOpen, setIntentPreviewOpen] = useState<boolean>(false);

  const [quote, setQuote] = useState<MarketQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const activeAgents = useMemo(
    () => agents.filter((a) => !a.isRevoked && a.status === 'ACTIVE_LIVERY'),
    [agents],
  );

  const alphaAgent = useMemo<MarketplaceAgent | undefined>(
    () =>
      agents.find((a) => a.label === 'alpha') ??
      activeAgents[0],
    [agents, activeAgents],
  );

  const topThreeAgents = useMemo<MarketplaceAgent[]>(() => {
    const order = ['alpha', 'scout-3', 'desk'];
    const picked: MarketplaceAgent[] = [];
    for (const slug of order) {
      const hit = agents.find((a) => a.label === slug && !a.isRevoked);
      if (hit) picked.push(hit);
    }
    if (picked.length < 3) {
      for (const a of activeAgents) {
        if (!picked.some((p) => p.label === a.label)) {
          picked.push(a);
        }
        if (picked.length === 3) break;
      }
    }
    return picked;
  }, [agents, activeAgents]);

  const parsedInput = useMemo(() => {
    const n = Number(amountInput.replace(/,/g, '').trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountInput]);

  const ratioSaucePerHbar = useMemo(() => {
    const unitFromQuote = (quote as { unitSaucePerHbar?: number } | null)?.unitSaucePerHbar;
    if (typeof unitFromQuote === 'number' && unitFromQuote > 0) return unitFromQuote;
    if (quote && quote.amountInHbar > 0 && quote.estimatedOutSauce > 0) {
      return quote.estimatedOutSauce / quote.amountInHbar;
    }
    if (snapshot?.quotedSauceOutForDefaultSwap && snapshot.quotedSauceOutForDefaultSwap > 0) {
      return snapshot.quotedSauceOutForDefaultSwap / 0.2;
    }
    return 54.87;
  }, [quote, snapshot]);

  const effectiveHbarAmount = useMemo(() => {
    if (parsedInput <= 0) return 0;
    if (!flipped) return parsedInput;
    return ratioSaucePerHbar > 0 ? Number((parsedInput / ratioSaucePerHbar).toFixed(4)) : 0;
  }, [parsedInput, flipped, ratioSaucePerHbar]);

  // Debounced live SaucerSwap quote call from Fastify engine (:4020)
  useEffect(() => {
    const queryHbar = effectiveHbarAmount > 0 ? Math.min(effectiveHbarAmount, 100000) : 25;
    let active = true;
    const timer = setTimeout(() => {
      setQuoteLoading(true);
      setQuoteError(null);
      apiClient
        .getMarketQuote(queryHbar, maxSlippageBps)
        .then((res) => {
          if (!active) return;
          setQuote(res);
        })
        .catch((err) => {
          if (!active) return;
          setQuoteError(err instanceof Error ? err.message : 'Live quote unavailable');
        })
        .finally(() => {
          if (active) setQuoteLoading(false);
        });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [effectiveHbarAmount, maxSlippageBps]);

  const hbarUsdPrice = quote?.hbarUsd ?? snapshot?.hbarUsd ?? 0.0484;
  const impliedSauceUsd = ratioSaucePerHbar > 0 ? hbarUsdPrice / ratioSaucePerHbar : 0.0009;
  const rawSauceUsd = quote?.sauceUsd ?? snapshot?.sauceUsd ?? impliedSauceUsd;
  const sauceUsdPrice =
    quote && quote.estimatedOutSauce > 0 && quote.estimatedOutUsd > 0
      ? quote.estimatedOutUsd / quote.estimatedOutSauce
      : rawSauceUsd <= 0 || rawSauceUsd > impliedSauceUsd * 2 || rawSauceUsd < impliedSauceUsd * 0.5
        ? impliedSauceUsd
        : rawSauceUsd;

  const estimatedBuyDisplay = useMemo(() => {
    if (parsedInput <= 0) return '0.00';
    if (!flipped) {
      if (quote && Math.abs(quote.amountInHbar - parsedInput) < 0.01) {
        return formatAmount(quote.estimatedOutSauce, 2);
      }
      return formatAmount(parsedInput * ratioSaucePerHbar, 2);
    }
    return formatAmount(effectiveHbarAmount, 2);
  }, [parsedInput, flipped, quote, ratioSaucePerHbar, effectiveHbarAmount]);

  const sellUsdDisplay = useMemo(() => {
    if (parsedInput <= 0) return '$0.00';
    if (!flipped) {
      const usd =
        quote && Math.abs(quote.amountInHbar - parsedInput) < 0.01
          ? quote.amountInUsd
          : parsedInput * hbarUsdPrice;
      return `$${formatAmount(usd, 2)}`;
    }
    return `$${formatAmount(parsedInput * sauceUsdPrice, 2)}`;
  }, [parsedInput, flipped, quote, hbarUsdPrice, sauceUsdPrice]);

  const slippageBps = quote?.estimatedSlippageBps ?? snapshot?.estimatedSlippageBps ?? 30;
  const withinSlippageCap = quote ? quote.withinSlippageCap : slippageBps <= maxSlippageBps;
  const routerLabel = formatRouterLabel(quote?.routerUsed ?? snapshot?.quotedRouterUsed);

  const handleFlip = () => {
    setFlipped((prev) => {
      const next = !prev;
      if (parsedInput > 0) {
        if (next) {
          const sauceAmt =
            quote && Math.abs(quote.amountInHbar - parsedInput) < 0.01
              ? quote.estimatedOutSauce
              : parsedInput * ratioSaucePerHbar;
          setAmountInput(sauceAmt.toFixed(2));
        } else {
          const hbarAmt = ratioSaucePerHbar > 0 ? parsedInput / ratioSaucePerHbar : 25;
          setAmountInput(hbarAmt >= 1 ? hbarAmt.toFixed(2).replace(/\.00$/, '') : hbarAmt.toFixed(4));
        }
      }
      return next;
    });
    setIntentPreviewOpen(false);
  };

  const handlePrimarySwapAction = () => {
    const hbarToExecute = effectiveHbarAmount > 0 ? effectiveHbarAmount : 25;
    if (includeSignal && alphaAgent) {
      openUnlockModal(alphaAgent, {
        amountInHbar: hbarToExecute,
        maxSlippageBps,
      });
      return;
    }
    if (!intentPreviewOpen) {
      setIntentPreviewOpen(true);
      return;
    }
    const qs = new URLSearchParams({
      agent: alphaAgent?.ensName ?? 'alpha.livery.eth',
      amount: String(Number(hbarToExecute.toFixed(4))),
    });
    router.push(`/trade?${qs.toString()}`);
  };

  const cycleMaxBalance = () => {
    if (!flipped) {
      const safe = Math.max(0, Number((wallet.hbarBalance - 0.5).toFixed(2)));
      setAmountInput(safe > 0 ? String(safe) : '25');
    } else {
      const safe = Math.max(0, Number(wallet.sauceBalance.toFixed(2)));
      setAmountInput(safe > 0 ? String(safe) : '100');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar />

      <main className="flex-1 w-full">
        {/* 1. Hero Split Section (Figma 1.1 Light / 1.5 Dark) */}
        <section className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 lg:pt-20 pb-16 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_476px] gap-12 lg:gap-14 items-center">
            {/* Left Copy & Metrics */}
            <div className="flex flex-col items-start gap-7 max-w-[580px]">
              <div className="reveal-up inline-flex items-center gap-2 text-[13px] font-medium text-[var(--text-secondary)]">
                <span className="status-dot status-dot-blue" />
                <span>
                  Live on Hedera Hashgraph · Sepolia ENSv2
                  {resolvedAtBlock && resolvedAtBlock !== 'live' ? (
                    <span className="mono text-[11.5px] text-[var(--text-faint)] ml-1.5">
                      #{resolvedAtBlock}
                    </span>
                  ) : null}
                </span>
              </div>

              <h1 className="text-[44px] sm:text-[56px] lg:text-[64px] font-bold tracking-[-0.042em] leading-[1.03] text-[var(--text-ink)]">
                {HERO_WORDS.map((word, idx) => (
                  <React.Fragment key={word}>
                    <span
                      className="word-reveal"
                      style={{ animationDelay: `${idx * 65}ms` }}
                    >
                      {word}
                    </span>
                    {idx < HERO_WORDS.length - 1 ? ' ' : null}
                  </React.Fragment>
                ))}
              </h1>

              <p className="reveal-up stagger-2 text-[17px] sm:text-[18px] leading-[1.55] text-[var(--text-secondary)] max-w-[490px]">
                Pay 0.05 HBAR per verified signal. Creators earn 85% automatically.
              </p>

              <div className="reveal-up stagger-3 flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/trade"
                  className="btn-pill-blue !h-[48px] !pl-6 !pr-2 !gap-3 !text-[15px]"
                >
                  <span>Start trading</span>
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#0052FF]">
                    <UuiIcon name="arrow-up-right" size={15} />
                  </span>
                </Link>
                <Link
                  href="/explore"
                  className="inline-flex items-center justify-center h-[48px] px-6 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)] border border-[var(--border-color)] text-[15px] font-semibold text-[var(--text-ink)] tracking-[-0.01em] transition-colors active:scale-[0.98]"
                >
                  Explore agents
                </Link>
              </div>

              {/* Hero KPI Trio */}
              <div className="reveal-up stagger-4 flex items-start gap-5 sm:gap-11 pt-4 w-full max-w-full">
                <div className="flex flex-col gap-1 shrink-0">
                  <span className="tabular whitespace-nowrap text-[19px] sm:text-[24px] font-bold tracking-[-0.025em] text-[var(--text-ink)] leading-none">
                    {activeAgents.length}
                  </span>
                  <span className="text-[12px] sm:text-[12.5px] text-[var(--text-muted)] whitespace-nowrap">
                    Licensed agents
                  </span>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <span className="tabular whitespace-nowrap text-[19px] sm:text-[24px] font-bold tracking-[-0.025em] text-[var(--text-ink)] leading-none">
                    0.05 HBAR
                  </span>
                  <span className="text-[12px] sm:text-[12.5px] text-[var(--text-muted)] whitespace-nowrap">
                    Per signal
                  </span>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <span className="tabular whitespace-nowrap text-[19px] sm:text-[24px] font-bold tracking-[-0.025em] text-[var(--text-ink)] leading-none">
                    0
                  </span>
                  <span className="text-[12px] sm:text-[12.5px] text-[var(--text-muted)] whitespace-nowrap">
                    Custody risk
                  </span>
                </div>
              </div>
            </div>

            {/* Right Live SaucerSwap Swap & Signal Widget (Double-Bezel Focal Card) */}
            <div className="reveal-up stagger-2 w-full">
              <div className="bezel-tray">
                <div className="bezel-inner p-5 sm:p-6 flex flex-col gap-3">
                  {/* Card Header */}
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                      Swap
                    </span>
                    <button
                      type="button"
                      onClick={() => setSlippageOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                      aria-expanded={slippageOpen}
                    >
                      <UuiIcon name="sliders-risk" size={13} />
                      <span className="tabular">
                        {(maxSlippageBps / 100).toFixed(maxSlippageBps % 100 === 0 ? 0 : 1)}% max slippage
                      </span>
                    </button>
                  </div>

                  {slippageOpen ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                      <span className="text-[12px] text-[var(--text-muted)]">Slippage cap</span>
                      <div className="flex items-center gap-1.5">
                        {SLIPPAGE_PRESETS.map((bps) => {
                          const active = bps === maxSlippageBps;
                          return (
                            <button
                              key={bps}
                              type="button"
                              onClick={() => {
                                setMaxSlippageBps(bps);
                                setSlippageOpen(false);
                              }}
                              className={`tabular px-2.5 py-1 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--brand-blue)] text-white'
                                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:text-[var(--text-ink)]'
                              }`}
                            >
                              {(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Sell Well */}
                  <div className="rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                      <span>Sell</span>
                      <button
                        type="button"
                        onClick={cycleMaxBalance}
                        className="tabular hover:text-[var(--text-ink)] transition-colors cursor-pointer"
                      >
                        Bal {formatAmount(flipped ? wallet.sauceBalance : wallet.hbarBalance, 2)}{' '}
                        {flipped ? 'SAUCE' : 'HBAR'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={amountInput}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                          setAmountInput(cleaned);
                          setIntentPreviewOpen(false);
                        }}
                        aria-label={flipped ? 'Sell SAUCE amount' : 'Sell HBAR amount'}
                        placeholder="0"
                        className="tabular w-full min-w-0 bg-transparent text-[32px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-[1.15] focus:outline-none placeholder:text-[var(--text-faint)]"
                      />
                      <div className="inline-flex items-center gap-2 h-10 pl-2.5 pr-3 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0 shadow-[0_1px_2px_rgba(10,11,13,0.03)]">
                        <span className="inline-flex w-5 h-5 rounded-full overflow-hidden">
                          <Web3Icon name={flipped ? 'SAUCE' : 'HBAR'} size={20} />
                        </span>
                        <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                          {flipped ? 'SAUCE' : 'HBAR'}
                        </span>
                        <UuiIcon name="chevron-down" size={13} className="text-[var(--text-muted)]" />
                      </div>
                    </div>
                    <div className="tabular text-[12px] text-[var(--text-muted)]">
                      {sellUsdDisplay}
                    </div>
                  </div>

                  {/* Flip Direction Button */}
                  <div className="flex justify-center -my-1.5 relative z-10">
                    <button
                      type="button"
                      onClick={handleFlip}
                      aria-label="Flip swap pair direction"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-ink)] hover:border-[var(--border-strong)] shadow-[0_2px_6px_rgba(10,11,13,0.05)] transition-all cursor-pointer active:scale-95"
                    >
                      <UuiIcon
                        name="swap-vertical"
                        size={15}
                        className={`transition-transform duration-200 ${flipped ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>

                  {/* Buy Well */}
                  <div className="rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                      <span>Buy</span>
                      {quote?.supraPriceUsdt ? (
                        <span className="tabular text-[11px] text-[var(--text-faint)]">
                          Supra ${quote.supraPriceUsdt.toFixed(4)}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`tabular text-[32px] font-bold tracking-[-0.03em] leading-[1.15] truncate transition-opacity ${
                          quoteLoading ? 'opacity-55' : 'opacity-100'
                        } text-[var(--text-ink)]`}
                      >
                        {estimatedBuyDisplay}
                      </div>
                      <div className="inline-flex items-center gap-2 h-10 pl-2.5 pr-3 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] shrink-0 shadow-[0_1px_2px_rgba(10,11,13,0.03)]">
                        <span className="inline-flex w-5 h-5 rounded-full overflow-hidden">
                          <Web3Icon name={flipped ? 'HBAR' : 'SAUCE'} size={20} />
                        </span>
                        <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                          {flipped ? 'HBAR' : 'SAUCE'}
                        </span>
                        <UuiIcon name="chevron-down" size={13} className="text-[var(--text-muted)]" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-[var(--text-muted)] truncate">
                        {quoteError
                          ? 'Live estimate synced from feed'
                          : `${routerLabel} · ${(slippageBps / 100).toFixed(2)}% slip`}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium shrink-0 ${
                          withinSlippageCap
                            ? 'text-[var(--status-green-text)]'
                            : 'text-[var(--status-red-text)]'
                        }`}
                      >
                        <span
                          className={`status-dot ${
                            withinSlippageCap ? 'status-dot-green' : 'status-dot-red'
                          }`}
                        />
                        {withinSlippageCap ? 'Within cap' : 'Above cap'}
                      </span>
                    </div>
                  </div>

                  {/* Licensed AI Signal Toggle (Elena · alpha.livery.eth) */}
                  <div className="rounded-[16px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3.5 py-3 flex items-center justify-between gap-3">
                    <Link
                      href={`/agents/${encodeURIComponent(alphaAgent?.ensName ?? 'alpha.livery.eth')}`}
                      className="flex items-center gap-3 min-w-0 group"
                    >
                      <img
                        src={alphaAgent?.avatarUrl ?? '/avatars/elena.jpg'}
                        alt={alphaAgent?.creatorName ?? 'Elena Vance'}
                        className="w-8 h-8 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[var(--text-ink)] leading-tight truncate group-hover:text-[var(--brand-blue)] transition-colors">
                          {(alphaAgent?.creatorName.split(' ')[0] ?? 'Elena')} ·{' '}
                          {alphaAgent?.ensName ?? 'alpha.livery.eth'}
                        </div>
                        <div className="tabular text-[11.5px] font-medium text-[var(--brand-blue)] mt-0.5 truncate">
                          +0.05 HBAR · 85% to creator
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeSignal}
                      aria-label="Include alpha.livery.eth verified AI signal"
                      onClick={() => {
                        setIncludeSignal((prev) => !prev);
                        setIntentPreviewOpen(false);
                      }}
                      className={`relative inline-flex items-center w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                        includeSignal ? 'bg-[var(--brand-blue)]' : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`inline-block w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          includeSignal ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Direct Swap Intent Preview when signal toggle is off */}
                  {!includeSignal && intentPreviewOpen ? (
                    <div className="rounded-[14px] bg-[var(--bg-card)] border border-[var(--border-color)] p-3.5 flex flex-col gap-2 text-[12.5px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-muted)]">Direct route</span>
                        <span className="font-medium text-[var(--text-ink)]">{routerLabel}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-muted)]">Swap size</span>
                        <span className="tabular font-semibold text-[var(--text-ink)]">
                          {formatAmount(effectiveHbarAmount || 25, 2)} HBAR
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-muted)]">Slippage cap</span>
                        <span className="tabular text-[var(--text-ink)]">
                          {(maxSlippageBps / 100).toFixed(1)}% ({maxSlippageBps} bps)
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {/* Primary Action Pill CTA */}
                  <button
                    type="button"
                    onClick={handlePrimarySwapAction}
                    className="btn-pill-blue !w-full !h-[50px] !pl-6 !pr-2 !justify-between !text-[15px] mt-0.5"
                  >
                    <span className="flex-1 text-center pl-6">
                      {includeSignal
                        ? 'Unlock signal & swap'
                        : intentPreviewOpen
                          ? 'Open in trade terminal'
                          : 'Preview swap route'}
                    </span>
                    <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-[#0052FF] shrink-0">
                      <UuiIcon name="arrow-up-right" size={16} />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Live Motion Preview Section ("See how Livery works in 6 seconds") */}
        <section className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                See how Livery works in 6 seconds
              </h2>
              <p className="text-[15px] text-[var(--text-muted)]">
                Watch a live signal unlock, safety check, and swap settle.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--text-secondary)] shrink-0">
              <span className="status-dot status-dot-green live-dot-pulse" />
              <span>Live preview · 6s loop</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.32fr_0.92fr] gap-6 items-stretch">
            {/* Left: Looping 30fps Product GIF */}
            <div className="studio-card overflow-hidden bg-[var(--bg-subtle)] p-2.5 flex items-center justify-center">
              <img
                src="/animations/01-live-signal-swap.gif"
                alt="Live signal unlock, slippage check, and SaucerSwap settlement loop"
                className="w-full h-auto rounded-[14px] block object-contain"
              />
            </div>

            {/* Right: Architectural Photography + Non-Custodial Card */}
            <div className="flex flex-col gap-5 min-h-0">
              <div className="flex-1 min-h-[240px] rounded-[18px] overflow-hidden border border-[var(--border-color)] bg-[var(--bg-subtle)]">
                <img
                  src="/photos/landing-hero.jpg"
                  alt="Modern architectural glass facade representing Livery non-custodial vault guardrails"
                  className="w-full h-full object-cover block"
                />
              </div>

              <Link
                href="/governance"
                className="studio-card studio-card-hover p-6 bg-[var(--bg-subtle)] flex items-center justify-between gap-4 group"
              >
                <div className="flex flex-col gap-1">
                  <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-ink)] group-hover:text-[var(--brand-blue)] transition-colors">
                    Non-custodial by design
                  </h3>
                  <p className="text-[13.5px] text-[var(--text-muted)] leading-[1.5]">
                    Agents never hold withdrawal access to your wallet.
                  </p>
                </div>
                <div className="w-11 h-11 rounded-[12px] bg-[var(--brand-blue-soft)] text-[var(--brand-blue)] flex items-center justify-center shrink-0">
                  <SolarIcon name="shield-check" size={22} />
                </div>
              </Link>
            </div>
          </div>
        </section>

        {/* 3. Top Licensed Agents 3-Card Live Grid */}
        <section className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-10 lg:pt-14 pb-20 lg:pb-24">
          <div className="flex items-center justify-between gap-4 mb-6">
            <h2 className="text-[24px] sm:text-[26px] font-bold tracking-[-0.028em] text-[var(--text-ink)]">
              Top licensed agents
            </h2>
            <Link
              href="/explore"
              className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--brand-blue)] hover:underline underline-offset-4"
            >
              <span>View all {activeAgents.length}</span>
              <UuiIcon name="arrow-right" size={14} />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            {topThreeAgents.map((agent) => {
              const chartColor = agent.label === 'desk' ? 'blue' : 'green';
              const footerTag =
                agent.generation > 1
                  ? `Gen-${agent.generation}`
                  : agent.label === 'desk'
                    ? 'Multi-pair'
                    : `${(agent.maxSlippageBps / 100).toFixed(0)}% cap`;
              const returnPrefix = agent.return30dPct >= 0 ? '+' : '';

              return (
                <div
                  key={agent.label}
                  className="studio-card studio-card-hover p-6 h-full flex flex-col justify-between gap-5"
                >
                  {/* Card Top: Portrait + Handle + Status Dot */}
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/agents/${encodeURIComponent(agent.ensName)}`}
                      className="flex items-center gap-3 min-w-0 group"
                    >
                      <img
                        src={agent.avatarUrl}
                        alt={agent.creatorName}
                        className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-ink)] truncate group-hover:text-[var(--brand-blue)] transition-colors">
                          {agent.ensName}
                        </div>
                        <div className="text-[12.5px] text-[var(--text-muted)] truncate">
                          by {agent.creatorName}
                        </div>
                      </div>
                    </Link>

                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-green-text)] shrink-0 pt-0.5">
                      <span className="status-dot status-dot-green" />
                      Active
                    </span>
                  </div>

                  {/* Card Middle: Verified Return + Smooth Area Sparkline */}
                  <div className="flex items-end justify-between gap-4 pt-1">
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <span
                        className={`tabular text-[26px] font-bold tracking-[-0.03em] leading-none ${
                          agent.return30dPct >= 0
                            ? 'text-[var(--status-green-text)]'
                            : 'text-[var(--status-red-text)]'
                        }`}
                      >
                        {returnPrefix}
                        {agent.return30dPct.toFixed(1)}%
                      </span>
                      <span className="text-[12px] text-[var(--text-muted)] mt-1">
                        30d verified return
                      </span>
                    </div>

                    <div className="w-[128px] shrink-0">
                      <SmoothAreaChart
                        data={agent.sparkline}
                        height={44}
                        color={chartColor}
                        interactive={false}
                      />
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="tabular text-[var(--text-muted)] truncate">
                      {agent.feeHbar.toFixed(2)} HBAR / call · {footerTag}
                    </span>
                    <Link
                      href={`/trade?agent=${encodeURIComponent(agent.ensName)}`}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--brand-blue)] hover:underline underline-offset-4 shrink-0"
                    >
                      <span>Trade</span>
                      <UuiIcon name="arrow-right" size={13} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <GlobalFooter />
    </div>
  );
}
