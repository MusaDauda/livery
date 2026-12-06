'use client';

/**
 * Real EIP-1193 browser wallet integration and live multi-chain balance queries.
 * Supports Hedera Testnet (296) via Hashio RPC & Mirror Node, Base Sepolia (84532),
 * and Ethereum Sepolia (11155111) with zero mock transactions.
 */

import { createPublicClient, formatEther, getAddress, http, parseEther, toHex } from 'viem';
import { baseSepolia } from 'viem/chains';
import {
  BASE_SEPOLIA,
  HEDERA_TESTNET,
  baseSepoliaTxUrl,
} from '@livery/shared/browser';

export type SupportedChainId = 296 | 84532 | 11155111;

export type InjectedWalletBrand =
  | 'MetaMask'
  | 'Coinbase'
  | 'Rabby'
  | 'Phantom'
  | 'HashPack'
  | 'Injected';

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isRabby?: boolean;
  isPhantom?: boolean;
  isHashPack?: boolean;
  providers?: Eip1193Provider[];
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
    rabby?: Eip1193Provider;
    phantom?: { ethereum?: Eip1193Provider };
  }
}

export interface Eip6963ProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

export interface Eip6963ProviderDetail {
  info: Eip6963ProviderInfo;
  provider: Eip1193Provider;
}

interface Eip6963AnnounceEvent extends Event {
  detail: Eip6963ProviderDetail;
}

export interface DetectedWallet {
  brand: InjectedWalletBrand;
  label: string;
  installed: boolean;
  provider?: Eip1193Provider;
}

export interface BrowserWalletConnection {
  address: `0x${string}`;
  chainId: number;
  brand: InjectedWalletBrand;
}

export interface LiveAccountBalances {
  hbarBalance: number | null;
  sauceBalance: number | null;
  baseEthBalance: number | null;
  hederaAccountId: string | null;
  evmAddress: string | null;
  fetchedAtIso: string;
  source: 'MIRROR_NODE_AND_RPC';
}

interface ChainAddParams {
  chainId: string;
  chainName: string;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  rpcUrls: string[];
  blockExplorerUrls: string[];
}

const CHAIN_REGISTRY: Record<SupportedChainId, ChainAddParams> = {
  296: {
    chainId: '0x128',
    chainName: 'Hedera Testnet',
    nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 },
    rpcUrls: ['https://testnet.hashio.io/api'],
    blockExplorerUrls: ['https://hashscan.io/testnet'],
  },
  11155111: {
    chainId: '0xaa36a7',
    chainName: 'Ethereum Sepolia',
    nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
    blockExplorerUrls: ['https://sepolia.etherscan.io'],
  },
  84532: {
    chainId: '0x14a34',
    chainName: 'Base Sepolia',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://sepolia.base.org'],
    blockExplorerUrls: ['https://sepolia.basescan.org'],
  },
};

export function getChainHexId(chainId: SupportedChainId): string {
  return CHAIN_REGISTRY[chainId].chainId;
}

export function getChainLabel(chainId: number | null | undefined): string {
  if (chainId === 296) return 'Hedera Testnet';
  if (chainId === 84532) return 'Base Sepolia';
  if (chainId === 11155111) return 'Ethereum Sepolia';
  return chainId ? `Chain ${chainId}` : 'Hedera Testnet';
}

/* ---------- EIP-6963 Multi-Provider Discovery + Active Provider Tracking ---------- */

const eip6963ByKey = new Map<string, Eip6963ProviderDetail>();
const discoveryListeners = new Set<() => void>();
let eip6963Initialized = false;
let lastActiveProvider: Eip1193Provider | null = null;
let lastActiveBrand: InjectedWalletBrand | null = null;

