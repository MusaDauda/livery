'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  ShieldOff,
  XCircle,
} from 'lucide-react';
import {
  formatTokenAmount,
  hashScanTxUrl,
  type LiveMarketSnapshot,
  type RoundAuditBundle,
} from '@livery/shared/browser';
import type { MarketHistoryPoint } from '../lib/api-client';

interface TradingFloorViewProps {
  snapshot: LiveMarketSnapshot | null;
  history: MarketHistoryPoint[];
  rounds: RoundAuditBundle[];
  selectedRoundId: string | null;
  onSelectRoundId: (id: string) => void;
  runningRound: boolean;
  onRunSlippageStress: () => void;
}

function downloadRoundBundle(bundle: RoundAuditBundle) {
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${bundle.roundId}.livery-audit-bundle.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function formatProviderLabel(src: string): string {
  if (src === 'TOKENROUTER_OPENAI') return 'OpenAI via TokenRouter';
  if (src === 'TOKENROUTER_ANTHROPIC') return 'Anthropic via TokenRouter';
  return 'Deterministic quant engine';
}

export function TradingFloorView({
  snapshot,
  history,
  rounds,
  selectedRoundId,
  onSelectRoundId,
  runningRound,
  onRunSlippageStress,
}: TradingFloorViewProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const selectedRound =
    rounds.find((r) => r.roundId === selectedRoundId) ?? rounds[0] ?? null;

  const points: MarketHistoryPoint[] =
    history.length > 1
      ? history
      : snapshot
        ? [
            {
              tsIso: snapshot.fetchedAtIso,
              hbarUsd: snapshot.hbarUsd * 0.996,
              sauceUsd: snapshot.sauceUsd,
              supraPriceUsdt: snapshot.supraPriceUsdt ? snapshot.supraPriceUsdt * 0.996 : null,
              poolSaucePerWhbar: snapshot.quotedSauceOutForDefaultSwap
                ? (snapshot.quotedSauceOutForDefaultSwap / 0.2) * 0.996
                : 50,
              estimatedSlippageBps: snapshot.estimatedSlippageBps,
            },
            {
              tsIso: snapshot.fetchedAtIso,
              hbarUsd: snapshot.hbarUsd,
              sauceUsd: snapshot.sauceUsd,
              supraPriceUsdt: snapshot.supraPriceUsdt ?? null,
              poolSaucePerWhbar: snapshot.quotedSauceOutForDefaultSwap
                ? snapshot.quotedSauceOutForDefaultSwap / 0.2
                : 50.2,
              estimatedSlippageBps: snapshot.estimatedSlippageBps,
            },
          ]
        : [];

  const W = 760;
  const H = 196;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = points.map((p) => p.poolSaucePerWhbar);
  const rawMin = vals.length ? Math.min(...vals) : 49;
  const rawMax = vals.length ? Math.max(...vals) : 56;
  const span = Math.max(0.25, rawMax - rawMin);
  const minY = rawMin - span * 0.15;
  const maxY = rawMax + span * 0.15;

  const xAt = (i: number) =>
    points.length <= 1 ? padL : padL + (i / (points.length - 1)) * plotW;
  const yAt = (v: number) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.poolSaucePerWhbar).toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${xAt(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const activePt = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="flex flex-col gap-5">
      {/* Top toolbar: Round replay scrubber + stress test + JSON export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            Round replay
          </span>
          {rounds.length === 0 ? (
            <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
              No rounds yet
            </span>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {rounds.slice(0, 8).map((r) => {
                const isSel = selectedRound?.roundId === r.roundId;
                return (
                  <button
                    key={r.roundId}
                    type="button"
                    onClick={() => onSelectRoundId(r.roundId)}
                    className="h-8 px-2.5 rounded-md mono text-[12px] font-medium cursor-pointer border inline-flex items-center gap-1.5"
                    style={{
                      backgroundColor: isSel ? 'var(--bg-raised)' : 'var(--bg-surface)',
                      borderColor: isSel ? 'var(--accent-brass)' : 'var(--border-subtle)',
                      color: isSel ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span
                      className="status-dot"
                      style={{
                        backgroundColor:
                          r.skepticVerdict.decision === 'APPROVED'
                            ? 'var(--positive)'
                            : 'var(--warning)',
                      }}
                    />
                    #{String(r.roundNumber).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRunSlippageStress}
            disabled={runningRound}
            className="livery-btn-secondary"
          >
            {runningRound ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <AlertTriangle size={14} style={{ color: 'var(--warning)' }} />
            )}
            <span>Simulate slippage shock (480 bps)</span>
          </button>

          {selectedRound && (
            <button
              type="button"
              onClick={() => downloadRoundBundle(selectedRound)}
              className="livery-btn-secondary"
            >
              <Download size={14} />
              <span>Export JSON</span>
            </button>
          )}
        </div>
      </div>

      {/* Live WHBAR/SAUCE + Supra SVG Market Chart */}
      <section className="livery-card p-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight">
              WHBAR / SAUCE on-chain pool rate &amp; Supra reference
            </h2>
            <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Live SaucerSwap V2/V1 router quotes corroborated by Supra S-Value Push Oracle (
              {snapshot?.supraPairLabel ?? 'HBAR/USDT'}) on Hedera testnet (296).
            </p>
          </div>
          {activePt && (
            <div className="flex flex-wrap items-center gap-5 mono text-[13px]">
              <span>
                <span style={{ color: 'var(--text-muted)' }}>Pool </span>
                <strong style={{ color: 'var(--text-primary)' }}>
                  {activePt.poolSaucePerWhbar.toFixed(4)} SAUCE/WHBAR
                </strong>
              </span>
              {activePt.supraPriceUsdt && (
                <span>
                  <span style={{ color: 'var(--text-muted)' }}>Supra </span>
                  <strong style={{ color: 'var(--accent-brass)' }}>
                    ${activePt.supraPriceUsdt.toFixed(5)}
                  </strong>
                </span>
              )}
              <span>
                <span style={{ color: 'var(--text-muted)' }}>Slippage </span>
                <strong style={{ color: 'var(--positive)' }}>
                  {activePt.estimatedSlippageBps} bps
                </strong>
              </span>
            </div>
          )}
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[196px] select-none"
          role="img"
          aria-label="Live WHBAR to SAUCE pool exchange rate chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="liveryPoolGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-brass)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--accent-brass)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + plotH * (1 - t);
            const labelVal = (minY + (maxY - minY) * t).toFixed(2);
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
                  {labelVal}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#liveryPoolGrad)" />}
          {linePath && (
            <path d={linePath} fill="none" stroke="var(--accent-brass)" strokeWidth="2.2" />
          )}

          {points.map((pt, i) => {
            const cx = xAt(i);
            const cy = yAt(pt.poolSaucePerWhbar);
            const isHover = hoverIdx === i;
            const isLatest = i === points.length - 1;
            const timeLabel = new Date(pt.tsIso).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <g key={`${pt.tsIso}-${i}`}>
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
                {(isHover || isLatest) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHover ? 5 : 4}
                    fill={isLatest ? 'var(--positive)' : 'var(--accent-brass)'}
                  />
                )}
                {(i === 0 || i === points.length - 1 || i % 3 === 0) && (
                  <text
                    x={cx}
                    y={H - 6}
                    textAnchor="middle"
                    fill="var(--text-muted)"
                    fontSize="10"
                    className="mono"
                  >
                    {timeLabel}
                  </text>
                )}
                <rect
                  x={cx - 16}
                  y={padT}
                  width={32}
                  height={plotH + padB}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              </g>
            );
          })}
        </svg>
      </section>

      {/* Rival Scouts (OpenAI vs Anthropic) */}
      {selectedRound ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {selectedRound.proposals.map((prop) => {
              const isWinner =
                prop.scoutEns.toLowerCase() ===
                selectedRound.skepticVerdict.winningScoutEns.toLowerCase();
              const gotBounty = Boolean(prop.winnerBountyTxId);
              return (
                <article
                  key={prop.scoutEns}
                  className="livery-card p-5 flex flex-col justify-between gap-4"
                  style={{
                    borderColor: isWinner ? 'var(--accent-brass)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="mono text-[14.5px] font-semibold">{prop.scoutEns}</h3>
                        <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {prop.strategy === 'MOMENTUM' ? 'Momentum Scout' : 'Mean-Reversion Scout'}{' '}
                          · {formatProviderLabel(prop.thesisSource)}
                        </p>
                      </div>
                      <span
                        className="text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap"
                        style={{
                          color: isWinner ? 'var(--accent-brass)' : 'var(--text-muted)',
                        }}
                      >
                        <span
                          className="status-dot"
                          style={{
                            backgroundColor: isWinner
                              ? 'var(--accent-brass)'
                              : 'var(--text-muted)',
                          }}
                        />
                        {isWinner ? 'Top ranked' : 'Runner-up'}
                      </span>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-2 p-3 rounded-lg text-[12px]"
                      style={{ backgroundColor: 'var(--bg-raised)' }}
                    >
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Call</span>
                        <div className="mono font-semibold mt-0.5">
                          {prop.action === 'SWAP_WHBAR_TO_SAUCE' ? 'Buy SAUCE' : 'Hold'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Confidence</span>
                        <div className="mono font-semibold mt-0.5">
                          {(prop.confidenceBps / 100).toFixed(1)}%
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Rank score</span>
                        <div className="mono font-semibold mt-0.5">
                          {prop.effectiveRankScore.toFixed(1)}
                        </div>
                      </div>
                    </div>

                    <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                      {prop.rationale}
                    </p>
                  </div>

                  <div
                    className="pt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] mono"
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                  >
                    <span
                      style={{
                        color: gotBounty ? 'var(--positive)' : 'var(--negative)',
                      }}
                    >
                      Net {gotBounty ? '+0.0140 HBAR' : '-0.0020 HBAR'}
                    </span>
                    <div className="flex items-center gap-3">
                      <a
                        href={hashScanTxUrl(prop.baseRfpTxId)}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline inline-flex items-center gap-1"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        RFP <ExternalLink size={10} />
                      </a>
                      <a
                        href={hashScanTxUrl(prop.dataFeedCostTxId)}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline inline-flex items-center gap-1"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Data x402 <ExternalLink size={10} />
                      </a>
                      {prop.winnerBountyTxId && (
                        <a
                          href={hashScanTxUrl(prop.winnerBountyTxId)}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline inline-flex items-center gap-1"
                          style={{ color: 'var(--positive)' }}
                        >
                          Bounty <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Skeptic 3-check scorecard + SaucerSwap execution card */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-5">
            <section className="livery-card p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {selectedRound.skepticVerdict.decision === 'APPROVED' ? (
                    <ShieldCheck size={18} style={{ color: 'var(--positive)' }} />
                  ) : (
                    <ShieldOff size={18} style={{ color: 'var(--warning)' }} />
                  )}
                  <h3 className="text-[15.5px] font-semibold">
                    Skeptic audit —{' '}
                    <span className="mono text-[14px]">
                      {selectedRound.skepticVerdict.skepticEns}
                    </span>
                  </h3>
                </div>
                <span
                  className="mono text-[12px] font-semibold px-2.5 py-0.5 rounded-md"
                  style={{
                    backgroundColor:
                      selectedRound.skepticVerdict.decision === 'APPROVED'
                        ? 'var(--positive-soft)'
                        : 'var(--warning-soft)',
                    color:
                      selectedRound.skepticVerdict.decision === 'APPROVED'
                        ? 'var(--positive)'
                        : 'var(--warning)',
                  }}
                >
                  {selectedRound.skepticVerdict.decision}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12.5px]">
                {[
                  {
                    label: 'Spot prices verified',
                    ok: selectedRound.skepticVerdict.checks.numbersMatchLiveFeed,
                    detail: '≤ 10 bps drift',
                  },
                  {
                    label: 'Slippage inside cap',
                    ok: selectedRound.skepticVerdict.checks.slippageWithinConstitution,
                    detail: `${selectedRound.skepticVerdict.observedSlippageBps} / ${selectedRound.skepticVerdict.appliedMaxSlippageBps} bps`,
                  },
                  {
                    label: 'Oracle feed fresh',
                    ok: selectedRound.skepticVerdict.checks.feedFreshUnder120s,
                    detail: '< 120s age',
                  },
                ].map((chk) => (
                  <div
                    key={chk.label}
                    className="p-3 rounded-lg flex flex-col gap-1"
                    style={{
                      backgroundColor: 'var(--bg-raised)',
                      border: `1px solid ${chk.ok ? 'var(--border-subtle)' : 'rgba(245,158,11,0.4)'}`,
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {chk.ok ? (
                        <CheckCircle2 size={14} style={{ color: 'var(--positive)' }} />
                      ) : (
                        <XCircle size={14} style={{ color: 'var(--warning)' }} />
                      )}
                      {chk.label}
                    </span>
                    <span className="mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {chk.detail}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {selectedRound.skepticVerdict.critique}
              </p>

              <div className="flex flex-wrap items-center gap-4 text-[12px] mono">
                <a
                  href={selectedRound.skepticVerdict.hashScanTopicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline inline-flex items-center gap-1"
                  style={{ color: 'var(--accent-brass)' }}
                >
                  HCS Debate #{selectedRound.skepticVerdict.hcsSequenceNumber}{' '}
                  <ExternalLink size={11} />
                </a>
                <a
                  href={hashScanTxUrl(selectedRound.skepticVerdict.x402AuditFeeTxId)}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline inline-flex items-center gap-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Audit fee x402 (0.0050 HBAR) <ExternalLink size={11} />
                </a>
              </div>
            </section>

            {/* SaucerSwap Execution / Circuit Breaker Card */}
            <section className="livery-card p-5 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-2.5">
                <h3 className="text-[15.5px] font-semibold">DeFi execution receipt</h3>
                <div className="flex flex-col gap-2 text-[13px] mt-1">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Final action</span>
                    <span className="mono font-semibold">{selectedRound.execution.finalAction}</span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Router selected</span>
                    <span className="mono">{selectedRound.execution.routerUsed}</span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Input</span>
                    <span className="mono">
                      {selectedRound.execution.amountInHbar.toFixed(4)} HBAR
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Received</span>
                    <span
                      className="mono font-semibold"
                      style={{
                        color:
                          selectedRound.execution.amountOutSauce > 0
                            ? 'var(--positive)'
                            : 'var(--warning)',
                      }}
                    >
                      {selectedRound.execution.amountOutSauce > 0
                        ? `${formatTokenAmount(selectedRound.execution.amountOutSauce)} SAUCE`
                        : '0.0000 (preserved)'}
                    </span>
                  </div>
                </div>
              </div>

              <div
                className="pt-3 flex flex-wrap gap-3 text-[12px] mono"
                style={{ borderTop: '1px solid var(--border-subtle)' }}
              >
                {selectedRound.execution.saucerSwapTxUrl && (
                  <a
                    href={selectedRound.execution.saucerSwapTxUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline inline-flex items-center gap-1"
                    style={{ color: 'var(--positive)' }}
                  >
                    SaucerSwap HashScan <ExternalLink size={11} />
                  </a>
                )}
                <a
                  href={selectedRound.execution.hcsLedgerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline inline-flex items-center gap-1"
                  style={{ color: 'var(--accent-brass)' }}
                >
                  HCS Ledger #{selectedRound.execution.hcsLedgerSeq} <ExternalLink size={11} />
                </a>
                {selectedRound.vaultReceipt?.baseScanUrl && (
                  <a
                    href={selectedRound.vaultReceipt.baseScanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline inline-flex items-center gap-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    BaseScan vault <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </section>
          </div>
        </>
      ) : (
        <section className="livery-card p-10 text-center">
          <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
            No market calls executed yet. Trigger a live Sandbox Round in the header to watch Alpha
            (OpenAI) and Beta (Anthropic) compete.
          </p>
        </section>
      )}
    </div>
  );
}
