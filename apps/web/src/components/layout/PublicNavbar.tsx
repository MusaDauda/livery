'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LiveryLogo,
  SolarIcon,
  UuiIcon,
  Web3Icon,
  type IconSlug,
  type Web3BrandName,
} from '@/components/ui/LiveryIcons';
import { useMarketplace } from '@/lib/marketplace-store';
import {
  getChainHexId,
  getPreferredDetectedBrand,
  getWalletDisplayLabel,
  hasInjectedEvmProvider,
  subscribeEip6963Discovery,
  type InjectedWalletBrand,
  type SupportedChainId,
} from '@/lib/wallet-live';

interface NavLinkItem {
  label: string;
  href: string;
  icon: IconSlug;
}

const DESKTOP_NAV: NavLinkItem[] = [
  { label: 'Trade', href: '/trade', icon: 'swap-horizontal' },
  { label: 'Explore', href: '/explore', icon: 'globe-ens' },
  { label: 'Launch', href: '/create', icon: 'plus' },
  { label: 'Vaults', href: '/vaults', icon: 'vault-safe' },
  { label: 'Portfolio', href: '/portfolio', icon: 'pie-chart' },
  { label: 'Safety', href: '/governance', icon: 'shield-check' },
];

export const MOBILE_DOCK_NAV: NavLinkItem[] = [
  { label: 'Trade', href: '/trade', icon: 'swap-horizontal' },
  { label: 'Explore', href: '/explore', icon: 'globe-ens' },
  { label: 'Launch', href: '/create', icon: 'plus' },
  { label: 'Vaults', href: '/vaults', icon: 'vault-safe' },
  { label: 'Portfolio', href: '/portfolio', icon: 'pie-chart' },
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/explore') {
    return pathname === '/explore' || pathname.startsWith('/agents');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function MobileFloatingDock() {
  const pathname = usePathname() || '/';

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[396px]"
    >
      <div className="flex items-center justify-between rounded-full bg-[#0A0B0D] dark:bg-[#161922] px-2 py-1.5 shadow-[var(--shadow-dock)] border border-white/10">
        {MOBILE_DOCK_NAV.map((item) => {
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 py-1.5 rounded-full transition-colors duration-150 ${
                active
                  ? 'bg-white/12 text-white'
                  : 'text-[#98A2B3] hover:text-white'
              }`}
            >
              {active ? (
                <SolarIcon name={item.icon} size={18} className="text-[#4F86FF]" />
              ) : (
                <UuiIcon name={item.icon} size={17} />
              )}
              <span className="text-[10.5px] font-medium leading-none tracking-[-0.01em]">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

const SWITCHER_CHAINS: Array<{
  chainId: SupportedChainId;
  label: string;
  shortLabel: string;
  title: string;
  sub: string;
  icon: Web3BrandName;
}> = [
  {
    chainId: 296,
    label: 'Hedera Testnet · HBAR',
    shortLabel: 'Hedera',
    title: 'Hedera Hashgraph Testnet (Chain 296)',
    sub: 'Hashio RPC',
    icon: 'Hedera',
  },
  {
    chainId: 11155111,
    label: 'Ethereum Sepolia · ETH',
    shortLabel: 'Sepolia',
    title: 'Ethereum Sepolia (Chain 11155111)',
    sub: 'ENSv2 / ERC-8004',
    icon: 'Ethereum',
  },
  {
    chainId: 84532,
    label: 'Base Sepolia · ETH',
    shortLabel: 'Base Sepolia',
    title: 'Base Sepolia (Chain 84532)',
    sub: 'Bloxchain Vault',
    icon: 'Base',
  },
];

export interface NetworkSwitcherChipProps {
  variant?: 'icon' | 'sidebar' | 'compact';
  align?: 'left' | 'right' | 'top-left';
  className?: string;
}

export function NetworkSwitcherChip({
  variant = 'icon',
  align = 'right',
  className = '',
}: NetworkSwitcherChipProps) {
  const { wallet } = useMarketplace();
  const [open, setOpen] = useState(false);
  const [hasWallet, setHasWallet] = useState(false);
  const [detectedBrand, setDetectedBrand] = useState<InjectedWalletBrand>('Injected');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      setHasWallet(hasInjectedEvmProvider());
      setDetectedBrand(getPreferredDetectedBrand());
    };
    sync();
    return subscribeEip6963Discovery(sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeMeta =
    SWITCHER_CHAINS.find((c) => c.chainId === wallet.chainId) ?? SWITCHER_CHAINS[0]!;
  const providerLabel =
    wallet.evmAddress && wallet.brand !== 'HederaID'
      ? getWalletDisplayLabel(wallet.brand)
      : hasWallet
        ? getWalletDisplayLabel(detectedBrand)
        : 'View only';

  const alignClass =
    align === 'top-left'
      ? 'left-0 bottom-full mb-2'
      : align === 'left'
        ? 'left-0 top-full mt-2'
        : 'right-0 top-full mt-2';

  const isBusy = wallet.switchingChain !== null;

  return (
    <div ref={containerRef} className={`relative ${variant === 'sidebar' ? 'w-full' : 'inline-flex'} ${className}`}>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          title={activeMeta.title}
          aria-label={`Switch network: ${activeMeta.label}`}
          className="w-full flex items-center justify-between gap-2 h-8 px-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-ink)] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <span className="inline-flex w-4 h-4 rounded-full overflow-hidden shrink-0">
              <Web3Icon name={activeMeta.icon} size={16} />
            </span>
            <span className="truncate">{activeMeta.shortLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="status-dot status-dot-green" />
            <UuiIcon
              name="chevron-down"
              size={12}
              className={`text-[var(--text-muted)] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      ) : variant === 'compact' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          title={activeMeta.title}
          aria-label={`Switch network: ${activeMeta.label}`}
          className="inline-flex items-center gap-1 h-8 pl-1.5 pr-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] transition-colors cursor-pointer"
        >
          <span className="inline-flex w-[18px] h-[18px] rounded-full overflow-hidden shrink-0">
            <Web3Icon name={activeMeta.icon} size={18} />
          </span>
          <UuiIcon
            name="chevron-down"
            size={11}
            className={`text-[var(--text-muted)] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          title={activeMeta.title}
          aria-label={`Switch network: ${activeMeta.label}`}
          className="inline-flex items-center gap-1 h-9 pl-2 pr-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] transition-colors cursor-pointer"
        >
          <span className="inline-flex w-5 h-5 rounded-full overflow-hidden shrink-0">
            <Web3Icon name={activeMeta.icon} size={20} />
          </span>
          <UuiIcon
            name="chevron-down"
            size={12}
            className={`text-[var(--text-muted)] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      )}

      {open && (
        <div
          role="menu"
          aria-label="Network switcher"
          className={`absolute ${alignClass} z-50 w-[308px] max-w-[calc(100vw-24px)] rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-color)] shadow-[var(--shadow-modal)] p-2`}
        >
          <div className="flex items-center justify-between px-2.5 pt-1 pb-2 border-b border-[var(--border-hairline)]">
            <span className="text-[11.5px] font-semibold text-[var(--text-ink)] tracking-[-0.01em]">
              Switch or add network
            </span>
            <span className="text-[11px] font-medium text-[var(--text-muted)] truncate max-w-[140px]">
              {providerLabel}
            </span>
          </div>

          <div className="mt-1.5 flex flex-col gap-1">
            {SWITCHER_CHAINS.map((net) => {
              const active = wallet.chainId === net.chainId;
              const pending = wallet.switchingChain === net.chainId;
              return (
                <div
                  key={net.chainId}
                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl border transition-colors ${
                    active
                      ? 'bg-[var(--bg-subtle)] border-[var(--brand-blue)]/40'
                      : 'bg-transparent border-transparent hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => {
                      void wallet.switchChain(net.chainId).finally(() => setOpen(false));
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  >
                    <span className="w-6 h-6 rounded-full overflow-hidden inline-flex shrink-0">
                      <Web3Icon name={net.icon} size={24} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-ink)] leading-tight truncate">
                        <span className="truncate">{net.label}</span>
                        {active && <span className="status-dot status-dot-green shrink-0" />}
                      </span>
                      <span className="block mono text-[10.5px] text-[var(--text-muted)] mt-0.5 truncate">
                        {pending ? 'Confirm in wallet...' : `${getChainHexId(net.chainId)} · ${net.sub}`}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      void wallet.addChainToWallet(net.chainId);
                    }}
                    title={`Prompt EIP-3085 wallet_addEthereumChain for ${net.label}`}
                    className="shrink-0 h-6 px-2 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--brand-blue)] hover:text-[var(--brand-blue)] text-[10.5px] font-semibold text-[var(--text-secondary)] transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-wait"
                  >
                    {pending ? 'Adding...' : '+ Add RPC'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function PublicNavbar() {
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
    <>
      <header className="sticky top-0 z-30 h-[72px] w-full bg-[var(--bg-canvas)]/92 backdrop-blur-md border-b border-[var(--border-hairline)]">
        <div className="mx-auto flex h-full w-full max-w-[1280px] items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Left: Sculpted Brand Mark + Clean Inline Text Links (no pill backgrounds) */}
          <div className="flex items-center gap-8 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-blue)] rounded-lg"
              aria-label="Livery home"
            >
              <LiveryLogo size={28} showWordmark />
            </Link>

            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6">
              {DESKTOP_NAV.map((item) => {
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`text-[14px] leading-none tracking-[-0.01em] transition-colors duration-150 ${
                      active
                        ? 'font-semibold text-[var(--text-ink)]'
                        : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Compact Search Trigger + Hedera Network Chip + Theme Toggle + Wallet */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={openSearchModal}
              className="hidden xl:inline-flex items-center justify-between w-[204px] h-9 px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[13px] text-[var(--text-muted)] transition-colors cursor-pointer"
              aria-label="Search agents and vaults"
            >
              <span className="inline-flex items-center gap-2">
                <UuiIcon name="search" size={14} className="text-[var(--text-muted)]" />
                <span>Search agents</span>
              </span>
              <kbd className="mono text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)] leading-none">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={openSearchModal}
              className="xl:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
              aria-label="Search agents"
            >
              <UuiIcon name="search" size={16} />
            </button>

            <NetworkSwitcherChip variant="icon" align="right" className="hidden sm:inline-flex" />

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              <UuiIcon name={theme === 'light' ? 'moon' : 'sun'} size={16} />
            </button>

            {wallet.connected ? (
              <button
                type="button"
                onClick={openWalletDrawer}
                className="inline-flex items-center gap-2 h-[38px] pl-1.5 pr-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all cursor-pointer active:scale-[0.98]"
                aria-label="Open wallet drawer"
              >
                <img
                  src={wallet.avatarUrl}
                  alt={wallet.displayName}
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-black/10"
                />
                <span className="text-[13px] font-semibold text-[var(--text-ink)] tracking-[-0.01em]">
                  {wallet.evmAddress
                    ? `${wallet.evmAddress.slice(0, 5)}...${wallet.evmAddress.slice(-3)}`
                    : wallet.displayName}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openConnectModal}
                className="btn-pill-blue !h-[38px] !px-4 !text-[13.5px]"
              >
                Connect
              </button>
            )}
          </div>
        </div>
      </header>

      <MobileFloatingDock />
    </>
  );
}
