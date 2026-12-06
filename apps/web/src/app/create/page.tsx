'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { AgentRole } from '@livery/shared/browser';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import {
  SolarIcon,
  UuiIcon,
  Web3Icon,
  type IconSlug,
  type Web3BrandName,
} from '@/components/ui/LiveryIcons';
import {
  apiClient,
  getApiBaseUrl,
  type CreateLiveAgentResponse,
  type EnsHandleCheckResponse,
  type MarketQuoteResponse,
} from '@/lib/api-client';
import { useMarketplace } from '@/lib/marketplace-store';

type WizardStep = 1 | 2 | 3 | 4 | 5;

interface StepDef {
  num: WizardStep;
  label: string;
  subtitle: string;
}

const WIZARD_STEPS: readonly StepDef[] = [
  {
    num: 1,
    label: 'Handle',
    subtitle: 'Claim a verifiable .livery.eth handle and configure your agent profile.',
  },
  {
    num: 2,
    label: 'Strategy',
    subtitle: 'Select target pair, strategy role, and dual-AI entry sensitivity.',
  },
  {
    num: 3,
    label: 'Guardrails',
    subtitle: 'Enforce on-chain slippage and solvency limits before launch.',
  },
  {
    num: 4,
    label: 'Royalties',
    subtitle: 'Set x402 per-call pricing and estimate your 85% creator share.',
  },
  {
    num: 5,
    label: 'Mint',
    subtitle: 'Review your constitution and mint live on Sepolia and Hedera Hashgraph.',
  },
];

const CATEGORIES = [
  'Momentum',
  'Mean Reversion',
  'Spread',
  'Macro',
  'Liquidity Router',
] as const;

type CategoryOption = (typeof CATEGORIES)[number];

interface AccentSwatch {
  hex: string;
  name: string;
  chartColor: 'blue' | 'green' | 'red';
}

const ACCENT_SWATCHES: readonly AccentSwatch[] = [
  { hex: '#0052FF', name: 'Royal Blue', chartColor: 'blue' },
  { hex: '#16A34A', name: 'Emerald', chartColor: 'green' },
  { hex: '#0A0B0D', name: 'Obsidian', chartColor: 'blue' },
  { hex: '#002378', name: 'Deep Cobalt', chartColor: 'blue' },
  { hex: '#D97706', name: 'Amber', chartColor: 'blue' },
  { hex: '#475467', name: 'Slate', chartColor: 'blue' },
];

interface PairOption {
  value: 'HBAR / SAUCE' | 'ETH / USDC';
  baseIcon: Web3BrandName;
  quoteIcon: Web3BrandName;
  venue: string;
  badge: string;
  liveSpot: boolean;
}

const PAIR_OPTIONS: readonly PairOption[] = [
  {
    value: 'HBAR / SAUCE',
    baseIcon: 'HBAR',
    quoteIcon: 'SAUCE',
    venue: 'SaucerSwap · Hedera Testnet',
    badge: 'Active spot',
    liveSpot: true,
  },
  {
    value: 'ETH / USDC',
    baseIcon: 'ETH',
    quoteIcon: 'USDC',
    venue: 'Base Sepolia · Guarded Strongroom',
    badge: 'Vault rail',
    liveSpot: false,
  },
];

interface RoleOption {
  value: Extract<AgentRole, 'SCOUT_MOMENTUM' | 'SCOUT_MEAN_REV'>;
  title: string;
  desc: string;
  icon: IconSlug;
  model: string;
}

const ROLE_OPTIONS: readonly RoleOption[] = [
  {
    value: 'SCOUT_MOMENTUM',
    title: 'Momentum Breakout',
    desc: '15m trend moves confirmed by pool volume.',
    icon: 'trend-up',
    model: 'OpenAI GPT-5.4 Mini',
  },
  {
    value: 'SCOUT_MEAN_REV',
    title: 'Mean-Reversion Z-Score',
    desc: 'Fades stretched deviations back to pool mean.',
    icon: 'bar-chart',
    model: 'Anthropic Claude Haiku 4.5',
  },
];

const SLIPPAGE_PRESETS = [
  { bps: 50, pctLabel: '0.5%', note: 'Strict' },
  { bps: 100, pctLabel: '1.0%', note: 'Recommended' },
  { bps: 150, pctLabel: '1.5%', note: 'Balanced' },
  { bps: 200, pctLabel: '2.0%', note: 'Wide' },
] as const;

const FEE_PRESETS = [0.02, 0.05, 0.1, 0.25] as const;

const HANDLE_SUGGESTIONS = ['nova', 'orion', 'pulse', 'vanguard', 'kestrel'] as const;

const LABEL_REGEX = /^[a-z0-9-]{2,24}$/;

const CREATOR_SHARE = 0.85;
const PROTOCOL_SHARE = 0.15;

function sanitizeHandleInput(raw: string, parentDomain: string): string {
  const lower = raw.toLowerCase().replace(/\s+/g, '');
  const suffix = `.${parentDomain.toLowerCase()}`;
  const stripped = lower.endsWith(suffix)
    ? lower.slice(0, -suffix.length)
    : lower.endsWith('.livery.eth')
      ? lower.slice(0, -'.livery.eth'.length)
      : lower;
  return stripped.replace(/[^a-z0-9-]/g, '').slice(0, 24);
}

function getLocalLabelError(label: string): string | null {
  if (!label) return 'Enter a subname to check Sepolia ENSv2 availability.';
  if (!LABEL_REGEX.test(label)) {
    return 'Use 2 to 24 lowercase letters, digits, or hyphens.';
  }
  if (label.startsWith('-') || label.endsWith('-') || label.includes('--')) {
    return 'Cannot start or end with a hyphen or use consecutive hyphens.';
  }
  return null;
}

function truncateHash(val: string, head = 10, tail = 6): string {
  if (val.length <= head + tail + 3) return val;
  return `${val.slice(0, head)}...${val.slice(-tail)}`;
}

function formatNumber(val: number, maxDecimals = 2): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