function brandFromRdns(rdns: string, name = ''): InjectedWalletBrand | null {
  const r = rdns.trim().toLowerCase();
  const n = name.trim().toLowerCase();
  if (r === 'io.rabby' || r.includes('rabby') || n.includes('rabby')) return 'Rabby';
  if (r === 'io.metamask' || r.startsWith('io.metamask.') || n === 'metamask') return 'MetaMask';
  if (r === 'com.coinbase.wallet' || r.includes('coinbase') || n.includes('coinbase')) return 'Coinbase';
  if (r === 'app.phantom' || r.includes('phantom') || n.includes('phantom')) return 'Phantom';
  if (r.includes('hashpack') || n.includes('hashpack')) return 'HashPack';
  return null;
}

export function initEip6963Discovery(): void {
  if (typeof window === 'undefined') return;
  if (!eip6963Initialized) {
    eip6963Initialized = true;
    window.addEventListener('eip6963:announceProvider', (rawEvent: Event) => {
      const ev = rawEvent as Eip6963AnnounceEvent;
      const detail = ev?.detail;
      if (!detail?.provider || typeof detail.provider.request !== 'function') return;
      const key = detail.info?.rdns || detail.info?.uuid || detail.info?.name || 'unknown';
      const existing = eip6963ByKey.get(key);
      if (existing?.provider === detail.provider) return;
      eip6963ByKey.set(key, detail);
      for (const cb of discoveryListeners) {
        try {
          cb();
        } catch {
          // Ignore subscriber errors
        }
      }
    });
  }
  try {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
  } catch {
    // Ignore dispatch errors in restricted contexts
  }
}

export function subscribeEip6963Discovery(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  discoveryListeners.add(onUpdate);
  initEip6963Discovery();
  return () => {
    discoveryListeners.delete(onUpdate);
  };
}

if (typeof window !== 'undefined') {
  initEip6963Discovery();
}

function findEip6963Provider(brand: InjectedWalletBrand): Eip1193Provider | undefined {
  for (const detail of eip6963ByKey.values()) {
    if (brandFromRdns(detail.info.rdns, detail.info.name) === brand) {
      return detail.provider;
    }
  }
  return undefined;
}

function collectRawProviders(): Eip1193Provider[] {
  if (typeof window === 'undefined') return [];
  initEip6963Discovery();
  const out: Eip1193Provider[] = [];
  const pushUnique = (p: Eip1193Provider | undefined | null) => {
    if (p && typeof p.request === 'function' && !out.includes(p)) {
      out.push(p);
    }
  };

  // Prioritize Rabby (EIP-6963 io.rabby and direct window.rabby) when present
  pushUnique(findEip6963Provider('Rabby'));
  pushUnique((window as { rabby?: Eip1193Provider }).rabby);

  for (const detail of eip6963ByKey.values()) {
    pushUnique(detail.provider);
  }

  const eth = window.ethereum;
  if (eth?.providers && Array.isArray(eth.providers)) {
    for (const p of eth.providers) pushUnique(p);
  }
  pushUnique(eth);
  pushUnique(window.phantom?.ethereum);
  return out;
}

function classifyProvider(p: Eip1193Provider): InjectedWalletBrand {
  for (const detail of eip6963ByKey.values()) {
    if (detail.provider === p) {
      const mapped = brandFromRdns(detail.info.rdns, detail.info.name);
      if (mapped) return mapped;
    }
  }
  if (typeof window !== 'undefined' && (window as { rabby?: Eip1193Provider }).rabby === p) {
    return 'Rabby';
  }
  if (p.isRabby) return 'Rabby';
  if (p.isCoinbaseWallet) return 'Coinbase';
  if (p.isHashPack) return 'HashPack';
  if (p.isPhantom) return 'Phantom';
  if (p.isMetaMask) return 'MetaMask';
  return 'Injected';
}

export function getWalletDisplayLabel(brand: InjectedWalletBrand): string {
  if (brand === 'Coinbase') return 'Coinbase Wallet';
  if (brand === 'Rabby') return 'Rabby Wallet';
  if (brand === 'HashPack') return 'HashPack EVM';
  if (brand === 'Injected') return 'Browser EVM Wallet';
  return brand;
}

export function hasInjectedEvmProvider(): boolean {
  return collectRawProviders().length > 0;
}

