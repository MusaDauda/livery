'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  baseSepoliaTxUrl,
  hashScanTxUrl,
  sepoliaTxUrl,
  shortenHex,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import {
  SolarIcon,
  UuiIcon,
  Web3Icon,
  type Web3BrandName,
} from '@/components/ui/LiveryIcons';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import type { MarketHistoryPoint } from '@/lib/api-client';
import type { MarketplaceAgent, WalletState } from '@/lib/marketplace-store';
import {
  buildSlippageSpikeSeries,
  creatorFirstName,
  downloadAuditBundleJson,
  formatBpsAsPct,
  formatCompactCapPct,
  formatPairRate,
  formatRouterLabel,
  formatThesisSource,
  formatTimestampShort,
  formatTokenAmount,
  resolveBundlePoolRate,
  tinybarsStrToHbar,
} from './trade-helpers';

export interface SlippageHaltContext {
  source: 'SKEPTIC_VETO' | 'PREFLIGHT_QUOTE';
  observedSlippageBps: number;
  maxSlippageBps: number;
  amountInHbar: number;
  estimatedOutSauce: number;
  routerUsed: string;
  hcsTopicId: string;
  hcsSequenceNumber: number | null;
  hashScanUrl: string;
  critique: string;
  stressCheck: boolean;
  bundle: RoundAuditBundle | null;
}

