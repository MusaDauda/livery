'use client';

import { Code2, Loader2, Menu, Play } from 'lucide-react';
import type { LiveMarketSnapshot } from '@livery/shared/browser';
import type { ObservatoryView } from './SidebarNav';

const VIEW_TITLES: Record<ObservatoryView, string> = {
  overview: 'Overview',
  trading: 'Trading Floor',
  counting: 'Counting House',
  roster: 'Livery Roll',
  strongroom: 'Strongroom',
};

interface TopHeaderBarProps {
  activeView: ObservatoryView;
  snapshot: LiveMarketSnapshot | null;
  pricingRegime: string;
  runningRound: boolean;
  runningStageLabel: string | null;
  onRunSandboxRound: () => void;
  onOpenBuyerModal: () => void;
  onOpenMobileNav: () => void;
}

export function TopHeaderBar({
  activeView,
  snapshot,
  pricingRegime,
  runningRound,
  runningStageLabel,
  onRunSandboxRound,
  onOpenBuyerModal,
  onOpenMobileNav,
}: TopHeaderBarProps) {
  const poolRate =
    snapshot?.quotedSauceOutForDefaultSwap && snapshot.quotedSauceOutForDefaultSwap > 0
      ? (snapshot.quotedSauceOutForDefaultSwap / 0.2).toFixed(2)
      : null;

  return (
    <header className="livery-topbar">
      <div className="flex items-center gap-4 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="livery-mobile-nav-trigger items-center justify-center w-8 h-8 rounded-md cursor-pointer"
          style={{
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
          aria-label="Open navigation menu"
        >
          <Menu size={16} />
        </button>

        <h1 className="text-[19px] font-semibold tracking-tight whitespace-nowrap">
          {VIEW_TITLES[activeView]}
        </h1>

        {snapshot && (
          <div
            className="hidden md:flex items-center gap-4 text-[12.5px] pl-3"
            style={{
              borderLeft: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              HBAR{' '}
              <span className="mono font-medium" style={{ color: 'var(--text-primary)' }}>
                ${(snapshot.supraPriceUsdt ?? snapshot.hbarUsd).toFixed(4)}
              </span>
            </span>
            {poolRate && (
              <span>
                Pool{' '}
                <span className="mono font-medium" style={{ color: 'var(--text-primary)' }}>
                  1 WHBAR = {poolRate} SAUCE
                </span>
              </span>
            )}
            <span className="hidden xl:inline-flex items-center gap-1.5">
              <span
                className="status-dot"
                style={{
                  backgroundColor:
                    pricingRegime === 'HIGH_DEMAND_SURGE'
                      ? 'var(--warning)'
                      : 'var(--positive)',
                }}
              />
              <span>
                {pricingRegime === 'HIGH_DEMAND_SURGE'
                  ? 'Surge toll (0.0600 HBAR)'
                  : pricingRegime === 'LOW_BALANCE_SURVIVAL'
                    ? 'Survival mode'
                    : '0.0500 HBAR toll'}
              </span>
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {runningRound && runningStageLabel && (
          <span
            className="hidden lg:inline-flex items-center gap-2 text-[12.5px] mr-1"
            style={{ color: 'var(--warning)' }}
          >
            <span className="status-dot" style={{ backgroundColor: 'var(--warning)' }} />
            <span>{runningStageLabel}</span>
          </span>
        )}

        <button
          type="button"
          onClick={onOpenBuyerModal}
          className="livery-btn-secondary"
        >
          <Code2 size={14} />
          <span className="hidden sm:inline">Buy Live Call (x402 API)</span>
          <span className="sm:hidden">x402 API</span>
        </button>

        <button
          type="button"
          onClick={onRunSandboxRound}
          disabled={runningRound}
          className="livery-btn-primary"
        >
          {runningRound ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Play size={13} fill="currentColor" />
          )}
          <span>{runningRound ? 'Running round...' : 'Run Sandbox Round'}</span>
        </button>
      </div>
    </header>
  );
}