export function detectInjectedWallets(): DetectedWallet[] {
  const providers = collectRawProviders();
  const findBy = (pred: (p: Eip1193Provider) => boolean) => providers.find(pred);

  const rabby =
    findEip6963Provider('Rabby') ??
    (typeof window !== 'undefined' ? (window as { rabby?: Eip1193Provider }).rabby : undefined) ??
    findBy((p) => Boolean(p.isRabby));
  const metamask =
    findEip6963Provider('MetaMask') ??
    findBy((p) =>
      Boolean(p.isMetaMask && !p.isRabby && !p.isCoinbaseWallet && !p.isPhantom && !p.isHashPack),
    );
  const coinbase =
    findEip6963Provider('Coinbase') ?? findBy((p) => Boolean(p.isCoinbaseWallet));
  const hashpack =
    findEip6963Provider('HashPack') ?? findBy((p) => Boolean(p.isHashPack));
  const phantom =
    findEip6963Provider('Phantom') ?? findBy((p) => Boolean(p.isPhantom));

  return [
    { brand: 'Rabby', label: 'Rabby Wallet', installed: Boolean(rabby), provider: rabby },
    { brand: 'MetaMask', label: 'MetaMask', installed: Boolean(metamask), provider: metamask },
    { brand: 'Coinbase', label: 'Coinbase Wallet', installed: Boolean(coinbase), provider: coinbase },
    ...(hashpack
      ? [{ brand: 'HashPack' as const, label: 'HashPack EVM', installed: true, provider: hashpack }]
      : []),
    { brand: 'Phantom', label: 'Phantom', installed: Boolean(phantom), provider: phantom },
  ];
}

export function getPreferredDetectedBrand(): InjectedWalletBrand {
  const detected = detectInjectedWallets();
  const rabby = detected.find((w) => w.brand === 'Rabby' && w.installed);
  if (rabby) return 'Rabby';
  const first = detected.find((w) => w.installed);
  return first ? first.brand : 'Injected';
}

export function isUserRejectedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return typeof err === 'string' && /user rejected|user denied|rejected the request/i.test(err);
  }
  const e = err as {
    code?: number | string;
    message?: string;
    shortMessage?: string;
    cause?: { code?: number | string; message?: string };
    data?: { originalError?: { code?: number | string; message?: string } };
  };
  const codes = [e.code, e.cause?.code, e.data?.originalError?.code];
  if (codes.some((c) => c === 4001 || c === '4001' || c === 'ACTION_REJECTED')) {
    return true;
  }
  const msg = `${e.message ?? ''} ${e.shortMessage ?? ''} ${e.cause?.message ?? ''} ${e.data?.originalError?.message ?? ''}`;
  return /user rejected|user denied|rejected the request|cancel(l)?ed by user/i.test(msg);
}

function resolveProvider(preferredBrand?: InjectedWalletBrand): {
  provider: Eip1193Provider;
  brand: InjectedWalletBrand;
} {
  const detected = detectInjectedWallets();
  if (preferredBrand && preferredBrand !== 'Injected') {
    const exact = detected.find((w) => w.brand === preferredBrand && w.provider);
    if (exact?.provider) {
      return { provider: exact.provider, brand: exact.brand };
    }
    if (lastActiveProvider && lastActiveBrand === preferredBrand) {
      return { provider: lastActiveProvider, brand: preferredBrand };
    }
    throw new Error(
      `${getWalletDisplayLabel(preferredBrand)} extension is not detected in this browser. Use an installed EIP-1193 wallet or connect a Hedera 0.0.xxxxx account ID below.`,
    );
  }

  // If a user already connected a specific provider this session, prefer it unless Rabby was specifically requested
  if (lastActiveProvider && lastActiveBrand) {
    return { provider: lastActiveProvider, brand: lastActiveBrand };
  }

  // Prefer Rabby directly when installed and no explicit brand was forced
  const rabbyEntry = detected.find((w) => w.brand === 'Rabby' && w.provider);
  if (rabbyEntry?.provider) {
    return { provider: rabbyEntry.provider, brand: 'Rabby' };
  }

  const anyProviders = collectRawProviders();
  const fallbackProvider = anyProviders[0];
  if (!fallbackProvider) {
    throw new Error(
      'No EIP-1193 browser wallet detected. Install Rabby, MetaMask, Coinbase Wallet, or HashPack EVM, or enter a Hedera 0.0.xxxxx account ID below.',
    );
  }
  return {
    provider: fallbackProvider,
    brand: classifyProvider(fallbackProvider),
  };
}

