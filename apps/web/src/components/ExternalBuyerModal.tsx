'use client';

import { useState } from 'react';
import { Check, Copy, Loader2, Play, Terminal, X } from 'lucide-react';
import { getApiBaseUrl, type Raw402ProbeResult } from '../lib/api-client';

interface ExternalBuyerModalProps {
  open: boolean;
  onClose: () => void;
  deskAccountId: string | null;
  externalPriceHbar: string;
  probeResult: Raw402ProbeResult | null;
  probing: boolean;
  runningRound: boolean;
  onProbeLive402: () => void;
  onRunSandboxRound: () => void;
}

export function ExternalBuyerModal({
  open,
  onClose,
  deskAccountId,
  externalPriceHbar,
  probeResult,
  probing,
  runningRound,
  onProbeLive402,
  onRunSandboxRound,
}: ExternalBuyerModalProps) {
  const [tab, setTab] = useState<'cli' | 'probe' | 'sandbox'>('cli');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const apiUrl = getApiBaseUrl();
  const snippet = `BUYER_ACCOUNT_ID=0.0.YOUR_ID BUYER_PRIVATE_KEY=0xYOUR_ECDSA_KEY node scripts/external-buyer.mjs ${apiUrl}`;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Buy a live market call via x402"
    >
      <div
        className="animate-modal-pop w-full max-w-[600px] rounded-2xl p-6 flex flex-col gap-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight">
              Buy a live market call via x402
            </h2>
            <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Zero logins or API keys — pay <span className="mono">{externalPriceHbar}</span> in
              native <span className="mono">HBAR</span> via Blocky402 to{' '}
              <span className="mono">{deskAccountId ?? 'desk'}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close buyer modal"
            className="p-1.5 rounded-md cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={17} />
          </button>
        </div>

        {/* 3-mode onboarding tab switch */}
        <div
          className="grid grid-cols-3 p-0.5 rounded-lg text-[12.5px]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {[
            { id: 'cli' as const, label: '1. External CLI' },
            { id: 'probe' as const, label: '2. Live 402 probe' },
            { id: 'sandbox' as const, label: '3. Judge sandbox' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="py-1.5 px-2 rounded-md font-medium cursor-pointer"
              style={{
                backgroundColor: tab === item.id ? 'var(--bg-raised)' : 'transparent',
                color: tab === item.id ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'cli' && (
          <div className="flex flex-col gap-3">
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              Run from any independent Hedera testnet ECDSA wallet (zero build step). Internal and
              operator wallets are automatically blocked with{' '}
              <span className="mono">HTTP 403 SelfPaymentForbidden</span>.
            </p>
            <div
              className="p-3.5 rounded-xl mono text-[12px] break-all flex flex-col gap-3"
              style={{
                backgroundColor: 'var(--bg-code)',
                color: '#F4F3EF',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <code>{snippet}</code>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={copySnippet}
                  className="inline-flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-md cursor-pointer"
                  style={{
                    backgroundColor: 'rgba(212,168,83,0.16)',
                    color: '#D4A853',
                  }}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? 'Copied command' : 'Copy command'}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'probe' && (
          <div className="flex flex-col gap-3">
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              Send a live unauthenticated <span className="mono">POST /api/x402/market-call</span>{' '}
              from your browser to inspect the real <span className="mono">HTTP 402</span> challenge
              and <span className="mono">PAYMENT-REQUIRED</span> header.
            </p>
            <div>
              <button
                type="button"
                onClick={onProbeLive402}
                disabled={probing}
                className="livery-btn-primary"
              >
                {probing ? <Loader2 size={14} className="animate-spin" /> : <Terminal size={14} />}
                <span>{probing ? 'Sending request...' : 'Trigger live HTTP 402'}</span>
              </button>
            </div>
            {probeResult && (
              <pre
                className="p-3 rounded-xl mono text-[11px] overflow-x-auto max-h-56 m-0"
                style={{
                  backgroundColor: 'var(--bg-code)',
                  color: '#E5E4DF',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {`HTTP ${probeResult.status} (${probeResult.latencyMs}ms)\nPAYMENT-REQUIRED: ${probeResult.paymentRequiredHeader?.slice(0, 80) ?? '(missing)'}...\n\n${JSON.stringify(probeResult.body, null, 2)}`}
              </pre>
            )}
          </div>
        )}

        {tab === 'sandbox' && (
          <div className="flex flex-col gap-3">
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              No Hedera testnet wallet handy? Run a strictly isolated 1-click judge demo round
              funded by <span className="mono">sandboxCaller → sandboxDesk</span>. It settles real{' '}
              <span className="mono">HBAR</span> over Blocky402, executes a real SaucerSwap swap,
              and writes to the separate sandbox HCS topic without polluting audited revenue.
            </p>
            <div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRunSandboxRound();
                }}
                disabled={runningRound}
                className="livery-btn-primary"
              >
                <Play size={13} fill="currentColor" />
                <span>Run Isolated Sandbox Round</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