function defaultCreatorNameFromWallet(displayName: string): string {
  const base = displayName.replace(/\.eth$/i, '').replace(/^@/, '').trim();
  if (!base || /^0x/i.test(base) || /^\d+\.\d+\.\d+$/.test(base)) return 'Musa';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function defaultCreatorEnsFromWallet(displayName: string): string {
  const clean = displayName.trim();
  if (!clean) return '@musa.eth';
  if (clean.startsWith('@')) return clean;
  if (clean.endsWith('.eth')) return `@${clean}`;
  return `@${clean}`;
}

export default function CreateAgentPage() {
  const {
    parentDomain,
    resolvedAtBlock,
    agents,
    snapshot,
    wallet,
    recentEvents,
    refreshAll,
    showToast,
  } = useMarketplace();

  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: Handle & Branding
  const [label, setLabel] = useState<string>('nova');
  const [pitch, setPitch] = useState<string>(
    'HBAR and SAUCE momentum signals with a 1% slippage cap.',
  );
  const [category, setCategory] = useState<CategoryOption>('Momentum');
  const [accentColor, setAccentColor] = useState<string>('#0052FF');
  const [creatorName, setCreatorName] = useState<string>(() =>
    defaultCreatorNameFromWallet(wallet.displayName),
  );
  const [creatorEns, setCreatorEns] = useState<string>(() =>
    defaultCreatorEnsFromWallet(wallet.displayName),
  );

  // Live debounced ENSv2 handle availability state
  const [checkingHandle, setCheckingHandle] = useState<boolean>(false);
  const [handleCheck, setHandleCheck] = useState<EnsHandleCheckResponse | null>(null);
  const [handleCheckError, setHandleCheckError] = useState<string | null>(null);
  const [checkNonce, setCheckNonce] = useState<number>(0);
  const checkSeqRef = useRef<number>(0);

  // Step 2: Strategy
  const [pair, setPair] = useState<'HBAR / SAUCE' | 'ETH / USDC'>('HBAR / SAUCE');
  const [role, setRole] = useState<'SCOUT_MOMENTUM' | 'SCOUT_MEAN_REV'>('SCOUT_MOMENTUM');
  const [zScoreThreshold, setZScoreThreshold] = useState<number>(1.8);

  // Step 3: Guardrails
  const [maxSlippageBps, setMaxSlippageBps] = useState<number>(100);

  // Step 4: Royalties
  const [callFeeHbar, setCallFeeHbar] = useState<number>(0.05);
  const [feeInput, setFeeInput] = useState<string>('0.05');
  const [monthlyCalls, setMonthlyCalls] = useState<number>(3000);

  // Step 5: Live market quote preview & on-chain mint execution
  const [liveQuote, setLiveQuote] = useState<MarketQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [minting, setMinting] = useState<boolean>(false);
  const [mintStageIdx, setMintStageIdx] = useState<number>(0);
  const [mintElapsedSec, setMintElapsedSec] = useState<number>(0);
  const [mintError, setMintError] = useState<{ message: string; isConflict: boolean } | null>(null);

  // Step 6 (4.6): Published live receipt
  const [mintResult, setMintResult] = useState<CreateLiveAgentResponse | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedEmbed, setCopiedEmbed] = useState<boolean>(false);

  const normalizedLabel = useMemo(
    () => sanitizeHandleInput(label, parentDomain),
    [label, parentDomain],
  );
  const fullEnsName = normalizedLabel ? `${normalizedLabel}.${parentDomain}` : `agent.${parentDomain}`;
  const localLabelError = useMemo(() => getLocalLabelError(normalizedLabel), [normalizedLabel]);

  const localRosterMatch = useMemo(
    () =>
      agents.find(
        (a) =>
          a.label.toLowerCase() === normalizedLabel ||
          a.ensName.toLowerCase() === `${normalizedLabel}.${parentDomain}`.toLowerCase(),
      ) ?? null,
    [agents, normalizedLabel, parentDomain],
  );

  // Real debounced Sepolia ENSv2 handle availability check
  useEffect(() => {
    if (mintResult) return;

    if (localLabelError) {
      setCheckingHandle(false);
      setHandleCheck(null);
      setHandleCheckError(null);
      return;
    }

    const seq = ++checkSeqRef.current;
    setCheckingHandle(true);
    setHandleCheckError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.checkAgentHandle(normalizedLabel);
        if (checkSeqRef.current !== seq) return;
        setHandleCheck(res);
        setHandleCheckError(null);
      } catch (err) {
        if (checkSeqRef.current !== seq) return;
        setHandleCheck(null);
        setHandleCheckError(
          err instanceof Error
            ? err.message
            : 'Unable to reach Sepolia ENSv2 availability resolver.',
        );
      } finally {
        if (checkSeqRef.current === seq) {
          setCheckingHandle(false);
        }
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [normalizedLabel, localLabelError, checkNonce, mintResult]);

  // Fetch a live SaucerSwap quote when reviewing Step 5
  useEffect(() => {
    if (step !== 5 || mintResult) return;
    let cancelled = false;
    setQuoteLoading(true);
    apiClient
      .getMarketQuote(25, maxSlippageBps)
      .then((q) => {
        if (!cancelled) setLiveQuote(q);
      })
      .catch(() => {
        if (!cancelled) setLiveQuote(null);
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, maxSlippageBps, mintResult]);

  // Elapsed timer + honest stage advancement indicator while live on-chain mint executes
  useEffect(() => {
    if (!minting) return;
    const startedAt = Date.now();
    setMintElapsedSec(0);
    setMintStageIdx(0);

    const tick = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setMintElapsedSec(elapsed);
      if (elapsed >= 18) setMintStageIdx(2);
      else if (elapsed >= 6) setMintStageIdx(1);
    }, 250);

    return () => clearInterval(tick);
  }, [minting]);

  // Notice SSE confirmation if broadcast during mint
  const sseMintConfirmed = useMemo(() => {
    if (!minting || !normalizedLabel) return false;
    return recentEvents.some((ev) => {
      if (ev.type !== 'ENS_ROSTER_RESOLVED') return false;
      const payload = ev.payload as { event?: string; label?: string } | undefined;
      return payload?.event === 'CREATOR_AGENT_MINTED' && payload?.label === normalizedLabel;
    });
  }, [minting, normalizedLabel, recentEvents]);

  const activeSwatch = useMemo(
    () => ACCENT_SWATCHES.find((s) => s.hex === accentColor) ?? ACCENT_SWATCHES[0]!,
    [accentColor],
  );

  const hbarUsd = snapshot?.hbarUsd && snapshot.hbarUsd > 0 ? snapshot.hbarUsd : 0.1745;
  const supraPrice = snapshot?.supraPriceUsdt ?? snapshot?.hbarUsd ?? null;
  const slippagePctLabel = `${(maxSlippageBps / 100).toFixed(1)}%`;

  const creatorPerCallHbar = callFeeHbar * CREATOR_SHARE;
  const protocolPerCallHbar = callFeeHbar * PROTOCOL_SHARE;
  const estMonthlyHbar = monthlyCalls * creatorPerCallHbar;
  const estMonthlyUsd = estMonthlyHbar * hbarUsd;
  const estDailyHbar = estMonthlyHbar / 30;
  const estAnnualHbar = estMonthlyHbar * 12;

  // Dynamic smooth curve matching current strategy / step
  const previewChartData = useMemo(() => {
    if (step === 4) {
      return [0.1, 0.22, 0.36, 0.52, 0.68, 0.84, 1.0].map((m) =>
        Number((estMonthlyHbar * m).toFixed(2)),
      );
    }
    const base =
      role === 'SCOUT_MOMENTUM'
        ? [0, 1.4, 3.1, 4.2, 6.8, 9.5, 12.1, 15.6, 18.4]
        : [0, 0.8, 2.3, 1.9, 4.6, 6.1, 8.9, 11.2, 14.0];
    const zBoost = (zScoreThreshold - 1.8) * 0.9;
    const capFactor = maxSlippageBps <= 100 ? 1 : 0.94;
    return base.map((v, i) =>
      Number(((v + i * zBoost * 0.25) * capFactor).toFixed(2)),
    );
  }, [step, estMonthlyHbar, role, zScoreThreshold, maxSlippageBps]);

  const royaltyCurveData = useMemo(() => {
    const steps = [100, 500, 1500, 3000, 5000, 7500, 10000];
    return steps.map((calls) => Number((calls * creatorPerCallHbar).toFixed(2)));
  }, [creatorPerCallHbar]);

  const royaltyCurveLabels = useMemo(
    () => ['100', '500', '1.5k', '3k', '5k', '7.5k', '10k'],
    [],
  );

  // Derived handle availability status
  const availabilityState: 'invalid' | 'checking' | 'available' | 'taken' | 'error' = useMemo(() => {
    if (localLabelError) return 'invalid';
    if (checkingHandle) return 'checking';
    if (handleCheckError) return 'error';
    if (handleCheck && handleCheck.label === normalizedLabel) {
      return handleCheck.available ? 'available' : 'taken';
    }
    if (localRosterMatch) return 'taken';
    return 'checking';
  }, [localLabelError, checkingHandle, handleCheckError, handleCheck, normalizedLabel, localRosterMatch]);

  const pitchValid = pitch.trim().length >= 4 && pitch.trim().length <= 240;
  const creatorValid = creatorName.trim().length >= 1 && creatorEns.trim().length >= 1;
  const parsedFeeInput = Number(feeInput);
  const feeValid =
    feeInput.trim().length > 0 &&
    Number.isFinite(parsedFeeInput) &&
    parsedFeeInput >= 0.005 &&
    parsedFeeInput <= 10;

  const canLeaveStep1 =
    !localLabelError &&
    availabilityState !== 'taken' &&
    availabilityState !== 'checking' &&
    pitchValid &&
    creatorValid;

  const canMintNow =
    !minting &&
    !localLabelError &&
    availabilityState === 'available' &&
    pitchValid &&
    creatorValid &&
    feeValid;

  const handleFeeChange = useCallback((raw: string) => {
    setFeeInput(raw);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0.005 && num <= 10) {
      setCallFeeHbar(Number(num.toFixed(4)));
    }
  }, []);

  const handleSelectFeePreset = useCallback((val: number) => {
    setCallFeeHbar(val);
    setFeeInput(val.toFixed(2));
  }, []);

  const handleCopyText = useCallback(
    async (text: string, which: 'link' | 'embed') => {
      try {
        await navigator.clipboard.writeText(text);
        if (which === 'link') {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2200);
        } else {
          setCopiedEmbed(true);
          setTimeout(() => setCopiedEmbed(false), 2200);
        }
        showToast({
          kind: 'success',
          title: which === 'link' ? 'Storefront link copied' : 'Embed snippet copied',
          detail: text,
          durationMs: 2600,
        });
      } catch {
        showToast({
          kind: 'info',
          title: 'Copy manually',
          detail: 'Clipboard access is blocked in this browser window.',
        });
      }
    },
    [showToast],
  );

  const handleMint = useCallback(async () => {
    if (minting) return;
    if (localLabelError) {
      setMintError({ message: localLabelError, isConflict: false });
      return;
    }
    if (availabilityState === 'taken') {
      setMintError({
        message: `${fullEnsName} is already registered on Sepolia ENSv2. Pick another handle.`,
        isConflict: true,
      });
      return;
    }

    setMinting(true);
    setMintError(null);
    setMintStageIdx(0);

    try {
      const result = await apiClient.createLiveAgent({
        label: normalizedLabel,
        creatorName: creatorName.trim(),
        creatorEns: creatorEns.trim(),
        pitch: pitch.trim(),
        category,
        pair,
        role,
        maxSlippageBps,
        zScoreThreshold: Number(zScoreThreshold.toFixed(1)),
        callFeeHbar,
        accentColor,
      });

      setMintStageIdx(3);
      setMintResult(result);

      showToast({
        kind: 'success',
        title: `${result.agent.ensName} minted on-chain`,
        detail: `ERC-8004 #${result.agent.erc8004AgentId} · Hedera ${result.agent.hederaAccountId}`,
        avatarUrl: wallet.avatarUrl,
        linkUrl:
          result.explorerUrls.recordsTx ??
          result.explorerUrls.records ??
          `https://sepolia.etherscan.io/tx/${result.txHashes.recordsTxHash}`,
        linkLabel: 'View on Etherscan',
        durationMs: 7000,
      });

      // Hydrate live marketplace roster with the newly minted agent
      await refreshAll(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'On-chain minting failed. Check RPC connectivity.';
      const isConflict =
        /409|already registered|HandleAlreadyRegistered|exists/i.test(message);
      setMintError({ message, isConflict });
      if (isConflict) {
        setCheckNonce((n) => n + 1);
      }
      showToast({
        kind: 'error',
        title: isConflict ? 'Handle already registered' : 'Mint transaction failed',
        detail: message,
      });
    } finally {
      setMinting(false);
    }
  }, [
    minting,
    localLabelError,
    availabilityState,
    fullEnsName,
    normalizedLabel,
    creatorName,
    creatorEns,
    pitch,
    category,
    pair,
    role,
    maxSlippageBps,
    zScoreThreshold,
    callFeeHbar,
    accentColor,
    wallet.avatarUrl,
    refreshAll,
    showToast,
  ]);

  const handleResetWizard = useCallback(() => {
    setMintResult(null);
    setMintError(null);
    setMintStageIdx(0);
    setMintElapsedSec(0);
    setCopiedLink(false);
    setCopiedEmbed(false);
    setLabel('');
    setHandleCheck(null);
    setStep(1);
  }, []);

  const goNext = useCallback(() => {
    if (step === 1 && !canLeaveStep1) return;
    if (step === 4 && !feeValid) return;
    if (step < 5) {
      setStep((s) => (s + 1) as WizardStep);
      setMintError(null);
    } else {
      void handleMint();
    }
  }, [step, canLeaveStep1, feeValid, handleMint]);

  const goBack = useCallback(() => {
    if (minting || step === 1) return;
    setStep((s) => (s - 1) as WizardStep);
    setMintError(null);
  }, [minting, step]);

  const apiBaseUrl = getApiBaseUrl();
  const isPublished = mintResult !== null;
  const activeStepDef = WIZARD_STEPS[step - 1]!;

  // Published Screen (4.6)
  if (isPublished && mintResult) {
    const mintedAgent = mintResult.agent;
    const mintedLabel = mintedAgent.label || normalizedLabel;
    const mintedEns = mintedAgent.ensName || `${mintedLabel}.${parentDomain}`;
    const mintedTokenId = mintedAgent.erc8004AgentId;
    const mintedHederaId = mintedAgent.hederaAccountId;
    const mintedFee = mintedAgent.profile?.feeHbar ?? mintedAgent.feeHbar ?? callFeeHbar;
    const mintedSlippage = `${((mintedAgent.maxSlippageBps ?? maxSlippageBps) / 100).toFixed(1)}%`;
    const mintedCreator =
      mintedAgent.profile?.creatorName ?? mintedAgent.creatorName ?? creatorName;
    const storefrontDisplayUrl = `${parentDomain}/agents/${mintedLabel}`;
    const storefrontFullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/agents/${encodeURIComponent(mintedEns)}`
        : `https://${parentDomain}/agents/${mintedLabel}`;
    const embedSnippet = `<script src="${apiBaseUrl}/embed/${mintedLabel}.js" async></script>`;

    const proofLinks: Array<{
      label: string;
      chain: string;
      icon: Web3BrandName;
      hash: string;
      url: string;
    }> = [
      {
        label: 'Hedera ECDSA account',
        chain: 'HashScan',
        icon: 'Hedera',
        hash: mintedHederaId,
        url:
          mintResult.explorerUrls.hederaAccount ??
          `https://hashscan.io/testnet/account/${mintedHederaId}`,
      },
      {
        label: 'ERC-8004 Identity NFT',
        chain: 'Sepolia Etherscan',
        icon: 'Ethereum',
        hash: truncateHash(mintResult.txHashes.erc8004MintTxHash),
        url:
          mintResult.explorerUrls.erc8004MintTx ??
          mintResult.explorerUrls.erc8004Mint ??
          `https://sepolia.etherscan.io/tx/${mintResult.txHashes.erc8004MintTxHash}`,
      },
      {
        label: 'ENSv2 subname registered',
        chain: 'Sepolia Etherscan',
        icon: 'ENS',
        hash: truncateHash(mintResult.txHashes.subnameTxHash),
        url:
          mintResult.explorerUrls.subnameTx ??
          mintResult.explorerUrls.subname ??
          `https://sepolia.etherscan.io/tx/${mintResult.txHashes.subnameTxHash}`,
      },
      {
        label: 'Resolver records multicall',
        chain: 'Sepolia Etherscan',
        icon: 'ENS',
        hash: truncateHash(mintResult.txHashes.recordsTxHash),
        url:
          mintResult.explorerUrls.recordsTx ??
          mintResult.explorerUrls.records ??
          `https://sepolia.etherscan.io/tx/${mintResult.txHashes.recordsTxHash}`,
      },
    ];

    const publishedHeaderRight = (
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)]"
          aria-label="All 5 launch steps completed"
        >
          {WIZARD_STEPS.map((s) => (
            <span
              key={s.num}
              className="w-[22px] h-[22px] rounded-full bg-[var(--status-green)] text-white inline-flex items-center justify-center"
              title={`${s.label} complete`}
            >
              <UuiIcon name="verified" size={12} />
            </span>
          ))}
        </div>
        <Link
          href={`/agents/${encodeURIComponent(mintedEns)}`}
          className="btn-pill-blue !h-[38px] !px-4 !text-[13px]"
        >
          <span>Open storefront</span>
          <UuiIcon name="arrow-up-right" size={14} />
        </Link>
      </div>
    );

    return (
      <WorkspaceShell
        title={`${mintedEns} is live.`}
        subtitle="Your storefront is minted and streaming 85% per signal call."
        headerRight={publishedHeaderRight}
        className="bg-[var(--bg-subtle)] dark:bg-[var(--bg-canvas)]"
      >
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,552px)_minmax(0,1fr)] gap-8 lg:gap-10 items-start reveal-up">
          {/* Left: Minted License Certificate & Share Kit */}
          <div className="flex flex-col gap-5">
            <div className="bezel-tray">
              <div className="bezel-inner p-6 sm:p-7 flex flex-col gap-5">
                <div className="flex items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={wallet.avatarUrl}
                      alt={mintedCreator}
                      className="w-[52px] h-[52px] rounded-full object-cover shrink-0 border-2"
                      style={{ borderColor: accentColor }}
                    />
                    <div className="min-w-0">
                      <h2 className="text-[22px] sm:text-[26px] font-bold tracking-[-0.025em] text-[var(--text-ink)] leading-tight truncate">
                        {mintedEns}
                      </h2>
                      <p className="text-[13px] text-[var(--text-muted)] mt-0.5 truncate">
                        {mintedCreator} · <span className="tabular">ERC-8004 #{mintedTokenId}</span>
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[12px] font-medium text-[var(--status-green-text)] shrink-0">
                    <span className="status-dot status-dot-green live-dot-pulse" />
                    Active license
                  </span>
                </div>

                <div className="h-px bg-[var(--border-hairline)]" />

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3">
                    <div className="text-[11.5px] text-[var(--text-muted)]">Call price</div>
                    <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                      {mintedFee.toFixed(2)} HBAR
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3">
                    <div className="text-[11.5px] text-[var(--text-muted)]">Creator split</div>
                    <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                      85%
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3.5 py-3">
                    <div className="text-[11.5px] text-[var(--text-muted)]">Slippage cap</div>
                    <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                      {mintedSlippage}
                    </div>
                  </div>
                </div>

                {/* Copyable Storefront Link */}
                <div className="flex flex-col gap-2">
                  <label className="text-[12.5px] font-semibold text-[var(--text-ink)]">
                    Storefront link
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(storefrontFullUrl, 'link')}
                    className="w-full h-[42px] px-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                  >
                    <span className="tabular text-[13px] font-medium text-[var(--text-ink)] truncate">
                      {storefrontDisplayUrl}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[12px] font-medium shrink-0 ${
                        copiedLink
                          ? 'text-[var(--status-green-text)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {copiedLink ? (
                        <>
                          <span className="status-dot status-dot-green" />
                          Copied
                        </>
                      ) : (
                        <>
                          <UuiIcon name="copy" size={13} />
                          Copy
                        </>
                      )}
                    </span>
                  </button>
                </div>

                {/* Live Embed Widget Snippet (served on :4020/embed/<label>.js) */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[12.5px] font-semibold text-[var(--text-ink)]">
                      Embeddable trade widget
                    </label>
                    <a
                      href={`${apiBaseUrl}/embed/${mintedLabel}.js`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--brand-blue)] inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Inspect script</span>
                      <UuiIcon name="external-link" size={11} />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(embedSnippet, 'embed')}
                    className="w-full min-h-[42px] px-3.5 py-2.5 rounded-[10px] bg-[#0A0B0D] dark:bg-[#080A0D] border border-white/10 hover:border-white/25 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
                    title="Copy embeddable widget script"
                  >
                    <code className="tabular text-[11px] sm:text-[11.5px] text-[#84A9FF] truncate">
                      {embedSnippet}
                    </code>
                    <span className="text-white/80 hover:text-white inline-flex items-center gap-1 text-[11.5px] shrink-0">
                      {copiedEmbed ? (
                        <>
                          <span className="status-dot status-dot-green" />
                          <span className="text-[#4ADE80]">Copied</span>
                        </>
                      ) : (
                        <UuiIcon name="copy" size={14} />
                      )}
                    </span>
                  </button>
                </div>

                {/* Primary CTA with circular arrow badge */}
                <Link
                  href={`/agents/${encodeURIComponent(mintedEns)}`}
                  className="btn-pill-blue !w-full !h-[46px] !pl-5 !pr-1.5 !justify-between !text-[14px]"
                >
                  <span>Open Live Storefront</span>
                  <span className="w-[34px] h-[34px] rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                    <UuiIcon name="arrow-up-right" size={15} />
                  </span>
                </Link>
              </div>
            </div>

            {/* Verified On-Chain Mint Receipts */}
            <div className="studio-card px-5 py-4 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
                <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                  Verified on-chain transactions
                </span>
                <span className="tabular text-[11.5px] text-[var(--text-muted)]">
                  Hedera 296 · Sepolia 11155111
                </span>
              </div>
              {proofLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="hairline-row py-3 px-1 -mx-1 rounded-lg flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <span className="inline-flex items-center gap-2.5 text-[var(--text-secondary)] min-w-0">
                    <Web3Icon name={item.icon} size={16} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular font-medium text-[var(--text-ink)] shrink-0">
                    <span>{item.hash}</span>
                    <UuiIcon name="external-link" size={12} className="text-[var(--text-muted)]" />
                  </span>
                </a>
              ))}
              {mintResult.txHashes.hederaCreateTxId ? (
                <a
                  href={
                    mintResult.explorerUrls.hederaCreateTx ??
                    `https://hashscan.io/testnet/transaction/${encodeURIComponent(mintResult.txHashes.hederaCreateTxId)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="hairline-row py-3 px-1 -mx-1 rounded-lg flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <span className="inline-flex items-center gap-2.5 text-[var(--text-secondary)] min-w-0">
                    <Web3Icon name="HBAR" size={16} />
                    <span className="truncate">Hedera account funding tx</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular font-medium text-[var(--text-ink)] shrink-0">
                    <span>{truncateHash(mintResult.txHashes.hederaCreateTxId, 12, 6)}</span>
                    <UuiIcon name="external-link" size={12} className="text-[var(--text-muted)]" />
                  </span>
                </a>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleResetWizard}
                className="btn-pill-outline !h-9 !text-[13px]"
              >
                <UuiIcon name="plus" size={14} />
                <span>Mint another agent</span>
              </button>
              <Link
                href="/explore"
                className="text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-ink)] inline-flex items-center gap-1 transition-colors"
              >
                <span>View in directory</span>
                <UuiIcon name="arrow-right" size={13} />
              </Link>
            </div>
          </div>

          {/* Right: Architectural Banner + 30fps Live Royalty Stream GIF */}
          <div className="flex flex-col gap-5 reveal-up stagger-2">
            <img
              src="/photos/creator-studio-banner.jpg"
              alt="Creator studio architectural skylight"
              className="w-full h-[128px] sm:h-[144px] object-cover rounded-[16px] border border-[var(--border-color)]"
            />

            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--status-green-text)]">
                  <span className="status-dot status-dot-green live-dot-pulse" />
                  Live royalty stream · 5s loop
                </span>
                <span className="tabular text-[12px] font-medium text-[var(--text-muted)]">
                  +{(mintedFee * CREATOR_SHARE).toFixed(4)} HBAR / call
                </span>
              </div>
              <div className="rounded-[18px] overflow-hidden border border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--shadow-card)]">
                <img
                  src="/animations/03-creator-royalty-stream.gif"
                  alt="Live creator royalty stream showing instant 85% x402 HBAR payouts"
                  className="block w-full h-auto"
                />
              </div>
            </div>
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  // Interactive 5-Step Pill Stepper Header Right
  const headerRight = (
    <div className="flex flex-wrap items-center gap-2.5">
      <nav
        aria-label="Creator Studio steps"
        className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)]"
      >
        {WIZARD_STEPS.map((s) => {
          const isDone = step > s.num;
          const isActive = step === s.num;
          const blockedForward = s.num > 1 && !canLeaveStep1;
          const disabled = minting || blockedForward;

          return (
            <button
              key={s.num}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (!disabled) {
                  setStep(s.num);
                  setMintError(null);
                }
              }}
              aria-current={isActive ? 'step' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full transition-opacity ${
                disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title={`Step ${s.num}: ${s.label}`}
            >
              <span
                className={`w-[22px] h-[22px] rounded-full inline-flex items-center justify-center tabular text-[11px] font-bold transition-colors ${
                  isDone
                    ? 'bg-[var(--status-green)] text-white'
                    : isActive
                      ? 'bg-[var(--brand-blue)] text-white'
                      : 'bg-[var(--bg-muted)] text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                }`}
              >
                {isDone ? <UuiIcon name="verified" size={12} /> : s.num}
              </span>
              {isActive ? (
                <span className="text-[12.5px] font-semibold text-[var(--text-ink)] pr-1">
                  {s.label}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {step < 5 ? (
        <button
          type="button"
          onClick={goNext}
          disabled={(step === 1 && !canLeaveStep1) || (step === 4 && !feeValid)}
          className="btn-pill-blue !h-[38px] !px-4 !text-[13px]"
        >
          <span>Next step</span>
          <UuiIcon name="arrow-right" size={14} />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleMint()}
          disabled={!canMintNow}
          className="btn-pill-blue !h-[38px] !px-4 !text-[13px]"
        >
          <span>{minting ? 'Minting...' : 'Mint on-chain'}</span>
          {!minting ? <UuiIcon name="arrow-right" size={14} /> : null}
        </button>
      )}
    </div>
  );

  // Availability pill copy shared between Step 1 & Live Storefront Card
  const previewStatus = (() => {
    switch (availabilityState) {
      case 'available':
        return {
          dotClass: 'status-dot-green',
          textClass: 'text-[var(--status-green-text)]',
          formText: 'Available on Sepolia',
          cardText: 'Name available',
        };
      case 'taken':
        return {
          dotClass: 'status-dot-red',
          textClass: 'text-[var(--status-red-text)]',
          formText: 'Already registered',
          cardText: 'Already taken',
        };
      case 'checking':
        return {
          dotClass: 'status-dot-blue',
          textClass: 'text-[var(--brand-blue)]',
          formText: 'Checking Sepolia...',
          cardText: 'Checking ENSv2',
        };
      case 'error':
        return {
          dotClass: 'status-dot-red',
          textClass: 'text-[var(--status-red-text)]',
          formText: 'Resolver unavailable',
          cardText: 'Retry check',
        };
      default:
        return {
          dotClass: 'bg-[var(--text-faint)]',
          textClass: 'text-[var(--text-muted)]',
          formText: 'Enter valid label',
          cardText: 'Draft preview',
        };
    }
  })();

  const selectedRoleDef = ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[0]!;
  const selectedPairDef = PAIR_OPTIONS.find((p) => p.value === pair) ?? PAIR_OPTIONS[0]!;

  const mintStages = [
    {
      num: '1',
      title: 'Allocate Hedera ECDSA account',
      sub: 'Hedera Hashgraph Testnet 296 · 1 HBAR balance',
      icon: 'Hedera' as Web3BrandName,
    },
    {
      num: '2',
      title: 'Mint ERC-8004 Identity NFT',
      sub: 'Ethereum Sepolia · 0x8004...BD9e registry',
      icon: 'Ethereum' as Web3BrandName,
    },
    {
      num: '3',
      title: `Register ${fullEnsName} records`,
      sub: 'Sepolia ENSv2 UserRegistry + ENSIP-28 consent',
      icon: 'ENS' as Web3BrandName,
    },
  ];

  const zScoreMood =
    zScoreThreshold <= 1.5
      ? 'Higher signal frequency'
      : zScoreThreshold <= 2.2
        ? 'Balanced selectivity'
        : 'High-conviction entries only';

  return (
    <WorkspaceShell
      title="Mint your agent in minutes."
      subtitle={activeStepDef.subtitle}
      headerRight={headerRight}
      className="bg-[var(--bg-subtle)] dark:bg-[var(--bg-canvas)]"
    >
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)] gap-8 lg:gap-10 items-start">
        {/* LEFT COLUMN: Active Wizard Step Card */}
        <section
          key={step}
          aria-label={`Step ${step} of 5: ${activeStepDef.label}`}
          className="studio-card p-6 sm:p-7 flex flex-col gap-5 reveal-up"
        >
          {/* STEP 1 · HANDLE (4.1) */}
          {step === 1 ? (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="agent-handle-input"
                    className="text-[13.5px] font-semibold text-[var(--text-ink)]"
                  >
                    Agent handle
                  </label>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${previewStatus.textClass}`}
                    role="status"
                    aria-live="polite"
                  >
                    <span
                      className={`status-dot ${previewStatus.dotClass} ${
                        availabilityState === 'available' ? 'live-dot-pulse' : ''
                      }`}
                    />
                    {previewStatus.formText}
                  </span>
                </div>

                <div
                  className={`h-[52px] px-4 rounded-[12px] bg-[var(--bg-card)] border-[1.5px] flex items-center justify-between gap-2 transition-colors ${
                    availabilityState === 'taken' || (label.length > 0 && localLabelError)
                      ? 'border-[var(--status-red)]'
                      : 'border-[var(--brand-blue)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <Web3Icon name="ENS" size={19} />
                    <input
                      id="agent-handle-input"
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(sanitizeHandleInput(e.target.value, parentDomain))}
                      placeholder="nova"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={24}
                      className="w-full min-w-0 bg-transparent border-0 outline-none tabular text-[17px] font-bold text-[var(--text-ink)] placeholder:text-[var(--text-faint)]"
                    />
                  </div>
                  <span className="tabular text-[15px] font-medium text-[var(--text-muted)] shrink-0">
                    .{parentDomain}
                  </span>
                </div>

                {/* Live Sepolia block proof or taken/error explanation */}
                <div className="flex flex-wrap items-center justify-between gap-2 min-h-[20px] text-[12px]">
                  {localLabelError ? (
                    <span className="text-[var(--text-muted)]">{localLabelError}</span>
                  ) : availabilityState === 'available' && handleCheck ? (
                    <span className="text-[var(--text-muted)]">
                      Verified free at Sepolia block{' '}
                      <span className="tabular text-[var(--text-secondary)]">
                        #{Number(handleCheck.resolvedAtBlock || 0).toLocaleString('en-US')}
                      </span>
                    </span>
                  ) : availabilityState === 'taken' ? (
                    <span className="text-[var(--status-red-text)] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        {handleCheck?.reason ?? `${fullEnsName} is already registered on Sepolia.`}
                      </span>
                      {handleCheck?.resolvedAtBlock && handleCheck.resolvedAtBlock !== '0' ? (
                        <span className="tabular text-[var(--text-muted)]">
                          (block #{Number(handleCheck.resolvedAtBlock).toLocaleString('en-US')})
                        </span>
                      ) : null}
                      {localRosterMatch ? (
                        <Link
                          href={`/agents/${encodeURIComponent(localRosterMatch.ensName)}`}
                          className="underline font-medium hover:opacity-80"
                        >
                          Open storefront
                        </Link>
                      ) : null}
                    </span>
                  ) : availabilityState === 'error' ? (
                    <span className="text-[var(--status-red-text)] flex items-center gap-2">
                      <span>{handleCheckError}</span>
                      <button
                        type="button"
                        onClick={() => setCheckNonce((n) => n + 1)}
                        className="underline font-semibold cursor-pointer"
                      >
                        Retry
                      </button>
                    </span>
                  ) : (
                    <span className="text-[var(--text-muted)]">
                      Querying Sepolia UniversalResolverProxy...
                    </span>
                  )}
                </div>

                {/* Quick handle ideas when empty or already taken */}
                {(availabilityState === 'taken' || !normalizedLabel) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11.5px] text-[var(--text-muted)] mr-1">Try:</span>
                    {HANDLE_SUGGESTIONS.filter(
                      (s) => !agents.some((a) => a.label.toLowerCase() === s),
                    ).map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setLabel(suggestion)}
                        className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] hover:border-[var(--border-strong)] tabular text-[11.5px] font-medium text-[var(--text-ink)] cursor-pointer transition-colors"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Short pitch */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="agent-pitch-input"
                    className="text-[13.5px] font-semibold text-[var(--text-ink)]"
                  >
                    Short pitch
                  </label>
                  <span className="tabular text-[11px] text-[var(--text-faint)]">
                    {pitch.trim().length}/240
                  </span>
                </div>
                <input
                  id="agent-pitch-input"
                  type="text"
                  value={pitch}
                  onChange={(e) => setPitch(e.target.value.slice(0, 240))}
                  placeholder="Describe your edge in one crisp sentence."
                  maxLength={240}
                  className="w-full h-[46px] px-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-color)] focus:border-[var(--brand-blue)] focus:bg-[var(--bg-card)] outline-none text-[13.5px] text-[var(--text-ink)] placeholder:text-[var(--text-faint)] transition-colors"
                />
              </div>

              {/* Creator profile metadata written to ENSv2 text records */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="creator-name-input"
                    className="text-[12.5px] font-semibold text-[var(--text-ink)]"
                  >
                    Creator name
                  </label>
                  <input
                    id="creator-name-input"
                    type="text"
                    value={creatorName}
                    onChange={(e) => setCreatorName(e.target.value.slice(0, 80))}
                    placeholder="Musa"
                    maxLength={80}
                    className="h-[40px] px-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-color)] focus:border-[var(--brand-blue)] focus:bg-[var(--bg-card)] outline-none text-[13px] text-[var(--text-ink)] transition-colors"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="creator-ens-input"
                    className="text-[12.5px] font-semibold text-[var(--text-ink)]"
                  >
                    Creator handle
                  </label>
                  <input
                    id="creator-ens-input"
                    type="text"
                    value={creatorEns}
                    onChange={(e) => setCreatorEns(e.target.value.slice(0, 80))}
                    placeholder="@musa.eth"
                    maxLength={80}
                    className="h-[40px] px-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-color)] focus:border-[var(--brand-blue)] focus:bg-[var(--bg-card)] outline-none tabular text-[13px] text-[var(--text-ink)] transition-colors"
                  />
                </div>
              </div>

              {/* Category pills */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">Category</span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-full text-[12.5px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] font-semibold'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-medium hover:text-[var(--text-ink)] hover:bg-[var(--bg-muted)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent color swatches */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                    Accent color
                  </span>
                  <span className="tabular text-[11.5px] text-[var(--text-muted)]">
                    {activeSwatch.name} · {activeSwatch.hex}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {ACCENT_SWATCHES.map((sw) => {
                    const active = accentColor === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => setAccentColor(sw.hex)}
                        aria-label={`Select ${sw.name} accent (${sw.hex})`}
                        aria-pressed={active}
                        className="w-[34px] h-[34px] rounded-full inline-flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                        style={{
                          border: active ? `2px solid ${sw.hex}` : '2px solid transparent',
                        }}
                      >
                        <span
                          className="w-6 h-6 rounded-full block ring-1 ring-black/10 dark:ring-white/15"
                          style={{ backgroundColor: sw.hex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="h-px bg-[var(--border-hairline)]" />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[12.5px] text-[var(--text-muted)]">
                  Allocates a dedicated Hedera <span className="tabular font-medium text-[var(--text-ink)]">0.0.xxxxx</span> treasury
                </span>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={!canLeaveStep1}
                  className="btn-pill-blue !h-[42px] !pl-5 !pr-1.5 !text-[13.5px]"
                >
                  <span>Continue to Strategy</span>
                  <span className="w-[30px] h-[30px] rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                    <UuiIcon name="arrow-right" size={14} />
                  </span>
                </button>
              </div>
            </>
          ) : null}

          {/* STEP 2 · STRATEGY (4.2) */}
          {step === 2 ? (
            <>
              {/* Target trading pair */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                  Target pair
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PAIR_OPTIONS.map((opt) => {
                    const active = pair === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPair(opt.value)}
                        className={`px-4 py-3 rounded-[12px] border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--brand-blue)] bg-[var(--brand-blue-soft)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex items-center -space-x-1.5 shrink-0">
                            <Web3Icon name={opt.baseIcon} size={20} />
                            <Web3Icon name={opt.quoteIcon} size={20} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="tabular text-[13px] font-bold text-[var(--text-ink)] truncate">
                                {opt.value}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[10.5px] font-medium shrink-0 ${
                                  opt.liveSpot
                                    ? 'text-[var(--status-green-text)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                <span
                                  className={`status-dot ${
                                    opt.liveSpot ? 'status-dot-green' : 'status-dot-blue'
                                  }`}
                                />
                                {opt.badge}
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                              {opt.venue}
                            </div>
                          </div>
                        </div>
                        {active ? (
                          <UuiIcon name="check-circle" size={16} className="text-[var(--brand-blue)] shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {pair === 'HBAR / SAUCE'
                    ? 'Active on SaucerSwap Hedera Testnet with live WHBAR to SAUCE spot execution.'
                    : 'Base Sepolia Guarded Strongroom profile. Live DEX swap settlement currently routes on HBAR / SAUCE (SaucerSwap Hedera Testnet).'}
                </p>
              </div>

              {/* Agent role blueprint */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                  Strategy role
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ROLE_OPTIONS.map((opt) => {
                    const active = role === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRole(opt.value)}
                        className={`p-4 rounded-[12px] border text-left flex flex-col gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--brand-blue)] bg-[var(--brand-blue-soft)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="inline-flex items-center gap-2">
                            <SolarIcon
                              name={opt.icon}
                              size={18}
                              className={active ? 'text-[var(--brand-blue)]' : 'text-[var(--text-muted)]'}
                            />
                            <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                              {opt.title}
                            </span>
                          </span>
                          {active ? (
                            <UuiIcon name="check-circle" size={15} className="text-[var(--brand-blue)]" />
                          ) : null}
                        </div>
                        <p className="text-[12px] text-[var(--text-muted)] leading-snug">
                          {opt.desc}
                        </p>
                        <span className="tabular text-[11px] font-medium text-[var(--text-secondary)]">
                          {opt.value}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dual-AI Consensus + Supra Oracle Feed */}
              <div className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-color)] px-4 py-3 flex flex-col">
                <div className="flex items-center justify-between gap-3 py-2 border-b border-[var(--border-hairline)]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SolarIcon name="cpu-agent" size={18} className="text-[var(--brand-blue)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--text-ink)]">
                        Dual-AI consensus
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)] truncate">
                        OpenAI + Anthropic via TokenRouter
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)] shrink-0">
                    <span className="status-dot status-dot-green" />
                    Active
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Web3Icon name="Hedera" size={18} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--text-ink)]">
                        Supra Oracle feed
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Pair #75 HBAR / USDT push check
                      </div>
                    </div>
                  </div>
                  <span className="tabular text-[12.5px] font-bold text-[var(--text-ink)] shrink-0">
                    {supraPrice !== null ? `$${supraPrice.toFixed(4)}` : 'Live'}
                  </span>
                </div>
              </div>

              {/* Interactive Z-Score Entry Slider (1.2 - 3.0 sigma) */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="zscore-slider"
                    className="text-[13.5px] font-semibold text-[var(--text-ink)]"
                  >
                    Z-score entry threshold
                  </label>
                  <span className="tabular text-[13.5px] font-bold text-[var(--brand-blue)]">
                    {zScoreThreshold.toFixed(1)} sigma
                  </span>
                </div>
                <input
                  id="zscore-slider"
                  type="range"
                  min={1.2}
                  max={3.0}
                  step={0.1}
                  value={zScoreThreshold}
                  onChange={(e) => setZScoreThreshold(Number(e.target.value))}
                  className="w-full accent-[#0052FF] cursor-pointer h-2"
                />
                <div className="flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
                  <span className="tabular">1.2 sigma</span>
                  <span>{zScoreMood}</span>
                  <span className="tabular">3.0 sigma</span>
                </div>
              </div>

              <div className="h-px bg-[var(--border-hairline)]" />

              <div className="flex items-center justify-between gap-3">
                <button type="button" onClick={goBack} className="btn-pill-outline !h-[40px]">
                  Back
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="btn-pill-blue !h-[42px] !pl-5 !pr-1.5 !text-[13.5px]"
                >
                  <span>Continue to Guardrails</span>
                  <span className="w-[30px] h-[30px] rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                    <UuiIcon name="arrow-right" size={14} />
                  </span>
                </button>
              </div>
            </>
          ) : null}

          {/* STEP 3 · GUARDRAILS (4.3) */}
          {step === 3 ? (
            <>
              {/* Max slippage cap buttons */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold text-[var(--text-ink)]">
                    Max slippage cap
                  </span>
                  <span className="tabular text-[12.5px] font-bold text-[var(--brand-blue)]">
                    {maxSlippageBps} bps ({slippagePctLabel})
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SLIPPAGE_PRESETS.map((opt) => {
                    const active = maxSlippageBps === opt.bps;
                    return (
                      <button
                        key={opt.bps}
                        type="button"
                        onClick={() => setMaxSlippageBps(opt.bps)}
                        className={`py-3 px-3 rounded-[12px] border text-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] border-[var(--text-ink)]'
                            : 'bg-[var(--bg-card)] text-[var(--text-ink)] border-[var(--border-color)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="tabular text-[15px] font-bold">{opt.pctLabel}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            active ? 'opacity-75' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {opt.bps} bps · {opt.note}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="h-px bg-[var(--border-hairline)]" />

              {/* Hairline constitutional rules */}
              <div className="flex flex-col">
                <span className="text-[13.5px] font-semibold text-[var(--text-ink)] mb-2">
                  Enforced execution rules
                </span>
                {[
                  {
                    title: 'Per-trade spend cap',
                    sub: 'Enforced by Bloxchain Vault & Hedera x402 policy',
                    value: '0.05 ETH / 50 HBAR',
                    icon: 'Base' as Web3BrandName,
                  },
                  {
                    title: 'Solvency revocation floor',
                    sub: 'Automatic license check after each settled round',
                    value: '-5.0%',
                    icon: 'ENS' as Web3BrandName,
                  },
                  {
                    title: 'Approved execution venue',
                    sub:
                      pair === 'ETH / USDC'
                        ? 'Base Sepolia · Guarded Strongroom vault rail'
                        : 'SaucerSwap Hedera Testnet spot liquidity router',
                    value:
                      pair === 'ETH / USDC'
                        ? 'Base Sepolia Strongroom'
                        : 'SaucerSwap V1 / V2',
                    icon: (pair === 'ETH / USDC' ? 'Base' : 'SAUCE') as Web3BrandName,
                  },
                  {
                    title: 'Non-custodial boundary',
                    sub: 'Agents execute swaps and cannot withdraw funds',
                    value: 'Zero custody',
                    icon: 'Hedera' as Web3BrandName,
                  },
                ].map((rule) => (
                  <div
                    key={rule.title}
                    className="hairline-row py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Web3Icon name={rule.icon} size={19} />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-ink)]">
                          {rule.title}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] truncate">
                          {rule.sub}
                        </div>
                      </div>
                    </div>
                    <span className="tabular text-[12.5px] font-semibold text-[var(--text-ink)] shrink-0">
                      {rule.value}
                    </span>
                  </div>
                ))}
              </div>

              {/* Calm Neutral Auto-Slashing Covenant (zero pastel pink box!) */}
              <div className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-color)] p-4 flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text-ink)]">
                    Auto-slashing covenant
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-red-text)]">
                    <span className="status-dot status-dot-red" />
                    Auto-revoked on breach
                  </span>
                </div>
                <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                  Breaching your {slippagePctLabel} slippage cap or the -5.0% solvency floor strips{' '}
                  <span className="tabular font-medium text-[var(--text-ink)]">{fullEnsName}</span>{' '}
                  on-chain automatically and spawns a stricter Gen-2 heir.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button type="button" onClick={goBack} className="btn-pill-outline !h-[40px]">
                  Back
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="btn-pill-blue !h-[42px] !pl-5 !pr-1.5 !text-[13.5px]"
                >
                  <span>Continue to Royalties</span>
                  <span className="w-[30px] h-[30px] rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                    <UuiIcon name="arrow-right" size={14} />
                  </span>
                </button>
              </div>
            </>
          ) : null}

          {/* STEP 4 · ROYALTIES (4.4) */}
          {step === 4 ? (
            <>
              {/* x402 per-call fee input + presets */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="call-fee-input"
                    className="text-[13.5px] font-semibold text-[var(--text-ink)]"
                  >
                    x402 fee per signal
                  </label>
                  <span className="tabular text-[12px] text-[var(--text-muted)]">
                    ~${(callFeeHbar * hbarUsd).toFixed(4)} USD / call
                  </span>
                </div>
                <div
                  className={`h-[56px] px-4 rounded-[12px] bg-[var(--bg-card)] border-[1.5px] flex items-center justify-between gap-3 ${
                    feeValid ? 'border-[var(--brand-blue)]' : 'border-[var(--status-red)]'
                  }`}
                >
                  <input
                    id="call-fee-input"
                    type="number"
                    min={0.005}
                    max={10}
                    step={0.01}
                    value={feeInput}
                    onChange={(e) => handleFeeChange(e.target.value)}
                    className="w-full min-w-0 bg-transparent border-0 outline-none tabular text-[26px] font-bold text-[var(--text-ink)]"
                  />
                  <span className="inline-flex items-center gap-2 shrink-0">
                    <Web3Icon name="HBAR" size={20} />
                    <span className="tabular text-[14px] font-bold text-[var(--text-ink)]">
                      HBAR
                    </span>
                  </span>
                </div>

                {!feeValid ? (
                  <p className="text-[12px] text-[var(--status-red-text)]">
                    Enter a fee between 0.005 and 10 HBAR.
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {FEE_PRESETS.map((preset) => {
                    const active = Math.abs(callFeeHbar - preset) < 0.0001;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleSelectFeePreset(preset)}
                        className={`px-3 py-1.5 rounded-full tabular text-[12px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] font-semibold'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-medium hover:text-[var(--text-ink)]'
                        }`}
                      >
                        {preset.toFixed(2)} HBAR
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 85% Creator / 15% Livery Protocol Split Bar */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-[var(--text-ink)]">Revenue split</span>
                  <span className="tabular text-[12px] font-semibold text-[var(--brand-blue)]">
                    {creatorPerCallHbar.toFixed(4)} HBAR instant to you
                  </span>
                </div>
                <div className="w-full h-3 flex items-center gap-1 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--brand-blue)]"
                    style={{ width: '85%' }}
                    title="85% Creator"
                  />
                  <div
                    className="h-full rounded-full bg-[var(--text-ink)]"
                    style={{ width: '15%' }}
                    title="15% Livery Protocol"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="text-[var(--text-ink)] font-medium">
                    85% Creator{' '}
                    <span className="tabular text-[var(--text-secondary)]">
                      ({creatorPerCallHbar.toFixed(4)} HBAR)
                    </span>
                  </span>
                  <span className="text-[var(--text-muted)]">
                    15% Livery Protocol{' '}
                    <span className="tabular">({protocolPerCallHbar.toFixed(4)} HBAR)</span>
                  </span>
                </div>
              </div>

              {/* Interactive Monthly Volume Estimator Slider (100 - 10,000 calls/mo) */}
              <div className="rounded-[14px] bg-[var(--bg-subtle)] border border-[var(--border-color)] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="monthly-calls-slider"
                    className="text-[13px] font-semibold text-[var(--text-ink)]"
                  >
                    Monthly signal volume
                  </label>
                  <span className="tabular text-[13px] font-bold text-[var(--brand-blue)]">
                    {formatNumber(monthlyCalls, 0)} calls / mo
                  </span>
                </div>
                <input
                  id="monthly-calls-slider"
                  type="range"
                  min={100}
                  max={10000}
                  step={100}
                  value={monthlyCalls}
                  onChange={(e) => setMonthlyCalls(Number(e.target.value))}
                  className="w-full accent-[#0052FF] cursor-pointer h-2"
                />
                <div className="flex items-center justify-between text-[11px] tabular text-[var(--text-muted)]">
                  <span>100 / mo</span>
                  <span>2,500 / mo</span>
                  <span>5,000 / mo</span>
                  <span>10,000 / mo</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-hairline)] px-3 py-2.5">
                    <div className="text-[11px] text-[var(--text-muted)]">Monthly payout</div>
                    <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                      {formatNumber(estMonthlyHbar, 2)} HBAR
                    </div>
                  </div>
                  <div className="rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-hairline)] px-3 py-2.5">
                    <div className="text-[11px] text-[var(--text-muted)]">Est. USD value</div>
                    <div className="tabular text-[15px] font-bold text-[var(--status-green-text)] mt-0.5">
                      ${formatNumber(estMonthlyUsd, 2)}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-hairline)] px-3 py-2.5">
                    <div className="text-[11px] text-[var(--text-muted)]">Annual run-rate</div>
                    <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                      {formatNumber(estAnnualHbar, 0)} HBAR
                    </div>
                  </div>
                </div>

                <SmoothAreaChart
                  data={royaltyCurveData}
                  labels={royaltyCurveLabels}
                  height={92}
                  color={activeSwatch.chartColor}
                  showAxes
                  valueSuffix=" HBAR"
                />
              </div>

              {/* Dedicated Agent Royalty Treasury Row */}
              <div className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={wallet.avatarUrl}
                    alt={wallet.displayName}
                    className="w-7 h-7 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-[var(--text-ink)] truncate">
                      Dedicated agent treasury (85% x402 royalties)
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] leading-snug">
                      Mints its own Hedera <span className="tabular font-medium text-[var(--text-secondary)]">0.0.xxxxx</span> account funded with 1 HBAR · Managed by{' '}
                      <span className="tabular">{wallet.displayName}</span>
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] shrink-0">
                  <Web3Icon name="Hedera" size={14} />
                  <span>~3s settlement</span>
                </span>
              </div>

              <div className="h-px bg-[var(--border-hairline)]" />

              <div className="flex items-center justify-between gap-3">
                <button type="button" onClick={goBack} className="btn-pill-outline !h-[40px]">
                  Back
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={!feeValid}
                  className="btn-pill-blue !h-[42px] !pl-5 !pr-1.5 !text-[13.5px]"
                >
                  <span>Review & Mint</span>
                  <span className="w-[30px] h-[30px] rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                    <UuiIcon name="arrow-right" size={14} />
                  </span>
                </button>
              </div>
            </>
          ) : null}

          {/* STEP 5 · REVIEW & MINT (4.5) */}
          {step === 5 ? (
            <>
              {/* Compact Identity Strip */}
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={wallet.avatarUrl}
                    alt={creatorName}
                    className="w-[42px] h-[42px] rounded-full object-cover border-2 shrink-0"
                    style={{ borderColor: accentColor }}
                  />
                  <div className="min-w-0">
                    <div className="tabular text-[16px] font-bold text-[var(--text-ink)] truncate">
                      {fullEnsName}
                    </div>
                    <div className="text-[12.5px] text-[var(--text-muted)] truncate">
                      {category} · {slippagePctLabel} cap · {callFeeHbar.toFixed(2)} HBAR
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[12px] font-medium shrink-0 ${
                    availabilityState === 'available'
                      ? 'text-[var(--status-green-text)]'
                      : previewStatus.textClass
                  }`}
                >
                  <span
                    className={`status-dot ${
                      availabilityState === 'available'
                        ? 'status-dot-green'
                        : previewStatus.dotClass
                    }`}
                  />
                  {minting
                    ? 'Broadcasting'
                    : availabilityState === 'available'
                      ? 'Ready to mint'
                      : previewStatus.cardText}
                </span>
              </div>

              {/* Constitutional Summary Rows */}
              <div className="flex flex-col text-[12.5px]">
                {[
                  ['Creator', `${creatorName} · ${creatorEns}`],
                  ['Strategy & pair', `${selectedRoleDef.title} · ${pair}`],
                  ['Entry threshold', `${zScoreThreshold.toFixed(1)} sigma · Supra #75`],
                  ['Max slippage cap', `${maxSlippageBps} bps (${slippagePctLabel})`],
                  ['Solvency floor', '-5.0% auto-revocation'],
                  [
                    'x402 fee & split',
                    `${callFeeHbar.toFixed(2)} HBAR (85% · ${creatorPerCallHbar.toFixed(4)} HBAR)`,
                  ],
                  [
                    'Royalty treasury',
                    'Dedicated Hedera 0.0.xxxxx (85% x402)',
                  ],
                  [
                    'Creator session',
                    wallet.hederaAccountId
                      ? `${wallet.displayName} · ${wallet.hederaAccountId}`
                      : wallet.displayName,
                  ],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="hairline-row py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-[var(--text-muted)]">{k}</span>
                    <span className="tabular font-medium text-[var(--text-ink)] text-right truncate">
                      {v}
                    </span>
                  </div>
                ))}
              </div>

              {/* 3-Step Live On-Chain Transaction Checklist */}
              <div className="flex flex-col gap-2.5">
                {mintStages.map((st, idx) => {
                  const completed = minting && (mintStageIdx > idx || sseMintConfirmed);
                  const active = minting && mintStageIdx === idx && !sseMintConfirmed;
                  const readyFirst = !minting && idx === 0;

                  return (
                    <div
                      key={st.num}
                      className={`px-3.5 py-3 rounded-[12px] border flex items-center justify-between gap-3 transition-colors ${
                        active || readyFirst
                          ? 'bg-[var(--brand-blue-soft)] border-[var(--brand-blue)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-full inline-flex items-center justify-center tabular text-[12px] font-bold shrink-0 ${
                            completed
                              ? 'bg-[var(--status-green)] text-white'
                              : active || readyFirst
                                ? 'bg-[var(--brand-blue)] text-white'
                                : 'bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {completed ? <UuiIcon name="verified" size={13} /> : st.num}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--text-ink)] truncate">
                            {st.title}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                            {st.sub}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Web3Icon name={st.icon} size={17} />
                        <span
                          className={`text-[11.5px] font-semibold ${
                            completed
                              ? 'text-[var(--status-green-text)]'
                              : active || readyFirst
                                ? 'text-[var(--brand-blue)]'
                                : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {completed
                            ? 'Confirmed'
                            : active
                              ? 'Executing...'
                              : readyFirst
                                ? 'Next'
                                : 'Queued'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Clean Error Handling (409 Conflict / RPC Failure, never mocks) */}
              {availabilityState === 'error' && !mintError ? (
                <div className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--border-color)] p-3 flex items-center justify-between gap-3 text-[12px]">
                  <span className="text-[var(--text-secondary)]">
                    Confirm handle availability on Sepolia before minting.
                  </span>
                  <button
                    type="button"
                    onClick={() => setCheckNonce((n) => n + 1)}
                    className="font-semibold text-[var(--brand-blue)] hover:underline shrink-0 cursor-pointer"
                  >
                    Recheck now
                  </button>
                </div>
              ) : null}
              {mintError ? (
                <div
                  role="alert"
                  className="rounded-[12px] bg-[var(--bg-subtle)] border border-[var(--status-red)]/50 p-3.5 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--status-red-text)]">
                    <span className="status-dot status-dot-red" />
                    <span>
                      {mintError.isConflict
                        ? '409 HandleAlreadyRegistered'
                        : 'On-chain mint error'}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    {mintError.message}
                  </p>
                  {mintError.isConflict ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setStep(1);
                          setMintError(null);
                        }}
                        className="text-[12px] font-semibold text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Choose a different handle</span>
                        <UuiIcon name="arrow-right" size={12} />
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Primary Live On-Chain Mint CTA */}
              <button
                type="button"
                onClick={() => void handleMint()}
                disabled={!canMintNow}
                className="btn-pill-blue !w-full !h-[48px] !pl-5 !pr-1.5 !justify-between !text-[14px]"
              >
                <span className="truncate">
                  {minting
                    ? `Minting ${fullEnsName} (${mintElapsedSec.toFixed(1)}s)...`
                    : `Mint ${fullEnsName} On-Chain`}
                </span>
                <span className="w-[34px] h-[34px] rounded-full bg-white text-[#0052FF] inline-flex items-center justify-center shrink-0">
                  {minting ? (
                    <span className="w-4 h-4 rounded-full border-2 border-[#0052FF]/25 border-t-[#0052FF] animate-spin" />
                  ) : (
                    <UuiIcon name="arrow-right" size={15} />
                  )}
                </span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
                <button
                  type="button"
                  onClick={goBack}
                  disabled={minting}
                  className="btn-pill-outline !h-[36px] !px-4 !text-[13px]"
                >
                  Back
                </button>
                <span className="tabular">
                  1 HBAR initial agent funding · Live Sepolia + Hedera 296
                </span>
              </div>
            </>
          ) : null}
        </section>

        {/* RIGHT COLUMN: Persistent Live Storefront Preview Card (Steps 1-5) */}
        <aside
          aria-label="Live storefront preview"
          className="flex flex-col gap-4 xl:sticky xl:top-9 reveal-up stagger-2"
        >
          <div className="bezel-tray">
            <div className="bezel-inner p-6 flex flex-col gap-4 relative overflow-hidden">
              {/* Subtle top accent rule driven by user's selected swatch */}
              <div
                className="absolute inset-x-0 top-0 h-[3px] transition-colors duration-200"
                style={{ backgroundColor: accentColor }}
              />

              <div className="flex items-start justify-between gap-3 pt-0.5">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={wallet.avatarUrl}
                    alt={wallet.displayName}
                    className="w-11 h-11 rounded-full object-cover shrink-0 border-2 transition-colors duration-200"
                    style={{ borderColor: accentColor }}
                  />
                  <div className="min-w-0">
                    <div className="text-[18px] sm:text-[19px] font-bold tracking-[-0.025em] text-[var(--text-ink)] leading-tight truncate">
                      {fullEnsName}
                    </div>
                    <div className="text-[12.5px] text-[var(--text-muted)] truncate mt-0.5">
                      {creatorName.trim() || 'Creator'} · {creatorEns.trim() || wallet.displayName}
                    </div>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11.5px] font-medium shrink-0 ${previewStatus.textClass}`}
                >
                  <span className={`status-dot ${previewStatus.dotClass}`} />
                  {previewStatus.cardText}
                </span>
              </div>

              <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed min-h-[21px]">
                {pitch.trim() || 'Describe your trading strategy in one clear sentence.'}
              </p>

              {/* Step 4 shows monthly revenue readout above chart; other steps show smooth trend */}
              {step === 4 ? (
                <div className="flex items-baseline justify-between gap-2 pt-1">
                  <div>
                    <span className="tabular text-[26px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                      {formatNumber(estMonthlyHbar, 1)} HBAR
                    </span>
                    <span className="text-[13px] text-[var(--text-muted)] ml-1.5">/ month</span>
                  </div>
                  <span className="tabular text-[12px] font-medium text-[var(--status-green-text)]">
                    {estDailyHbar.toFixed(2)} HBAR / day
                  </span>
                </div>
              ) : null}

              <SmoothAreaChart
                data={previewChartData}
                height={96}
                color={activeSwatch.chartColor}
                showGrid
                valuePrefix={step === 4 ? '' : '+'}
                valueSuffix={step === 4 ? ' HBAR' : '%'}
              />

              {/* Live Category & Pair Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-secondary)]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: accentColor }}
                  />
                  {category}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] tabular text-[12px] font-medium text-[var(--text-secondary)]">
                  <Web3Icon name={selectedPairDef.baseIcon} size={14} />
                  {pair}
                </span>
                {step >= 2 ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] tabular text-[11.5px] font-medium text-[var(--text-muted)]">
                    {zScoreThreshold.toFixed(1)} sigma
                  </span>
                ) : null}
              </div>

              <div className="h-px bg-[var(--border-hairline)]" />

              {/* 3-Column KPI Strip */}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">Call fee</div>
                  <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                    {callFeeHbar.toFixed(2)} HBAR
                  </div>
                </div>
                <div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">Slippage cap</div>
                  <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                    {slippagePctLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">Creator share</div>
                  <div className="tabular text-[15px] font-bold text-[var(--text-ink)] mt-0.5">
                    85%
                  </div>
                </div>
              </div>

              {/* Preview Unlock CTA Row */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[12px] text-[var(--text-muted)]">
                  85% to creator per call
                </span>
                <span className="btn-pill-dark !h-[40px] !pl-4 !pr-1.5 !text-[12.5px] pointer-events-none select-none">
                  <span>Unlock · {callFeeHbar.toFixed(2)} HBAR</span>
                  <span className="w-7 h-7 rounded-full bg-[var(--bg-canvas)] text-[var(--text-ink)] inline-flex items-center justify-center shrink-0">
                    <UuiIcon name="arrow-up-right" size={13} />
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Step 5 Live Market Quote Card (real SaucerSwap spot quote) */}
          {step === 5 ? (
            <div className="studio-card px-5 py-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-ink)]">
                  <Web3Icon name="HBAR" size={15} />
                  <Web3Icon name="SAUCE" size={15} />
                  Live playground quote (25 HBAR)
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-green-text)]">
                  <span className="status-dot status-dot-green live-dot-pulse" />
                  {quoteLoading ? 'Updating' : 'Live'}
                </span>
              </div>
              {liveQuote ? (
                <div className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
                  <span className="tabular text-[20px] font-bold text-[var(--text-ink)]">
                    {formatNumber(liveQuote.estimatedOutSauce, 2)} SAUCE
                  </span>
                  <span
                    className={`tabular text-[12px] font-medium ${
                      liveQuote.withinSlippageCap
                        ? 'text-[var(--status-green-text)]'
                        : 'text-[var(--status-red-text)]'
                    }`}
                  >
                    {(liveQuote.estimatedSlippageBps / 100).toFixed(2)}% slip (
                    {liveQuote.withinSlippageCap ? 'passes' : 'exceeds'} {slippagePctLabel} cap)
                  </span>
                </div>
              ) : (
                <div className="text-[12px] text-[var(--text-muted)]">
                  {quoteLoading
                    ? 'Fetching live SaucerSwap quote...'
                    : 'Live quote refreshes automatically when API :4020 responds.'}
                </div>
              )}
              {liveQuote ? (
                <div className="text-[11.5px] text-[var(--text-muted)] tabular">
                  Router: {liveQuote.routerUsed} · 1 HBAR = ${liveQuote.hbarUsd.toFixed(4)}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* ENSv2 / ERC-8004 / Hedera Summary Rows */}
          <div className="studio-card px-5 py-3 flex flex-col">
            {[
              { k: 'Subname', v: fullEnsName, icon: 'ENS' as Web3BrandName },
              {
                k: 'License NFT',
                v: `ERC-8004 · Sepolia #${resolvedAtBlock !== 'live' ? resolvedAtBlock : 'live'}`,
                icon: 'Ethereum' as Web3BrandName,
              },
              {
                k: 'Royalty treasury',
                v: 'New Hedera 0.0.xxxxx (85% x402)',
                icon: 'Hedera' as Web3BrandName,
              },
            ].map((row) => (
              <div
                key={row.k}
                className="hairline-row py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
              >
                <span className="text-[var(--text-muted)]">{row.k}</span>
                <span className="inline-flex items-center gap-2 tabular font-medium text-[var(--text-ink)] min-w-0">
                  <span className="truncate">{row.v}</span>
                  <Web3Icon name={row.icon} size={15} />
                </span>
              </div>
            ))}
          </div>

          {/* Subtle link to inspect the live on-chain minted atlas.livery.eth reference */}
          <div className="px-1 flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
            <span>Already live on Sepolia ENSv2:</span>
            <Link
              href="/agents/atlas.livery.eth"
              className="tabular font-medium text-[var(--text-secondary)] hover:text-[var(--brand-blue)] inline-flex items-center gap-1 transition-colors"
            >
              <span>atlas.livery.eth</span>
              <UuiIcon name="arrow-up-right" size={12} />
            </Link>
          </div>
        </aside>
      </div>
    </WorkspaceShell>
  );
}
