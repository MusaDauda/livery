'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, ExternalLink, ShieldAlert } from 'lucide-react';
import {
  formatHbar,
  formatTokenAmount,
  hashScanAccountUrl,
  type AgentLiveryCard,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import type { LedgerSummaryResponse, StrongroomStatusResponse } from '../lib/api-client';
import type { ObservatoryView } from './SidebarNav';

interface OverviewViewProps {
  ledger: LedgerSummaryResponse | null;
  rounds: RoundAuditBundle[];
  cards: AgentLiveryCard[];
  vault: StrongroomStatusResponse | null;
  activeStage: number;
  runningRound: boolean;
  onNavigate: (view: ObservatoryView) => void;
  onInspectRound: (round: RoundAuditBundle) => void;
  onInspectWire: (round: RoundAuditBundle) => void;
}

type ChartScope = 'all' | 'unit';

interface CashPoint {
  label: string;
  subLabel: string;
  cumRevHbar: number;
  cumNetHbar: number;
  roundPayer: string;
  decision: string;
}

function buildCashflowSeries(rounds: RoundAuditBundle[], scope: ChartScope): CashPoint[] {
  if (scope === 'unit' || rounds.length === 0) {
    return [
      { label: 'Toll in', subLabel: 'External buyer via Blocky402', cumRevHbar: 0.05, cumNetHbar: 0.05, roundPayer: 'External x402', decision: 'APPROVED' },
      { label: 'Base RFP', subLabel: '2 active Scouts (0.0020 × 2)', cumRevHbar: 0.05, cumNetHbar: 0.046, roundPayer: 'Alpha & Beta', decision: 'APPROVED' },
      { label: 'Skeptic', subLabel: 'Pre-trade audit & HCS stamp', cumRevHbar: 0.05, cumNetHbar: 0.041, roundPayer: 'Skeptic', decision: 'APPROVED' },
      { label: 'Bounty', subLabel: 'Winning approved Scout only', cumRevHbar: 0.05, cumNetHbar: 0.025, roundPayer: 'Winner', decision: 'APPROVED' },
      { label: 'Net house', subLabel: 'After ~0.0020 HBAR fee (46%)', cumRevHbar: 0.05, cumNetHbar: 0.023, roundPayer: 'Desk reserve', decision: 'APPROVED' },
    ];
  }

  const ordered = [...rounds].reverse();
  let rev = 0;
  let net = 0;
  const pts: CashPoint[] = [
    { label: 'Start', subLabel: 'Genesis baseline', cumRevHbar: 0, cumNetHbar: 0, roundPayer: '—', decision: 'INIT' },
  ];
  for (const r of ordered) {
    rev += Number(BigInt(r.cashflow.grossRevenueTinybars)) / 1e8;
    net += Number(BigInt(r.cashflow.netOperatingProfitTinybars)) / 1e8;
    pts.push({
      label: `#${String(r.roundNumber).padStart(2, '0')}`,
      subLabel: r.mode === 'AUDITED_EXTERNAL' ? 'Audited external' : 'Isolated sandbox',
      cumRevHbar: Number(rev.toFixed(4)),
      cumNetHbar: Number(net.toFixed(4)),
      roundPayer: r.x402Handshake.payerAccountId,
      decision: r.skepticVerdict.decision,
    });
  }
  return pts;
}

export function OverviewView({
  ledger,
  rounds,
  cards,
  vault,
  activeStage,
  runningRound,
  onNavigate,
  onInspectRound,
  onInspectWire,
}: OverviewViewProps) {
  const [scope, setScope] = useState<ChartScope>('all');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const auditedCount = ledger?.audited.roundCount ?? 0;
  const sandboxCount = ledger?.sandbox.roundCount ?? 0;
  const latestRound = rounds[0] ?? null;

  const displayRevTiny =
    auditedCount > 0
      ? BigInt(ledger?.audited.grossRevenueTinybars ?? '0')
      : BigInt(ledger?.sandbox.grossRevenueTinybars ?? '0');
  const displayCostTiny =
    auditedCount > 0
      ? BigInt(ledger?.audited.totalSubcontractCostTinybars ?? '0')
      : BigInt(ledger?.sandbox.totalSubcontractCostTinybars ?? '0');
  const displayNetTiny =
    auditedCount > 0
      ? BigInt(ledger?.audited.netProfitTinybars ?? '0')
      : BigInt(ledger?.sandbox.netProfitTinybars ?? '0');
  const displayMarginPct =
    auditedCount > 0
      ? (ledger?.audited.netMarginPct ?? 0)
      : (ledger?.sandbox.netMarginPct ?? 0);

  const series = buildCashflowSeries(rounds, scope);
  const maxVal = Math.max(0.06, ...series.map((p) => Math.max(p.cumRevHbar, p.cumNetHbar))) * 1.15;
  const W = 640;
  const H = 186;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xAt = (i: number) =>
    series.length <= 1 ? padL : padL + (i / (series.length - 1)) * plotW;
  const yAt = (val: number) => padT + plotH - (val / maxVal) * plotH;

  const revPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.cumRevHbar).toFixed(1)}`)
    .join(' ');
  const netPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.cumNetHbar).toFixed(1)}`)
    .join(' ');
  const netArea = `${netPath} L ${xAt(series.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const activePoint = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];

  const steps = latestRound
    ? [
        `Buyer paid ${formatHbar(BigInt(latestRound.x402Handshake.settledTinybars))} via Blocky402`,
        `Resolved ENSv2 roster at Sepolia #${latestRound.sepoliaResolvedAtBlock}`,
        `Hired ${latestRound.proposals.length} rival Scouts via internal x402`,
        `Skeptic verdict: ${latestRound.skepticVerdict.decision === 'APPROVED' ? 'Approved all 3 checks' : 'Vetoed — slippage cap breached'}`,
        latestRound.execution.finalAction === 'SWAP_WHBAR_TO_SAUCE'
          ? `Swapped ${latestRound.execution.amountInHbar.toFixed(4)} HBAR → ${formatTokenAmount(latestRound.execution.amountOutSauce)} SAUCE`
          : `Circuit breaker preserved 0.2000 HBAR (HOLD_WHBAR)`,
        `Stamped HCS receipt #${latestRound.execution.hcsLedgerSeq}${latestRound.execution.bloxchainVaultTxHash ? ' & Bloxchain vault' : ''}`,
      ]
    : [
        'Accept 0.0500 HBAR toll via Blocky402',
        'Resolve live ENSv2 roster & constitution',
        'Subcontract Alpha & Beta Scouts via x402',
        'Skeptic audits prices & slippage ceiling',
        'Execute WHBAR → SAUCE swap on SaucerSwap',
        'Stamp HCS receipt & Bloxchain vault proof',
      ];

  const activeAgentCount = cards.filter((c) => c.status === 'ACTIVE_LIVERY').length;
  const lastAllowedEth = vault?.latestAllowedVaultTx
    ? Number(BigInt(vault.latestAllowedVaultTx.requestedValueWei)) / 1e18
    : 0.0001;
  const capPct = Math.min(100, Math.round((lastAllowedEth / 0.001) * 100));

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
        Self-funding trading guild where licensed AI agents sell verified market calls for{' '}
        <span className="mono font-medium" style={{ color: 'var(--text-primary)' }}>
          0.0500 HBAR
        </span>{' '}
        on Hedera&apos;s hashgraph distributed ledger, enforce Base Sepolia vault caps, and revoke
        any bot that loses money on Ethereum Sepolia ENSv2.
      </p>

      {/* Top asymmetric hero grid (1.62fr / 1fr) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.62fr_1fr] gap-5">
        {/* Left: Net house profit + interactive SVG cashflow chart */}
        <section className="livery-card p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[16px] font-semibold tracking-tight">Net house profit</h2>
              <span
                className="text-[12px] flex items-center gap-1.5"
                style={{ color: auditedCount > 0 ? 'var(--positive)' : 'var(--warning)' }}
              >
                <span
                  className="status-dot"
                  style={{
                    backgroundColor: auditedCount > 0 ? 'var(--positive)' : 'var(--warning)',
                  }}
                />
                {auditedCount > 0
                  ? `${auditedCount} audited external call${auditedCount === 1 ? '' : 's'}`
                  : `${sandboxCount} isolated sandbox call${sandboxCount === 1 ? '' : 's'}`}
              </span>
            </div>

            <div
              className="inline-flex p-0.5 rounded-lg text-[12px]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  setHoverIdx(null);
                }}
                className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                style={{
                  backgroundColor: scope === 'all' ? 'var(--bg-raised)' : 'transparent',
                  color: scope === 'all' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Cumulative rounds
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope('unit');
                  setHoverIdx(null);
                }}
                className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                style={{
                  backgroundColor: scope === 'unit' ? 'var(--bg-raised)' : 'transparent',
                  color: scope === 'unit' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                Per-call economics
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="mono text-[32px] font-semibold tracking-tight leading-none">
              {scope === 'unit'
                ? '+0.0230 HBAR'
                : formatHbar(displayNetTiny, { signed: true })}
            </span>
            <span className="mono text-[13px]" style={{ color: 'var(--positive)' }}>
              {scope === 'unit'
                ? '+0.0500 HBAR in'
                : `${formatHbar(displayRevTiny, { signed: true })} in`}
            </span>
            <span className="mono text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {scope === 'unit'
                ? '-0.0250 HBAR bots'
                : `-${formatHbar(displayCostTiny)} bots`}
            </span>
          </div>

          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {scope === 'unit'
              ? '50.0% gross margin (46.0% net after ~0.0020 HBAR consensus fee). Losing Scouts net -0.0020 HBAR per round after paying 0.0040 HBAR for live data.'
              : `${displayMarginPct.toFixed(1)}% realized net margin across recorded ${auditedCount > 0 ? 'audited external' : 'sandbox demo'} calls.`}
          </p>

          {/* Interactive SVG area/line chart */}
          <div className="relative mt-1">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-[186px] select-none"
              role="img"
              aria-label="Cumulative gross revenue versus net house profit chart in HBAR"
              onMouseLeave={() => setHoverIdx(null)}
            >
              <defs>
                <linearGradient id="liveryNetGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--positive)" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="var(--positive)" stopOpacity="0" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + plotH * (1 - t);
                const val = (maxVal * t).toFixed(3);
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      x2={W - padR}
                      y1={y}
                      y2={y}
                      stroke="var(--chart-grid)"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="10"
                      className="mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              <path d={netArea} fill="url(#liveryNetGrad)" />
              <path
                d={revPath}
                fill="none"
                stroke="var(--accent-brass)"
                strokeWidth="1.75"
                strokeDasharray={scope === 'unit' ? '4 4' : undefined}
              />
              <path d={netPath} fill="none" stroke="var(--positive)" strokeWidth="2.25" />

              {series.map((p, i) => {
                const cx = xAt(i);
                const cyNet = yAt(p.cumNetHbar);
                const cyRev = yAt(p.cumRevHbar);
                const isHover = hoverIdx === i;
                return (
                  <g key={p.label}>
                    {isHover && (
                      <line
                        x1={cx}
                        x2={cx}
                        y1={padT}
                        y2={padT + plotH}
                        stroke="var(--border-strong)"
                        strokeDasharray="3 3"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cyRev}
                      r={isHover ? 4.5 : 3}
                      fill="var(--accent-brass)"
                    />
                    <circle
                      cx={cx}
                      cy={cyNet}
                      r={isHover ? 5 : 3.5}
                      fill="var(--positive)"
                    />
                    <text
                      x={cx}
                      y={H - 8}
                      textAnchor="middle"
                      fill={isHover ? 'var(--text-primary)' : 'var(--text-muted)'}
                      fontSize="10.5"
                      className="mono"
                    >
                      {p.label}
                    </text>
                    <rect
                      x={cx - Math.max(18, plotW / Math.max(2, series.length) / 2)}
                      y={padT}
                      width={Math.max(36, plotW / Math.max(2, series.length))}
                      height={plotH + padB}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverIdx(i)}
                    />
                  </g>
                );
              })}
            </svg>

            {activePoint && (
              <div
                className="mt-2 px-3 py-2 rounded-lg flex flex-wrap items-center justify-between gap-3 text-[12px]"
                style={{
                  backgroundColor: 'var(--bg-raised)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <span className="font-medium">
                  {activePoint.label} —{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>{activePoint.subLabel}</span>
                </span>
                <div className="flex items-center gap-4 mono">
                  <span style={{ color: 'var(--accent-brass)' }}>
                    Revenue {activePoint.cumRevHbar.toFixed(4)} HBAR
                  </span>
                  <span style={{ color: 'var(--positive)' }}>
                    Net {activePoint.cumNetHbar.toFixed(4)} HBAR
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Latest market call 6-step pipeline */}
        <section className="livery-card p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold tracking-tight">Latest market call</h2>
              {latestRound && (
                <span className="flex items-center gap-1.5 text-[12px] mono">
                  <span
                    className="status-dot"
                    style={{
                      backgroundColor:
                        latestRound.skepticVerdict.decision === 'APPROVED'
                          ? 'var(--positive)'
                          : 'var(--warning)',
                    }}
                  />
                  #{String(latestRound.roundNumber).padStart(2, '0')}
                </span>
              )}
            </div>

            {latestRound ? (
              <div>
                <p className="text-[15px] font-semibold leading-snug">
                  {latestRound.skepticVerdict.decision === 'APPROVED'
                    ? `${latestRound.skepticVerdict.winningScoutEns}: buy SAUCE`
                    : `Skeptic paused trade — capital preserved`}
                </p>
                <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {latestRound.execution.finalAction === 'SWAP_WHBAR_TO_SAUCE'
                    ? `Swapped ${latestRound.execution.amountInHbar.toFixed(4)} HBAR for ${formatTokenAmount(latestRound.execution.amountOutSauce)} SAUCE via ${latestRound.execution.routerUsed}.`
                    : `${latestRound.skepticVerdict.reasonCode} (${latestRound.skepticVerdict.observedSlippageBps} bps vs ${latestRound.skepticVerdict.appliedMaxSlippageBps} bps limit).`}
                </p>
              </div>
            ) : (
              <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                Click <strong style={{ color: 'var(--text-primary)' }}>Run Sandbox Round</strong> to
                execute all 6 live multi-chain steps.
              </p>
            )}

            <ol className="flex flex-col gap-2.5 list-none p-0 m-0 mt-1">
              {steps.map((label, idx) => {
                const stepNum = idx + 1;
                const isDone = runningRound ? activeStage >= stepNum : Boolean(latestRound);
                const isCurrent = runningRound && activeStage === stepNum;
                const isVetoStep =
                  !runningRound &&
                  latestRound?.skepticVerdict.decision === 'VETOED' &&
                  (stepNum === 4 || stepNum === 5);

                return (
                  <li
                    key={stepNum}
                    className="flex items-start gap-2.5 text-[13px] leading-snug"
                    style={{
                      color: isDone ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {isVetoStep ? (
                      <ShieldAlert
                        size={15}
                        className="shrink-0 mt-0.5"
                        style={{ color: 'var(--warning)' }}
                      />
                    ) : isDone ? (
                      <CheckCircle2
                        size={15}
                        className="shrink-0 mt-0.5"
                        style={{ color: 'var(--positive)' }}
                      />
                    ) : (
                      <Clock
                        size={15}
                        className="shrink-0 mt-0.5"
                        style={{
                          color: isCurrent ? 'var(--accent-brass)' : 'var(--text-muted)',
                        }}
                      />
                    )}
                    <span>
                      <span className="mono text-[11.5px] mr-1.5" style={{ color: 'var(--text-muted)' }}>
                        {stepNum}.
                      </span>
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          <button
            type="button"
            onClick={() => {
              if (latestRound) onInspectRound(latestRound);
              onNavigate('trading');
            }}
            className="flex items-center justify-between text-[13px] font-medium pt-3 cursor-pointer"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              color: 'var(--accent-brass)',
            }}
          >
            <span>Inspect full debate on Trading Floor</span>
            <ArrowRight size={14} />
          </button>
        </section>
      </div>

      {/* Bottom asymmetric summary grid (1.35fr / 1fr) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5">
        {/* Recent x402 calls */}
        <section className="livery-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold tracking-tight">Recent x402 market calls</h2>
            <button
              type="button"
              onClick={() => onNavigate('counting')}
              className="text-[12.5px] font-medium flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--accent-brass)' }}
            >
              View ledger <ArrowRight size={13} />
            </button>
          </div>

          {rounds.length === 0 ? (
            <p className="text-[13px] py-6 text-center" style={{ color: 'var(--text-muted)' }}>
              No rounds recorded yet. Run a Sandbox Round or send an external x402 request.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr
                    className="text-[11.5px] font-medium"
                    style={{
                      color: 'var(--text-muted)',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <th className="pb-2 pr-3 font-medium">Round</th>
                    <th className="pb-2 pr-3 font-medium">Buyer</th>
                    <th className="pb-2 pr-3 font-medium">Outcome</th>
                    <th className="pb-2 pr-3 font-medium text-right">Net profit</th>
                    <th className="pb-2 font-medium text-right">Wire</th>
                  </tr>
                </thead>
                <tbody>
                  {rounds.slice(0, 5).map((r) => (
                    <tr
                      key={r.roundId}
                      className="h-[46px]"
                      style={{ borderBottom: '1px solid var(--border-subtle)' }}
                    >
                      <td className="pr-3 mono font-medium whitespace-nowrap">
                        #{String(r.roundNumber).padStart(2, '0')}{' '}
                        <span
                          className="text-[11px] font-normal"
                          style={{
                            color:
                              r.mode === 'AUDITED_EXTERNAL'
                                ? 'var(--positive)'
                                : 'var(--text-muted)',
                          }}
                        >
                          {r.mode === 'AUDITED_EXTERNAL' ? 'ext' : 'sbx'}
                        </span>
                      </td>
                      <td className="pr-3 mono text-[12.5px] whitespace-nowrap">
                        <a
                          href={hashScanAccountUrl(r.x402Handshake.payerAccountId)}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline inline-flex items-center gap-1"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {r.x402Handshake.payerAccountId}
                          <ExternalLink size={10} />
                        </a>
                      </td>
                      <td className="pr-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="status-dot"
                            style={{
                              backgroundColor:
                                r.skepticVerdict.decision === 'APPROVED'
                                  ? 'var(--positive)'
                                  : 'var(--warning)',
                            }}
                          />
                          {r.execution.finalAction === 'SWAP_WHBAR_TO_SAUCE'
                            ? `Swap → ${formatTokenAmount(r.execution.amountOutSauce)} SAUCE`
                            : 'Hold (breaker)'}
                        </span>
                      </td>
                      <td
                        className="pr-3 mono text-right font-medium whitespace-nowrap"
                        style={{ color: 'var(--positive)' }}
                      >
                        {formatHbar(BigInt(r.cashflow.netOperatingProfitTinybars), { signed: true })}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectWire(r)}
                          className="text-[12px] font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--accent-brass)' }}
                        >
                          Inspect 402
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Compact guild roster & vault cap summary */}
        <section className="livery-card p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15.5px] font-semibold tracking-tight">
                Guild roster &amp; vault cap
              </h2>
              <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {activeAgentCount} licensed
              </span>
            </div>

            <div className="flex flex-col gap-2.5">
              {cards.slice(0, 5).map((card) => (
                <div
                  key={card.ensName}
                  className="flex items-center justify-between gap-3 text-[13px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="status-dot"
                      style={{
                        backgroundColor:
                          card.status === 'ACTIVE_LIVERY' ? 'var(--positive)' : 'var(--negative)',
                      }}
                    />
                    <span className="mono font-medium whitespace-nowrap">{card.ensName}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="w-16 h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-raised)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${card.reputationScore}%`,
                          backgroundColor:
                            card.status === 'ACTIVE_LIVERY'
                              ? 'var(--accent-brass)'
                              : 'var(--negative)',
                        }}
                      />
                    </div>
                    <span
                      className="mono text-[11.5px] w-7 text-right"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {card.reputationScore}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div
            className="pt-3 flex flex-col gap-2"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between text-[12.5px]">
              <span style={{ color: 'var(--text-secondary)' }}>Bloxchain per-trade cap</span>
              <span className="mono">
                {lastAllowedEth.toFixed(4)} / 0.0010 ETH
              </span>
            </div>
            <div
              className="w-full h-2 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-raised)' }}
            >
              <div
                className="h-full rounded-full"
                style={{ width: `${capPct}%`, backgroundColor: 'var(--positive)' }}
              />
            </div>
            <div className="flex items-center justify-between text-[12.5px] pt-1">
              <button
                type="button"
                onClick={() => onNavigate('roster')}
                className="font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--accent-brass)' }}
              >
                Manage ENSv2 roll
              </button>
              <button
                type="button"
                onClick={() => onNavigate('strongroom')}
                className="font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Test guardrails →
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