function parseHexChainId(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = raw.startsWith('0x') ? Number.parseInt(raw, 16) : Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 296;
}

async function ensureProviderAuthorized(provider: Eip1193Provider): Promise<`0x${string}` | null> {
  try {
    const existingRaw = (await provider.request({ method: 'eth_accounts' })) as unknown;
    const existing = Array.isArray(existingRaw) ? existingRaw : [];
    if (typeof existing[0] === 'string' && /^0x[a-fA-F0-9]{40}$/.test(existing[0])) {
      return getAddress(existing[0]);
    }
  } catch {
    // Fall through to eth_requestAccounts
  }
  const reqRaw = (await provider.request({ method: 'eth_requestAccounts' })) as unknown;
  const accounts = Array.isArray(reqRaw) ? reqRaw : [];
  if (typeof accounts[0] === 'string' && /^0x[a-fA-F0-9]{40}$/.test(accounts[0])) {
    return getAddress(accounts[0]);
  }
  return null;
}

export function clearActiveWalletProvider(): void {
  lastActiveProvider = null;
  lastActiveBrand = null;
}

export async function connectBrowserWallet(
  preferredBrand?: InjectedWalletBrand,
): Promise<BrowserWalletConnection> {
  const { provider, brand } = resolveProvider(preferredBrand);
  const accountsRaw = (await provider.request({ method: 'eth_requestAccounts' })) as unknown;
  const accounts = Array.isArray(accountsRaw) ? accountsRaw : [];
  const first = typeof accounts[0] === 'string' ? accounts[0] : null;
  if (!first) {
    throw new Error('Wallet returned no authorized account.');
  }
  lastActiveProvider = provider;
  lastActiveBrand = brand;
  const chainRaw = await provider.request({ method: 'eth_chainId' });
  return {
    address: getAddress(first),
    chainId: parseHexChainId(chainRaw),
    brand,
  };
}

/**
 * Explicitly calls EIP-3085 `wallet_addEthereumChain` after ensuring origin authorization
 * so Rabby / MetaMask always prompt the user to add the custom RPC configuration.
 */
export async function addBrowserChain(
  chainId: SupportedChainId,
  preferredBrand?: InjectedWalletBrand,
): Promise<{ chainId: SupportedChainId; brand: InjectedWalletBrand; alreadyExists: boolean }> {
  const { provider, brand } = resolveProvider(preferredBrand);
  await ensureProviderAuthorized(provider);
  lastActiveProvider = provider;
  lastActiveBrand = brand;

  const target = CHAIN_REGISTRY[chainId];
  try {
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [target],
    });
    return { chainId, brand, alreadyExists: false };
  } catch (err) {
    if (isUserRejectedError(err)) throw err;
    // Some wallets throw if a built-in chain already exists; verify by switching to it
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: target.chainId }],
    });
    return { chainId, brand, alreadyExists: true };
  }
}

/**
 * Switches the connected EIP-1193 wallet to `chainId`.
 * Calls `wallet_addEthereumChain` FIRST for Hedera Testnet (296 / 0x128) or whenever
 * `opts.forceAdd !== false` so Rabby displays its Add Custom Network prompt rather than
 * silently skipping or failing with `-32603` / "Unrecognized chain".
 */
