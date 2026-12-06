'use client';

import { useState } from 'react';
import { ExternalLink, ShieldCheck, Terminal } from 'lucide-react';
import {
  formatHbar,
  hashScanAccountUrl,
  hashScanTopicUrl,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import type { LedgerSummaryResponse } from '../lib/api-client';

interface CountingHouseViewProps {
  ledger: LedgerSummaryResponse | null;
  onInspectWire: (round: RoundAuditBundle) => void;
  onProbeLive402: () => void;
}

export function CountingHouseView({
  ledger,
  onInspectWire,
  onProbeLive402,
}: CountingHouseViewProps) {
  const defaultTab =
    (ledger?.audited.roundCount ?? 0) > 0 ? 'audited' : 'sandbox';
  const [tab, setTab] = useState<'audited' | 'sandbox'>(defaultTab);

  const isAudited = tab === 'audited';
  const rounds = isAudited
    ? (ledger?.audited.rounds ?? [])
    : (ledger?.sandbox.rounds ?? []);
  const hcsMessages = isAudited
    ? (ledger?.audited.hcsMessages ?? [])
    : (ledger?.sandbox.hcsMessages ?? []);

  const revTiny = BigInt(
    isAudited
      ? (ledger?.audited.grossRevenueTinybars ?? '0')
      : (ledger?.sandbox.grossRevenueTinybars ?? '0'),
  );
  const subTiny = BigInt(
    isAudited
      ? (ledger?.audited.totalSubcontractCostTinybars ?? '0')
      : (ledger?.sandbox.totalSubcontractCostTinybars ?? '0'),
  );
  const netTiny = BigInt(
    isAudited
      ? (ledger?.audited.netProfitTinybars ?? '0')
      : (ledger?.sandbox.netProfitTinybars ?? '0'),
  );
  const marginPct = isAudited
    ? (ledger?.audited.netMarginPct ?? 0)
    : (ledger?.sandbox.netMarginPct ?? 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Strict separation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex p-0.5 rounded-lg text-[13px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => setTab('audited')}
            className="px-3.5 py-1.5 rounded-md font-medium cursor-pointer flex items-center gap-2"
            style={{
              backgroundColor: isAudited ? 'var(--bg-raised)' : 'transparent',
              color: isAudited ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <span className="status-dot" style={{ backgroundColor: 'var(--positive)' }} />
            Audited external ({ledger?.audited.roundCount ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('sandbox')}
            className="px-3.5 py-1.5 rounded-md font-medium cursor-pointer flex items-center gap-2"
            style={{
              backgroundColor: !isAudited ? 'var(--bg-raised)' : 'transparent',
              color: !isAudited ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <span className="status-dot" style={{ backgroundColor: 'var(--warning)' }} />
            Isolated judge sandbox ({ledger?.sandbox.roundCount ?? 0})
          </button>
        </div>

        <button
          type="button"
          onClick={onProbeLive402}
          className="livery-btn-secondary"
        >
          <Terminal size={14} />
          <span>Test live HTTP 402 challenge</span>
        </button>
      </div>

      {/* 3-metric cashflow strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="livery-card p-5">
          <span className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            Gross x402 revenue
          </span>
          <div className="mono text-[26px] font-semibold mt-1">
            {formatHbar(revTiny, { signed: revTiny > 0n })}
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {revTiny.toString()} tinybars
          </span>
        </div>
        <div className="livery-card p-5">
          <span className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            Subcontract payouts (Scouts + Skeptic)
          </span>
          <div className="mono text-[26px] font-semibold mt-1">
            -{formatHbar(subTiny)}
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {subTiny.toString()} tinybars
          </span>
        </div>
        <div className="livery-card p-5">
          <span className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            Net operating profit
          </span>
          <div
            className="mono text-[26px] font-semibold mt-1"
            style={{ color: netTiny >= 0n ? 'var(--positive)' : 'var(--negative)' }}
          >
            {formatHbar(netTiny, { signed: true })}
          </div>
          <span className="mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {marginPct.toFixed(1)}% net margin · Reserve{' '}
            {isAudited
              ? `${(ledger?.audited.deskBalanceHbar ?? 0).toFixed(4)} HBAR`
              : `${(ledger?.sandbox.sandboxDeskBalanceHbar ?? 0).toFixed(4)} HBAR`}
          </span>
        </div>
      </div>

      {/* Anti-self-payment isolation banner */}
      <div
        className="px-4 py-3 rounded-lg flex flex-wrap items-center justify-between gap-3 text-[13px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <ShieldCheck
            size={16}
            style={{ color: isAudited ? 'var(--positive)' : 'var(--warning)' }}
          />
          <span style={{ color: 'var(--text-secondary)' }}>
            {isAudited
              ? 'Pre-settle HTTP 403 SelfPaymentForbidden firewall active on /api/x402/market-call — internal, operator, and sandbox accounts can never settle into the audited ledger.'
              : 'Sandbox ledger uses isolated caller & desk wallets and logs exclusively to its own HCS topic so judge demos never pollute external counterparty P&L.'}
          </span>
        </div>
        {ledger && (
          <a
            href={hashScanTopicUrl(
              isAudited ? ledger.audited.hcsLedgerTopicId : ledger.sandbox.hcsTopicId,
            )}
            target="_blank"
            rel="noreferrer"
            className="mono text-[12px] hover:underline inline-flex items-center gap-1 shrink-0"
            style={{ color: 'var(--accent-brass)' }}
          >
            Topic {isAudited ? ledger.audited.hcsLedgerTopicId : ledger.sandbox.hcsTopicId}{' '}
            <ExternalLink size={11} />
          </a>
        )}
      </div>

      {/* Round transaction table (Uniswap-inspired spacious rows) */}
      <section className="livery-card p-5 flex flex-col gap-3">
        <h2 className="text-[15.5px] font-semibold tracking-tight">
          {isAudited ? 'Audited external counterparty calls' : 'Isolated sandbox demo rounds'}
        </h2>

        {rounds.length === 0 ? (
          <div className="py-10 text-center flex flex-col items-center gap-2">
            <p className="text-[14px] font-medium">
              {isAudited
                ? 'Awaiting first independent external buyer call'
                : 'No sandbox rounds run yet'}
            </p>
            <p className="text-[13px] max-w-lg" style={{ color: 'var(--text-secondary)' }}>
              {isAudited
                ? 'Zero self-funded calls have been allowed onto this ledger. Switch to the Isolated judge sandbox tab to inspect verified live rounds, or run scripts/external-buyer.mjs from any independent Hedera testnet wallet.'
                : 'Click Run Sandbox Round in the top bar to execute a full 6-stage x402 settlement.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr
                  className="text-[11.5px]"
                  style={{
                    color: 'var(--text-muted)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <th className="pb-2.5 pr-4 font-medium">Time</th>
                  <th className="pb-2.5 pr-4 font-medium">Round</th>
                  <th className="pb-2.5 pr-4 font-medium">Payer</th>
                  <th className="pb-2.5 pr-4 font-medium">Revenue</th>
                  <th className="pb-2.5 pr-4 font-medium">Bot cost</th>
                  <th className="pb-2.5 pr-4 font-medium text-right">Net profit</th>
                  <th className="pb-2.5 pr-4 font-medium">HCS seq</th>
                  <th className="pb-2.5 font-medium text-right">Proof</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((r) => {
                  const botCost =
                    BigInt(r.cashflow.totalScoutPayoutsTinybars) +
                    BigInt(r.cashflow.skepticFeeTinybars);
                  return (
                    <tr
                      key={r.roundId}
                      className="h-[48px]"
                      style={{ borderBottom: '1px solid var(--border-subtle)' }}
                    >
                      <td className="pr-4 mono text-[12px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {new Date(r.completedAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="pr-4 mono font-medium whitespace-nowrap">
                        #{String(r.roundNumber).padStart(2, '0')}
                      </td>
                      <td className="pr-4 mono text-[12.5px] whitespace-nowrap">
                        <a
                          href={hashScanAccountUrl(r.x402Handshake.payerAccountId)}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline inline-flex items-center gap-1"
                        >
                          {r.x402Handshake.payerAccountId} <ExternalLink size={10} />
                        </a>
                      </td>
                      <td className="pr-4 mono whitespace-nowrap">
                        +{formatHbar(BigInt(r.cashflow.grossRevenueTinybars))}
                      </td>
                      <td className="pr-4 mono whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        -{formatHbar(botCost)}
                      </td>
                      <td
                        className="pr-4 mono text-right font-semibold whitespace-nowrap"
                        style={{ color: 'var(--positive)' }}
                      >
                        {formatHbar(BigInt(r.cashflow.netOperatingProfitTinybars), { signed: true })}
                      </td>
                      <td className="pr-4 mono text-[12px] whitespace-nowrap">
                        <a
                          href={r.execution.hcsLedgerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          #{r.execution.hcsLedgerSeq}
                        </a>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectWire(r)}
                          className="text-[12.5px] font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--accent-brass)' }}
                        >
                          Wire drawer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* HCS Mirror Node message stream */}
      {hcsMessages.length > 0 && (
        <section className="livery-card p-5 flex flex-col gap-3">
          <h3 className="text-[14.5px] font-semibold">
            Hedera Consensus Service (HCS) live receipts ({hcsMessages.length})
          </h3>
          <div className="flex flex-col gap-2">
            {hcsMessages.slice(0, 6).map((msg) => (
              <div
                key={`${msg.topicId}-${msg.sequenceNumber}`}
                className="px-3.5 py-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[12px] mono"
                style={{
                  backgroundColor: 'var(--bg-raised)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span style={{ color: 'var(--accent-brass)' }}>seq #{msg.sequenceNumber}</span>
                  <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                    {String(msg.envelope.event ?? 'livery.hcs.v1')} ·{' '}
                    {String(msg.envelope.roundId ?? '')}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    style={{
                      color:
                        msg.consensusStatus === 'MIRROR_INDEXED'
                          ? 'var(--positive)'
                          : 'var(--warning)',
                    }}
                  >
                    {msg.consensusStatus === 'MIRROR_INDEXED' ? 'Indexed' : 'Finalized'}
                  </span>
                  <a
                    href={msg.hashScanTxUrl ?? msg.hashScanTopicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline inline-flex items-center gap-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    HashScan <ExternalLink size={10} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
