'use client';

import { useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, Terminal, X } from 'lucide-react';
import { formatHbar, hashScanTxUrl, type RoundAuditBundle } from '@livery/shared/browser';
import type { Raw402ProbeResult } from '../lib/api-client';

interface WireInspectorDrawerProps {
  open: boolean;
  round: RoundAuditBundle | null;
  probeResult: Raw402ProbeResult | null;
  probing: boolean;
  onProbeLive402: () => void;
  onClose: () => void;
}

export function WireInspectorDrawer({
  open,
  round,
  probeResult,
  probing,
  onProbeLive402,
  onClose,
}: WireInspectorDrawerProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const wire = round?.x402Handshake;
  const copyPayload = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="HTTP 402 x402 wire inspector"
    >
      <aside
        className="animate-drawer-right w-full max-w-[500px] h-full overflow-y-auto p-6 flex flex-col gap-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-sheet)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight">
              HTTP 402 wire inspector
            </h2>
            <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {round
                ? `Round #${String(round.roundNumber).padStart(2, '0')} · ${round.mode === 'AUDITED_EXTERNAL' ? 'Audited external' : 'Isolated sandbox'}`
                : 'Live unauthenticated challenge probe'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wire inspector"
            className="p-1.5 rounded-md cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={17} />
          </button>
        </div>

        {wire && (
          <>
            <div
              className="p-4 rounded-xl flex flex-col gap-1"
              style={{
                backgroundColor: 'var(--bg-raised)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                Settled toll via Blocky402 (x402 v{wire.x402Version})
              </span>
              <span
                className="mono text-[26px] font-semibold"
                style={{ color: 'var(--positive)' }}
              >
                +{formatHbar(BigInt(wire.settledTinybars))}
              </span>
              <span className="mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                {wire.settledTinybars} tinybars · asset {wire.asset} ({wire.network})
              </span>
            </div>

            <dl className="flex flex-col gap-2.5 text-[13px] m-0">
              {[
                { label: 'Challenge status', val: 'HTTP 402 Payment Required' },
                { label: 'Payer account', val: wire.payerAccountId },
                { label: 'Recipient (payTo)', val: wire.payToAccountId },
                { label: 'Facilitator fee payer', val: wire.facilitatorFeePayer },
                {
                  label: 'Anti-self-pay firewall',
                  val:
                    wire.selfPaymentFirewallStatus === 'PASSED_EXTERNAL'
                      ? 'PASSED (External)'
                      : 'SANDBOX ISOLATED',
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 py-1.5"
                  style={{ borderBottom: '1px solid var(--border-subtle)' }}
                >
                  <dt style={{ color: 'var(--text-secondary)' }}>{row.label}</dt>
                  <dd className="mono text-[12.5px] font-medium m-0">{row.val}</dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-col gap-2">
              <span className="text-[12.5px] font-medium">All round x402 settlements</span>
              <div className="flex flex-col gap-1.5 text-[12px] mono">
                <a
                  href={wire.hashScanSettlementUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-lg flex items-center justify-between hover:underline"
                  style={{ backgroundColor: 'var(--bg-raised)' }}
                >
                  <span>1. Entry toll (+0.0500 HBAR)</span>
                  <span className="inline-flex items-center gap-1" style={{ color: 'var(--positive)' }}>
                    HashScan <ExternalLink size={10} />
                  </span>
                </a>
                {round.proposals.map((p) => (
                  <div key={p.scoutEns} className="flex flex-col gap-1.5">
                    <a
                      href={hashScanTxUrl(p.baseRfpTxId)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 rounded-lg flex items-center justify-between hover:underline"
                      style={{ backgroundColor: 'var(--bg-raised)' }}
                    >
                      <span>RFP → {p.scoutEns} (0.0020 HBAR)</span>
                      <ExternalLink size={10} style={{ color: 'var(--text-muted)' }} />
                    </a>
                    <a
                      href={hashScanTxUrl(p.dataFeedCostTxId)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 rounded-lg flex items-center justify-between hover:underline"
                      style={{ backgroundColor: 'var(--bg-raised)' }}
                    >
                      <span>Data ← {p.scoutEns} (0.0040 HBAR)</span>
                      <ExternalLink size={10} style={{ color: 'var(--text-muted)' }} />
                    </a>
                    {p.winnerBountyTxId && (
                      <a
                        href={hashScanTxUrl(p.winnerBountyTxId)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 rounded-lg flex items-center justify-between hover:underline"
                        style={{ backgroundColor: 'var(--bg-raised)' }}
                      >
                        <span>Bounty → {p.scoutEns} (0.0160 HBAR)</span>
                        <ExternalLink size={10} style={{ color: 'var(--accent-brass)' }} />
                      </a>
                    )}
                  </div>
                ))}
                <a
                  href={hashScanTxUrl(round.skepticVerdict.x402AuditFeeTxId)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-lg flex items-center justify-between hover:underline"
                  style={{ backgroundColor: 'var(--bg-raised)' }}
                >
                  <span>Audit → {round.skepticVerdict.skepticEns} (0.0050 HBAR)</span>
                  <ExternalLink size={10} style={{ color: 'var(--text-muted)' }} />
                </a>
              </div>
            </div>
          </>
        )}

        {/* Live HTTP 402 probe workbench */}
        <div
          className="pt-4 flex flex-col gap-3"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold">Live HTTP 402 handshake probe</span>
            <button
              type="button"
              onClick={onProbeLive402}
              disabled={probing}
              className="livery-btn-secondary !h-8 !text-[12px]"
            >
              {probing ? <Loader2 size={12} className="animate-spin" /> : <Terminal size={12} />}
              <span>{probing ? 'Probing...' : 'Send unpaid POST'}</span>
            </button>
          </div>

          {probeResult && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[12px] mono">
                <span style={{ color: 'var(--accent-brass)' }}>
                  HTTP {probeResult.status} · {probeResult.latencyMs}ms
                </span>
                <button
                  type="button"
                  onClick={() => copyPayload(JSON.stringify(probeResult.body, null, 2))}
                  className="inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              {probeResult.paymentRequiredHeader && (
                <div
                  className="p-2.5 rounded-lg mono text-[11px] break-all"
                  style={{
                    backgroundColor: 'var(--bg-code)',
                    color: '#D4A853',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  PAYMENT-REQUIRED: {probeResult.paymentRequiredHeader.slice(0, 220)}...
                </div>
              )}
              <pre
                className="p-3 rounded-lg mono text-[11px] overflow-x-auto max-h-60 m-0"
                style={{
                  backgroundColor: 'var(--bg-code)',
                  color: '#E5E4DF',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {JSON.stringify(probeResult.body, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
