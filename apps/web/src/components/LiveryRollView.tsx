'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  Scissors,
} from 'lucide-react';
import {
  hashScanAccountUrl,
  sepoliaAddressUrl,
  type AgentLiveryCard,
  type EvolutionPruningReceipt,
} from '@livery/shared/browser';
import type { EvolutionPreviewResponse } from '../lib/api-client';

interface LiveryRollViewProps {
  parentDomain: string | null;
  cards: AgentLiveryCard[];
  sepoliaBlock: string | null;
  browserDirectLatencyMs: number | null;
  ensSource: 'BROWSER_DIRECT_SEPOLIA' | 'API_RESOLVER' | 'LOADING';
  evolutionPreview: EvolutionPreviewResponse | null;
  evolutionHistory: EvolutionPruningReceipt[];
  refreshingEns: boolean;
  pruning: boolean;
  onRefreshEns: () => void;
  onSelectCard: (card: AgentLiveryCard) => void;
  onTriggerPrune: () => void;
}

function roleLabel(role: AgentLiveryCard['role']): string {
  switch (role) {
    case 'DESK_MASTER':
      return 'House Master (x402 tollbooth)';
    case 'SCOUT_MOMENTUM':
      return 'Momentum Scout (OpenAI)';
    case 'SCOUT_MEAN_REV':
      return 'Mean-Reversion Scout (Anthropic)';
    case 'SKEPTIC_AUDITOR':
      return 'Skeptic Auditor (Anthropic)';
  }
}

