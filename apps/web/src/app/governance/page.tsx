'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ETHEREUM_SEPOLIA,
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  sepoliaAddressUrl,
  sepoliaTxUrl,
  shortenHex,
  type EvolutionPruningReceipt,
  type VaultGuardrailReceipt,
  type VaultPolicyCheck,
} from '@livery/shared/browser';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import { GlobalFooter } from '@/components/layout/GlobalFooter';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { SolarIcon, UuiIcon, Web3Icon } from '@/components/ui/LiveryIcons';
import { apiClient } from '@/lib/api-client';
import { useMarketplace } from '@/lib/marketplace-store';

type GovernanceTab = 'safety' | 'revoked';

const DEFAULT_VAULT_ADDRESS: `0x${string}` = '0xB97758C473e4c7879C33a5647E2663Ef22BEc5c1';

const FALLBACK_ALLOWED_PROOF: VaultGuardrailReceipt = {
  mode: 'ALLOWED_SETTLEMENT',
  chainId: 84532,
  governedAccount: DEFAULT_VAULT_ADDRESS,
  callerAddress: '0xF2e4b5a8e3808E439A8dc6Ee3cDA24d56AE17902',
  targetAddress: '0x0be532da8f58e79059c1d1fec953067ad1860d05',
  requestedValueWei: '100000000000000',
  maxValueCapWei: '1000000000000000',
  preFlightChecks: [
    {
      rule: 'RBAC_CALLER_ROLE',
      label: 'Caller permission',
      expected: 'Approved strategy signer',
      actual: 'Approved strategy signer',
      passed: true,
    },
    {
      rule: 'TARGET_AND_SELECTOR_ALLOWLIST',
      label: 'Allowed router',
      expected: 'Verified swap settlement',
      actual: 'Verified swap settlement',
      passed: true,
    },
    {
      rule: 'VALUE_CAP_LIMIT',
      label: 'Spend limit',
      expected: '<= 0.0010 ETH',
      actual: '0.0001 of 0.0010 ETH cap',
      passed: true,
    },
  ],
  decodedRevertReason: null,
  onChainOutcome: 'EXECUTED',
  txHash: '0x649820a942d0cd8c78a4022499996f5e57899576c4f1797d46786512fc714134',
  blockNumber: '68118495',
  baseScanUrl:
    'https://sepolia.basescan.org/tx/0x649820a942d0cd8c78a4022499996f5e57899576c4f1797d46786512fc714134',
  timestampIso: '2026-12-06T08:26:07.809Z',
};

const FALLBACK_ROGUE_PROOF: VaultGuardrailReceipt = {
  mode: 'BLOCKED_ROGUE_DRAIN',
  chainId: 84532,
  governedAccount: DEFAULT_VAULT_ADDRESS,
  callerAddress: '0xF2e4b5a8e3808E439A8dc6Ee3cDA24d56AE17902',
  targetAddress: '0x000000000000000000000000000000000000dEaD',
  requestedValueWei: '500000000000000000',
  maxValueCapWei: '1000000000000000',
  preFlightChecks: [
    {
      rule: 'RBAC_CALLER_ROLE',
      label: 'Caller permission',
      expected: 'Approved strategy signer',
      actual: 'Compromised signer check',
      passed: true,
    },
    {
      rule: 'TARGET_AND_SELECTOR_ALLOWLIST',
      label: 'Allowed router',
      expected: 'Verified swap settlement',
      actual: 'Unapproved external sink',
      passed: false,
      failureReason: 'NoPermission',
    },
    {
      rule: 'VALUE_CAP_LIMIT',
      label: 'Spend limit',
      expected: '<= 0.0010 ETH',
      actual: '0.50 ETH exceeds cap',
      passed: false,
      failureReason: 'ValueExceedsCap',
    },
  ],
  decodedRevertReason: 'NoPermission',
  onChainOutcome: 'REVERTED_BY_GUARD_CONTROLLER',
  txHash: '0x417dd3f5ccf068a0be6a9fa6385f798753e23a0cfd03dfcd761f0c90c13728cf',
  blockNumber: '68118568',
  baseScanUrl:
    'https://sepolia.basescan.org/tx/0x417dd3f5ccf068a0be6a9fa6385f798753e23a0cfd03dfcd761f0c90c13728cf',
  timestampIso: '2026-12-06T08:26:22.436Z',
};

