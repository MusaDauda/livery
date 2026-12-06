'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { hashScanTopicUrl, type RoundAuditBundle } from '@livery/shared/browser';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import { UuiIcon, Web3Icon } from '@/components/ui/LiveryIcons';
import {
  apiClient,
  type ExecuteSignalRequest,
  type MarketQuoteResponse,
} from '@/lib/api-client';
import { useMarketplace, type MarketplaceAgent } from '@/lib/marketplace-store';
import {
  SlippageGuardView,
  TradeCheckoutModal,
  UnlockedReceiptView,
  VerifyingView,
  type SlippageHaltContext,
} from './TradeOutcomeViews';
import {
  SLIPPAGE_PRESETS_BPS,
  TIMEFRAMES,
  buildPairChartSeries,
  creatorFirstName,
  formatBpsAsPct,
  formatCompactCapPct,
  formatPairRate,
  formatRouterLabel,
  formatTokenAmount,
  formatUsd,
  resolveBundlePoolRate,
  type TimeframeKey,
} from './trade-helpers';

type TradeStage = 'terminal' | 'verifying' | 'unlocked' | 'vetoed';
type SwapMode = 'swap' | 'signal';

const DEFAULT_HCS_TOPIC_ID = '0.0.11758400';
const STRATEGIST_ORDER: readonly string[] = ['alpha', 'scout-3', 'desk', 'atlas'];

