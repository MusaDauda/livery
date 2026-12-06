'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  hashScanAccountUrl,
  sepoliaTxUrl,
  shortenHex,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import { SolarIcon, UuiIcon, Web3Icon, type Web3BrandName } from '@/components/ui/LiveryIcons';
import { useMarketplace } from '@/lib/marketplace-store';
import {
  detectInjectedWallets,
  getChainHexId,
  getChainLabel,
  hasInjectedEvmProvider,
  subscribeEip6963Discovery,
  type DetectedWallet,
  type InjectedWalletBrand,
  type SupportedChainId,
} from '@/lib/wallet-live';

function CloseIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M18 6 6 18M6 6l12 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const SIX_STAGES = [
  { num: 1, title: 'HTTP 402 payment challenge', sub: 'Hedera Hashgraph x402 wire' },
  { num: 2, title: 'x402 HBAR micropayment settled', sub: '85% creator · 15% protocol' },
  { num: 3, title: 'ENSv2 license verified', sub: 'Ethereum Sepolia resolver' },
  { num: 4, title: 'Dual-AI strategist signal', sub: 'Live oracle + momentum' },
  { num: 5, title: 'Skeptic slippage audit', sub: 'Stamped to Hedera HCS' },
  { num: 6, title: 'Swap & Bloxchain receipt', sub: 'SaucerSwap + ERC-8004' },
];

const QUICK_ROUTES = [
  { label: 'Home', hint: 'Overview & live swap', href: '/' },
  { label: 'Trade', hint: 'Buy AI signal & swap HBAR', href: '/trade' },
  { label: 'Explore Agents', hint: 'Licensed ENSv2 directory', href: '/explore' },
  { label: 'Launch an Agent', hint: 'Mint on Sepolia + Hedera', href: '/create' },
  { label: 'Vaults', hint: 'Bloxchain guarded yield', href: '/vaults' },
  { label: 'Portfolio', hint: 'Balances & creator royalties', href: '/portfolio' },
  { label: 'Safety Center', hint: 'On-chain proofs & revoked log', href: '/governance' },
];

const NETWORK_OPTIONS: Array<{
  chainId: SupportedChainId;
  name: string;
  sub: string;
  icon: Web3BrandName;
}> = [
  { chainId: 296, name: 'Hedera Testnet', sub: 'Hashio RPC · x402 · HCS', icon: 'Hedera' },
  { chainId: 11155111, name: 'Ethereum Sepolia', sub: 'ENSv2 · ERC-8004 IDs', icon: 'Ethereum' },
  { chainId: 84532, name: 'Base Sepolia', sub: 'Bloxchain Vault guardrails', icon: 'Base' },
];