export function LiveryRollView({
  parentDomain,
  cards,
  sepoliaBlock,
  browserDirectLatencyMs,
  ensSource,
  evolutionPreview,
  evolutionHistory,
  refreshingEns,
  pruning,
  onRefreshEns,
  onSelectCard,
  onTriggerPrune,
}: LiveryRollViewProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      {/* Live browser Sepolia provenance bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
          <span
            className="status-dot"
            style={{
              backgroundColor:
                ensSource === 'BROWSER_DIRECT_SEPOLIA' ? 'var(--positive)' : 'var(--accent-brass)',
            }}
          />
          <span>
            {ensSource === 'BROWSER_DIRECT_SEPOLIA'
              ? 'Resolved live in browser from Ethereum Sepolia UniversalResolverProxy'
              : 'Resolving Sepolia ENSv2 guild roster'}
          </span>
          {sepoliaBlock && (
            <span className="mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
              block #{sepoliaBlock}
              {browserDirectLatencyMs !== null ? ` · ${browserDirectLatencyMs}ms` : ''}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onRefreshEns}
          disabled={refreshingEns}
          className="livery-btn-secondary"
        >
          <RefreshCw size={13} className={refreshingEns ? 'animate-spin' : ''} />
          <span>Re-read Sepolia ENSv2</span>
        </button>
      </div>

      {/* Main untruncated ENSv2 roster table */}
      <section className="livery-card p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold tracking-tight">
            Licensed guild badges{' '}
            {parentDomain && (
              <span className="mono font-normal text-[14px]" style={{ color: 'var(--text-secondary)' }}>
                (*.{parentDomain})
              </span>
            )}
          </h2>
          <span className="mono text-[12px]" style={{ color: 'var(--text-muted)' }}>
            ENSIP-25 · 26 · 28 · 31
          </span>
        </div>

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
                <th className="pb-2.5 pr-4 font-medium">ENSv2 badge</th>
                <th className="pb-2.5 pr-4 font-medium">Role</th>
                <th className="pb-2.5 pr-4 font-medium">Status</th>
                <th className="pb-2.5 pr-4 font-medium">ERC-8004</th>
                <th className="pb-2.5 pr-4 font-medium">Slippage cap</th>
                <th className="pb-2.5 pr-4 font-medium">Hedera ID</th>
                <th className="pb-2.5 pr-4 font-medium text-right">Net P&amp;L</th>
                <th className="pb-2.5 font-medium text-right">Records</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((card) => {
                const isStripped = card.status !== 'ACTIVE_LIVERY';
                return (
                  <tr
                    key={card.ensName}
                    className="h-[54px]"
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      opacity: isStripped ? 0.72 : 1,
                    }}
                  >
                    <td className="pr-4 mono font-semibold whitespace-nowrap">
                      <span className={isStripped ? 'line-through' : ''}>{card.ensName}</span>
                      {(card.lineage?.generation ?? 1) > 1 && (
                        <span
                          className="ml-2 text-[10.5px] font-medium"
                          style={{ color: 'var(--accent-brass)' }}
                        >
                          gen {card.lineage?.generation}
                        </span>
                      )}
                    </td>
                    <td className="pr-4 whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                      {roleLabel(card.role)}
                    </td>
                    <td className="pr-4 whitespace-nowrap">
                      {isStripped ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11.5px] font-semibold"
                          style={{
                            backgroundColor: 'var(--negative-soft)',
                            color: 'var(--negative)',
                          }}
                        >
                          Stripped (Insolvent)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[12.5px]">
                          <span
                            className="status-dot"
                            style={{ backgroundColor: 'var(--positive)' }}
                          />
                          Active
                        </span>
                      )}
                    </td>
                    <td className="pr-4 mono whitespace-nowrap">
                      <span>#{card.erc8004AgentId}</span>{' '}
                      <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        ({card.reputationScore}/100)
                      </span>
                    </td>
                    <td className="pr-4 mono whitespace-nowrap">{card.maxSlippageBps} bps</td>
                    <td className="pr-4 mono text-[12.5px] whitespace-nowrap">
                      <a
                        href={hashScanAccountUrl(card.hederaAccountId)}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline inline-flex items-center gap-1"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {card.hederaAccountId} <ExternalLink size={10} />
                      </a>
                    </td>
                    <td
                      className="pr-4 mono text-right font-medium whitespace-nowrap"
                      style={{
                        color:
                          card.netPnlHbar > 0
                            ? 'var(--positive)'
                            : card.netPnlHbar < 0
                              ? 'var(--negative)'
                              : 'var(--text-secondary)',
                      }}
                    >
                      {card.netPnlHbar > 0 ? '+' : ''}
                      {card.netPnlHbar.toFixed(4)} HBAR
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectCard(card)}
                        className="text-[12.5px] font-medium hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-brass)' }}
                      >
                        Inspect ENSIP
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Evolutionary Referee ("Strip the Livery" & Spawn Heir) */}
      <section className="livery-card p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <GitBranch size={17} style={{ color: 'var(--accent-brass)' }} />
              <h2 className="text-[16px] font-semibold tracking-tight">
                Evolutionary referee — strip badge &amp; spawn replacement
              </h2>
            </div>
            <p className="text-[13.5px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
              Records negative <span className="mono">ERC-8004</span> feedback on Sepolia, marks the
              lowest-performing Scout <span className="mono">STRIPPED_INSOLVENT</span> (clearing its{' '}
              <span className="mono">agent-endpoint[web]</span>), funds a brand-new Hedera ECDSA
              account, and registers an upgraded <span className="mono">{evolutionPreview?.nextHeirEns ?? 'scout-N'}</span>{' '}
              with a tighter slippage constitution.
            </p>
          </div>

          {!confirmOpen ? (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={pruning || !evolutionPreview?.candidate}
              className="livery-btn-danger"
            >
              {pruning ? <Loader2 size={14} className="animate-spin" /> : <Scissors size={14} />}
              <span>{pruning ? 'Writing to Sepolia...' : 'Fire Losing Bot & Hire Replacement'}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="livery-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  onTriggerPrune();
                }}
                disabled={pruning}
                className="livery-btn-danger"
              >
                <AlertTriangle size={14} />
                <span>Confirm live Sepolia revocation</span>
              </button>
            </div>
          )}
        </div>

        {evolutionPreview?.candidate && (
          <div
            className="p-4 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]"
            style={{
              backgroundColor: 'var(--bg-raised)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                Current pruning candidate
              </span>
              <div className="mono font-semibold mt-1" style={{ color: 'var(--negative)' }}>
                {evolutionPreview.candidate.ensName}
              </div>
              <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {evolutionPreview.reasons[0]}
              </div>
            </div>
            <div>
              <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                Next heir subname (gen {evolutionPreview.generation})
              </span>
              <div className="mono font-semibold mt-1" style={{ color: 'var(--positive)' }}>
                {evolutionPreview.nextHeirEns}
              </div>
              <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Fresh ERC-8004 NFT + Hedera ECDSA key
              </div>
            </div>
            <div>
              <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                Tightened constitution
              </span>
              <div className="mono font-semibold mt-1">
                {evolutionPreview.candidate.maxSlippageBps} →{' '}
                {evolutionPreview.proposedConstitution.maxSlippageBps} bps
              </div>
              <div className="text-[12px] mt-0.5 mono" style={{ color: 'var(--text-secondary)' }}>
                z-score entry ≥ {evolutionPreview.proposedConstitution.zScoreEntryThreshold}
              </div>
            </div>
          </div>
        )}

        {/* Historical evolutionary resolver diffs */}
        {evolutionHistory.length > 0 && (
          <div className="flex flex-col gap-3 pt-2">
            <h3 className="text-[14px] font-semibold">
              Verified on-chain pruning history ({evolutionHistory.length})
            </h3>
            {evolutionHistory.map((evo) => (
              <div
                key={evo.revokeSepoliaTxHash}
                className="p-4 rounded-xl flex flex-col gap-3"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span className="mono font-semibold">
                    <span style={{ color: 'var(--negative)' }}>{evo.firedScoutEns}</span> →{' '}
                    <span style={{ color: 'var(--positive)' }}>{evo.spawnedHeirEns}</span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>(gen {evo.generation})</span>
                  </span>
                  <div className="flex flex-wrap gap-3 text-[11.5px] mono">
                    {evo.sepoliaExplorerUrls.slice(0, 3).map((u, idx) => (
                      <a
                        key={u}
                        href={u}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline inline-flex items-center gap-1"
                        style={{ color: 'var(--accent-brass)' }}
                      >
                        {idx === 0 ? 'ERC-8004 tx' : idx === 1 ? 'Revoke tx' : 'Heir tx'}{' '}
                        <ExternalLink size={10} />
                      </a>
                    ))}
                  </div>
                </div>

                {evo.resolverDiff.length > 0 && (
                  <div className="grid grid-cols-1 gap-1.5 text-[11.5px] mono">
                    {evo.resolverDiff.map((d) => (
                      <div
                        key={d.key}
                        className="px-2.5 py-1.5 rounded flex flex-wrap items-center justify-between gap-2"
                        style={{ backgroundColor: 'var(--bg-surface)' }}
                      >
                        <span style={{ color: 'var(--text-secondary)' }}>{d.key}</span>
                        <span>
                          <span style={{ color: 'var(--negative)' }}>{d.before}</span> →{' '}
                          <span style={{ color: 'var(--positive)' }}>{d.after}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
          Canonical contracts on Ethereum Sepolia:{' '}
          <a
            href={sepoliaAddressUrl('0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe')}
            target="_blank"
            rel="noreferrer"
            className="mono hover:underline"
          >
            UniversalResolverProxy 0xeEeE...EeEe
          </a>{' '}
          ·{' '}
          <a
            href={sepoliaAddressUrl('0x8004A818BFB912233c491871b3d84c89A494BD9e')}
            target="_blank"
            rel="noreferrer"
            className="mono hover:underline"
          >
            ERC-8004 IdentityRegistry
          </a>
        </div>
      </section>
    </div>
  );
}