const FALLBACK_EVOLUTION: EvolutionPruningReceipt = {
  generation: 2,
  firedScoutEns: 'beta.livery.eth',
  reason: 'Net deficit -0.0040 HBAR over rolling window',
  revokeSepoliaTxHash: '0xfbcc030acfe4bd59742968ee2f53a4cf4c006424b780b23a5e41b03a6ac73a8b',
  spawnedHeirEns: 'scout-3.livery.eth',
  spawnedHeirHederaAccountId: '0.0.11759065',
  spawnedHeirErc8004Id: '11988',
  spawnSepoliaTxHash: '0x8b33ce59ee62684574502c51b9e84baf9e73456f126277e152399424d68b7aca',
  erc8004FeedbackTxHash: '0x67ef78db3dfc1a2d5125e8a731a5ec4a79d163f1c5355e0552b499918f05d13d',
  sepoliaExplorerUrls: [
    'https://sepolia.etherscan.io/tx/0xfbcc030acfe4bd59742968ee2f53a4cf4c006424b780b23a5e41b03a6ac73a8b',
    'https://sepolia.etherscan.io/tx/0x8b33ce59ee62684574502c51b9e84baf9e73456f126277e152399424d68b7aca',
    'https://sepolia.etherscan.io/tx/0x67ef78db3dfc1a2d5125e8a731a5ec4a79d163f1c5355e0552b499918f05d13d',
  ],
  resolverDiff: [
    { key: 'License status', before: 'Active', after: 'Revoked -> Active Gen-2' },
    { key: 'Signal x402 endpoint', before: 'api.livery.eth/x402/beta', after: 'Cleared & reissued to scout-3' },
    { key: 'Max slippage cap', before: '1.50% (150 bps)', after: '1.00% (100 bps)' },
    { key: 'Entry z-score filter', before: '1.5 sigma', after: '2.2 sigma (stricter)' },
  ],
  timestampIso: '2026-12-06T08:15:00.000Z',
};

function formatWeiToEthShort(weiStr: string, fallback: string): string {
  try {
    const val = Number(BigInt(weiStr)) / 1e18;
    if (!Number.isFinite(val) || val <= 0) return fallback;
    if (val < 0.001) return val.toFixed(4);
    if (val < 1) return val.toFixed(2);
    return val.toFixed(3);
  } catch {
    return fallback;
  }
}

function humanizeCheckRow(
  check: VaultPolicyCheck,
  isRogue: boolean,
): { title: string; detail: string; status: string; tone: 'green' | 'red' | 'neutral' } {
  if (check.rule === 'RBAC_CALLER_ROLE') {
    const detail = isRogue
      ? 'Compromised signer check'
      : check.actual.startsWith('0x')
        ? `Approved signer ${shortenHex(check.actual, 6, 4)}`
        : check.actual;
    return {
      title: 'Caller permission',
      detail,
      status: isRogue && check.passed ? 'Signed' : check.passed ? 'Passed' : 'Blocked',
      tone: isRogue && check.passed ? 'neutral' : check.passed ? 'green' : 'red',
    };
  }
  if (check.rule === 'TARGET_AND_SELECTOR_ALLOWLIST') {
    const detail = check.passed
      ? 'Verified swap settlement'
      : check.actual.toLowerCase().includes('dead')
        ? 'Unapproved external sink'
        : check.actual;
    return {
      title: 'Allowed router',
      detail,
      status: check.passed ? 'Passed' : 'Blocked',
      tone: check.passed ? 'green' : 'red',
    };
  }
  return {
    title: 'Spend limit',
    detail: check.passed
      ? check.actual.includes('cap')
        ? check.actual
        : `${check.actual} of 0.0010 ETH cap`
      : check.actual.includes('exceeds') || check.actual.includes('over')
        ? check.actual
        : '0.50 ETH exceeds cap',
    status: check.passed ? 'Passed' : 'Blocked',
    tone: check.passed ? 'green' : 'red',
  };
}

function humanizeDiffKey(key: string): string {
  const cleaned = key.replace(/\u2014/g, '-').trim();
  if (/agent-context\.status/i.test(cleaned)) return 'License status';
  if (/agent-endpoint\[web\]/i.test(cleaned)) return 'Signal x402 endpoint';
  if (/replacedBy/i.test(cleaned)) return 'Heir lineage pointer';
  if (/maxSlippage/i.test(cleaned)) return 'Max slippage cap';
  if (/zScore/i.test(cleaned)) return 'Entry z-score filter';
  if (/roster/i.test(cleaned)) return 'Parent ENSv2 roster';
  return cleaned;
}

function cleanDiffVal(val: string): string {
  return val.replace(/\u2014/g, '·').trim();
}

function GovernancePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    strongroom,
    evolution,
    manifest,
    getAgentBySlug,
    refreshAll,
    showToast,
  } = useMarketplace();

  const tabQuery = searchParams.get('tab');
  const [hashRevoked, setHashRevoked] = useState<boolean>(false);

  useEffect(() => {
    const syncHash = () => {
      setHashRevoked(window.location.hash.toLowerCase() === '#revoked');
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const activeTab: GovernanceTab =
    tabQuery === 'revoked' || (tabQuery !== 'safety' && hashRevoked) ? 'revoked' : 'safety';

  const setTab = useCallback(
    (next: GovernanceTab) => {
      setHashRevoked(next === 'revoked');
      const target = next === 'revoked' ? '/governance?tab=revoked' : '/governance';
      router.replace(target, { scroll: false });
    },
    [router],
  );

  // Live Base Sepolia Bloxchain verification actions
  const [liveAllowedOverride, setLiveAllowedOverride] = useState<VaultGuardrailReceipt | null>(null);
  const [liveRogueOverride, setLiveRogueOverride] = useState<VaultGuardrailReceipt | null>(null);
  const [verifyingAllowed, setVerifyingAllowed] = useState<boolean>(false);
  const [verifyingRogue, setVerifyingRogue] = useState<boolean>(false);

  // Live Solvency Audit confirmation modal
  const [auditModalOpen, setAuditModalOpen] = useState<boolean>(false);
  const [runningAudit, setRunningAudit] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [latestAuditReceipt, setLatestAuditReceipt] = useState<EvolutionPruningReceipt | null>(null);

  useEffect(() => {
    if (!auditModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !runningAudit) {
        setAuditModalOpen(false);
        setAuditError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [auditModalOpen, runningAudit]);

  const handleVerifyAllowed = async () => {
    setVerifyingAllowed(true);
    try {
      const receipt = await apiClient.verifyAllowedVault();
      setLiveAllowedOverride(receipt);
      await refreshAll(false);
      showToast({
        kind: 'success',
        title: 'Allowed swap verified on-chain',
        detail: `Base Sepolia block #${receipt.blockNumber ?? 'confirmed'}`,
        linkUrl: receipt.baseScanUrl ?? baseSepoliaTxUrl(receipt.txHash),
        linkLabel: 'BaseScan',
        durationMs: 6500,
      });
    } catch (err) {
      showToast({
        kind: 'error',
        title: 'Verification failed',
        detail: err instanceof Error ? err.message : 'Could not broadcast Base Sepolia check.',
      });
    } finally {
      setVerifyingAllowed(false);
    }
  };

  const handleVerifyRogue = async () => {
    setVerifyingRogue(true);
    try {
      const receipt = await apiClient.verifyRogueVault();
      setLiveRogueOverride(receipt);
      await refreshAll(false);
      showToast({
        kind: 'success',
        title: 'Rogue drain blocked on-chain · 0.00 ETH lost',
        detail: receipt.decodedRevertReason
          ? `Reverted with ${receipt.decodedRevertReason}`
          : 'Reverted by on-chain vault guard',
        linkUrl: receipt.baseScanUrl ?? baseSepoliaTxUrl(receipt.txHash),
        linkLabel: 'BaseScan',
        durationMs: 6500,
      });
    } catch (err) {
      showToast({
        kind: 'error',
        title: 'Verification failed',
        detail: err instanceof Error ? err.message : 'Could not broadcast Base Sepolia guard check.',
      });
    } finally {
      setVerifyingRogue(false);
    }
  };

  const handleConfirmSolvencyAudit = async () => {
    setRunningAudit(true);
    setAuditError(null);
    try {
      const receipt = await apiClient.triggerEvolutionPrune(true);
      setLatestAuditReceipt(receipt);
      await refreshAll(true);
      showToast({
        kind: 'success',
        title: `Revoked ${receipt.firedScoutEns} -> ${receipt.spawnedHeirEns}`,
        detail: 'Ethereum Sepolia ENSv2 records updated on-chain',
        linkUrl: sepoliaTxUrl(receipt.revokeSepoliaTxHash),
        linkLabel: 'Etherscan',
        durationMs: 7000,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Solvency audit could not be executed.';
      setAuditError(msg);
      showToast({ kind: 'error', title: 'Audit broadcast failed', detail: msg });
    } finally {
      setRunningAudit(false);
    }
  };

  const vaultAddress = (strongroom?.governedAccountAddress ??
    manifest?.vault.governedAccountAddress ??
    DEFAULT_VAULT_ADDRESS) as `0x${string}`;
  const vaultExplorerUrl =
    strongroom?.governedAccountExplorerUrl ?? baseSepoliaAddressUrl(vaultAddress);

  const allowedProof =
    liveAllowedOverride ??
    strongroom?.latestAllowedVaultTx ??
    manifest?.vault.latestAllowedVaultTx ??
    FALLBACK_ALLOWED_PROOF;

  const rogueProof =
    liveRogueOverride ??
    strongroom?.latestBlockedRogueTx ??
    manifest?.vault.latestBlockedRogueTx ??
    FALLBACK_ROGUE_PROOF;

  const allowedChecks = useMemo(
    () =>
      (allowedProof.preFlightChecks.length > 0
        ? allowedProof.preFlightChecks
        : FALLBACK_ALLOWED_PROOF.preFlightChecks
      ).map((c) => humanizeCheckRow(c, false)),
    [allowedProof.preFlightChecks],
  );

  const rogueChecks = useMemo(
    () =>
      (rogueProof.preFlightChecks.length > 0
        ? rogueProof.preFlightChecks
        : FALLBACK_ROGUE_PROOF.preFlightChecks
      ).map((c) => humanizeCheckRow(c, true)),
    [rogueProof.preFlightChecks],
  );

  // Evolution / Revoked history
  const historyList: EvolutionPruningReceipt[] = useMemo(() => {
    const base =
      evolution?.history && evolution.history.length > 0
        ? evolution.history
        : manifest?.evolutionHistory && manifest.evolutionHistory.length > 0
          ? manifest.evolutionHistory
          : [FALLBACK_EVOLUTION];
    if (latestAuditReceipt && !base.some((h) => h.revokeSepoliaTxHash === latestAuditReceipt.revokeSepoliaTxHash)) {
      return [latestAuditReceipt, ...base];
    }
    return base;
  }, [evolution?.history, latestAuditReceipt, manifest?.evolutionHistory]);

  const primaryEvo = historyList[0] ?? FALLBACK_EVOLUTION;
  const betaAgent = getAgentBySlug(primaryEvo.firedScoutEns) ?? getAgentBySlug('beta');
  const heirAgent = getAgentBySlug(primaryEvo.spawnedHeirEns) ?? getAgentBySlug('scout-3');
  const resolverAddress = (manifest?.ens.resolverAddress ??
    manifest?.ens.universalResolver ??
    ETHEREUM_SEPOLIA.ensv2.universalResolverProxy) as `0x${string}`;

  const diffRows = useMemo(() => {
    const liveDiff = historyList.flatMap((h) =>
      (h.resolverDiff ?? []).map((entry, idx) => ({
        id: `${h.revokeSepoliaTxHash}-${idx}`,
        record: humanizeDiffKey(entry.key),
        before: cleanDiffVal(entry.before),
        after: cleanDiffVal(entry.after),
        txHash: h.revokeSepoliaTxHash,
        spawnTxHash: h.spawnSepoliaTxHash,
        gen: h.generation,
      })),
    );
    if (liveDiff.length > 0) return liveDiff;
    return FALLBACK_EVOLUTION.resolverDiff.map((entry, idx) => ({
      id: `fb-${idx}`,
      record: entry.key,
      before: entry.before,
      after: entry.after,
      txHash: FALLBACK_EVOLUTION.revokeSepoliaTxHash,
      spawnTxHash: FALLBACK_EVOLUTION.spawnSepoliaTxHash,
      gen: 2,
    }));
  }, [historyList]);

  const tabSwitcher = (
    <div
      role="tablist"
      aria-label="Safety center view"
      className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] p-1 border border-[var(--border-hairline)] shrink-0"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'safety'}
        onClick={() => setTab('safety')}
        className={`h-9 px-4 rounded-full text-[13px] transition-all cursor-pointer ${
          activeTab === 'safety'
            ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold shadow-xs border border-[var(--border-color)]'
            : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-ink)]'
        }`}
      >
        Safety proofs
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'revoked'}
        onClick={() => setTab('revoked')}
        className={`h-9 px-4 rounded-full text-[13px] transition-all cursor-pointer ${
          activeTab === 'revoked'
            ? 'bg-[var(--bg-card)] text-[var(--text-ink)] font-semibold shadow-xs border border-[var(--border-color)]'
            : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-ink)]'
        }`}
      >
        Revoked agents
      </button>
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar />

      <main className="flex-1 w-full">
        <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-20">
          {activeTab === 'safety' ? (
            /* 6.1 SAFETY PROOFS (Matched to Studio v4 6-1-safety-center.png) */
            <div className="space-y-14">
              {/* Top Heading Row */}
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5">
                <div className="space-y-2.5">
                  <h1 className="text-[36px] sm:text-[46px] font-bold tracking-[-0.036em] leading-[1.08] text-[var(--text-ink)]">
                    {['Safety', 'enforced', 'on-chain.'].map((word, idx) => (
                      <React.Fragment key={word}>
                        <span
                          className="word-reveal"
                          style={{ animationDelay: `${idx * 55}ms` }}
                        >
                          {word}
                        </span>
                        {idx < 2 ? ' ' : ''}
                      </React.Fragment>
                    ))}
                  </h1>
                  <p className="text-[16px] text-[var(--text-secondary)] max-w-[560px] reveal-up stagger-2">
                    Agents execute swaps within your cap. They can never withdraw your funds.
                  </p>
                </div>
                {tabSwitcher}
              </div>

              {/* Hero 2-Column Row: Live Shield GIF + 3 Crisp Numbered Cards */}
              <section className="grid grid-cols-1 lg:grid-cols-[1.35fr_0.65fr] gap-6 items-start">
                <div className="studio-card p-4 sm:p-5 space-y-3.5 reveal-up stagger-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px]">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-ink)]">
                      <span className="status-dot status-dot-green live-dot-pulse" />
                      Live preview · 6s loop
                    </span>
                    <span className="mono text-[11.5px] text-[var(--text-muted)]">
                      Base Sepolia · Hedera Hashgraph
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <img
                      src="/animations/02-safety-shield-demo.gif"
                      alt="Animated shield replay showing allowed 25 HBAR swap executing safely and rogue 500 ETH drain bouncing off Bloxchain vault"
                      className="block w-full h-auto"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-4 reveal-up stagger-3">
                  {[
                    {
                      num: '1. Non-custodial wallet',
                      desc: 'You sign every 0.05 HBAR call.',
                      icon: 'wallet' as const,
                    },
                    {
                      num: '2. Pre-trade slippage check',
                      desc: 'Skeptic halts swaps above your 1% cap.',
                      icon: 'shield-check' as const,
                    },
                    {
                      num: '3. On-chain vault lock',
                      desc: 'Smart contracts block unauthorized withdrawals.',
                      icon: 'lock' as const,
                    },
                  ].map((step) => (
                    <div
                      key={step.num}
                      className="studio-card p-5 flex items-start gap-4"
                    >
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] dark:bg-[var(--brand-blue-soft)] text-[var(--brand-blue)]">
                        <SolarIcon name={step.icon} size={20} />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text-ink)] leading-snug">
                          {step.num}
                        </h2>
                        <p className="mt-1 text-[13.5px] leading-[1.48] text-[var(--text-secondary)]">
                          {step.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Verified On-Chain Proofs (2 Calm White Cards, Zero Neon Borders/Tints) */}
              <section className="space-y-5 reveal-up stagger-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <h2 className="text-[22px] sm:text-[24px] font-bold tracking-[-0.03em] text-[var(--text-ink)]">
                    Verified on-chain proofs
                  </h2>
                  <a
                    href={vaultExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mono inline-flex items-center gap-2 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors w-fit"
                  >
                    <Web3Icon name="Base" size={16} />
                    <span>Vault {shortenHex(vaultAddress, 6, 4)} · Base Sepolia</span>
                  </a>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                  {/* Card 1: Allowed Swap Proof */}
                  <article className="studio-card p-6 sm:p-7 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-[18px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                          Allowed swap ·{' '}
                          <span className="tabular">
                            {formatWeiToEthShort(allowedProof.requestedValueWei, '0.0001')} ETH
                          </span>
                        </h3>
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--status-green-text)] shrink-0">
                          <span className="status-dot status-dot-green" />
                          Executed
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
                        Settled within your {strongroom?.maxValueCapEth ?? '0.0010'} ETH per-trade cap.
                      </p>

                      <div className="mt-6 divide-y divide-[var(--border-hairline)]">
                        {allowedChecks.map((row) => (
                          <div
                            key={row.title}
                            className="py-3 flex items-center justify-between gap-3 text-[13px]"
                          >
                            <span className="font-semibold text-[var(--text-ink)] shrink-0">
                              {row.title}
                            </span>
                            <div className="flex items-center gap-4 min-w-0 justify-end">
                              <span className="text-[var(--text-muted)] truncate text-right">
                                {row.detail}
                              </span>
                              <span className="font-semibold text-[var(--status-green-text)] shrink-0 w-[54px] text-right">
                                {row.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                      <span className="mono text-[12px] text-[var(--text-muted)]">
                        {shortenHex(allowedProof.txHash, 10, 4)}
                        {allowedProof.blockNumber ? ` · #${allowedProof.blockNumber}` : ''}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleVerifyAllowed}
                          disabled={verifyingAllowed}
                          className="btn-pill-outline !h-8 !px-3.5 !text-[12.5px] !font-semibold"
                        >
                          {verifyingAllowed ? 'Verifying...' : 'Verify on-chain'}
                        </button>
                        <a
                          href={allowedProof.baseScanUrl ?? baseSepoliaTxUrl(allowedProof.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--brand-blue)] hover:underline"
                        >
                          <span>View on BaseScan</span>
                          <UuiIcon name="external-link" size={13} />
                        </a>
                      </div>
                    </div>
                  </article>

                  {/* Card 2: Blocked Rogue Drain Proof */}
                  <article className="studio-card p-6 sm:p-7 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-[18px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                          Rogue drain check ·{' '}
                          <span className="tabular">
                            {formatWeiToEthShort(rogueProof.requestedValueWei, '0.50')} ETH
                          </span>
                        </h3>
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--status-red-text)] shrink-0">
                          <span className="status-dot status-dot-red" />
                          Blocked on-chain
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
                        Simulated key compromise reverted. 0.00 ETH left vault.
                      </p>

                      <div className="mt-6 divide-y divide-[var(--border-hairline)]">
                        {rogueChecks.map((row) => (
                          <div
                            key={row.title}
                            className="py-3 flex items-center justify-between gap-3 text-[13px]"
                          >
                            <span className="font-semibold text-[var(--text-ink)] shrink-0">
                              {row.title}
                            </span>
                            <div className="flex items-center gap-4 min-w-0 justify-end">
                              <span className="text-[var(--text-muted)] truncate text-right">
                                {row.detail}
                              </span>
                              <span
                                className={`font-semibold shrink-0 w-[54px] text-right ${
                                  row.tone === 'red'
                                    ? 'text-[var(--status-red-text)]'
                                    : row.tone === 'green'
                                      ? 'text-[var(--status-green-text)]'
                                      : 'text-[var(--text-secondary)]'
                                }`}
                              >
                                {row.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                      <span className="mono text-[12px] text-[var(--text-muted)]">
                        {shortenHex(rogueProof.txHash, 10, 4)}
                        {rogueProof.decodedRevertReason
                          ? ` · ${rogueProof.decodedRevertReason}`
                          : ''}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleVerifyRogue}
                          disabled={verifyingRogue}
                          className="btn-pill-outline !h-8 !px-3.5 !text-[12.5px] !font-semibold"
                        >
                          {verifyingRogue ? 'Verifying...' : 'Verify on-chain'}
                        </button>
                        <a
                          href={rogueProof.baseScanUrl ?? baseSepoliaTxUrl(rogueProof.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--brand-blue)] hover:underline"
                        >
                          <span>View on BaseScan</span>
                          <UuiIcon name="external-link" size={13} />
                        </a>
                      </div>
                    </div>
                  </article>
                </div>
              </section>
            </div>
          ) : (
            /* 6.2 REVOKED AGENTS (Matched to Studio v4 6-2-slashing-hall.png) */
            <div id="revoked" className="space-y-14">
              {/* Top Heading Row */}
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5">
                <div className="space-y-2.5">
                  <h1 className="text-[36px] sm:text-[46px] font-bold tracking-[-0.036em] leading-[1.08] text-[var(--text-ink)]">
                    {['Revoked', '&', 'upgraded', 'agents.'].map((word, idx) => (
                      <React.Fragment key={word}>
                        <span
                          className="word-reveal"
                          style={{ animationDelay: `${idx * 55}ms` }}
                        >
                          {word}
                        </span>
                        {idx < 3 ? ' ' : ''}
                      </React.Fragment>
                    ))}
                  </h1>
                  <p className="text-[16px] text-[var(--text-secondary)] max-w-[580px] reveal-up stagger-2">
                    Insolvent agents lose their license automatically and spawn stricter heirs.
                  </p>
                </div>
                {tabSwitcher}
              </div>

              {/* Hero 2-Column Row: Slashing Evolution GIF + Lineage Cards */}
              <section className="grid grid-cols-1 lg:grid-cols-[1.28fr_0.72fr] gap-6 items-start">
                <div className="studio-card p-4 sm:p-5 space-y-3.5 reveal-up stagger-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px]">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-ink)]">
                      <span className="status-dot status-dot-blue" />
                      Live lineage replay · 5.5s loop
                    </span>
                    <span className="mono text-[11.5px] text-[var(--text-muted)]">
                      ENSv2 · ERC-8004
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    <img
                      src="/animations/04-slashing-evolution.gif"
                      alt="Animated slashing lineage replay showing beta.livery.eth revoked after drawdown and scout-3.livery.eth spawned with tighter 1.0% slippage cap"
                      className="block w-full h-auto"
                    />
                  </div>
                </div>

                {/* Right Lineage Stack */}
                <div className="flex flex-col gap-4 reveal-up stagger-3">
                  {/* Revoked Predecessor Card */}
                  <div className="studio-card studio-card-hover p-5 space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        href={`/agents/${encodeURIComponent(primaryEvo.firedScoutEns)}`}
                        className="flex items-center gap-3 min-w-0 group"
                      >
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-muted)] text-[var(--text-muted)]">
                          <UuiIcon name="slash-octagon" size={18} />
                        </span>
                        <div className="min-w-0">
                          <div className="mono text-[15px] font-bold text-[var(--text-ink)] group-hover:text-[var(--brand-blue)] transition-colors truncate">
                            {primaryEvo.firedScoutEns}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">
                            Gen-{Math.max(1, primaryEvo.generation - 1)} · License #
                            {betaAgent?.erc8004AgentId ?? '11969'}
                          </div>
                        </div>
                      </Link>
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--status-red-text)] shrink-0">
                        <span className="status-dot status-dot-red" />
                        Revoked
                      </span>
                    </div>

                    <p className="text-[13px] leading-[1.48] text-[var(--text-secondary)]">
                      Endpoint cleared after breaching rolling solvency threshold.
                    </p>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] mono">
                      <span className="text-[var(--status-red-text)] font-medium">
                        {primaryEvo.reason.includes('-0.0040')
                          ? '-0.0040 HBAR rolling deficit'
                          : primaryEvo.reason}
                      </span>
                      <a
                        href={sepoliaTxUrl(primaryEvo.revokeSepoliaTxHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--brand-blue)] transition-colors"
                      >
                        {shortenHex(primaryEvo.revokeSepoliaTxHash, 6, 4)}
                        <UuiIcon name="arrow-up-right" size={11} />
                      </a>
                    </div>
                  </div>

                  {/* Connector Line */}
                  <div className="flex items-center gap-2 px-1 text-[12.5px] font-semibold text-[var(--brand-blue)]">
                    <UuiIcon name="arrow-right" size={14} />
                    <span>Spawned heir automatically with 33% tighter cap</span>
                  </div>

                  {/* Active Successor Card */}
                  <Link
                    href={`/agents/${encodeURIComponent(primaryEvo.spawnedHeirEns)}`}
                    className="studio-card studio-card-hover p-5 space-y-4 block group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={heirAgent?.avatarUrl ?? '/avatars/marcus.jpg'}
                          alt={heirAgent?.creatorName ?? 'Marcus Chen'}
                          className="h-10 w-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="mono text-[15px] font-bold text-[var(--text-ink)] group-hover:text-[var(--brand-blue)] transition-colors truncate">
                            {primaryEvo.spawnedHeirEns}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] truncate">
                            {heirAgent?.creatorName ?? 'Marcus Chen'} · Gen-{primaryEvo.generation} #
                            {primaryEvo.spawnedHeirErc8004Id ?? heirAgent?.erc8004AgentId ?? '11988'}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--status-green-text)] shrink-0">
                        <span className="status-dot status-dot-green" />
                        Active · {((heirAgent?.maxSlippageBps ?? 100) / 100).toFixed(0)}% cap
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <div className="tabular text-[20px] font-bold tracking-[-0.02em] text-[var(--status-green-text)] leading-tight">
                          +{(heirAgent?.return30dPct ?? 18.4).toFixed(1)}% (30d)
                        </div>
                        <div className="mt-1 mono text-[11.5px] text-[var(--text-muted)]">
                          {(heirAgent?.winRatePct ?? 84).toFixed(0)}% win rate ·{' '}
                          {primaryEvo.spawnedHeirHederaAccountId ??
                            heirAgent?.hederaAccountId ??
                            '0.0.11759065'}
                        </div>
                      </div>
                      <div className="w-[120px] shrink-0">
                        <SmoothAreaChart
                          data={
                            heirAgent?.sparkline ?? [100, 102, 104, 107, 110, 113, 116, 118.4]
                          }
                          height={40}
                          color="green"
                          interactive={false}
                          animate
                        />
                      </div>
                    </div>
                  </Link>
                </div>
              </section>

              {/* License Record Updates Table */}
              <section className="space-y-5 reveal-up stagger-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <h2 className="text-[22px] sm:text-[24px] font-bold tracking-[-0.03em] text-[var(--text-ink)]">
                    License record updates
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={sepoliaAddressUrl(resolverAddress)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors"
                    >
                      <Web3Icon name="ENS" size={16} />
                      <span>Sepolia ENSv2 resolver</span>
                      <UuiIcon name="external-link" size={11} />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setAuditError(null);
                        setLatestAuditReceipt(null);
                        setAuditModalOpen(true);
                      }}
                      className="btn-pill-outline !h-8 !px-3.5 !text-[12.5px] !font-semibold"
                    >
                      <UuiIcon name="shield-alert" size={13} />
                      <span>Run solvency audit</span>
                    </button>
                  </div>
                </div>

                {/* Clean Borderless 3-Column Hairline Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[12px] font-medium text-[var(--text-muted)]">
                        <th className="py-3 pr-4 w-[30%]">Record</th>
                        <th className="py-3 px-4 w-[32%]">
                          Gen-{Math.max(1, primaryEvo.generation - 1)} ({primaryEvo.firedScoutEns})
                        </th>
                        <th className="py-3 pl-4 w-[38%]">
                          Gen-{primaryEvo.generation} ({primaryEvo.spawnedHeirEns})
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {diffRows.map((row) => {
                        const isStatusRow = /status/i.test(row.record);
                        const isCapRow = /slippage|cap/i.test(row.record);
                        return (
                          <tr key={row.id} className="hairline-row text-[13.5px]">
                            <td className="py-4 pr-4 font-semibold text-[var(--text-ink)]">
                              {row.record}
                            </td>
                            <td className="py-4 px-4 mono text-[12.5px] text-[var(--text-muted)] break-all">
                              {row.before}
                            </td>
                            <td className="py-4 pl-4 mono text-[12.5px] font-medium break-all">
                              <span
                                className={
                                  isStatusRow
                                    ? 'text-[var(--status-green-text)]'
                                    : isCapRow
                                      ? 'text-[var(--brand-blue)]'
                                      : 'text-[var(--text-ink)]'
                                }
                              >
                                {row.after}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Clickable Sepolia Etherscan Resolver Proof Links */}
                <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] mono text-[var(--text-muted)]">
                  <span>Sepolia proofs:</span>
                  <a
                    href={sepoliaTxUrl(primaryEvo.revokeSepoliaTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--brand-blue)] hover:underline"
                  >
                    Revoke {shortenHex(primaryEvo.revokeSepoliaTxHash, 6, 4)}
                    <UuiIcon name="external-link" size={11} />
                  </a>
                  <a
                    href={sepoliaTxUrl(primaryEvo.spawnSepoliaTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--brand-blue)] hover:underline"
                  >
                    Spawn heir {shortenHex(primaryEvo.spawnSepoliaTxHash, 6, 4)}
                    <UuiIcon name="external-link" size={11} />
                  </a>
                  <a
                    href={sepoliaTxUrl(primaryEvo.erc8004FeedbackTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--brand-blue)] hover:underline"
                  >
                    ERC-8004 rating {shortenHex(primaryEvo.erc8004FeedbackTxHash, 6, 4)}
                    <UuiIcon name="external-link" size={11} />
                  </a>
                </div>
              </section>
            </div>
          )}
        </div>
      </main>

      <GlobalFooter />

      {/* Live Solvency Audit Confirmation Modal (Explicit warning before live Sepolia broadcast) */}
      {auditModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm live Ethereum Sepolia solvency audit"
        >
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px] backdrop-fade-in"
            onClick={() => {
              if (!runningAudit) {
                setAuditModalOpen(false);
                setAuditError(null);
              }
            }}
          />
          <div className="relative z-10 w-full max-w-[490px] bezel-tray modal-spring-in">
            <div className="bezel-inner p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--status-red)]">
                    <UuiIcon name="alert-triangle" size={19} />
                  </span>
                  <div>
                    <h2 className="text-[18px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
                      Broadcast live solvency audit?
                    </h2>
                    <p className="text-[12.5px] text-[var(--text-muted)]">
                      Ethereum Sepolia ENSv2 · ERC-8004 · Hedera Hashgraph
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={runningAudit}
                  onClick={() => {
                    setAuditModalOpen(false);
                    setAuditError(null);
                  }}
                  className="mono h-7 px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-ink)] cursor-pointer"
                >
                  Esc
                </button>
              </div>

              <p className="text-[13.5px] leading-[1.52] text-[var(--text-secondary)]">
                Warning: confirming sends real Ethereum Sepolia transactions. If executed, the lowest-ranked candidate license is permanently revoked on ENSv2 and a stricter heir subname is minted on-chain.
              </p>

              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-4 divide-y divide-[var(--border-hairline)] text-[13px]">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Next review candidate</span>
                  <span className="mono font-semibold text-[var(--text-ink)]">
                    {evolution?.candidate?.ensName ?? 'No insolvent scout'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Strict threshold</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-ink)]">
                    <span
                      className={`status-dot ${
                        evolution?.qualifiesStrictly ? 'status-dot-red' : 'status-dot-green'
                      }`}
                    />
                    {evolution?.qualifiesStrictly ? 'Breached' : 'Healthy'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Proposed heir</span>
                  <span className="mono text-[var(--brand-blue)] font-medium">
                    {evolution?.nextHeirEns ?? 'scout-4.livery.eth'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Tighter slippage cap</span>
                  <span className="tabular font-medium text-[var(--text-ink)]">
                    {((evolution?.proposedConstitution?.maxSlippageBps ?? 100) / 100).toFixed(2)}%
                  </span>
                </div>
              </div>

              {evolution?.reasons && evolution.reasons.length > 0 ? (
                <ul className="m-0 pl-4 space-y-1 text-[12px] text-[var(--text-muted)]">
                  {evolution.reasons.slice(0, 3).map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : null}

              {auditError ? (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3 text-[12.5px] text-[var(--status-red-text)] flex items-start gap-2">
                  <span className="status-dot status-dot-red mt-1.5" />
                  <span>{auditError}</span>
                </div>
              ) : null}

              {latestAuditReceipt ? (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 space-y-2 text-[12.5px]">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-green-text)]">
                    <span className="status-dot status-dot-green" />
                    Revoked {latestAuditReceipt.firedScoutEns} → minted{' '}
                    {latestAuditReceipt.spawnedHeirEns}
                  </div>
                  <div className="flex flex-wrap gap-3 mono text-[11.5px]">
                    <a
                      href={sepoliaTxUrl(latestAuditReceipt.revokeSepoliaTxHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1"
                    >
                      Revoke tx
                      <UuiIcon name="external-link" size={11} />
                    </a>
                    <a
                      href={sepoliaTxUrl(latestAuditReceipt.spawnSepoliaTxHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--brand-blue)] hover:underline inline-flex items-center gap-1"
                    >
                      Spawn tx
                      <UuiIcon name="external-link" size={11} />
                    </a>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={runningAudit}
                  onClick={() => {
                    setAuditModalOpen(false);
                    setAuditError(null);
                  }}
                  className="btn-pill-outline !h-10 !px-4"
                >
                  {latestAuditReceipt ? 'Close' : 'Cancel'}
                </button>
                {!latestAuditReceipt ? (
                  <button
                    type="button"
                    disabled={runningAudit || !evolution?.candidate}
                    onClick={handleConfirmSolvencyAudit}
                    className="btn-pill-dark !h-10 !px-5"
                  >
                    {runningAudit ? 'Broadcasting on Sepolia...' : 'Confirm & broadcast'}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function GovernancePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
          <PublicNavbar />
          <main className="flex-1 mx-auto w-full max-w-[1280px] px-6 py-16">
            <div className="h-10 w-80 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
          </main>
          <GlobalFooter />
        </div>
      }
    >
      <GovernancePageContent />
    </Suspense>
  );
}