/* ---------- 1. Wallet Drawer (Figma 1.2) ---------- */
function WalletDrawer() {
  const router = useRouter();
  const {
    wallet,
    walletDrawerOpen,
    closeWalletDrawer,
    openConnectModal,
    showToast,
    snapshot,
    portfolio,
  } = useMarketplace();
  const [refreshing, setRefreshing] = useState(false);

  if (!walletDrawerOpen) return null;

  const hbarUsd = snapshot?.hbarUsd ?? 0.082;
  const poolSaucePerHbar =
    snapshot?.quotedSauceOutForDefaultSwap && snapshot.quotedSauceOutForDefaultSwap > 0
      ? snapshot.quotedSauceOutForDefaultSwap / 0.2
      : 54.87;
  const impliedSauceUsd = poolSaucePerHbar > 0 ? hbarUsd / poolSaucePerHbar : 0.0015;
  const rawSauceUsd = snapshot?.sauceUsd ?? 0;
  const safeSauceUsd =
    rawSauceUsd <= 0 || rawSauceUsd > impliedSauceUsd * 2 || rawSauceUsd < impliedSauceUsd * 0.5
      ? impliedSauceUsd
      : rawSauceUsd;
  const ethUsd = portfolio?.balances?.ethUsdRef ?? 2650;
  const totalUsd =
    wallet.hbarBalance * hbarUsd +
    wallet.sauceBalance * safeSauceUsd +
    wallet.baseEthBalance * ethUsd;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast({ kind: 'info', title: `${label} copied`, detail: text, durationMs: 2600 });
    } catch {
      showToast({ kind: 'info', title: label, detail: text, durationMs: 2600 });
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await wallet.refreshBalances();
      showToast({ kind: 'success', title: 'Live balances refreshed', durationMs: 2400 });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
        onClick={closeWalletDrawer}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Wallet drawer"
        className="drawer-slide-in relative z-10 flex h-full w-full max-w-[408px] flex-col justify-between bg-[var(--bg-canvas)] border-l border-[var(--border-color)] shadow-[var(--shadow-sheet)] overflow-y-auto"
      >
        <div className="p-6 flex flex-col gap-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={wallet.avatarUrl}
                alt={wallet.displayName}
                className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[16px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                    {wallet.displayName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                    <span className="status-dot status-dot-green" />
                    {wallet.brand === 'HederaID' ? 'Hedera' : wallet.brand}
                  </span>
                </div>
                <div className="mono text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                  {wallet.hederaAccountId ?? 'EVM only'}
                  {wallet.evmAddress ? ` · ${shortenHex(wallet.evmAddress, 6, 4)}` : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={closeWalletDrawer}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              aria-label="Close wallet drawer"
            >
              <CloseIcon size={16} />
            </button>
          </div>

          {/* Total Value Card */}
          <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] p-5">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Total wallet balance
              </span>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                className="text-[12px] font-medium text-[var(--brand-blue)] hover:underline cursor-pointer"
              >
                {refreshing ? 'Syncing...' : wallet.balanceLive ? 'Live · Refresh' : 'Sync'}
              </button>
            </div>
            <div className="mono text-[32px] font-bold tracking-[-0.035em] text-[var(--text-ink)] mt-1 leading-none">
              ${totalUsd.toFixed(2)}
            </div>
            <div className="mt-4 flex flex-col gap-2.5 pt-3.5 border-t border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--text-ink)]">
                  <span className="w-5 h-5 rounded-full overflow-hidden inline-flex">
                    <Web3Icon name="HBAR" size={20} />
                  </span>
                  HBAR
                </span>
                <span className="mono font-bold text-[var(--text-ink)]">
                  {wallet.hbarBalance.toFixed(2)} HBAR
                </span>
              </div>
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--text-ink)]">
                  <span className="w-5 h-5 rounded-full overflow-hidden inline-flex">
                    <Web3Icon name="SAUCE" size={20} />
                  </span>
                  SAUCE
                </span>
                <span className="mono font-medium text-[var(--text-secondary)]">
                  {wallet.sauceBalance.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  SAUCE
                </span>
              </div>
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="inline-flex items-center gap-2 font-medium text-[var(--text-ink)]">
                  <span className="w-5 h-5 rounded-full overflow-hidden inline-flex">
                    <Web3Icon name="ETH" size={20} />
                  </span>
                  ETH (Base Sepolia)
                </span>
                <span className="mono font-medium text-[var(--text-secondary)]">
                  {wallet.baseEthBalance.toFixed(4)} ETH
                </span>
              </div>
            </div>
          </div>

          {/* Copy / Explorer Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  wallet.hederaAccountId ?? wallet.evmAddress ?? '',
                  wallet.hederaAccountId ? 'Hedera Account ID' : 'EVM Address',
                )
              }
              disabled={!wallet.hederaAccountId && !wallet.evmAddress}
              className="btn-pill-outline !h-9 !text-[12.5px] !justify-center"
            >
              <UuiIcon name="copy" size={14} />
              {wallet.hederaAccountId ? 'Copy Hedera ID' : 'Copy EVM Address'}
            </button>
            <a
              href={
                wallet.evmAddress
                  ? baseSepoliaAddressUrl(wallet.evmAddress)
                  : hashScanAccountUrl(wallet.hederaAccountId ?? '0.0.11756362')
              }
              target="_blank"
              rel="noreferrer"
              className="btn-pill-outline !h-9 !text-[12.5px] !justify-center"
            >
              <UuiIcon name="external-link" size={14} />
              {wallet.evmAddress ? 'BaseScan' : 'HashScan'}
            </a>
          </div>

          {/* Multi-Chain Switcher */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[12.5px] font-semibold text-[var(--text-ink)]">
                Active network
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                {getChainLabel(wallet.chainId)}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {NETWORK_OPTIONS.map((net) => {
                const active = wallet.chainId === net.chainId;
                const pending = wallet.switchingChain === net.chainId;
                const busy = wallet.switchingChain !== null;
                return (
                  <div
                    key={net.chainId}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[var(--bg-subtle)] border-[var(--brand-blue)]/40'
                        : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void wallet.switchChain(net.chainId)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                    >
                      <span className="w-6 h-6 rounded-full overflow-hidden inline-flex shrink-0">
                        <Web3Icon name={net.icon} size={24} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-ink)] leading-tight truncate">
                          <span className="truncate">{net.name}</span>
                          <span
                            className={`status-dot shrink-0 ${
                              active ? 'status-dot-green' : 'bg-[var(--border-strong)]'
                            }`}
                          />
                        </span>
                        <span className="block mono text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                          {pending
                            ? 'Confirm prompt in wallet...'
                            : `${getChainHexId(net.chainId)} · ${net.sub}`}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void wallet.addChainToWallet(net.chainId)}
                      title={`Add ${net.name} custom RPC via EIP-3085`}
                      className="shrink-0 h-7 px-2.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-color)] hover:border-[var(--brand-blue)] hover:text-[var(--brand-blue)] text-[11px] font-semibold text-[var(--text-secondary)] transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-wait"
                    >
                      {pending ? 'Adding...' : '+ Add RPC'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shortcuts */}
          <div className="flex flex-col border-t border-[var(--border-hairline)] pt-4 gap-1">
            {[
              { label: 'Open Trade Desk', href: '/trade' },
              { label: 'View Portfolio & Royalties', href: '/portfolio' },
              { label: 'Launch Licensed Agent', href: '/create' },
            ].map((item) => (
              <button
                key={item.href}
                type="button"
                onClick={() => {
                  closeWalletDrawer();
                  router.push(item.href);
                }}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                <span>{item.label}</span>
                <UuiIcon name="arrow-right" size={15} className="text-[var(--text-faint)]" />
              </button>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-6 pt-4 border-t border-[var(--border-hairline)] flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              closeWalletDrawer();
              openConnectModal();
            }}
            className="btn-pill-outline !w-full !h-10 !text-[13.5px]"
          >
            Link EVM wallet or Hedera ID
          </button>
          <button
            type="button"
            onClick={wallet.disconnect}
            className="h-9 w-full rounded-full text-[13px] font-medium text-[var(--status-red-text)] hover:bg-[var(--status-red-soft)] transition-colors cursor-pointer"
          >
            Disconnect
          </button>
        </div>
      </aside>
    </div>
  );
}

/* ---------- 2. Connect Wallet Modal (Figma 1.3) ---------- */
function ConnectWalletModal() {
  const { wallet, connectModalOpen, closeConnectModal } = useMarketplace();
  const [detected, setDetected] = useState<DetectedWallet[]>([]);
  const [anyInjected, setAnyInjected] = useState<boolean>(false);
  const [hederaInput, setHederaInput] = useState<string>(wallet.hederaAccountId || '0.0.11756362');
  const [localErr, setLocalErr] = useState<string | null>(null);

  useEffect(() => {
    if (!connectModalOpen) return;
    const syncDetected = () => {
      setDetected(detectInjectedWallets());
      setAnyInjected(hasInjectedEvmProvider());
    };
    syncDetected();
    setHederaInput(wallet.hederaAccountId || '0.0.11756362');
    setLocalErr(null);
    return subscribeEip6963Discovery(syncDetected);
  }, [connectModalOpen, wallet.hederaAccountId]);

  if (!connectModalOpen) return null;

  const primaryWallets: DetectedWallet[] =
    detected.length > 0
      ? detected
      : [
          { brand: 'Rabby', label: 'Rabby Wallet', installed: false },
          { brand: 'MetaMask', label: 'MetaMask', installed: false },
          { brand: 'Coinbase', label: 'Coinbase Wallet', installed: false },
          { brand: 'Phantom', label: 'Phantom', installed: false },
        ];
  const installedCount = primaryWallets.filter((w) => w.installed).length;

  const handleHederaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErr(null);
    try {
      await wallet.connectHederaId(hederaInput);
    } catch (err) {
      setLocalErr(err instanceof Error ? err.message : 'Invalid Hedera account ID.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
        onClick={closeConnectModal}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Connect wallet"
        className="modal-spring-in relative z-10 w-full max-w-[440px] rounded-[24px] bg-[var(--bg-canvas)] border border-[var(--border-color)] shadow-[var(--shadow-modal)] p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-bold tracking-[-0.025em] text-[var(--text-ink)]">
              Connect wallet
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] mt-1">
              Sign live transactions on Hedera Hashgraph, Base Sepolia, and Sepolia.
            </p>
          </div>
          <button
            type="button"
            onClick={closeConnectModal}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            aria-label="Close connect modal"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {/* Honest EIP-1193 Browser EVM Wallet */}
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            disabled={wallet.connecting || !anyInjected}
            onClick={() => void wallet.connectInjected('Injected')}
            className="w-full flex items-center justify-between h-[54px] px-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--brand-blue)] transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <span className="w-8 h-8 rounded-full bg-[var(--brand-blue-soft)] text-[var(--brand-blue)] inline-flex items-center justify-center shrink-0">
                <SolarIcon name="wallet" size={18} />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-[13.5px] font-semibold text-[var(--text-ink)] leading-tight truncate">
                  Browser EVM Wallet (EIP-1193)
                </span>
                <span className="block text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                  MetaMask · Rabby · Coinbase · HashPack EVM
                </span>
              </span>
            </span>
            {anyInjected ? (
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)] shrink-0 ml-2">
                <span className="status-dot status-dot-green" />
                {installedCount > 0 ? `${installedCount} ready` : 'Ready'}
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-faint)] shrink-0 ml-2">None found</span>
            )}
          </button>

          {primaryWallets.map((item) => {
            const iconBrand: Web3BrandName =
              item.brand === 'HashPack' ? 'Hedera' : (item.brand as Web3BrandName);
            return (
              <button
                key={item.brand}
                type="button"
                disabled={wallet.connecting || !item.installed}
                onClick={() => void wallet.connectInjected(item.brand as InjectedWalletBrand)}
                className="w-full flex items-center justify-between h-[48px] px-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="inline-flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full overflow-hidden inline-flex shrink-0">
                    <Web3Icon name={iconBrand} size={24} />
                  </span>
                  <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                    {item.label}
                  </span>
                </span>
                {item.installed ? (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)]">
                    <span className="status-dot status-dot-green" />
                    Detected
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--text-faint)]">Not installed</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3 text-[11.5px] text-[var(--text-faint)]">
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
          <span>or connect Hedera 0.0.xxxxx operator / viewer</span>
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
        </div>

        {/* Direct Hedera Mirror Node Account Form */}
        <form onSubmit={(e) => void handleHederaSubmit(e)} className="flex items-center gap-2">
          <input
            type="text"
            value={hederaInput}
            onChange={(e) => setHederaInput(e.target.value)}
            placeholder="0.0.11756362"
            className="mono flex-1 h-10 px-3.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] focus:border-[var(--brand-blue)] focus:outline-none text-[13px] text-[var(--text-ink)]"
            aria-label="Hedera account ID"
          />
          <button
            type="submit"
            disabled={wallet.connecting}
            className="btn-pill-dark !h-10 !px-4 !text-[13px]"
          >
            {wallet.connecting ? 'Syncing...' : 'Sync ID'}
          </button>
        </form>

        {(localErr || wallet.error) && (
          <p className="mt-3 text-[12.5px] text-[var(--status-red-text)] leading-snug">
            {localErr || wallet.error}
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- 3. Live x402 Signal Unlock Modal (Figma 3.2 desktop / 6.4 mobile bottom sheet) ---------- */
function SignalUnlockModal() {
  const {
    unlockTarget,
    closeUnlockModal,
    executeSignalWithProgress,
    executingSignal,
    activeStage,
    liveStageMessage,
  } = useMarketplace();

  const [amountInHbar, setAmountInHbar] = useState<number>(25);
  const [signalOnly, setSignalOnly] = useState<boolean>(false);
  const [slippageStress, setSlippageStress] = useState<boolean>(false);
  const [externalOpen, setExternalOpen] = useState<boolean>(false);
  const [externalAccountId, setExternalAccountId] = useState<string>('');
  const [externalPrivateKey, setExternalPrivateKey] = useState<string>('');
  const [bundle, setBundle] = useState<RoundAuditBundle | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (unlockTarget) {
      setAmountInHbar(unlockTarget.options?.amountInHbar ?? 25);
      setSignalOnly(Boolean(unlockTarget.options?.signalOnly));
      setSlippageStress(Boolean(unlockTarget.options?.simulateSlippageStress));
      setExternalOpen(false);
      setExternalAccountId('');
      setExternalPrivateKey('');
      setBundle(null);
      setErrMsg(null);
    } else {
      setExternalPrivateKey('');
    }
  }, [unlockTarget]);

  if (!unlockTarget) return null;

  const { agent, options } = unlockTarget;
  const feeHbar = agent.feeHbar > 0 ? agent.feeHbar : 0.05;
  const sharePct = agent.creatorSharePct || 85;
  const creatorPayout = Number(((feeHbar * sharePct) / 100).toFixed(4));
  const protocolPayout = Number((feeHbar - creatorPayout).toFixed(4));
  const maxSlippageBps = options?.maxSlippageBps ?? agent.maxSlippageBps ?? 100;
  const maxSlippagePct = (maxSlippageBps / 100).toFixed(2);

  const handleExecute = async () => {
    setErrMsg(null);
    setBundle(null);
    const trimmedBuyerId = externalAccountId.trim();
    const trimmedBuyerKey = externalPrivateKey.trim();
    if (externalOpen && (Boolean(trimmedBuyerId) !== Boolean(trimmedBuyerKey))) {
      setErrMsg('Provide both an external Hedera account ID and its private key, or clear both fields.');
      return;
    }
    if (trimmedBuyerId && !/^\d+\.\d+\.\d+$/.test(trimmedBuyerId)) {
      setErrMsg('External buyer account ID must match 0.0.xxxxx format.');
      return;
    }
    try {
      const result = await executeSignalWithProgress({
        scoutLabel: agent.label,
        amountInHbar: signalOnly ? 0 : amountInHbar,
        maxSlippageBps,
        simulateSlippageStress: slippageStress,
        signalOnly,
        ...(trimmedBuyerId && trimmedBuyerKey
          ? {
              externalBuyerAccountId: trimmedBuyerId,
              externalBuyerPrivateKey: trimmedBuyerKey,
            }
          : {}),
      });
      setExternalPrivateKey('');
      setBundle(result);
      options?.onSettled?.(result);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to complete x402 round.');
    }
  };

  const approved = bundle?.skepticVerdict.decision === 'APPROVED';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
        onClick={() => {
          if (!executingSignal) closeUnlockModal();
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Unlock signal from ${agent.ensName}`}
        className="bottom-sheet-in sm:modal-spring-in relative z-10 w-full sm:max-w-[496px] max-h-[90dvh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] bg-[var(--bg-canvas)] border border-[var(--border-color)] shadow-[var(--shadow-modal)] p-6"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-4" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={agent.avatarUrl}
              alt={agent.creatorName}
              className="w-11 h-11 rounded-full object-cover ring-1 ring-black/10 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="mono text-[16px] font-bold text-[var(--text-ink)] truncate">
                  {agent.ensName}
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  <span
                    className={`status-dot ${
                      agent.isRevoked ? 'status-dot-red' : 'status-dot-green'
                    }`}
                  />
                  #{agent.erc8004AgentId}
                </span>
              </div>
              <p className="text-[13px] text-[var(--text-muted)] truncate">
                {agent.creatorName} · {agent.creatorEns} · {agent.pair}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={executingSignal}
            onClick={closeUnlockModal}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-40"
            aria-label="Close unlock modal"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {/* Receipt View once settled */}
        {bundle ? (
          <div className="mt-5 flex flex-col gap-4">
            <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--text-ink)]">
                  <span
                    className={`status-dot ${approved ? 'status-dot-green' : 'status-dot-red'}`}
                  />
                  {approved ? 'Signal unlocked & settled' : 'Blocked by slippage guard'}
                </span>
                <span className="mono text-[12px] text-[var(--text-muted)]">
                  {bundle.mode === 'AUDITED_EXTERNAL' ? 'AUDITED_EXTERNAL · ' : ''}Round #{bundle.roundNumber}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[11.5px] text-[var(--text-muted)]">Outcome</div>
                  <div
                    className={`mono text-[17px] font-bold mt-0.5 ${
                      approved ? 'text-[var(--status-green-text)]' : 'text-[var(--text-ink)]'
                    }`}
                  >
                    {approved
                      ? bundle.execution.finalAction === 'HOLD_WHBAR' || bundle.execution.amountOutSauce <= 0
                        ? 'Thesis unlocked'
                        : `+${bundle.execution.amountOutSauce.toFixed(2)} SAUCE`
                      : '0.00 HBAR lost'}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[11.5px] text-[var(--text-muted)]">Observed slippage</div>
                  <div className="mono text-[17px] font-bold mt-0.5 text-[var(--text-ink)]">
                    {(bundle.skepticVerdict.observedSlippageBps / 100).toFixed(2)}%
                    <span className="text-[11.5px] font-normal text-[var(--text-muted)]">
                      {' '}
                      / {(bundle.skepticVerdict.appliedMaxSlippageBps / 100).toFixed(2)}%
                    </span>
                  </div>
                </div>
              </div>

              <p className="mt-3 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                {bundle.skepticVerdict.critique}
              </p>
            </div>

            {/* Verified Multi-Chain Receipts */}
            <div className="flex flex-col border border-[var(--border-color)] rounded-2xl overflow-hidden bg-[var(--bg-card)]">
              <a
                href={bundle.x402Handshake.hashScanSettlementUrl}
                target="_blank"
                rel="noreferrer"
                className="hairline-row flex items-center justify-between px-4 py-3 text-[13px]"
              >
                <span className="text-[var(--text-secondary)]">x402 HBAR settlement</span>
                <span className="mono text-[12px] font-medium text-[var(--brand-blue)] inline-flex items-center gap-1">
                  HashScan <UuiIcon name="arrow-up-right" size={13} />
                </span>
              </a>
              <a
                href={bundle.execution.hcsLedgerUrl}
                target="_blank"
                rel="noreferrer"
                className="hairline-row flex items-center justify-between px-4 py-3 text-[13px]"
              >
                <span className="text-[var(--text-secondary)]">
                  Hedera HCS audit #{bundle.execution.hcsLedgerSeq}
                </span>
                <span className="mono text-[12px] font-medium text-[var(--brand-blue)] inline-flex items-center gap-1">
                  {bundle.execution.hcsLedgerTopicId} <UuiIcon name="arrow-up-right" size={13} />
                </span>
              </a>
              {bundle.execution.saucerSwapTxUrl && (
                <a
                  href={bundle.execution.saucerSwapTxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hairline-row flex items-center justify-between px-4 py-3 text-[13px]"
                >
                  <span className="text-[var(--text-secondary)]">
                    SaucerSwap ({bundle.execution.routerUsed})
                  </span>
                  <span className="mono text-[12px] font-medium text-[var(--brand-blue)] inline-flex items-center gap-1">
                    HashScan <UuiIcon name="arrow-up-right" size={13} />
                  </span>
                </a>
              )}
              {bundle.execution.bloxchainVaultTxHash && (
                <a
                  href={baseSepoliaTxUrl(bundle.execution.bloxchainVaultTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="hairline-row flex items-center justify-between px-4 py-3 text-[13px]"
                >
                  <span className="text-[var(--text-secondary)]">Bloxchain Vault receipt</span>
                  <span className="mono text-[12px] font-medium text-[var(--brand-blue)] inline-flex items-center gap-1">
                    BaseScan <UuiIcon name="arrow-up-right" size={13} />
                  </span>
                </a>
              )}
              {bundle.execution.erc8004FeedbackTxHash && (
                <a
                  href={sepoliaTxUrl(bundle.execution.erc8004FeedbackTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="hairline-row flex items-center justify-between px-4 py-3 text-[13px]"
                >
                  <span className="text-[var(--text-secondary)]">ERC-8004 reputation update</span>
                  <span className="mono text-[12px] font-medium text-[var(--brand-blue)] inline-flex items-center gap-1">
                    Sepolia <UuiIcon name="arrow-up-right" size={13} />
                  </span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={closeUnlockModal}
                className="btn-pill-dark !flex-1 !h-11"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => setBundle(null)}
                className="btn-pill-outline !h-11 !px-5"
              >
                Run again
              </button>
            </div>
          </div>
        ) : executingSignal ? (
          /* Live 6-Stage SSE Verification Progress */
          <div className="mt-5 flex flex-col gap-3">
            <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                  Executing live 6-stage pipeline
                </span>
                <span className="mono text-[12px] font-bold text-[var(--brand-blue)]">
                  {Math.min(Math.max(activeStage, 1), 6)} / 6
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {SIX_STAGES.map((st) => {
                  const done = activeStage > st.num;
                  const current = activeStage === st.num || (activeStage === 0 && st.num === 1);
                  return (
                    <div
                      key={st.num}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-colors ${
                        current
                          ? 'bg-[var(--bg-card)] border-[var(--brand-blue)]/40'
                          : 'border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`status-dot ${
                            done
                              ? 'status-dot-green'
                              : current
                                ? 'status-dot-blue live-dot-pulse'
                                : 'bg-[var(--border-strong)]'
                          }`}
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-[13px] leading-tight truncate ${
                              done || current
                                ? 'font-semibold text-[var(--text-ink)]'
                                : 'text-[var(--text-faint)]'
                            }`}
                          >
                            {st.title}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                            {st.sub}
                          </div>
                        </div>
                      </div>
                      <span className="mono text-[11px] text-[var(--text-muted)] shrink-0">
                        {done ? 'Verified' : current ? 'Live...' : `0${st.num}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            {liveStageMessage && (
              <p className="text-[12.5px] text-[var(--text-muted)] text-center">
                {liveStageMessage}
              </p>
            )}
          </div>
        ) : (
          /* Pre-Execution Checkout State */
          <div className="mt-5 flex flex-col gap-3.5">
            {/* Execution Mode Segmented Switch: Swap + Signal vs Signal only */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setSignalOnly(false)}
                className={`h-8 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  !signalOnly
                    ? 'bg-[var(--bg-card)] text-[var(--text-ink)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                Swap + Signal
              </button>
              <button
                type="button"
                onClick={() => setSignalOnly(true)}
                className={`h-8 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  signalOnly
                    ? 'bg-[var(--bg-card)] text-[var(--text-ink)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                Signal only
              </button>
            </div>

            {/* Swap Size Selector (or Signal-only summary) */}
            {signalOnly ? (
              <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] px-4 py-3 flex items-center justify-between text-[12.5px]">
                <span className="text-[var(--text-secondary)]">
                  Unlocks Dual-AI thesis + HCS Skeptic audit
                </span>
                <span className="mono font-semibold text-[var(--text-ink)]">0 HBAR swapped</span>
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] p-4">
                <div className="flex items-center justify-between text-[12.5px] text-[var(--text-muted)] mb-2">
                  <span>Trade amount (HBAR)</span>
                  <span className="mono">Cap &lt;= {maxSlippagePct}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0.1}
                    max={500}
                    step="any"
                    value={amountInHbar}
                    onChange={(e) => setAmountInHbar(Math.max(0.1, Number(e.target.value) || 0.2))}
                    className="mono flex-1 h-10 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-[16px] font-bold text-[var(--text-ink)] focus:outline-none focus:border-[var(--brand-blue)]"
                    aria-label="Swap amount in HBAR"
                  />
                  {[10, 25, 50].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountInHbar(preset)}
                      className={`mono h-10 px-3 rounded-xl text-[12.5px] font-semibold border transition-colors cursor-pointer ${
                        amountInHbar === preset
                          ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] border-transparent'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* x402 Fee & 85 / 15 Split Bar */}
            <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  x402 signal fee
                </span>
                <span className="mono inline-flex items-center gap-1.5 text-[14px] font-bold text-[var(--text-ink)]">
                  <span className="w-4 h-4 rounded-full overflow-hidden inline-flex">
                    <Web3Icon name="HBAR" size={16} />
                  </span>
                  {feeHbar.toFixed(2)} HBAR
                </span>
              </div>

              <div className="mt-3 h-2 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden flex">
                <div
                  className="h-full bg-[var(--brand-blue)] rounded-l-full"
                  style={{ width: `${sharePct}%` }}
                />
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span>
                  Creator ({sharePct}%):{' '}
                  <strong className="mono text-[var(--text-ink)]">{creatorPayout} HBAR</strong>
                </span>
                <span>
                  Protocol ({100 - sharePct}%):{' '}
                  <strong className="mono text-[var(--text-ink)]">{protocolPayout} HBAR</strong>
                </span>
              </div>
            </div>

            {/* Optional Slippage Guard Verification Toggle */}
            <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] cursor-pointer select-none">
              <span className="text-[12.5px] text-[var(--text-secondary)]">
                Trigger slippage spike check (verifies Skeptic veto)
              </span>
              <input
                type="checkbox"
                checked={slippageStress}
                onChange={(e) => setSlippageStress(e.target.checked)}
                className="w-4 h-4 accent-[var(--brand-blue)] cursor-pointer"
              />
            </label>

            {/* Collapsible External Hedera Buyer Account (AUDITED_EXTERNAL) */}
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden">
              <button
                type="button"
                onClick={() => setExternalOpen((prev) => !prev)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-left text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-ink)] cursor-pointer"
              >
                <span>Pay with external Hedera buyer account (AUDITED_EXTERNAL)</span>
                <UuiIcon
                  name="chevron-down"
                  size={14}
                  className={`transition-transform ${externalOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {externalOpen && (
                <div className="px-3.5 pb-3.5 pt-1 flex flex-col gap-2 border-t border-[var(--border-hairline)]">
                  <input
                    type="text"
                    value={externalAccountId}
                    onChange={(e) => setExternalAccountId(e.target.value)}
                    placeholder="External Hedera Account ID (0.0.xxxxx)"
                    autoComplete="off"
                    className="mono h-9 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-[12.5px] text-[var(--text-ink)] focus:outline-none focus:border-[var(--brand-blue)]"
                  />
                  <input
                    type="password"
                    value={externalPrivateKey}
                    onChange={(e) => setExternalPrivateKey(e.target.value)}
                    placeholder="ECDSA private key (0x..., session-only)"
                    autoComplete="off"
                    className="mono h-9 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-[12.5px] text-[var(--text-ink)] focus:outline-none focus:border-[var(--brand-blue)]"
                  />
                  <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                    Routes settlement through /api/x402/market-call, enforcing the self-payment firewall and stamping the audited HCS ledger.
                  </p>
                </div>
              )}
            </div>

            {errMsg && (
              <p className="text-[12.5px] text-[var(--status-red-text)]">{errMsg}</p>
            )}

            <button
              type="button"
              disabled={agent.isRevoked}
              onClick={() => void handleExecute()}
              className="btn-pill-blue !w-full !h-12 !text-[15px]"
            >
              <SolarIcon name="zap" size={18} className="text-white" />
              {agent.isRevoked
                ? 'License revoked'
                : `Unlock signal · ${feeHbar.toFixed(2)} HBAR`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- 4. Command Search Modal (Cmd+K / Ctrl+K) ---------- */
function CommandSearchModal() {
  const router = useRouter();
  const { agents, vaults, searchModalOpen, closeSearchModal } = useMarketplace();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchModalOpen) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [searchModalOpen]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Array<{
      id: string;
      group: string;
      title: string;
      subtitle: string;
      href: string;
      avatarUrl?: string;
      badge?: string;
      revoked?: boolean;
    }> = [];

    for (const a of agents) {
      if (
        !q ||
        a.ensName.toLowerCase().includes(q) ||
        a.creatorName.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.pair.toLowerCase().includes(q)
      ) {
        out.push({
          id: `agent-${a.label}`,
          group: 'Agents',
          title: a.ensName,
          subtitle: `${a.creatorName} · ${a.category}`,
          href: `/agents/${a.label}`,
          avatarUrl: a.avatarUrl,
          badge: a.isRevoked
            ? 'Revoked'
            : `${a.return30dPct >= 0 ? '+' : ''}${a.return30dPct.toFixed(1)}%`,
          revoked: a.isRevoked,
        });
      }
    }

    for (const v of vaults) {
      if (!q || v.name.toLowerCase().includes(q) || v.asset.toLowerCase().includes(q)) {
        out.push({
          id: `vault-${v.id}`,
          group: 'Vaults',
          title: v.name,
          subtitle: `${v.network} · ${v.asset}`,
          href: `/vaults?vault=${encodeURIComponent(v.id)}&action=detail`,
          badge: `${v.apyPct.toFixed(1)}% APY`,
        });
      }
    }

    for (const r of QUICK_ROUTES) {
      if (!q || r.label.toLowerCase().includes(q) || r.hint.toLowerCase().includes(q)) {
        out.push({
          id: `route-${r.href}`,
          group: 'Pages',
          title: r.label,
          subtitle: r.hint,
          href: r.href,
        });
      }
    }

    return out.slice(0, 12);
  }, [agents, vaults, query]);

  if (!searchModalOpen) return null;

  const navigateTo = (href: string) => {
    closeSearchModal();
    router.push(href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIdx]) {
      e.preventDefault();
      navigateTo(items[selectedIdx].href);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
        onClick={closeSearchModal}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search agents, vaults, and pages"
        className="modal-spring-in relative z-10 w-full max-w-[540px] overflow-hidden rounded-[22px] bg-[var(--bg-canvas)] border border-[var(--border-color)] shadow-[var(--shadow-modal)]"
      >
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[var(--border-hairline)]">
          <UuiIcon name="search" size={18} className="text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search agents, creators, vaults, or pages..."
            className="flex-1 bg-transparent text-[14.5px] text-[var(--text-ink)] placeholder:text-[var(--text-faint)] focus:outline-none"
          />
          <button
            type="button"
            onClick={closeSearchModal}
            className="mono text-[11px] px-2 py-1 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-muted)] cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-[13.5px] text-[var(--text-muted)]">
              No matching agents or vaults.
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => navigateTo(item.href)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    active ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.avatarUrl ? (
                      <img
                        src={item.avatarUrl}
                        alt={item.title}
                        className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-black/10"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-lg bg-[var(--bg-muted)] inline-flex items-center justify-center text-[var(--text-muted)] shrink-0">
                        <UuiIcon
                          name={item.group === 'Vaults' ? 'vault-safe' : 'arrow-right'}
                          size={14}
                        />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[var(--text-ink)] truncate">
                        {item.title}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  {item.badge ? (
                    <span
                      className={`mono text-[12px] font-semibold shrink-0 ml-3 ${
                        item.revoked
                          ? 'text-[var(--status-red-text)]'
                          : 'text-[var(--status-green-text)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[var(--text-faint)] shrink-0 ml-3">
                      {item.group}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- 5. Floating Spring Toast Stack ---------- */
function FloatingToasts() {
  const { toasts, dismissToast } = useMarketplace();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2.5 w-[calc(100%-24px)] max-w-[540px] pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="toast-spring-in pointer-events-auto inline-flex items-center gap-3 max-w-full rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] px-3.5 py-2.5 shadow-[var(--shadow-toast)]"
        >
          {t.avatarUrl ? (
            <img
              src={t.avatarUrl}
              alt=""
              className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-black/10"
            />
          ) : (
            <span
              className={`status-dot ml-1 ${
                t.kind === 'success'
                  ? 'status-dot-green'
                  : t.kind === 'error'
                    ? 'status-dot-red'
                    : 'status-dot-blue'
              }`}
            />
          )}

          <div className="min-w-0 text-left">
            <div className="text-[13px] font-semibold text-[var(--text-ink)] leading-snug truncate">
              {t.title}
            </div>
            {t.detail && (
              <div className="text-[11.5px] text-[var(--text-muted)] leading-tight truncate">
                {t.detail}
              </div>
            )}
          </div>

          {t.linkUrl && (
            <a
              href={t.linkUrl}
              target="_blank"
              rel="noreferrer"
              className="mono shrink-0 inline-flex items-center gap-1 text-[11.5px] font-semibold px-2.5 py-1 rounded-full bg-[var(--brand-blue-soft)] text-[var(--brand-blue)] hover:opacity-85 transition-opacity"
            >
              {t.linkLabel ?? 'View'}
              <UuiIcon name="arrow-up-right" size={12} />
            </a>
          )}

          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--text-faint)] hover:text-[var(--text-ink)] shrink-0 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <CloseIcon size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function GlobalOverlays() {
  return (
    <>
      <WalletDrawer />
      <ConnectWalletModal />
      <SignalUnlockModal />
      <CommandSearchModal />
      <FloatingToasts />
    </>
  );
}