export async function switchBrowserChain(
  chainId: SupportedChainId,
  preferredBrand?: InjectedWalletBrand,
  opts?: { forceAdd?: boolean },
): Promise<SupportedChainId> {
  const { provider, brand } = resolveProvider(preferredBrand);
  await ensureProviderAuthorized(provider);
  lastActiveProvider = provider;
  lastActiveBrand = brand;

  const target = CHAIN_REGISTRY[chainId];
  const shouldAddFirst = chainId === 296 || opts?.forceAdd !== false;

  if (shouldAddFirst) {
    let addSucceeded = false;
    try {
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [target],
      });
      addSucceeded = true;
    } catch (err) {
      if (isUserRejectedError(err)) throw err;
      // Built-in chain already configured or non-fatal wallet notice; fall through to switch
    }

    if (addSucceeded) {
      try {
        const currentRaw = await provider.request({ method: 'eth_chainId' });
        if (parseHexChainId(currentRaw) === chainId) {
          return chainId;
        }
      } catch {
        // Proceed to explicit switch request
      }
    }

    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: target.chainId }],
      });
      return chainId;
    } catch (switchErr) {
      if (isUserRejectedError(switchErr)) throw switchErr;
      if (!addSucceeded) {
        // Retry wallet_addEthereumChain on any non-4001 error (4902, -32603, -32000, unrecognized)
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [target],
        });
        return chainId;
      }
      // If addSucceeded already returned cleanly, treat as configured
      return chainId;
    }
  }

  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: target.chainId }],
    });
    return chainId;
  } catch (err) {
    if (isUserRejectedError(err)) throw err;
    // Catch ALL non-4001 switch failures (4902, -32603, -32000, "unrecognized", "not supported")
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [target],
    });
    try {
      const currentRaw = await provider.request({ method: 'eth_chainId' });
      if (parseHexChainId(currentRaw) !== chainId) {
        await provider.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: target.chainId }],
        });
      }
    } catch (followErr) {
      if (isUserRejectedError(followErr)) throw followErr;
    }
    return chainId;
  }
}

export function subscribeWalletProviderEvents(handlers: {
  onAccountsChanged?: (accounts: `0x${string}`[]) => void;
  onChainChanged?: (chainId: number) => void;
  preferredBrand?: InjectedWalletBrand;
}): () => void {
  const providers = collectRawProviders();
  if (providers.length === 0 && !lastActiveProvider) return () => {};

  let provider: Eip1193Provider | undefined = lastActiveProvider ?? providers[0];
  if (handlers.preferredBrand && handlers.preferredBrand !== 'Injected') {
    const match = detectInjectedWallets().find(
      (w) => w.brand === handlers.preferredBrand && w.provider,
    );
    if (match?.provider) provider = match.provider;
  }
  if (!provider || !provider.on || !provider.removeListener) return () => {};
  const activeProvider = provider;

  const accListener = (raw: unknown) => {
    const arr = Array.isArray(raw) ? raw : [];
    const normalized: `0x${string}`[] = [];
    for (const item of arr) {
      if (typeof item === 'string' && /^0x[a-fA-F0-9]{40}$/.test(item)) {
        normalized.push(getAddress(item));
      }
    }
    handlers.onAccountsChanged?.(normalized);
  };
  const chainListener = (raw: unknown) => {
    handlers.onChainChanged?.(parseHexChainId(raw));
  };

  activeProvider.on?.('accountsChanged', accListener);
  activeProvider.on?.('chainChanged', chainListener);
  return () => {
    activeProvider.removeListener?.('accountsChanged', accListener);
    activeProvider.removeListener?.('chainChanged', chainListener);
  };
}

interface MirrorAccountPayload {
  account?: string;
  evm_address?: string;
  balance?: {
    balance?: number;
    tokens?: Array<{ token_id?: string; balance?: number }>;
  };
}

interface MirrorTokensPayload {
  tokens?: Array<{ token_id?: string; balance?: number; decimals?: number }>;
}

const baseSepoliaPublicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(BASE_SEPOLIA.rpcUrl, { timeout: 8_000 }),
});

/**
 * Fetches live HBAR & SAUCE (0.0.1183558) balances from Hedera Mirror Node
 * and live Base Sepolia ETH balance from Base Sepolia RPC.
 */