function parsePositiveNumber(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function TradeTerminalContent() {
  const searchParams = useSearchParams();
  const {
    agents,
    getAgentBySlug,
    snapshot,
    marketHistory,
    rounds,
    manifest,
    sseConnected,
    activeStage,
    liveStageMessage,
    executeSignalWithProgress,
    refreshAll,
    wallet,
    openConnectModal,
    showToast,
  } = useMarketplace();

  const strategistsRef = useRef<HTMLDivElement | null>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Active licensed strategists (exclude Skeptic auditor and revoked licenses)
  const activeStrategists = useMemo<MarketplaceAgent[]>(() => {
    const eligible = agents.filter(
      (a) => !a.isRevoked && a.status === 'ACTIVE_LIVERY' && a.role !== 'SKEPTIC_AUDITOR',
    );
    return [...eligible].sort((a, b) => {
      const ia = STRATEGIST_ORDER.indexOf(a.label);
      const ib = STRATEGIST_ORDER.indexOf(b.label);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return b.return30dPct - a.return30dPct;
    });
  }, [agents]);

  // Query parameter hydration (?agent=, ?amount=, ?slippage=)
  const queryAgentParam = searchParams.get('agent');
  const queryAmountParam = searchParams.get('amount');
  const querySlippageParam = searchParams.get('slippage');

  const [selectedLabel, setSelectedLabel] = useState<string>('alpha');
  const [revokedNotice, setRevokedNotice] = useState<{
    requested: string;
    successor: string;
  } | null>(null);

  useEffect(() => {
    if (!queryAgentParam) return;
    const match = getAgentBySlug(queryAgentParam);
    if (!match) return;
    if (match.isRevoked) {
      const successor = match.replacedBy ? getAgentBySlug(match.replacedBy) : undefined;
      setSelectedLabel(successor?.label ?? 'scout-3');
      setRevokedNotice({
        requested: match.ensName,
        successor: successor?.ensName ?? 'scout-3.livery.eth',
      });
      return;
    }
    if (match.role !== 'SKEPTIC_AUDITOR') {
      setSelectedLabel(match.label);
      setRevokedNotice(null);
    }
  }, [queryAgentParam, getAgentBySlug]);

  const selectedAgent = useMemo<MarketplaceAgent | undefined>(() => {
    return (
      activeStrategists.find((a) => a.label === selectedLabel) ??
      activeStrategists[0] ??
      agents[0]
    );
  }, [activeStrategists, selectedLabel, agents]);

  // Terminal controls
  const [timeframe, setTimeframe] = useState<TimeframeKey>('4H');
  const [swapMode, setSwapMode] = useState<SwapMode>('swap');
  const [inverted, setInverted] = useState<boolean>(false);
  const [amountInput, setAmountInput] = useState<string>(() => {
    const parsed = queryAmountParam ? parsePositiveNumber(queryAmountParam) : 0;
    return parsed > 0 && parsed <= 1_000_000 ? String(parsed) : '25';
  });
  const [maxSlippageBps, setMaxSlippageBps] = useState<number>(() => {
    const parsed = querySlippageParam ? Number(querySlippageParam) : NaN;
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 5000) {
      return Math.round(parsed);
    }
    return 100;
  });

  // Live SaucerSwap quote state (debounced GET /api/market/quote)
  const [quote, setQuote] = useState<MarketQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Flow stage (3.1 terminal -> 3.2 checkout modal -> 3.3 verifying -> 3.4/3.5 unlocked or 3.6 vetoed)
  const [stage, setStage] = useState<TradeStage>('terminal');
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [stressRun, setStressRun] = useState<boolean>(false);
  const [signalOnlyRun, setSignalOnlyRun] = useState<boolean>(false);
  const [verifyElapsed, setVerifyElapsed] = useState<number>(0);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [activeBundle, setActiveBundle] = useState<RoundAuditBundle | null>(null);
  const [haltContext, setHaltContext] = useState<SlippageHaltContext | null>(null);

  // Spread alert persistence state (POST /api/alerts/spread)
  const [alertSaving, setAlertSaving] = useState<boolean>(false);
  const [alertSaved, setAlertSaved] = useState<boolean>(false);

  // Clean up auto-advance timer on unmount
  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    };
  }, []);

  // Close checkout modal on Escape key
  useEffect(() => {
    if (!checkoutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCheckoutOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutOpen]);

  // Derive unit ratio (SAUCE per 1 HBAR) strictly from on-chain SaucerSwap pool quotes
  const liveRatio = useMemo(() => {
    const quoteWithUnit = quote as (MarketQuoteResponse & { unitSaucePerHbar?: number }) | null;
    if (quoteWithUnit?.unitSaucePerHbar && quoteWithUnit.unitSaucePerHbar > 0) {
      return quoteWithUnit.unitSaucePerHbar;
    }
    if (quote && quote.amountInHbar > 0 && quote.estimatedOutSauce > 0) {
      return quote.estimatedOutSauce / quote.amountInHbar;
    }
    if (snapshot?.quotedSauceOutForDefaultSwap && snapshot.quotedSauceOutForDefaultSwap > 0) {
      return snapshot.quotedSauceOutForDefaultSwap / 0.2;
    }
    return 54.87;
  }, [quote, snapshot]);

  const numericInput = useMemo(() => parsePositiveNumber(amountInput), [amountInput]);

  // Always express query size to /api/market/quote in HBAR
  const effectiveHbarAmount = useMemo(() => {
    if (numericInput <= 0) return 0;
    if (!inverted) return numericInput;
    return liveRatio > 0 ? Number((numericInput / liveRatio).toFixed(6)) : 0;
  }, [numericInput, inverted, liveRatio]);

  // Debounced live quote fetch
  const fetchQuoteNow = useCallback(
    async (hbarAmt: number, slipBps: number, signal?: { cancelled: boolean }) => {
      const safeAmt = hbarAmt > 0 ? Math.min(hbarAmt, 1_000_000) : 25;
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const res = await apiClient.getMarketQuote(safeAmt, slipBps);
        if (!signal?.cancelled) {
          setQuote(res);
        }
      } catch (err) {
        if (!signal?.cancelled) {
          setQuoteError(err instanceof Error ? err.message : 'Unable to fetch live quote.');
        }
      } finally {
        if (!signal?.cancelled) {
          setQuoteLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const tracker = { cancelled: false };
    const queryAmt = effectiveHbarAmount > 0 ? effectiveHbarAmount : 25;
    const timer = window.setTimeout(() => {
      void fetchQuoteNow(queryAmt, maxSlippageBps, tracker);
    }, 240);
    return () => {
      tracker.cancelled = true;
      window.clearTimeout(timer);
    };
  }, [effectiveHbarAmount, maxSlippageBps, fetchQuoteNow]);

  // Elapsed timer during 3.3 live verification
  useEffect(() => {
    if (stage !== 'verifying' || activeBundle || verifyError) return;
    const started = performance.now();
    setVerifyElapsed(0);
    const interval = window.setInterval(() => {
      setVerifyElapsed((performance.now() - started) / 1000);
    }, 100);
    return () => window.clearInterval(interval);
  }, [stage, activeBundle, verifyError]);

  // Computed display metrics
  const hbarUsd = quote?.hbarUsd ?? snapshot?.hbarUsd ?? 0;
  const sauceUsd = quote?.sauceUsd ?? snapshot?.sauceUsd ?? 0;
  const supraPriceUsdt = quote?.supraPriceUsdt ?? snapshot?.supraPriceUsdt ?? null;
  const estimatedSlippageBps = quote?.estimatedSlippageBps ?? snapshot?.estimatedSlippageBps ?? 18;
  const withinSlippageCap = quote
    ? quote.withinSlippageCap
    : estimatedSlippageBps <= maxSlippageBps;
  const activeRouter = quote?.routerUsed ?? snapshot?.quotedRouterUsed ?? 'SAUCERSWAP_V2';

  const estimatedOutSauce = useMemo(() => {
    if (numericInput <= 0) return 0;
    if (!inverted && quote && Math.abs(quote.amountInHbar - numericInput) < 0.001) {
      return quote.estimatedOutSauce;
    }
    return effectiveHbarAmount * liveRatio;
  }, [numericInput, inverted, quote, effectiveHbarAmount, liveRatio]);

  const sellSymbol = inverted ? 'SAUCE' : 'HBAR';
  const buySymbol = inverted ? 'HBAR' : 'SAUCE';
  const sellBalance = inverted ? wallet.sauceBalance : wallet.hbarBalance;
  const displayBuyAmount = numericInput <= 0 ? 0 : inverted ? effectiveHbarAmount : estimatedOutSauce;
  const impliedSauceUsd = liveRatio > 0 && hbarUsd > 0 ? hbarUsd / liveRatio : sauceUsd;
  const safeSauceUsd =
    quote && quote.estimatedOutSauce > 0 && quote.estimatedOutUsd > 0
      ? quote.estimatedOutUsd / quote.estimatedOutSauce
      : sauceUsd <= 0 ||
          (impliedSauceUsd > 0 &&
            (sauceUsd > impliedSauceUsd * 2 || sauceUsd < impliedSauceUsd * 0.5))
        ? impliedSauceUsd
        : sauceUsd;
  const sellUsd = inverted ? numericInput * safeSauceUsd : numericInput * hbarUsd;
  const buyUsd =
    numericInput <= 0
      ? 0
      : inverted
        ? effectiveHbarAmount * hbarUsd
        : quote && Math.abs(quote.amountInHbar - numericInput) < 0.001 && quote.estimatedOutUsd > 0
          ? quote.estimatedOutUsd
          : estimatedOutSauce * safeSauceUsd;

  const displayHeadlineRate = inverted ? (liveRatio > 0 ? 1 / liveRatio : 0) : liveRatio;

  const pairSeries = useMemo(
    () =>
      buildPairChartSeries({
        history: marketHistory,
        snapshot,
        liveRatio,
        timeframe,
        inverted,
      }),
    [marketHistory, snapshot, liveRatio, timeframe, inverted],
  );

  const receiptSeries = useMemo(
    () =>
      buildPairChartSeries({
        history: marketHistory,
        snapshot: activeBundle?.snapshot ?? snapshot,
        liveRatio: activeBundle ? resolveBundlePoolRate(activeBundle) : liveRatio,
        timeframe,
        inverted: false,
      }),
    [marketHistory, activeBundle, snapshot, liveRatio, timeframe],
  );

  const deltaPositive = pairSeries.deltaPct >= 0;
  const defaultHcsTopic =
    manifest?.hedera.topics.auditedDebate ??
    manifest?.hedera.topics.auditedLedger ??
    DEFAULT_HCS_TOPIC_ID;

  const buildVetoContextFromBundle = useCallback(
    (bundle: RoundAuditBundle, wasStress: boolean): SlippageHaltContext => ({
      source: 'SKEPTIC_VETO',
      observedSlippageBps: bundle.skepticVerdict.observedSlippageBps,
      maxSlippageBps: bundle.skepticVerdict.appliedMaxSlippageBps,
      amountInHbar: effectiveHbarAmount > 0 ? effectiveHbarAmount : bundle.execution.amountInHbar || 25,
      estimatedOutSauce,
      routerUsed: bundle.execution.routerUsed,
      hcsTopicId: bundle.skepticVerdict.hcsTopicId || defaultHcsTopic,
      hcsSequenceNumber: bundle.skepticVerdict.hcsSequenceNumber,
      hashScanUrl:
        bundle.skepticVerdict.hashScanTxUrl ??
        bundle.skepticVerdict.hashScanTopicUrl ??
        hashScanTopicUrl(bundle.skepticVerdict.hcsTopicId || defaultHcsTopic),
      critique: bundle.skepticVerdict.critique,
      stressCheck: wasStress,
      bundle,
    }),
    [defaultHcsTopic, effectiveHbarAmount, estimatedOutSauce],
  );

  // Trigger live 6-stage x402 execution through 3.3 Verifying -> 3.4/3.5 or 3.6
  const runLiveExecution = useCallback(
    async (simulateSlippageStress: boolean) => {
      if (!selectedAgent) return;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      const isSignalOnly = !simulateSlippageStress && swapMode === 'signal';
      const swapSize = isSignalOnly
        ? 0
        : effectiveHbarAmount > 0
          ? effectiveHbarAmount
          : 25;
      setCheckoutOpen(false);
      setStressRun(simulateSlippageStress);
      setSignalOnlyRun(isSignalOnly);
      setVerifyError(null);
      setActiveBundle(null);
      setHaltContext(null);
      setAlertSaved(false);
      setStage('verifying');

      try {
        const requestPayload: ExecuteSignalRequest & { signalOnly?: boolean } = {
          scoutLabel: selectedAgent.label,
          amountInHbar: swapSize,
          maxSlippageBps,
          simulateSlippageStress,
          signalOnly: swapMode === 'signal' && !simulateSlippageStress,
        };
        const bundle = await executeSignalWithProgress(requestPayload);
        setActiveBundle(bundle);
        const isVetoed = bundle.skepticVerdict.decision === 'VETOED';
        if (isVetoed) {
          setHaltContext(buildVetoContextFromBundle(bundle, simulateSlippageStress));
        }

        autoAdvanceTimerRef.current = setTimeout(() => {
          setStage(isVetoed ? 'vetoed' : 'unlocked');
        }, 550);
      } catch (err) {
        setVerifyError(err instanceof Error ? err.message : 'Live execution failed.');
      }
    },
    [
      selectedAgent,
      swapMode,
      effectiveHbarAmount,
      maxSlippageBps,
      executeSignalWithProgress,
      buildVetoContextFromBundle,
    ],
  );

  const handleConfirmCheckout = useCallback(() => {
    // Immediate pre-flight halt when live quoted pool slippage exceeds the user's hard cap
    if (swapMode === 'swap' && quote && quote.estimatedSlippageBps > maxSlippageBps) {
      setCheckoutOpen(false);
      setAlertSaved(false);
      setHaltContext({
        source: 'PREFLIGHT_QUOTE',
        observedSlippageBps: quote.estimatedSlippageBps,
        maxSlippageBps,
        amountInHbar: effectiveHbarAmount > 0 ? effectiveHbarAmount : quote.amountInHbar,
        estimatedOutSauce: quote.estimatedOutSauce,
        routerUsed: quote.routerUsed,
        hcsTopicId: defaultHcsTopic,
        hcsSequenceNumber: null,
        hashScanUrl: hashScanTopicUrl(defaultHcsTopic),
        critique: `Pre-flight router check on ${formatRouterLabel(quote.routerUsed)} reported ${formatBpsAsPct(quote.estimatedSlippageBps)} impact above your ${formatBpsAsPct(maxSlippageBps)} limit. Transaction remained unsigned.`,
        stressCheck: false,
        bundle: null,
      });
      setStage('vetoed');
      showToast({
        kind: 'info',
        title: 'Swap halted before signing · 0 HBAR lost',
        detail: `${formatBpsAsPct(quote.estimatedSlippageBps)} exceeds ${formatBpsAsPct(maxSlippageBps)} cap`,
      });
      return;
    }

    void runLiveExecution(false);
  }, [swapMode, quote, maxSlippageBps, effectiveHbarAmount, defaultHcsTopic, runLiveExecution, showToast]);

  const handleFlipDirection = () => {
    setInverted((prev) => {
      const next = !prev;
      if (numericInput > 0 && liveRatio > 0) {
        const converted = next ? numericInput * liveRatio : numericInput / liveRatio;
        setAmountInput(converted >= 10 ? converted.toFixed(2) : converted.toFixed(4));
      }
      return next;
    });
  };

  const handleSetSpreadAlert = useCallback(async () => {
    const threshold = haltContext?.maxSlippageBps ?? maxSlippageBps;
    setAlertSaving(true);
    try {
      await apiClient.createSpreadAlert({
        pair: 'HBAR / SAUCE',
        thresholdBps: threshold,
        direction: 'BELOW',
      });
      setAlertSaved(true);
      showToast({
        kind: 'success',
        title: `Spread alert active (< ${formatCompactCapPct(threshold)})`,
        detail: 'Saved for HBAR / SAUCE. View active alerts in Portfolio.',
      });
    } catch (err) {
      showToast({
        kind: 'error',
        title: 'Could not save spread alert',
        detail: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setAlertSaving(false);
    }
  }, [haltContext, maxSlippageBps, showToast]);

  const handleBackToTerminal = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setStage('terminal');
    void fetchQuoteNow(effectiveHbarAmount > 0 ? effectiveHbarAmount : 25, maxSlippageBps);
    void refreshAll(false);
  }, [effectiveHbarAmount, maxSlippageBps, fetchQuoteNow, refreshAll]);

  const handleSwitchStrategist = useCallback(() => {
    setStage('terminal');
    window.setTimeout(() => {
      strategistsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  }, []);

  const handleOpenRecentRound = useCallback(
    (round: RoundAuditBundle) => {
      setActiveBundle(round);
      if (round.skepticVerdict.decision === 'VETOED') {
        setAlertSaved(false);
        setHaltContext(buildVetoContextFromBundle(round, round.skepticVerdict.observedSlippageBps >= 400));
        setStage('vetoed');
      } else {
        setStage('unlocked');
      }
    },
    [buildVetoContextFromBundle],
  );

  const firstName = selectedAgent ? creatorFirstName(selectedAgent.creatorName) : 'Elena';
  const latestRound = rounds[0] ?? null;
  const receiptAgent = useMemo<MarketplaceAgent | undefined>(() => {
    if (activeBundle) {
      const matched = getAgentBySlug(activeBundle.skepticVerdict.winningScoutEns);
      if (matched) return matched;
    }
    return selectedAgent;
  }, [activeBundle, getAgentBySlug, selectedAgent]);

  return (
    <WorkspaceShell maxWidthClass="max-w-[1140px]">
      {stage === 'verifying' && selectedAgent ? (
        <VerifyingView
          agent={selectedAgent}
          walletDisplayName={wallet.displayName}
          amountInHbar={effectiveHbarAmount > 0 ? effectiveHbarAmount : 25}
          estimatedOutSauce={estimatedOutSauce}
          estimatedSlippageBps={estimatedSlippageBps}
          maxSlippageBps={maxSlippageBps}
          routerUsed={activeRouter}
          activeStage={activeStage}
          liveStageMessage={liveStageMessage}
          elapsedSeconds={verifyElapsed}
          stressCheck={stressRun}
          signalOnly={signalOnlyRun}
          settledBundle={activeBundle}
          errorMessage={verifyError}
          onContinueToOutcome={() => {
            if (!activeBundle) return;
            if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
            setStage(activeBundle.skepticVerdict.decision === 'VETOED' ? 'vetoed' : 'unlocked');
          }}
          onBackToTerminal={handleBackToTerminal}
          onRetry={() => void runLiveExecution(stressRun)}
        />
      ) : stage === 'unlocked' && activeBundle && receiptAgent ? (
        <UnlockedReceiptView
          bundle={activeBundle}
          agent={receiptAgent}
          chartData={receiptSeries.data}
          chartLabels={receiptSeries.labels}
          onBackToTerminal={handleBackToTerminal}
          onRunStressCheck={() => void runLiveExecution(true)}
          onNotify={(title, detail) => showToast({ kind: 'info', title, detail })}
        />
      ) : stage === 'vetoed' && haltContext && selectedAgent ? (
        <SlippageGuardView
          halt={haltContext}
          agent={
            haltContext.bundle
              ? (getAgentBySlug(haltContext.bundle.skepticVerdict.winningScoutEns) ?? selectedAgent)
              : selectedAgent
          }
          walletDisplayName={wallet.displayName}
          walletHbarBalance={wallet.hbarBalance}
          marketHistory={marketHistory}
          alertSaving={alertSaving}
          alertSaved={alertSaved}
          onRetryWhenCalm={handleBackToTerminal}
          onSetSpreadAlert={() => void handleSetSpreadAlert()}
          onSwitchStrategist={handleSwitchStrategist}
          onRunLiveHcsVeto={
            haltContext.source === 'PREFLIGHT_QUOTE'
              ? () => void runLiveExecution(false)
              : undefined
          }
          onNotify={(title, detail) => showToast({ kind: 'info', title, detail })}
        />
      ) : (
        /* ==================================================================
         * 3.1 · Trade Terminal (/trade)
         * ================================================================== */
        <div className="reveal-up flex flex-col gap-6">
          {/* Notice if URL targeted a revoked agent */}
          {revokedNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[13px]">
              <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                <span className="status-dot status-dot-red" />
                <span>
                  <span className="mono line-through">{revokedNotice.requested}</span> is revoked.
                  Switched to active successor{' '}
                  <span className="mono font-semibold text-[var(--text-ink)]">
                    {revokedNotice.successor}
                  </span>
                  .
                </span>
              </span>
              <Link
                href={`/agents/${encodeURIComponent(revokedNotice.requested)}`}
                className="text-[12.5px] font-medium text-[var(--brand-blue)] hover:underline"
              >
                View record
              </Link>
            </div>
          )}

          {/* Top Pair Header + Timeframe Selector */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <Web3Icon name="Hedera" size={28} />
                <Web3Icon name="SAUCE" size={26} />
              </div>

              <h1 className="text-[22px] sm:text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-none">
                {inverted ? 'SAUCE / HBAR' : 'HBAR / SAUCE'}
              </h1>

              <span className="tabular text-[20px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[var(--text-ink)] leading-none">
                {formatPairRate(displayHeadlineRate)}{' '}
                <span className="text-[15px] sm:text-[17px] font-medium text-[var(--text-secondary)]">
                  {inverted ? 'HBAR' : 'SAUCE'}
                </span>
              </span>

              <span
                className={`tabular text-[13px] font-semibold ${
                  deltaPositive
                    ? 'text-[var(--status-green-text)]'
                    : 'text-[var(--status-red-text)]'
                }`}
              >
                {deltaPositive ? '+' : ''}
                {pairSeries.deltaPct.toFixed(2)}%
              </span>

              {supraPriceUsdt !== null && (
                <span className="mono hidden xl:inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] pl-1">
                  <span className="status-dot status-dot-green" />
                  Supra ${supraPriceUsdt.toFixed(4)}
                </span>
              )}
            </div>

            {/* Segmented Timeframe Pill */}
            <div
              role="group"
              aria-label="Chart timeframe"
              className="inline-flex items-center p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] self-start md:self-auto"
            >
              {TIMEFRAMES.map((tf) => {
                const active = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`mono h-7 px-3 rounded-full text-[11.5px] font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold shadow-xs border border-[var(--border-color)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-ink)] border border-transparent'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Compact Subtitle (mirrors 6.3 crisp hierarchy) */}
          <p className="lg:hidden -mt-3 text-[13px] text-[var(--text-muted)]">
            0.05 HBAR per verified signal · {formatCompactCapPct(maxSlippageBps)} slippage cap on
            Hedera Hashgraph.
          </p>

          {/* Main 2-Column Workspace Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_408px] gap-6 items-start">
            {/* Swap Widget comes first on mobile via order, sticky right on desktop */}
            <div className="order-1 lg:order-2 lg:sticky lg:top-8 flex flex-col gap-3">
              <div className="bezel-tray">
                <div className="bezel-inner p-4 sm:p-5 flex flex-col gap-3.5">
                  {/* Segmented Swap + Signal / Signal only Tabs */}
                  <div
                    role="tablist"
                    aria-label="Trade mode"
                    className="grid grid-cols-2 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={swapMode === 'swap'}
                      onClick={() => setSwapMode('swap')}
                      className={`h-9 rounded-full text-[13.5px] font-semibold transition-all cursor-pointer ${
                        swapMode === 'swap'
                          ? 'bg-[var(--bg-card)] text-[var(--text-ink)] shadow-xs border border-[var(--border-color)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-ink)] border border-transparent'
                      }`}
                    >
                      Swap + Signal
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={swapMode === 'signal'}
                      onClick={() => setSwapMode('signal')}
                      className={`h-9 rounded-full text-[13.5px] font-semibold transition-all cursor-pointer ${
                        swapMode === 'signal'
                          ? 'bg-[var(--bg-card)] text-[var(--text-ink)] shadow-xs border border-[var(--border-color)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-ink)] border border-transparent'
                      }`}
                    >
                      Signal only
                    </button>
                  </div>

                  {swapMode === 'swap' ? (
                    /* Double Input Swap Fields */
                    <div className="flex flex-col">
                      {/* Sell Field */}
                      <div className="rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] focus-within:border-[var(--brand-blue)]/45 transition-colors px-4 py-3.5">
                        <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                          <span>Sell</span>
                          <button
                            type="button"
                            onClick={() => {
                              const usable = inverted
                                ? Math.max(1, Number((sellBalance * 0.5).toFixed(2)))
                                : Math.max(1, Number(Math.max(0, sellBalance - 1).toFixed(2)));
                              setAmountInput(String(usable));
                            }}
                            className="tabular hover:text-[var(--text-ink)] transition-colors cursor-pointer"
                            title="Use wallet balance"
                          >
                            Balance {formatTokenAmount(sellBalance)} {sellSymbol}
                          </button>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-3">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={amountInput}
                            onChange={(e) => {
                              const next = e.target.value.replace(/[^0-9.]/g, '');
                              const parts = next.split('.');
                              setAmountInput(
                                parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : next,
                              );
                            }}
                            placeholder="0"
                            aria-label={`Sell amount in ${sellSymbol}`}
                            className="tabular min-w-0 flex-1 bg-transparent text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[var(--text-ink)] placeholder:text-[var(--text-faint)] focus:outline-none leading-none"
                          />

                          <span className="inline-flex items-center gap-2 h-10 pl-2 pr-3.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] shadow-2xs shrink-0">
                            <Web3Icon name={sellSymbol} size={22} />
                            <span className="text-[14px] font-semibold text-[var(--text-ink)]">
                              {sellSymbol}
                            </span>
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11.5px] text-[var(--text-faint)]">
                          <span className="tabular">
                            {sellUsd > 0 ? formatUsd(sellUsd) : 'Live spot'}
                          </span>
                          <div className="inline-flex items-center gap-1.5">
                            {(inverted ? [50, 100, 250] : [10, 25, 100]).map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setAmountInput(String(preset))}
                                className={`mono px-1.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                                  Math.abs(numericInput - preset) < 0.001
                                    ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Flip Direction Button */}
                      <div className="relative h-2.5 flex items-center justify-center z-10">
                        <button
                          type="button"
                          onClick={handleFlipDirection}
                          aria-label="Flip swap direction"
                          className="w-9 h-9 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--brand-blue)] hover:border-[var(--border-strong)] active:scale-95 transition-all inline-flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <UuiIcon name="swap-vertical" size={16} />
                        </button>
                      </div>

                      {/* Buy Field */}
                      <div className="rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-4 py-3.5">
                        <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                          <span>Buy</span>
                          <span
                            className={`tabular ${
                              !withinSlippageCap
                                ? 'text-[var(--status-red-text)] font-medium'
                                : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {formatCompactCapPct(maxSlippageBps)} max slippage
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-3">
                          <div
                            className={`tabular min-w-0 flex-1 text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-none truncate transition-opacity ${
                              quoteLoading ? 'opacity-45' : 'opacity-100'
                            }`}
                          >
                            {formatTokenAmount(displayBuyAmount)}
                          </div>

                          <span className="inline-flex items-center gap-2 h-10 pl-2 pr-3.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] shadow-2xs shrink-0">
                            <Web3Icon name={buySymbol} size={22} />
                            <span className="text-[14px] font-semibold text-[var(--text-ink)]">
                              {buySymbol}
                            </span>
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11.5px] text-[var(--text-faint)]">
                          <span className="tabular">
                            {buyUsd > 0 ? formatUsd(buyUsd) : 'Quoted live'}
                          </span>
                          <span className="mono text-[11px] text-[var(--text-muted)]">
                            {formatRouterLabel(activeRouter)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Signal-Only Brief Card */
                    selectedAgent && (
                      <div className="rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={selectedAgent.avatarUrl}
                              alt={selectedAgent.creatorName}
                              className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[14px] font-semibold text-[var(--text-ink)] truncate">
                                {selectedAgent.creatorName}
                              </div>
                              <div className="mono text-[11.5px] text-[var(--text-muted)] truncate">
                                {selectedAgent.ensName}
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)] shrink-0">
                            <span className="status-dot status-dot-green" />
                            #{selectedAgent.erc8004AgentId}
                          </span>
                        </div>
                        <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                          {selectedAgent.pitch}
                        </p>
                        <div className="flex items-center justify-between text-[12px] pt-2 border-t border-[var(--border-hairline)]">
                          <span className="text-[var(--text-muted)]">Includes HCS receipt</span>
                          <span className="tabular text-[var(--text-ink)] font-medium">
                            {selectedAgent.winRatePct.toFixed(0)}% win · Dual-AI thesis
                          </span>
                        </div>
                      </div>
                    )
                  )}

                  {/* Selectable Max Slippage Cap Pills + Live Cap Check */}
                  <div className="flex flex-col gap-2 pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--text-muted)]">Slippage cap</span>
                      <div className="inline-flex items-center gap-1">
                        {SLIPPAGE_PRESETS_BPS.map((bps) => {
                          const active = maxSlippageBps === bps;
                          return (
                            <button
                              key={bps}
                              type="button"
                              onClick={() => setMaxSlippageBps(bps)}
                              className={`mono h-6 px-2 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] border-transparent'
                                  : 'bg-[var(--bg-card)] text-[var(--text-muted)] border-[var(--border-color)] hover:text-[var(--text-ink)]'
                              }`}
                            >
                              {(bps / 100).toFixed(1)}%
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--text-muted)]">Pool impact check</span>
                      <span
                        className={`tabular inline-flex items-center gap-1.5 font-medium ${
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
                        {withinSlippageCap
                          ? `${formatBpsAsPct(estimatedSlippageBps)} <= ${formatCompactCapPct(maxSlippageBps)}`
                          : `${formatBpsAsPct(estimatedSlippageBps)} > ${formatCompactCapPct(maxSlippageBps)} cap`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[13px] pt-1 border-t border-[var(--border-hairline)]">
                      <span className="text-[var(--text-secondary)]">
                        Signal fee (85% to {firstName})
                      </span>
                      <span className="tabular font-semibold text-[var(--text-ink)]">
                        {(selectedAgent?.feeHbar ?? 0.05).toFixed(2)} HBAR
                      </span>
                    </div>
                  </div>

                  {/* Primary Blue Pill CTA */}
                  <button
                    type="button"
                    disabled={swapMode === 'swap' && numericInput <= 0}
                    onClick={() => setCheckoutOpen(true)}
                    className="btn-pill-blue !w-full !h-[52px] !pl-6 !pr-2 !justify-between !text-[14.5px]"
                  >
                    <span className="flex-1 text-center pl-6">
                      Unlock signal · {(selectedAgent?.feeHbar ?? 0.05).toFixed(2)} HBAR
                    </span>
                    <span className="w-9 h-9 rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                      <UuiIcon name="arrow-up-right" size={16} />
                    </span>
                  </button>

                  <p className="text-center text-[12px] text-[var(--text-muted)] leading-snug">
                    {quoteError
                      ? quoteError
                      : swapMode === 'swap'
                        ? `Swap stays unsigned until you review ${firstName}'s signal.`
                        : `Unlocks ${firstName}'s live thesis with zero swap execution.`}
                  </p>
                </div>
              </div>

              {/* Subtle Secondary Live 4.8% Slippage Guard Trigger */}
              <button
                type="button"
                onClick={() => void runLiveExecution(true)}
                className="w-full h-9 rounded-full border border-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-subtle)] text-[12.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <UuiIcon name="shield-alert" size={14} />
                Check 4.8% slippage guard
              </button>
            </div>

            {/* Left Column: Smooth Area Chart + Verified AI Strategists */}
            <div className="order-2 lg:order-1 flex flex-col gap-5 min-w-0">
              {/* Spot Price Chart Card */}
              <div className="studio-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-[12.5px]">
                  <span className="inline-flex items-center gap-2 font-medium text-[var(--text-secondary)]">
                    <span>{formatRouterLabel(activeRouter)} spot</span>
                    {sseConnected && (
                      <span
                        className="status-dot status-dot-green live-dot-pulse"
                        title="Live SSE telemetry connected"
                      />
                    )}
                  </span>

                  <span className="tabular text-[var(--text-muted)]">
                    {formatBpsAsPct(estimatedSlippageBps)} impact
                    {hbarUsd > 0 ? ` · HBAR $${hbarUsd.toFixed(4)}` : ''}
                    {supraPriceUsdt !== null ? ` · Supra $${supraPriceUsdt.toFixed(4)}` : ''}
                  </span>
                </div>

                <SmoothAreaChart
                  data={pairSeries.data}
                  labels={pairSeries.labels}
                  height={252}
                  color="blue"
                  showGrid
                  showAxes
                  valueSuffix={inverted ? ' HBAR' : ' SAUCE'}
                  interactive
                />
              </div>

              {/* Verified AI Strategists Picker */}
              <div ref={strategistsRef} className="studio-card overflow-hidden">
                <div className="px-5 sm:px-6 py-4 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
                  <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-ink)]">
                    Verified AI strategists
                  </h2>
                  <span className="mono text-[12px] text-[var(--text-muted)]">
                    0.05 HBAR per signal
                  </span>
                </div>

                <div role="radiogroup" aria-label="Select licensed AI strategist">
                  {activeStrategists.map((agent) => {
                    const isSelected = agent.label === selectedAgent?.label;
                    const capText = formatCompactCapPct(agent.maxSlippageBps);
                    const winText = `${Math.round(agent.winRatePct)}% win`;
                    return (
                      <div
                        key={agent.label}
                        className={`hairline-row flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 transition-colors ${
                          isSelected ? 'bg-[var(--bg-subtle)]/70' : ''
                        }`}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => {
                            setSelectedLabel(agent.label);
                            setRevokedNotice(null);
                          }}
                          className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <img
                            src={agent.avatarUrl}
                            alt={agent.creatorName}
                            className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[14px] font-semibold text-[var(--text-ink)] truncate">
                                {agent.creatorName}
                              </span>
                              {agent.generation > 1 && (
                                <span className="mono text-[10.5px] text-[var(--text-faint)]">
                                  Gen {agent.generation}
                                </span>
                              )}
                            </div>
                            <div className="mono text-[12px] text-[var(--text-muted)] mt-0.5 truncate">
                              {agent.ensName} · {winText} · {capText} cap
                            </div>
                          </div>
                        </button>

                        <div className="inline-flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedLabel(agent.label);
                              setRevokedNotice(null);
                            }}
                            className={`tabular inline-flex items-center gap-1.5 text-[13px] cursor-pointer ${
                              isSelected
                                ? 'font-semibold text-[var(--brand-blue)]'
                                : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                            }`}
                          >
                            {isSelected && <span className="status-dot status-dot-blue" />}
                            {(agent.feeHbar > 0 ? agent.feeHbar : 0.05).toFixed(2)} HBAR
                          </button>

                          <Link
                            href={`/agents/${encodeURIComponent(agent.ensName)}`}
                            aria-label={`Inspect ${agent.ensName} storefront`}
                            title={`Inspect ${agent.ensName}`}
                            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--text-faint)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-muted)] transition-colors"
                          >
                            <UuiIcon name="arrow-up-right" size={14} />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quiet Single-Line Link to Latest Settled Round Receipt (if available) */}
              {latestRound && (
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 text-[12.5px]">
                  <span className="inline-flex items-center gap-2 min-w-0 text-[var(--text-muted)]">
                    <span
                      className={`status-dot ${
                        latestRound.skepticVerdict.decision === 'APPROVED'
                          ? 'status-dot-green'
                          : 'status-dot-red'
                      }`}
                    />
                    <span className="truncate">
                      Latest receipt · Round #{latestRound.roundNumber} ·{' '}
                      <span className="mono text-[var(--text-secondary)]">
                        {latestRound.skepticVerdict.winningScoutEns}
                      </span>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenRecentRound(latestRound)}
                    className="font-medium text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {latestRound.skepticVerdict.decision === 'APPROVED'
                      ? 'Open receipt'
                      : 'Open guard report'}
                    <UuiIcon name="arrow-right" size={13} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3.2 · Live x402 Signal Unlock Checkout Modal */}
      {selectedAgent && (
        <TradeCheckoutModal
          open={checkoutOpen}
          agent={selectedAgent}
          wallet={wallet}
          swapMode={swapMode}
          amountInHbar={effectiveHbarAmount > 0 ? effectiveHbarAmount : 25}
          estimatedOutSauce={estimatedOutSauce}
          maxSlippageBps={maxSlippageBps}
          estimatedSlippageBps={estimatedSlippageBps}
          withinSlippageCap={withinSlippageCap}
          onClose={() => setCheckoutOpen(false)}
          onConfirm={handleConfirmCheckout}
          onConnectWallet={() => {
            setCheckoutOpen(false);
            openConnectModal();
          }}
        />
      )}
    </WorkspaceShell>
  );
}

function TradeTerminalFallback() {
  return (
    <WorkspaceShell maxWidthClass="max-w-[1140px]">
      <div className="flex flex-col gap-6 animate-pulse">
        <div className="h-9 w-72 rounded-full bg-[var(--bg-subtle)]" />
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_408px] gap-6">
          <div className="flex flex-col gap-5">
            <div className="h-[320px] rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)]" />
            <div className="h-[240px] rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)]" />
          </div>
          <div className="h-[440px] rounded-[26px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)]" />
        </div>
      </div>
    </WorkspaceShell>
  );
}

export default function TradePage() {
  return (
    <Suspense fallback={<TradeTerminalFallback />}>
      <TradeTerminalContent />
    </Suspense>
  );
}
