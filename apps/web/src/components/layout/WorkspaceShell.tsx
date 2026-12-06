'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LiveryLogo, SolarIcon, UuiIcon, type IconSlug } from '@/components/ui/LiveryIcons';
import { useMarketplace } from '@/lib/marketplace-store';
import { MobileFloatingDock, NetworkSwitcherChip } from './PublicNavbar';

interface SidebarItem {
  label: string;
  href: string;
  icon: IconSlug;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  { label: 'Home', href: '/', icon: 'layers' },
  { label: 'Trade', href: '/trade', icon: 'swap-horizontal' },
  { label: 'Explore', href: '/explore', icon: 'globe-ens' },
  { label: 'Launch', href: '/create', icon: 'plus' },
  { label: 'Vaults', href: '/vaults', icon: 'vault-safe' },
  { label: 'Portfolio', href: '/portfolio', icon: 'pie-chart' },
  { label: 'Safety', href: '/governance', icon: 'shield-check' },
];

function isSidebarActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/explore') return pathname === '/explore' || pathname.startsWith('/agents');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface WorkspaceShellProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  maxWidthClass?: string;
  className?: string;
}

/**
 * Studio v4 Architecture B: Focused Workspace Shell.
 * 216px human-labeled left sidebar (desktop) + open scrollable workspace
 * with zero bottom contract filler bar and generous whitespace.
 */
export function WorkspaceShell({
  children,
  title,
  subtitle,
  headerRight,
  maxWidthClass = 'max-w-[1160px]',
  className = '',
}: WorkspaceShellProps) {
  const pathname = usePathname() || '/';
  const {
    wallet,
    theme,
    toggleTheme,
    openSearchModal,
    openWalletDrawer,
    openConnectModal,
  } = useMarketplace();

  return (
    <div className="min-h-[100dvh] w-full flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      {/* Desktop Labeled 216px Left Sidebar */}
      <aside className="hidden lg:flex w-[216px] shrink-0 sticky top-0 h-[100dvh] flex-col justify-between bg-[var(--bg-canvas)] border-r border-[var(--border-hairline)] select-none z-30">
        <div>
          <div className="px-5 pt-6 pb-5">
            <Link href="/" className="inline-flex items-center" aria-label="Livery home">
              <LiveryLogo size={26} showWordmark />
            </Link>
          </div>

          <nav aria-label="Workspace navigation" className="px-3 flex flex-col gap-1">
            {SIDEBAR_ITEMS.map((item) => {
              const active = isSidebarActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 h-10 px-3 rounded-[10px] text-[14px] tracking-[-0.01em] transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--bg-subtle)] text-[var(--text-ink)] font-semibold'
                      : 'text-[var(--text-secondary)] font-medium hover:bg-[var(--bg-subtle)]/75 hover:text-[var(--text-ink)]'
                  }`}
                >
                  {active ? (
                    <SolarIcon name={item.icon} size={18} className="text-[var(--brand-blue)] shrink-0" />
                  ) : (
                    <UuiIcon name={item.icon} size={18} className="text-[var(--text-muted)] shrink-0" />
                  )}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Row + Connected musa.eth Account */}
        <div className="px-3 pb-4 pt-3 border-t border-[var(--border-hairline)] flex flex-col gap-2">
          <div className="px-1">
            <NetworkSwitcherChip variant="sidebar" align="top-left" />
          </div>
          <div className="flex items-center gap-1.5 px-1">
            <button
              type="button"
              onClick={openSearchModal}
              className="flex-1 inline-flex items-center justify-between h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] text-[12px] text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
              aria-label="Open command search"
            >
              <span className="inline-flex items-center gap-1.5">
                <UuiIcon name="search" size={13} />
                <span>Search</span>
              </span>
              <kbd className="mono text-[10px]">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label="Toggle color theme"
            >
              <UuiIcon name={theme === 'light' ? 'moon' : 'sun'} size={14} />
            </button>
          </div>

          {wallet.connected ? (
            <button
              type="button"
              onClick={openWalletDrawer}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[var(--bg-subtle)] transition-colors text-left cursor-pointer"
              aria-label="Open wallet drawer"
            >
              <img
                src={wallet.avatarUrl}
                alt={wallet.displayName}
                className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-black/10"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[var(--text-ink)] leading-tight truncate">
                  {wallet.displayName}
                </div>
                <div className="mono text-[11.5px] text-[var(--text-muted)] leading-tight mt-0.5 truncate">
                  {wallet.hbarBalance.toFixed(1)} HBAR
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={openConnectModal}
              className="btn-pill-blue !w-full !h-9 !text-[13px]"
            >
              Connect
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Compact Header (< 1024px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between bg-[var(--bg-canvas)]/92 backdrop-blur-md border-b border-[var(--border-hairline)]">
        <Link href="/" className="inline-flex items-center" aria-label="Livery home">
          <LiveryLogo size={24} showWordmark />
        </Link>
        <div className="flex items-center gap-2">
          <NetworkSwitcherChip variant="compact" align="right" />
          <button
            type="button"
            onClick={openSearchModal}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)] cursor-pointer"
            aria-label="Search"
          >
            <UuiIcon name="search" size={14} />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)] cursor-pointer"
            aria-label="Toggle theme"
          >
            <UuiIcon name={theme === 'light' ? 'moon' : 'sun'} size={14} />
          </button>
          {wallet.connected ? (
            <button
              type="button"
              onClick={openWalletDrawer}
              className="inline-flex items-center gap-1.5 h-8 pl-1 pr-2.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] cursor-pointer"
              aria-label="Wallet"
            >
              <img
                src={wallet.avatarUrl}
                alt={wallet.displayName}
                className="w-5 h-5 rounded-full object-cover"
              />
              <span className="text-[12px] font-semibold">{wallet.displayName}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openConnectModal}
              className="btn-pill-blue !h-8 !px-3.5 !text-[12.5px]"
            >
              Connect
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Column: Generous Open Whitespace, Zero Bottom Filler Strip */}
      <main
        className={`flex-1 min-w-0 px-4 sm:px-7 lg:px-12 pt-6 lg:pt-9 pb-28 lg:pb-16 ${className}`}
      >
        <div className={`mx-auto w-full ${maxWidthClass}`}>
          {(title || subtitle || headerRight) && (
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-7">
              <div className="min-w-0">
                {title && (
                  <h1 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-[1.15]">
                    {title}
                  </h1>
                )}
                {subtitle && (
                  <p className="mt-1.5 text-[14.5px] text-[var(--text-muted)] max-w-[600px]">
                    {subtitle}
                  </p>
                )}
              </div>
              {headerRight && (
                <div className="flex items-center gap-2.5 shrink-0">{headerRight}</div>
              )}
            </div>
          )}

          {children}
        </div>
      </main>

      <MobileFloatingDock />
    </div>
  );
}