export async function fetchLiveAccountBalances(params: {
  evmAddress?: string | null;
  hederaAccountId?: string | null;
}): Promise<LiveAccountBalances> {
  const hederaQueryId = params.hederaAccountId?.trim() || params.evmAddress?.trim() || null;
  const evmQuery =
    params.evmAddress && /^0x[a-fA-F0-9]{40}$/.test(params.evmAddress.trim())
      ? getAddress(params.evmAddress.trim())
      : null;

  let hbarBalance: number | null = null;
  let sauceBalance: number | null = null;
  let resolvedHederaId: string | null = params.hederaAccountId?.trim() || null;
  let resolvedEvm: string | null = evmQuery;
  let baseEthBalance: number | null = null;

  const tasks: Promise<void>[] = [];

  if (hederaQueryId) {
    const mirrorBase = HEDERA_TESTNET.mirrorNodeUrl;
    const sauceTokenId = HEDERA_TESTNET.tokens.SAUCE.entityId;
    const sauceDecimals = HEDERA_TESTNET.tokens.SAUCE.decimals;

    tasks.push(
      (async () => {
        try {
          const accRes = await fetch(
            `${mirrorBase}/accounts/${encodeURIComponent(hederaQueryId)}?transactions=false`,
            { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7_000) },
          );
          if (!accRes.ok) return;
          const acc = (await accRes.json()) as MirrorAccountPayload;
          if (acc.account) resolvedHederaId = acc.account;
          if (!resolvedEvm && acc.evm_address && /^0x[a-fA-F0-9]{40}$/.test(acc.evm_address)) {
            resolvedEvm = getAddress(acc.evm_address);
          }
          if (typeof acc.balance?.balance === 'number') {
            hbarBalance = Number((acc.balance.balance / 1e8).toFixed(4));
          }
          const inlineSauce = acc.balance?.tokens?.find((t) => t.token_id === sauceTokenId);
          if (inlineSauce && typeof inlineSauce.balance === 'number') {
            sauceBalance = Number((inlineSauce.balance / 10 ** sauceDecimals).toFixed(2));
          } else if (acc.account) {
            const tokRes = await fetch(
              `${mirrorBase}/accounts/${encodeURIComponent(acc.account)}/tokens?token.id=${sauceTokenId}&limit=1`,
              { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6_000) },
            );
            if (tokRes.ok) {
              const tokData = (await tokRes.json()) as MirrorTokensPayload;
              const match = tokData.tokens?.find((t) => t.token_id === sauceTokenId);
              if (match && typeof match.balance === 'number') {
                const dec = typeof match.decimals === 'number' ? match.decimals : sauceDecimals;
                sauceBalance = Number((match.balance / 10 ** dec).toFixed(2));
              } else {
                sauceBalance = 0;
              }
            }
          }
        } catch {
          // Leave null on network timeout
        }
      })(),
    );
  }

  if (evmQuery) {
    tasks.push(
      (async () => {
        try {
          const wei = await baseSepoliaPublicClient.getBalance({ address: evmQuery });
          baseEthBalance = Number(Number(formatEther(wei)).toFixed(6));
        } catch {
          // Leave null on RPC timeout
        }
      })(),
    );
  }

  await Promise.all(tasks);

  return {
    hbarBalance,
    sauceBalance,
    baseEthBalance,
    hederaAccountId: resolvedHederaId,
    evmAddress: resolvedEvm,
    fetchedAtIso: new Date().toISOString(),
    source: 'MIRROR_NODE_AND_RPC',
  };
}

/**
 * Broadcasts a real ETH deposit transaction on Base Sepolia (84532)
 * using the connected EIP-1193 browser wallet.
 */