function CloseMark({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

/* ============================================================================
 * 3.2 · Signal Unlock Checkout Modal (matches Figma 3.2 desktop / 6.4 mobile)
 * ============================================================================ */
export interface TradeCheckoutModalProps {
  open: boolean;
  agent: MarketplaceAgent;
  wallet: WalletState;
  swapMode: 'swap' | 'signal';
  amountInHbar: number;
  estimatedOutSauce: number;
  maxSlippageBps: number;
  estimatedSlippageBps: number;
  withinSlippageCap: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onConnectWallet: () => void;
}

export function TradeCheckoutModal({
  open,
  agent,
  wallet,
  swapMode,
  amountInHbar,
  estimatedOutSauce,
  maxSlippageBps,
  estimatedSlippageBps,
  withinSlippageCap,
  onClose,
  onConfirm,
  onConnectWallet,
}: TradeCheckoutModalProps) {
  if (!open) return null;

  const feeHbar = agent.feeHbar > 0 ? agent.feeHbar : 0.05;
  const sharePct = agent.creatorSharePct || 85;
  const protocolPct = Math.max(0, 100 - sharePct);
  const creatorPayout = Number(((feeHbar * sharePct) / 100).toFixed(4));
  const protocolPayout = Number((feeHbar - creatorPayout).toFixed(4));
  const firstName = creatorFirstName(agent.creatorName);
  const willHaltPreflight = swapMode === 'swap' && !withinSlippageCap;

  const primaryWalletIcon: Web3BrandName =
    wallet.brand === 'Coinbase' ||
    wallet.brand === 'Phantom' ||
    wallet.brand === 'Rabby' ||
    wallet.brand === 'MetaMask'
      ? wallet.brand
      : 'MetaMask';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Unlock live signal from ${agent.ensName}`}
        className="bottom-sheet-in sm:modal-spring-in relative z-10 w-full sm:max-w-[448px] rounded-t-[26px] sm:rounded-[24px] bg-[var(--bg-canvas)] border border-[var(--border-color)] shadow-[var(--shadow-modal)] p-6"
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-4" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[var(--brand-blue-soft)] text-[var(--brand-blue)] inline-flex items-center justify-center shrink-0">
              <SolarIcon name="zap" size={16} />
            </span>
            <h2 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
              Unlock live signal
            </h2>
          </div>

          <div className="inline-flex items-center gap-2">
            <span className="mono px-2.5 py-1 rounded-full border border-[var(--brand-blue)]/30 text-[11px] font-semibold text-[var(--brand-blue)]">
              x402
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              aria-label="Close checkout"
            >
              <CloseMark size={15} />
            </button>
          </div>
        </div>

        {/* Strategist Strip */}
        <div className="mt-4 flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={agent.avatarUrl}
              alt={agent.creatorName}
              className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold text-[var(--text-ink)] leading-tight truncate">
                {agent.creatorName}
              </div>
              <div className="mono text-[11.5px] text-[var(--text-muted)] mt-0.5 truncate">
                {agent.ensName} · {agent.pair}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)] shrink-0">
            <span className="status-dot status-dot-green" />
            Licensed
          </span>
        </div>

        {/* Focal Fee Display */}
        <div className="py-6 text-center">
          <div className="inline-flex items-center justify-center gap-2.5">
            <Web3Icon name="HBAR" size={28} />
            <span className="tabular text-[32px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-none">
              {feeHbar.toFixed(2)} HBAR
            </span>
          </div>
          <p className="mt-2 text-[12.5px] text-[var(--text-muted)]">
            Instant settlement on Hedera Hashgraph (~3s)
          </p>
        </div>

        {/* 85% / 15% Revenue Split Card */}
        <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4">
          <div className="flex items-center gap-1 h-1.5 w-full mb-3.5">
            <div
              className="h-full rounded-full bg-[var(--brand-blue)] transition-all duration-300"
              style={{ width: `${sharePct}%` }}
            />
            <div
              className="h-full rounded-full bg-[var(--text-ink)] transition-all duration-300"
              style={{ width: `${protocolPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">
              {agent.creatorName} ({sharePct}%)
            </span>
            <span className="tabular font-semibold text-[var(--brand-blue)]">
              {creatorPayout.toFixed(4)} HBAR
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-muted)]">
              Livery protocol ({protocolPct}%)
            </span>
            <span className="tabular font-medium text-[var(--text-secondary)]">
              {protocolPayout.toFixed(4)} HBAR
            </span>
          </div>
        </div>

        {/* Route summary / Pre-flight cap check */}
        {swapMode === 'swap' ? (
          <div className="mt-3 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px]">
            <span className="text-[var(--text-muted)]">
              Protected swap · {formatTokenAmount(amountInHbar)} HBAR quote (~
              {formatTokenAmount(estimatedOutSauce)} SAUCE)
            </span>
            <span
              className={`tabular inline-flex items-center gap-1.5 font-medium shrink-0 ml-2 ${
                willHaltPreflight
                  ? 'text-[var(--status-red-text)]'
                  : 'text-[var(--status-green-text)]'
              }`}
            >
              <span
                className={`status-dot ${
                  willHaltPreflight ? 'status-dot-red' : 'status-dot-green'
                }`}
              />
              {formatBpsAsPct(estimatedSlippageBps)} / {formatCompactCapPct(maxSlippageBps)}
            </span>
          </div>
        ) : (
          <div className="mt-3 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[12px]">
            <span className="text-[var(--text-muted)]">
              Signal only (0 HBAR swapped)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--status-green-text)] shrink-0 ml-2">
              <span className="status-dot status-dot-green" />
              Dual-AI + HCS
            </span>
          </div>
        )}

        {/* Connected Wallet Row */}
        {wallet.connected ? (
          <div className="mt-3 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)]">
            <span className="inline-flex items-center gap-2">
              <Web3Icon name={primaryWalletIcon} size={18} />
              <span className="mono text-[13px] font-semibold text-[var(--text-ink)]">
                {wallet.displayName}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Web3Icon name="HBAR" size={16} />
              <span className="tabular text-[12.5px] text-[var(--text-muted)]">
                {wallet.hbarBalance.toFixed(1)} HBAR
              </span>
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onConnectWallet}
            className="mt-3 w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[13px] cursor-pointer transition-colors"
          >
            <span className="font-medium text-[var(--text-ink)]">Connect wallet</span>
            <span className="text-[12px] text-[var(--brand-blue)]">MetaMask · Hedera ID</span>
          </button>
        )}

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onConfirm}
          className="btn-pill-blue mt-4 !w-full !h-[50px] !pl-6 !pr-2 !justify-between !text-[14.5px]"
        >
          <span className="flex-1 text-center pl-5">
            {willHaltPreflight
              ? `Check cap halt (${formatBpsAsPct(estimatedSlippageBps)} > ${formatCompactCapPct(maxSlippageBps)})`
              : `Pay ${feeHbar.toFixed(2)} HBAR & unlock`}
          </span>
          <span className="w-8 h-8 rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
            <UuiIcon name="arrow-up-right" size={15} />
          </span>
        </button>

        {willHaltPreflight ? (
          <p className="mt-2.5 text-center text-[11.5px] text-[var(--status-red-text)]">
            Quoted pool impact exceeds your {formatCompactCapPct(maxSlippageBps)} cap. Swap will
            halt before signing with 0 HBAR spent.
          </p>
        ) : (
          <p className="mt-2.5 text-center text-[11.5px] text-[var(--text-muted)]">
            {firstName}&apos;s thesis is audited by skeptic.livery.eth before execution.
          </p>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3.3 · Live Verification State (matches Figma 3.3)
 * ============================================================================ */
export interface VerifyingViewProps {
  agent: MarketplaceAgent;
  walletDisplayName: string;
  amountInHbar: number;
  estimatedOutSauce: number;
  estimatedSlippageBps: number;
  maxSlippageBps: number;
  routerUsed: string;
  activeStage: number;
  liveStageMessage: string;
  elapsedSeconds: number;
  stressCheck: boolean;
  signalOnly?: boolean;
  settledBundle: RoundAuditBundle | null;
  errorMessage: string | null;
  onContinueToOutcome: () => void;
  onBackToTerminal: () => void;
  onRetry: () => void;
}

export function VerifyingView({
  agent,
  walletDisplayName,
  amountInHbar,
  estimatedOutSauce,
  estimatedSlippageBps,
  maxSlippageBps,
  routerUsed,
  activeStage,
  liveStageMessage,
  elapsedSeconds,
  stressCheck,
  signalOnly = false,
  settledBundle,
  errorMessage,
  onContinueToOutcome,
  onBackToTerminal,
  onRetry,
}: VerifyingViewProps) {
  const firstName = creatorFirstName(agent.creatorName);
  const capText = formatCompactCapPct(maxSlippageBps);

  // Map 6 live SSE stages onto the crisp 4 Studio v4 verification milestones
  const completedSteps = settledBundle
    ? 4
    : activeStage >= 6
      ? 4
      : activeStage >= 5
        ? 3
        : activeStage >= 4
          ? 2
          : activeStage >= 2
            ? 1
            : 0;

  const progressPct = settledBundle
    ? 100
    : Math.min(94, Math.max(12, Math.round((Math.max(activeStage, 1) / 6) * 92)));

  const winningProp = settledBundle?.proposals[0];
  const confidencePct = winningProp ? Math.round(winningProp.confidenceBps / 100) : null;
  const vetoed = settledBundle?.skepticVerdict.decision === 'VETOED';

  const rows = [
    {
      id: 'x402',
      title: 'x402 payment settled',
      done: completedSteps >= 1,
      active: completedSteps === 0 && !errorMessage,
      tone: 'green' as const,
      right:
        completedSteps >= 1
          ? `0.0425 HBAR to ${firstName}`
          : 'Settling 0.05 HBAR...',
    },
    {
      id: 'consensus',
      title: 'Dual-AI consensus',
      done: completedSteps >= 2,
      active: completedSteps === 1 && !errorMessage,
      tone: 'green' as const,
      right:
        settledBundle && confidencePct !== null
          ? `${confidencePct}% ${winningProp?.action === 'HOLD_WHBAR' ? 'Hold HBAR' : 'Buy SAUCE'}`
          : completedSteps >= 2
            ? 'Thesis verified'
            : activeStage === 3
              ? 'Resolving ENSv2...'
              : 'Waiting',
    },
    {
      id: 'slippage',
      title: vetoed ? 'Slippage cap breached' : 'Slippage check passed',
      done: completedSteps >= 3,
      active: completedSteps === 2 && !errorMessage,
      tone: vetoed ? ('red' as const) : ('green' as const),
      right: settledBundle
        ? vetoed
          ? `${formatBpsAsPct(settledBundle.skepticVerdict.observedSlippageBps)} > ${capText} cap`
          : `${formatBpsAsPct(settledBundle.skepticVerdict.observedSlippageBps)} <= ${capText} cap`
        : completedSteps >= 3
          ? stressCheck
            ? `4.80% vs ${capText} cap`
            : `${formatBpsAsPct(estimatedSlippageBps)} <= ${capText} cap`
          : stressCheck
            ? `Testing 4.80% vs ${capText}`
            : `Checking <= ${capText}`,
    },
    {
      id: 'route',
      title: vetoed
        ? 'Swap halted before signing'
        : signalOnly ||
            (settledBundle && settledBundle.execution.amountInHbar <= 0)
          ? 'Signal-only HCS receipt'
          : `${formatRouterLabel(settledBundle?.execution.routerUsed ?? routerUsed)} route ready`,
      done: completedSteps >= 4,
      active: completedSteps === 3 && !errorMessage,
      tone: vetoed ? ('red' as const) : ('blue' as const),
      right: settledBundle
        ? vetoed
          ? '0 HBAR lost'
          : settledBundle.execution.amountInHbar > 0 &&
              settledBundle.execution.amountOutSauce > 0
            ? `${formatTokenAmount(settledBundle.execution.amountInHbar)} HBAR -> +${formatTokenAmount(settledBundle.execution.amountOutSauce)} SAUCE`
            : 'Signal only (0 HBAR swapped)'
        : signalOnly
          ? '0 HBAR swapped'
          : `${formatTokenAmount(estimatedOutSauce)} SAUCE`,
    },
  ];

  const sixStagePills = [
    { num: 1, label: '402' },
    { num: 2, label: 'x402' },
    { num: 3, label: 'ENSv2' },
    { num: 4, label: 'Dual-AI' },
    { num: 5, label: 'HCS' },
    { num: 6, label: 'Settle' },
  ];

  return (
    <div className="reveal-up flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-[1.12]">
          Checking signal &amp; slippage.
        </h1>
        <p className="mt-1.5 text-[14.5px] text-[var(--text-muted)]">
          {stressCheck
            ? `Running live 4.8% slippage guard check on ${firstName}'s thesis against your ${capText} cap.`
            : signalOnly
              ? `Paid 0.05 HBAR. Unlocking ${firstName}'s live thesis with 0 HBAR swapped.`
              : `Paid 0.05 HBAR. Verifying ${firstName}'s thesis against your ${capText} cap.`}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-6 items-start">
        {/* Left Verification Progress Card */}
        <div className="studio-card p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-semibold text-[var(--text-ink)]">
              {errorMessage
                ? 'Verification interrupted'
                : `Step ${completedSteps} of 4 complete`}
            </span>
            <span className="tabular text-[13px] font-medium text-[var(--brand-blue)]">
              {elapsedSeconds.toFixed(1)}s elapsed
            </span>
          </div>

          {/* Animated Progress Track */}
          <div className="mt-3.5 h-1.5 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                errorMessage || vetoed ? 'bg-[var(--status-red)]' : 'bg-[var(--brand-blue)]'
              }`}
              style={{ width: `${errorMessage ? 100 : progressPct}%` }}
            />
          </div>

          {/* 4 Hairline Milestones */}
          <div className="mt-4 flex flex-col">
            {rows.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-4 py-4 border-b border-[var(--border-hairline)] last:border-b-0"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <span
                    className={`status-dot ${
                      row.done
                        ? row.tone === 'red'
                          ? 'status-dot-red'
                          : row.tone === 'blue'
                            ? 'status-dot-blue'
                            : 'status-dot-green'
                        : row.active
                          ? 'status-dot-blue live-dot-pulse'
                          : 'bg-[var(--border-strong)]'
                    }`}
                  />
                  <span
                    className={`text-[14px] truncate ${
                      row.done || row.active
                        ? 'font-medium text-[var(--text-ink)]'
                        : 'text-[var(--text-faint)]'
                    }`}
                  >
                    {row.title}
                  </span>
                </span>
                <span
                  className={`tabular text-[13px] font-medium shrink-0 ${
                    row.done
                      ? row.tone === 'red'
                        ? 'text-[var(--status-red-text)]'
                        : row.tone === 'blue'
                          ? 'text-[var(--brand-blue)]'
                          : 'text-[var(--status-green-text)]'
                      : row.active
                        ? 'text-[var(--brand-blue)]'
                        : 'text-[var(--text-faint)]'
                  }`}
                >
                  {row.right}
                </span>
              </div>
            ))}
          </div>

          {/* Live 6-stage SSE pulse strip */}
          <div className="mt-3 pt-3.5 border-t border-[var(--border-hairline)] flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {sixStagePills.map((st) => {
                const done = settledBundle ? true : activeStage > st.num;
                const current = !settledBundle && activeStage === st.num;
                return (
                  <span
                    key={st.num}
                    className={`mono inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] border ${
                      done
                        ? 'border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-ink)]'
                        : current
                          ? 'border-[var(--brand-blue)]/40 bg-[var(--brand-blue-soft)] text-[var(--brand-blue)] font-semibold'
                          : 'border-transparent text-[var(--text-faint)]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        done
                          ? 'bg-[var(--status-green)]'
                          : current
                            ? 'bg-[var(--brand-blue)]'
                            : 'bg-[var(--border-strong)]'
                      }`}
                    />
                    {st.label}
                  </span>
                );
              })}
            </div>
            {liveStageMessage && !errorMessage && (
              <p className="text-[12px] text-[var(--text-muted)] truncate">{liveStageMessage}</p>
            )}
            {errorMessage && (
              <p className="text-[12.5px] text-[var(--status-red-text)] leading-snug">
                {errorMessage}
              </p>
            )}
          </div>

          {/* Footer Action Row */}
          <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-[var(--text-muted)]">
              {signalOnly
                ? `Signal only (0 HBAR swapped) · ${walletDisplayName}`
                : `${formatTokenAmount(amountInHbar)} HBAR safe in ${walletDisplayName}`}
            </span>

            {errorMessage ? (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={onBackToTerminal}
                  className="btn-pill-outline !h-10 !px-4 !text-[13px]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={onRetry}
                  className="btn-pill-blue !h-10 !px-5 !text-[13px]"
                >
                  Retry live check
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!settledBundle}
                onClick={onContinueToOutcome}
                className="btn-pill-blue !h-11 !pl-5 !pr-1.5 !gap-3 !text-[13.5px]"
              >
                <span>
                  {settledBundle
                    ? vetoed
                      ? 'View guard report'
                      : 'Review signal'
                    : 'Verifying live...'}
                </span>
                <span className="w-8 h-8 rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                  <UuiIcon name="arrow-up-right" size={14} />
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Right Live Preview GIF Card (standard <img> for 30fps playback) */}
        <div className="studio-card p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-ink)]">
              <span className="status-dot status-dot-blue live-dot-pulse" />
              Live preview · 5.5s loop
            </span>
            <span className="mono text-[12px] text-[var(--text-muted)] truncate">
              {agent.ensName}
            </span>
          </div>

          <div className="rounded-2xl overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            <img
              src="/animations/01-live-signal-swap.gif"
              alt="Live x402 signal unlock and guarded SaucerSwap execution loop"
              className="block w-full h-auto object-cover"
            />
          </div>

          <p className="text-[12.5px] text-[var(--text-muted)]">
            Real-time x402 unlock and guarded SaucerSwap execution.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3.4 & 3.5 · Unlocked Signal Thesis & Settled Receipt View
 * ============================================================================ */
export interface UnlockedReceiptViewProps {
  bundle: RoundAuditBundle;
  agent: MarketplaceAgent;
  chartData: number[];
  chartLabels: string[];
  onBackToTerminal: () => void;
  onRunStressCheck: () => void;
  onNotify: (title: string, detail?: string) => void;
}

export function UnlockedReceiptView({
  bundle,
  agent,
  chartData,
  chartLabels,
  onBackToTerminal,
  onRunStressCheck,
  onNotify,
}: UnlockedReceiptViewProps) {
  const [rating, setRating] = useState<'up' | 'down' | null>(null);
  const [copiedId, setCopiedId] = useState<boolean>(false);

  const primaryProposal = useMemo(() => {
    return (
      bundle.proposals.find(
        (p) =>
          p.scoutEns.toLowerCase() === bundle.skepticVerdict.winningScoutEns.toLowerCase(),
      ) ?? bundle.proposals[0]
    );
  }, [bundle]);

  const confidencePct = primaryProposal
    ? Math.round(primaryProposal.confidenceBps / 100)
    : 87;
  const hasExecutedSwap =
    bundle.execution.finalAction === 'SWAP_WHBAR_TO_SAUCE' &&
    bundle.execution.amountInHbar > 0 &&
    bundle.execution.amountOutSauce > 0;
  const thesisDirection =
    (primaryProposal?.action ?? bundle.execution.finalAction) === 'SWAP_WHBAR_TO_SAUCE'
      ? 'Buy SAUCE'
      : 'Hold HBAR';
  const actionHeadline = hasExecutedSwap
    ? thesisDirection
    : `${thesisDirection} · Signal only`;
  const entryRate = resolveBundlePoolRate(bundle);
  const targetRate = entryRate * 1.045;
  const stopRate = entryRate * 0.985;
  const grossHbar = tinybarsStrToHbar(bundle.x402Handshake.settledTinybars) || 0.05;
  const creatorHbar = Number((grossHbar * 0.85).toFixed(4));
  const protocolHbar = Number((grossHbar - creatorHbar).toFixed(4));
  const firstName = creatorFirstName(agent.creatorName);

  const handleCopyRound = async () => {
    try {
      await navigator.clipboard.writeText(bundle.x402Handshake.settlementTxId);
      setCopiedId(true);
      onNotify('Transaction ID copied', bundle.x402Handshake.settlementTxId);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      onNotify('Copy unavailable', bundle.x402Handshake.settlementTxId);
    }
  };

  const handleRate = (choice: 'up' | 'down') => {
    setRating(choice);
    onNotify(
      choice === 'up' ? `Rated ${agent.ensName} helpful` : `Feedback recorded for ${agent.ensName}`,
      'Session feedback saved on this receipt.',
    );
  };

  const receiptLinks: Array<{
    key: string;
    label: string;
    sub: string;
    badge: Web3BrandName;
    cta: string;
    href: string;
  }> = [
    {
      key: 'x402',
      label: 'x402 payment settled',
      sub: `${grossHbar.toFixed(4)} HBAR · ${shortenHex(bundle.x402Handshake.settlementTxId, 10, 6)}`,
      badge: 'Hedera',
      cta: 'HashScan',
      href: bundle.x402Handshake.hashScanSettlementUrl,
    },
    ...(bundle.execution.saucerSwapTxUrl
      ? [
          {
            key: 'swap',
            label: `${formatRouterLabel(bundle.execution.routerUsed)} swap`,
            sub: `${formatTokenAmount(bundle.execution.amountInHbar)} HBAR to +${formatTokenAmount(bundle.execution.amountOutSauce)} SAUCE`,
            badge: 'SAUCE' as Web3BrandName,
            cta: 'HashScan',
            href: bundle.execution.saucerSwapTxUrl,
          },
        ]
      : []),
    {
      key: 'hcs-ledger',
      label: `Hedera HCS ledger #${bundle.execution.hcsLedgerSeq}`,
      sub: `Topic ${bundle.execution.hcsLedgerTopicId}`,
      badge: 'Hedera',
      cta: 'HashScan',
      href: bundle.execution.hcsLedgerUrl,
    },
    {
      key: 'hcs-debate',
      label: `Skeptic HCS verdict #${bundle.skepticVerdict.hcsSequenceNumber}`,
      sub: `Topic ${bundle.skepticVerdict.hcsTopicId}`,
      badge: 'Hedera',
      cta: 'HashScan',
      href:
        bundle.skepticVerdict.hashScanTxUrl ?? bundle.skepticVerdict.hashScanTopicUrl,
    },
    ...(bundle.execution.bloxchainVaultTxHash
      ? [
          {
            key: 'bloxchain',
            label: 'Bloxchain vault proof',
            sub: `Base Sepolia · ${shortenHex(bundle.execution.bloxchainVaultTxHash)}`,
            badge: 'Base' as Web3BrandName,
            cta: 'BaseScan',
            href: baseSepoliaTxUrl(bundle.execution.bloxchainVaultTxHash),
          },
        ]
      : []),
    ...(bundle.execution.erc8004FeedbackTxHash
      ? [
          {
            key: 'erc8004',
            label: 'ERC-8004 feedback tx',
            sub: `Ethereum Sepolia · ${shortenHex(bundle.execution.erc8004FeedbackTxHash)}`,
            badge: 'Ethereum' as Web3BrandName,
            cta: 'Etherscan',
            href: sepoliaTxUrl(bundle.execution.erc8004FeedbackTxHash),
          },
        ]
      : []),
  ];

  return (
    <div className="reveal-up flex flex-col gap-6">
      {/* Top Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToTerminal}
            className="btn-pill-outline !h-9 !px-3.5 !text-[13px] shrink-0"
          >
            <UuiIcon name="arrow-right" size={14} className="rotate-180" />
            Terminal
          </button>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--status-green-text)]">
              <span className="status-dot status-dot-green" />
              Verified &amp; settled on Hedera Hashgraph · Round #{bundle.roundNumber}
            </div>
            <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight truncate">
              Signal unlocked · {actionHeadline}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              downloadAuditBundleJson(bundle);
              onNotify('Audit bundle downloaded', `${bundle.roundId}.audit-bundle.json`);
            }}
            className="btn-pill-outline !h-9 !px-3.5 !text-[12.5px]"
          >
            <UuiIcon name="file-check" size={14} />
            .audit-bundle.json
          </button>
          <button
            type="button"
            onClick={onBackToTerminal}
            className="btn-pill-blue !h-9 !px-4 !text-[13px]"
          >
            New trade
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: 3.4 Signal Thesis (left) + 3.5 Verified Receipt (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_408px] gap-6 items-start">
        {/* Left Column: 3.4 Unlocked Thesis + Dual-AI Consensus */}
        <div className="flex flex-col gap-5 min-w-0">
          {/* Calm White Signal Hero Card */}
          <div className="studio-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={agent.avatarUrl}
                  alt={agent.creatorName}
                  className="w-11 h-11 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-[var(--text-ink)] truncate">
                      {agent.creatorName}
                    </span>
                    <span className="mono text-[11.5px] text-[var(--text-muted)]">
                      #{agent.erc8004AgentId}
                    </span>
                  </div>
                  <div className="mono text-[12px] text-[var(--text-muted)] truncate">
                    {bundle.skepticVerdict.winningScoutEns} · Sepolia block{' '}
                    {bundle.sepoliaResolvedAtBlock}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-none">
                  {confidencePct}%
                </div>
                <div className="text-[11.5px] text-[var(--text-muted)] mt-1">
                  Consensus confidence
                </div>
              </div>
            </div>

            {primaryProposal && (
              <p className="mt-4 text-[14px] text-[var(--text-secondary)] leading-relaxed">
                {primaryProposal.rationale}
              </p>
            )}

            {/* Neutral Entry / Target / Stop Wells */}
            <div className="mt-5 grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5">
                <div className="text-[11.5px] text-[var(--text-muted)]">Entry spot</div>
                <div className="tabular text-[15px] sm:text-[17px] font-bold text-[var(--text-ink)] mt-1">
                  {formatPairRate(entryRate)}
                </div>
                <div className="text-[11px] text-[var(--text-faint)] mt-0.5">SAUCE / HBAR</div>
              </div>
              <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5">
                <div className="text-[11.5px] text-[var(--text-muted)]">Target band</div>
                <div className="tabular text-[15px] sm:text-[17px] font-bold text-[var(--status-green-text)] mt-1">
                  {formatPairRate(targetRate)}
                </div>
                <div className="text-[11px] text-[var(--text-faint)] mt-0.5">+4.5% corridor</div>
              </div>
              <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5">
                <div className="text-[11.5px] text-[var(--text-muted)]">Guard floor</div>
                <div className="tabular text-[15px] sm:text-[17px] font-bold text-[var(--text-ink)] mt-1">
                  {formatPairRate(stopRate)}
                </div>
                <div className="text-[11px] text-[var(--text-faint)] mt-0.5">
                  {formatBpsAsPct(bundle.skepticVerdict.observedSlippageBps)} impact
                </div>
              </div>
            </div>

            {/* Signal Corridor Curve */}
            <div className="mt-5 pt-4 border-t border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)] mb-2">
                <span>HBAR / SAUCE verified corridor</span>
                <span className="inline-flex items-center gap-1.5 tabular">
                  <Web3Icon name="USDC" size={14} />
                  HBAR ${bundle.snapshot.hbarUsd.toFixed(4)}
                  {bundle.snapshot.supraPriceUsdt
                    ? ` · Supra $${bundle.snapshot.supraPriceUsdt.toFixed(4)}`
                    : ''}
                </span>
              </div>
              <SmoothAreaChart
                data={chartData}
                labels={chartLabels}
                height={164}
                color="green"
                showGrid
                showAxes
                valueSuffix=" SAUCE"
                interactive
              />
            </div>
          </div>

          {/* Dual-AI Proposals & Skeptic Audit Card */}
          <div className="studio-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <h2 className="text-[14.5px] font-semibold text-[var(--text-ink)]">
                Dual-AI proposals ({bundle.proposals.length})
              </h2>
              <span className="mono text-[11.5px] text-[var(--text-muted)]">
                Settled {formatTimestampShort(bundle.completedAtIso)}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {bundle.proposals.map((prop) => {
                const isWinner =
                  prop.scoutEns.toLowerCase() ===
                  bundle.skepticVerdict.winningScoutEns.toLowerCase();
                return (
                  <div key={`${prop.scoutEns}-${prop.baseRfpTxId}`} className="px-6 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className={`status-dot ${
                            isWinner ? 'status-dot-blue' : 'bg-[var(--border-strong)]'
                          }`}
                        />
                        <span className="mono text-[13px] font-semibold text-[var(--text-ink)]">
                          {prop.scoutEns}
                        </span>
                        <span className="text-[11.5px] text-[var(--text-muted)]">
                          {prop.strategy === 'MOMENTUM' ? 'Momentum' : 'Mean Reversion'} ·{' '}
                          {formatThesisSource(prop.thesisSource)}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-2.5 tabular text-[12px]">
                        <span className="font-semibold text-[var(--text-ink)]">
                          {Math.round(prop.confidenceBps / 100)}%
                        </span>
                        {isWinner && (
                          <span className="text-[11px] font-medium text-[var(--brand-blue)]">
                            Selected
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="mt-2 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                      {prop.rationale}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11.5px]">
                      <a
                        href={hashScanTxUrl(prop.baseRfpTxId)}
                        target="_blank"
                        rel="noreferrer"
                        className="mono text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1"
                      >
                        RFP fee <UuiIcon name="arrow-up-right" size={11} />
                      </a>
                      <a
                        href={hashScanTxUrl(prop.dataFeedCostTxId)}
                        target="_blank"
                        rel="noreferrer"
                        className="mono text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1"
                      >
                        Data feed <UuiIcon name="arrow-up-right" size={11} />
                      </a>
                      {prop.winnerBountyTxId && (
                        <a
                          href={hashScanTxUrl(prop.winnerBountyTxId)}
                          target="_blank"
                          rel="noreferrer"
                          className="mono text-[var(--status-green-text)] hover:underline inline-flex items-center gap-1"
                        >
                          Winner bounty <UuiIcon name="arrow-up-right" size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Skeptic Verdict Strip */}
            <div className="px-6 py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--text-ink)]">
                  <UuiIcon name="shield-check" size={15} className="text-[var(--status-green)]" />
                  Skeptic audit · {bundle.skepticVerdict.skepticEns}
                </span>
                <span className="tabular text-[12px] text-[var(--status-green-text)] font-medium">
                  {formatBpsAsPct(bundle.skepticVerdict.observedSlippageBps)} &lt;={' '}
                  {formatBpsAsPct(bundle.skepticVerdict.appliedMaxSlippageBps)} cap
                </span>
              </div>
              <p className="mt-2 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                {bundle.skepticVerdict.critique}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-[11.5px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`status-dot ${
                      bundle.skepticVerdict.checks.numbersMatchLiveFeed
                        ? 'status-dot-green'
                        : 'status-dot-red'
                    }`}
                  />
                  Live feed match
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`status-dot ${
                      bundle.skepticVerdict.checks.slippageWithinConstitution
                        ? 'status-dot-green'
                        : 'status-dot-red'
                    }`}
                  />
                  Within slippage cap
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`status-dot ${
                      bundle.skepticVerdict.checks.feedFreshUnder120s
                        ? 'status-dot-green'
                        : 'status-dot-red'
                    }`}
                  />
                  Oracle fresh &lt; 120s
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: 3.5 Verified Trade Receipt Card */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-8">
          <div className="studio-card p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--text-ink)]">
                <SolarIcon name="receipt" size={18} className="text-[var(--brand-blue)]" />
                Verified receipt
              </span>
              <button
                type="button"
                onClick={() => void handleCopyRound()}
                className="mono inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-ink)] cursor-pointer"
              >
                <UuiIcon name="copy" size={12} />
                {copiedId ? 'Copied' : `Round #${bundle.roundNumber}`}
              </button>
            </div>

            {/* Swap Fill Summary */}
            <div className="mt-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4">
              <div className="text-[12px] text-[var(--text-muted)]">
                {hasExecutedSwap ? 'Received on Hedera Hashgraph' : 'Execution mode'}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="tabular text-[24px] sm:text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-none">
                  {hasExecutedSwap
                    ? `+${formatTokenAmount(bundle.execution.amountOutSauce)} SAUCE`
                    : '0 HBAR swapped'}
                </span>
                <Web3Icon name={hasExecutedSwap ? 'SAUCE' : 'HBAR'} size={24} />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span>Executed swap</span>
                <span className="tabular text-[var(--text-secondary)]">
                  {hasExecutedSwap
                    ? `${formatTokenAmount(bundle.execution.amountInHbar)} HBAR · ${formatRouterLabel(bundle.execution.routerUsed)}`
                    : 'Signal only (0 HBAR swapped)'}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span>Creator split (85% to {firstName})</span>
                <span className="tabular text-[var(--brand-blue)] font-medium">
                  {creatorHbar.toFixed(4)} HBAR
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span>Protocol fee (15%)</span>
                <span className="tabular text-[var(--text-secondary)]">
                  {protocolHbar.toFixed(4)} HBAR
                </span>
              </div>
            </div>

            {/* Clickable Multi-Chain Explorer Links */}
            <div className="mt-4 flex flex-col border border-[var(--border-color)] rounded-2xl overflow-hidden bg-[var(--bg-card)]">
              {receiptLinks.map((row) => (
                <a
                  key={row.key}
                  href={row.href}
                  target="_blank"
                  rel="noreferrer"
                  className="hairline-row flex items-center justify-between gap-3 px-3.5 py-3"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Web3Icon name={row.badge} size={18} />
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-medium text-[var(--text-ink)] leading-tight truncate">
                        {row.label}
                      </span>
                      <span className="block mono text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                        {row.sub}
                      </span>
                    </span>
                  </span>
                  <span className="mono text-[11.5px] font-medium text-[var(--brand-blue)] inline-flex items-center gap-1 shrink-0">
                    {row.cta}
                    <UuiIcon name="arrow-up-right" size={12} />
                  </span>
                </a>
              ))}
            </div>

            {/* Download & Navigation Actions */}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadAuditBundleJson(bundle);
                  onNotify('Audit bundle downloaded', `${bundle.roundId}.audit-bundle.json`);
                }}
                className="btn-pill-dark !w-full !h-11 !text-[13.5px]"
              >
                <UuiIcon name="file-check" size={15} />
                Download .audit-bundle.json
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onBackToTerminal}
                  className="btn-pill-outline !h-10 !text-[13px]"
                >
                  Back to terminal
                </button>
                <Link href="/portfolio" className="btn-pill-outline !h-10 !text-[13px]">
                  Portfolio
                </Link>
              </div>
            </div>

            {/* Quiet Creator Signal Rating Row (Figma 3.5) */}
            <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[12.5px] text-[var(--text-muted)] min-w-0">
                <img
                  src={agent.avatarUrl}
                  alt={agent.creatorName}
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                />
                <span className="truncate">Rate {firstName}&apos;s call</span>
              </span>
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRate('up')}
                  className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium border cursor-pointer transition-colors ${
                    rating === 'up'
                      ? 'border-[var(--status-green)]/40 bg-[var(--status-green-soft)] text-[var(--status-green-text)]'
                      : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  Helpful
                </button>
                <button
                  type="button"
                  onClick={() => handleRate('down')}
                  className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium border cursor-pointer transition-colors ${
                    rating === 'down'
                      ? 'border-[var(--status-red)]/40 bg-[var(--status-red-soft)] text-[var(--status-red-text)]'
                      : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  Flag
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onRunStressCheck}
            className="w-full h-9 rounded-full text-[12.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <UuiIcon name="shield-alert" size={14} />
            Check 4.8% slippage guard
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3.6 · Slippage Guard Triggered View (matches Figma 3.6)
 * ============================================================================ */
export interface SlippageGuardViewProps {
  halt: SlippageHaltContext;
  agent: MarketplaceAgent;
  walletDisplayName: string;
  walletHbarBalance: number;
  marketHistory: MarketHistoryPoint[];
  alertSaving: boolean;
  alertSaved: boolean;
  onRetryWhenCalm: () => void;
  onSetSpreadAlert: () => void;
  onSwitchStrategist: () => void;
  onRunLiveHcsVeto?: () => void;
  onNotify: (title: string, detail?: string) => void;
}

export function SlippageGuardView({
  halt,
  agent,
  walletDisplayName,
  walletHbarBalance,
  marketHistory,
  alertSaving,
  alertSaved,
  onRetryWhenCalm,
  onSetSpreadAlert,
  onSwitchStrategist,
  onRunLiveHcsVeto,
  onNotify,
}: SlippageGuardViewProps) {
  const observedPct = halt.observedSlippageBps / 100;
  const capPct = halt.maxSlippageBps / 100;
  const compactCap = formatCompactCapPct(halt.maxSlippageBps);

  const spikeSeries = useMemo(
    () =>
      buildSlippageSpikeSeries({
        history: marketHistory,
        observedBps: halt.observedSlippageBps,
        capBps: halt.maxSlippageBps,
      }),
    [marketHistory, halt.observedSlippageBps, halt.maxSlippageBps],
  );

  return (
    <div className="reveal-up flex justify-center py-2 sm:py-6">
      <div className="w-full max-w-[780px] rounded-[24px] bg-[var(--bg-card)] border border-[var(--border-color)] shadow-[var(--shadow-card)] p-6 sm:p-8">
        {/* Top status row + quiet shield icon badge */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--status-red-text)]">
              <span className="status-dot status-dot-red" />
              Blocked · 0 HBAR lost
            </div>
            <h1 className="mt-2 text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-[1.12]">
              Swap halted before signing.
            </h1>
            <p className="mt-2 text-[14.5px] text-[var(--text-muted)]">
              Pool slippage spiked to {observedPct.toFixed(2)}%, exceeding your{' '}
              {capPct.toFixed(2)}% limit. Your {formatTokenAmount(halt.amountInHbar)} HBAR stayed in{' '}
              {walletDisplayName}.
            </p>
          </div>

          <span className="w-11 h-11 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] inline-flex items-center justify-center shrink-0">
            <SolarIcon name="shield-alert" size={22} className="text-[var(--status-red)]" />
          </span>
        </div>

        {/* 3 Calm Neutral KPI Wells */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4">
            <div className="text-[12px] text-[var(--text-muted)]">Quoted slippage</div>
            <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--status-red-text)] mt-1 leading-tight">
              {observedPct.toFixed(2)}%
            </div>
            <div className="text-[12px] text-[var(--text-faint)] mt-1">
              {halt.stressCheck ? 'Skeptic guard check' : 'Pool depth dip'}
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4">
            <div className="text-[12px] text-[var(--text-muted)]">Your hard cap</div>
            <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--text-ink)] mt-1 leading-tight">
              {capPct.toFixed(2)}%
            </div>
            <div className="mono text-[11.5px] text-[var(--text-faint)] mt-1 truncate">
              {agent.ensName} rule
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4">
            <div className="text-[12px] text-[var(--text-muted)]">Wallet balance</div>
            <div className="tabular text-[26px] font-bold tracking-[-0.03em] text-[var(--status-green-text)] mt-1 leading-tight">
              {walletHbarBalance.toFixed(1)} HBAR
            </div>
            <div className="text-[12px] text-[var(--text-faint)] mt-1">Unchanged</div>
          </div>
        </div>

        {/* Slippage Spike Chart vs Hard Cap Threshold */}
        <div className="mt-5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-[13px] font-semibold text-[var(--text-ink)]">
              Live pool slippage vs {capPct.toFixed(2)}% cap
            </span>
            <span className="tabular text-[12.5px] font-semibold text-[var(--status-red-text)]">
              Halted at {observedPct.toFixed(2)}%
            </span>
          </div>
          <SmoothAreaChart
            data={spikeSeries.data}
            labels={spikeSeries.labels}
            height={176}
            color="red"
            showGrid
            showAxes
            thresholdValue={capPct}
            thresholdLabel={`${capPct.toFixed(2)}% cap`}
            valueSuffix="%"
            interactive
          />
        </div>

        {/* Skeptic Critique note (when available) */}
        {halt.critique && (
          <p className="mt-4 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
            {halt.critique}
          </p>
        )}

        {/* HCS Topic Verification Strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
          <span className="inline-flex items-center gap-2 min-w-0">
            <Web3Icon name="Hedera" size={18} />
            <span className="mono text-[var(--text-muted)] truncate">
              HCS Topic {halt.hcsTopicId}
              {halt.hcsSequenceNumber !== null
                ? ` · Seq #${halt.hcsSequenceNumber}`
                : ' · Pre-flight guard'}
            </span>
          </span>

          <div className="inline-flex items-center gap-4 shrink-0">
            {halt.bundle ? (
              <button
                type="button"
                onClick={() => {
                  if (!halt.bundle) return;
                  downloadAuditBundleJson(halt.bundle);
                  onNotify('Audit bundle downloaded', `${halt.bundle.roundId}.audit-bundle.json`);
                }}
                className="mono text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-ink)] inline-flex items-center gap-1 cursor-pointer"
              >
                <UuiIcon name="file-check" size={13} />
                JSON
              </button>
            ) : (
              onRunLiveHcsVeto && (
                <button
                  type="button"
                  onClick={onRunLiveHcsVeto}
                  className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-ink)] cursor-pointer"
                >
                  Stamp on HCS
                </button>
              )
            )}
            <a
              href={halt.hashScanUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[12.5px] font-semibold text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1"
            >
              View on HashScan
              <UuiIcon name="arrow-up-right" size={13} />
            </a>
          </div>
        </div>

        {/* Bottom Action Row */}
        <div className="mt-6 pt-5 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onRetryWhenCalm}
              className="btn-pill-blue !h-11 !pl-5 !pr-1.5 !gap-3 !text-[13.5px]"
            >
              <span>Retry when spread &lt; {compactCap}</span>
              <span className="w-8 h-8 rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                <UuiIcon name="arrow-up-right" size={14} />
              </span>
            </button>

            <button
              type="button"
              disabled={alertSaving || alertSaved}
              onClick={onSetSpreadAlert}
              className="btn-pill-outline !h-11 !px-4 !text-[13.5px]"
            >
              {alertSaved ? (
                <>
                  <span className="status-dot status-dot-green" />
                  Alert set (&lt; {compactCap})
                </>
              ) : (
                <>
                  <UuiIcon name="bell" size={15} />
                  {alertSaving ? 'Saving...' : 'Set spread alert'}
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onSwitchStrategist}
            className="inline-flex items-center gap-2 h-10 px-3 rounded-full hover:bg-[var(--bg-subtle)] text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
          >
            <img
              src={agent.avatarUrl}
              alt={agent.creatorName}
              className="w-6 h-6 rounded-full object-cover ring-1 ring-black/10 shrink-0"
            />
            <span>Switch strategist</span>
          </button>
        </div>
      </div>
    </div>
  );
}
