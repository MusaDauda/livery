'use client';

import { ExternalLink, X } from 'lucide-react';
import {
  hashScanAccountUrl,
  sepoliaAddressUrl,
  type AgentLiveryCard,
} from '@livery/shared/browser';

interface EnsRecordSheetProps {
  card: AgentLiveryCard | null;
  onClose: () => void;
}

function prettyJson(raw: string): string {
  if (!raw) return '(empty)';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function EnsRecordSheet({ card, onClose }: EnsRecordSheetProps) {
  if (!card) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`ENSv2 records for ${card.ensName}`}
    >
      <aside
        className="animate-drawer-right w-full max-w-[520px] h-full overflow-y-auto p-6 flex flex-col gap-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-sheet)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="mono text-[18px] font-semibold tracking-tight">{card.ensName}</h2>
            <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Live Sepolia ENSv2 records · block #{card.resolvedAtBlock ?? '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ENSv2 record sheet"
            className="p-1.5 rounded-md cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={17} />
          </button>
        </div>

        <dl className="flex flex-col gap-2 text-[12.5px] m-0">
          <div
            className="flex justify-between gap-3 py-1.5"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <dt style={{ color: 'var(--text-secondary)' }}>Status</dt>
            <dd
              className="mono font-semibold m-0"
              style={{
                color: card.status === 'ACTIVE_LIVERY' ? 'var(--positive)' : 'var(--negative)',
              }}
            >
              {card.status}
            </dd>
          </div>
          <div
            className="flex justify-between gap-3 py-1.5"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <dt style={{ color: 'var(--text-secondary)' }}>ENSIP-25 · ERC-8004 ID</dt>
            <dd className="mono m-0">
              #{card.erc8004AgentId} (rep {card.reputationScore}/100)
            </dd>
          </div>
          <div
            className="flex justify-between gap-3 py-1.5"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <dt style={{ color: 'var(--text-secondary)' }}>Hedera account (296)</dt>
            <dd className="mono m-0">
              <a
                href={hashScanAccountUrl(card.hederaAccountId)}
                target="_blank"
                rel="noreferrer"
                className="hover:underline inline-flex items-center gap-1"
                style={{ color: 'var(--accent-brass)' }}
              >
                {card.hederaAccountId} <ExternalLink size={10} />
              </a>
            </dd>
          </div>
          <div
            className="flex justify-between gap-3 py-1.5"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <dt style={{ color: 'var(--text-secondary)' }}>coinType 60 EVM address</dt>
            <dd className="mono m-0 text-[11.5px]">
              <a
                href={sepoliaAddressUrl(card.evmAddress)}
                target="_blank"
                rel="noreferrer"
                className="hover:underline inline-flex items-center gap-1"
              >
                {card.evmAddress.slice(0, 10)}...{card.evmAddress.slice(-8)}{' '}
                <ExternalLink size={10} />
              </a>
            </dd>
          </div>
          {card.lineage?.predecessor && (
            <div
              className="flex justify-between gap-3 py-1.5"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <dt style={{ color: 'var(--text-secondary)' }}>livery.predecessor</dt>
              <dd className="mono m-0">{card.lineage.predecessor}</dd>
            </div>
          )}
          {card.lineage?.replacedBy && (
            <div
              className="flex justify-between gap-3 py-1.5"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <dt style={{ color: 'var(--text-secondary)' }}>livery.replacedBy</dt>
              <dd className="mono m-0" style={{ color: 'var(--warning)' }}>
                {card.lineage.replacedBy}
              </dd>
            </div>
          )}
        </dl>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold">ENSIP-26 · agent-endpoint[web]</span>
          <div
            className="p-2.5 rounded-lg mono text-[11.5px] break-all"
            style={{
              backgroundColor: 'var(--bg-code)',
              color: card.ensip26Endpoint ? '#22C55E' : '#EF4444',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {card.ensip26Endpoint || '(cleared on-chain — license revoked)'}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold">ENSIP-26 · agent-context (constitution)</span>
          <pre
            className="p-3 rounded-lg mono text-[11px] overflow-x-auto m-0"
            style={{
              backgroundColor: 'var(--bg-code)',
              color: '#E5E4DF',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {prettyJson(card.ensip26Context)}
          </pre>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold">ENSIP-31 · payment-preference</span>
          <pre
            className="p-3 rounded-lg mono text-[11px] overflow-x-auto m-0"
            style={{
              backgroundColor: 'var(--bg-code)',
              color: '#E5E4DF',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {prettyJson(card.ensip31PaymentPref)}
          </pre>
        </div>

        {card.ensip28ConsentSignature && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold">
              ENSIP-28 · EIP-712 cross-chain consent signature
            </span>
            <div
              className="p-2.5 rounded-lg mono text-[10.5px] break-all"
              style={{
                backgroundColor: 'var(--bg-code)',
                color: '#D4A853',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {card.ensip28ConsentSignature}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