export async function sendBaseSepoliaDeposit(
  toAddress: `0x${string}`,
  amountEth: string | number,
  preferredBrand?: InjectedWalletBrand,
): Promise<{ txHash: `0x${string}`; explorerUrl: string }> {
  const { provider } = resolveProvider(preferredBrand);
  const chainRaw = await provider.request({ method: 'eth_chainId' });
  if (parseHexChainId(chainRaw) !== 84532) {
    await switchBrowserChain(84532, preferredBrand, { forceAdd: false });
  }
  const accountsRaw = (await provider.request({ method: 'eth_accounts' })) as unknown;
  const accounts = Array.isArray(accountsRaw) && accountsRaw.length > 0
    ? accountsRaw
    : ((await provider.request({ method: 'eth_requestAccounts' })) as unknown[]);
  const fromRaw = typeof accounts?.[0] === 'string' ? accounts[0] : null;
  if (!fromRaw) {
    throw new Error('Connect a browser wallet before submitting an on-chain deposit.');
  }

  const from = getAddress(fromRaw);
  const to = getAddress(toAddress);
  const valueWei = parseEther(String(amountEth));
  if (valueWei <= 0n) {
    throw new Error('Deposit amount must be greater than zero.');
  }

  const txHashRaw = (await provider.request({
    method: 'eth_sendTransaction',
    params: [{ from, to, value: toHex(valueWei) }],
  })) as unknown;

  if (typeof txHashRaw !== 'string' || !/^0x[a-fA-F0-9]{64}$/.test(txHashRaw)) {
    throw new Error('Wallet did not return a valid transaction hash.');
  }
  const txHash = txHashRaw as `0x${string}`;
  return {
    txHash,
    explorerUrl: baseSepoliaTxUrl(txHash),
  };
}

export interface SignalMandateInput {
  agent: string;
  feeHbar: number;
  amountInHbar: number;
  maxSlippageBps: number;
  mode: string;
  timestamp?: number;
  preferredBrand?: InjectedWalletBrand;
}

export interface SignalMandateResult {
  signature: `0x${string}`;
  signer: `0x${string}`;
  chainId: number;
  brand: InjectedWalletBrand;
  timestamp: number;
}

/**
 * Requests a real EIP-712 structured typed-data signature (`eth_signTypedData_v4`)
 * from the connected EIP-1193 wallet (Rabby, MetaMask, Coinbase, etc.) authorizing
 * an x402 signal unlock and optional swap execution mandate.
 */
export async function signBrowserSignalMandate(
  input: SignalMandateInput,
): Promise<SignalMandateResult> {
  const { provider, brand } = resolveProvider(input.preferredBrand);
  const signer = await ensureProviderAuthorized(provider);
  if (!signer) {
    throw new Error('Connect a browser wallet before signing a signal mandate.');
  }
  lastActiveProvider = provider;
  lastActiveBrand = brand;

  const chainRaw = await provider.request({ method: 'eth_chainId' });
  const activeChainId = parseHexChainId(chainRaw);
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);

  const typedData = {
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
      ],
      SignalMandate: [
        { name: 'agent', type: 'string' },
        { name: 'feeHbar', type: 'string' },
        { name: 'amountInHbar', type: 'string' },
        { name: 'maxSlippageBps', type: 'uint256' },
        { name: 'mode', type: 'string' },
        { name: 'timestamp', type: 'uint256' },
      ],
    },
    primaryType: 'SignalMandate',
    domain: {
      name: 'Livery Signal Desk',
      version: '4',
      chainId: activeChainId,
    },
    message: {
      agent: input.agent,
      feeHbar: `${Number(input.feeHbar).toFixed(4)} HBAR`,
      amountInHbar: `${Number(input.amountInHbar).toFixed(4)} HBAR`,
      maxSlippageBps: Math.max(0, Math.round(input.maxSlippageBps)),
      mode: input.mode,
      timestamp,
    },
  };

  const sigRaw = (await provider.request({
    method: 'eth_signTypedData_v4',
    params: [signer, JSON.stringify(typedData)],
  })) as unknown;

  if (typeof sigRaw !== 'string' || !/^0x[a-fA-F0-9]+$/.test(sigRaw)) {
    throw new Error('Wallet did not return a valid EIP-712 signature.');
  }

  return {
    signature: sigRaw as `0x${string}`,
    signer,
    chainId: activeChainId,
    brand,
    timestamp,
  };
}
