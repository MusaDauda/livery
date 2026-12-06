'use client';

import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { shortenHex, type VaultGuardrailReceipt } from '@livery/shared/browser';
import type { StrongroomStatusResponse } from '../lib/api-client';

interface StrongroomViewProps {
  vault: StrongroomStatusResponse | null;
  runningAllowed: boolean;
  runningRogue: boolean;
  onTestAllowed: () => void;
  onTestRogue: () => void;
}

function ProofCard({
  title,
  subtitle,
  receipt,
  variant,
  loading,
  buttonLabel,
  onAction,
}: {
  title: string;
  subtitle: string;
  receipt: VaultGuardrailReceipt | null;
  variant: 'allowed' | 'blocked';
  loading: boolean;
  buttonLabel: string;
  onAction: () => void;
}) {
  const isAllowed = variant === 'allowed';
  const accent = isAllowed ? 'var(--positive)' : 'var(--negative)';
  const softBg = isAllowed ? 'var(--positive-soft)' : 'var(--negative-soft)';

  return (
    <section
      className="livery-card p-6 flex flex-col justify-between gap-5"
      style={{
        borderColor: isAllowed ? 'var(--border-subtle)' : 'rgba(239, 68, 68, 0.28)',
      }}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {isAllowed ? (
              <ShieldCheck size={20} className="shrink-0 mt-0.5" style={{ color: accent }} />
            ) : (
              <ShieldAlert size={20} className="shrink-0 mt-0.5" style={{ color: accent }} />
            )}
            <div>
              <h3 className="text-[16px] font-semibold tracking-tight">{title}</h3>
              <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {subtitle}
              </p>
            </div>
          </div>
          {receipt && (
            <span
              className="mono text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap"
              style={{ backgroundColor: softBg, color: accent }}
            >
              {isAllowed ? 'EXECUTED' : 'Blocked on-chain'}
            </span>
          )}
        </div>

        {/* Layer 1: 3-Rule Pre-Flight Policy Matrix */}
        {receipt && receipt.preFlightChecks.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
              Layer 1 — Pre-flight policy checks
            </span>
            {receipt.preFlightChecks.map((chk) => (
              <div
                key={chk.rule}
                className="px-3 py-2.5 rounded-lg flex items-start justify-between gap-3 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--bg-raised)',
                  border: `1px solid ${chk.passed ? 'var(--border-subtle)' : 'rgba(239,68,68,0.32)'}`,
                }}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {chk.passed ? (
                    <CheckCircle2
                      size={14}
                      className="shrink-0 mt-0.5"
                      style={{ color: 'var(--positive)' }}
                    />
                  ) : (
                    <XCircle
                      size={14}
                      className="shrink-0 mt-0.5"
                      style={{ color: 'var(--negative)' }}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium">{chk.label}</div>
                    <div
                      className="mono text-[11px] break-all"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {chk.actual}
                    </div>
                  </div>
                </div>
                {chk.failureReason && (
                  <span
                    className="mono text-[11px] shrink-0"
                    style={{ color: 'var(--negative)' }}
                  >
                    {chk.failureReason}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Layer 2: Confirmed BaseScan receipt */}
        {receipt && (
          <div
            className="p-3.5 rounded-lg flex flex-col gap-1.5 text-[12px] mono"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-muted)' }}>Layer 2 — On-chain receipt</span>
              <span style={{ color: accent }}>{receipt.onChainOutcome}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-secondary)' }}>Tx hash</span>
              <a
                href={receipt.baseScanUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:underline inline-flex items-center gap-1"
                style={{ color: 'var(--accent-brass)' }}
              >
                {shortenHex(receipt.txHash, 10, 8)} <ExternalLink size={11} />
              </a>
            </div>
            {receipt.decodedRevertReason && (
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-secondary)' }}>Decoded revert</span>
                <span style={{ color: 'var(--negative)' }}>{receipt.decodedRevertReason}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-secondary)' }}>Block</span>
              <span>#{receipt.blockNumber ?? 'confirmed'}</span>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onAction}
        disabled={loading}
        className={isAllowed ? 'livery-btn-primary justify-center' : 'livery-btn-danger justify-center'}
      >
        {loading && <Loader2 size={14} className="animate-spin" />}
        <span>{loading ? 'Broadcasting on Base Sepolia...' : buttonLabel}</span>
      </button>
    </section>
  );
}

export function StrongroomView({
  vault,
  runningAllowed,
  runningRogue,
  onTestAllowed,
  onTestRogue,
}: StrongroomViewProps) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
        Treasury governance powered by{' '}
        <strong style={{ color: 'var(--text-primary)' }}>Bloxchain Protocol</strong> (
        <span className="mono">@bloxchain/sdk@2.0.2</span>) on Base Sepolia (
        <span className="mono">84532</span>). Cold{' '}
        <span className="mono">OWNER_ROLE</span> EIP-712 meta-transactions authorize execution while{' '}
        <span className="mono">GuardController</span> restricts calls strictly to{' '}
        <span className="mono">LiverySettlementVault.recordVerifiedTrade</span> under{' '}
        <span className="mono">0.0010 ETH</span>.
      </p>

      {/* Vault header architecture strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="livery-card p-4">
          <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Governed Account (BasicAccount)
          </span>
          <div className="mono text-[13px] font-semibold mt-1">
            {vault ? (
              <a
                href={vault.governedAccountExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:underline inline-flex items-center gap-1"
                style={{ color: 'var(--accent-brass)' }}
              >
                {shortenHex(vault.governedAccountAddress, 8, 6)} <ExternalLink size={11} />
              </a>
            ) : (
              'Loading...'
            )}
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            Balance {vault?.governedBalanceEth ?? '0.000000'} ETH
          </span>
        </div>

        <div className="livery-card p-4">
          <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Whitelisted target vault
          </span>
          <div className="mono text-[13px] font-semibold mt-1">
            {vault ? (
              <a
                href={vault.settlementVaultExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:underline inline-flex items-center gap-1"
              >
                {shortenHex(vault.settlementVaultAddress, 8, 6)} <ExternalLink size={11} />
              </a>
            ) : (
              'Loading...'
            )}
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            {vault?.recordedTradeCount ?? 0} verified trades logged
          </span>
        </div>

        <div className="livery-card p-4">
          <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Hard per-trade ETH cap
          </span>
          <div className="mono text-[18px] font-semibold mt-1" style={{ color: 'var(--positive)' }}>
            {vault?.maxValueCapEth ?? '0.001'} ETH
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            Selector {vault?.allowedSelector ?? '0x6583726c'}
          </span>
        </div>

        <div className="livery-card p-4">
          <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Isolated Desk Broadcaster
          </span>
          <div className="mono text-[13px] font-semibold mt-1">
            {vault?.deskBroadcasterAddress
              ? shortenHex(vault.deskBroadcasterAddress, 8, 6)
              : '—'}
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            Gas reserve {vault?.broadcasterBalanceEth ?? '0.000000'} ETH
          </span>
        </div>
      </div>

      {/* Dual side-by-side Green-Light vs Red-Light proof cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ProofCard
          title="Green-light approved settlement"
          subtitle="0.0001 ETH within cap to whitelisted LiverySettlementVault via signed OWNER + BROADCASTER meta-tx."
          receipt={vault?.latestAllowedVaultTx ?? null}
          variant="allowed"
          loading={runningAllowed}
          buttonLabel="Execute Approved Settlement"
          onAction={onTestAllowed}
        />
        <ProofCard
          title="Red-light rogue drain attack"
          subtitle="Simulates a prompt-injected bot attempting 0.5000 ETH (500× over cap) to unapproved 0x0000...dEaD."
          receipt={vault?.latestBlockedRogueTx ?? null}
          variant="blocked"
          loading={runningRogue}
          buttonLabel="Simulate Hacked Bot Attack"
          onAction={onTestRogue}
        />
      </div>
    </div>
  );
}
