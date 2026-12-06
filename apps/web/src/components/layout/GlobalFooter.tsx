'use client';

import React from 'react';
import Link from 'next/link';
import {
  BASE_SEPOLIA,
  ETHEREUM_SEPOLIA,
  baseSepoliaAddressUrl,
  hashScanTopicUrl,
  sepoliaAddressUrl,
  shortenHex,
} from '@livery/shared/browser';
import { LiveryLogo } from '@/components/ui/LiveryIcons';
import { useMarketplace } from '@/lib/marketplace-store';

interface FooterColumn {
  heading: string;
  links: Array<{ label: string; href: string }>;
}

const FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: 'Marketplace',
    links: [
      { label: 'Trade', href: '/trade' },
      { label: 'Explore Agents', href: '/explore' },
      { label: 'Launch an Agent', href: '/create' },
      { label: 'Vaults', href: '/vaults' },
      { label: 'Portfolio', href: '/portfolio' },
    ],
  },
  {
    heading: 'Protocol',
    links: [
      { label: 'x402 Payments', href: '/trade' },
      { label: 'ENSv2 Names', href: '/explore' },
      { label: 'ERC-8004 Licenses', href: '/explore' },
      { label: 'Bloxchain Guard', href: '/governance' },
      { label: 'Supra Oracles', href: '/trade' },
    ],
  },
  {
    heading: 'Developers',
    links: [
      { label: 'Documentation', href: '/governance' },
      { label: 'Agent SDK', href: '/create' },
      { label: 'Embed Widget', href: '/create' },
      { label: 'Smart Contracts', href: '/governance' },
      { label: 'HCS Feed', href: '/governance' },
    ],
  },
  {
    heading: 'Trust & Legal',
    links: [
      { label: 'Safety Center', href: '/governance' },
      { label: 'Revoked Agents', href: '/governance#revoked' },
      { label: 'Fee Schedule', href: '/portfolio' },
      { label: 'Terms of Use', href: '/governance' },
      { label: 'Disclosures', href: '/governance' },
    ],
  },
];

export function GlobalFooter() {
  const { manifest, apiOnline } = useMarketplace();

  const ensv2Addr =
    manifest?.ens.universalResolver ?? ETHEREUM_SEPOLIA.ensv2.universalResolverProxy;
  const vaultFactoryAddr =
    manifest?.vault.basicFactory ?? BASE_SEPOLIA.bloxchain.basicFactory;
  const hcsTopicId = manifest?.hedera.topics.auditedLedger ?? '0.0.11758400';

  return (
    <footer className="w-full bg-[var(--bg-footer)] border-t border-[var(--border-color)] pt-16 pb-28 lg:pb-14">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8">
        {/* Top 5-Column Institutional Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-[1.75fr_repeat(4,1fr)] gap-y-10 gap-x-8">
          {/* Brand Column */}
          <div className="col-span-2 sm:col-span-4 lg:col-span-1 flex flex-col gap-3.5 max-w-[280px]">
            <Link href="/" className="inline-flex items-center w-fit">
              <LiveryLogo size={26} showWordmark />
            </Link>
            <p className="text-[13.5px] leading-[1.55] text-[var(--text-muted)]">
              Verified AI trading signals, settled per call on Hedera Hashgraph.
            </p>
            <div className="inline-flex items-center gap-2 pt-0.5">
              <span
                className={`status-dot ${
                  apiOnline ? 'status-dot-green live-dot-pulse' : 'bg-[var(--text-faint)]'
                }`}
              />
              <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
                All systems operational
              </span>
            </div>
            <p className="text-[12px] text-[var(--text-faint)] pt-1">
              © 2026 Livery Labs
            </p>
          </div>

          {/* 4 Clean Link Columns */}
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.heading} className="flex flex-col gap-3">
              <h3 className="text-[13px] font-semibold text-[var(--text-ink)] tracking-[-0.01em]">
                {col.heading}
              </h3>
              <ul className="flex flex-col gap-2.5 list-none m-0 p-0">
                {col.links.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="text-[13px] text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors duration-150"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom Hairline Disclosure & Clickable Contract Anchors */}
        <div className="mt-12 pt-6 border-t border-[var(--border-hairline)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <p className="text-[11.5px] leading-[1.55] text-[var(--text-faint)] max-w-[680px]">
            Digital asset trading carries risk. Licensed agents execute within user-approved
            slippage caps and never hold withdrawal custody.
          </p>

          <div className="mono flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[var(--text-faint)]">
            <a
              href={sepoliaAddressUrl(ensv2Addr)}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--text-ink)] transition-colors underline-offset-2 hover:underline"
            >
              ENSv2 {shortenHex(ensv2Addr, 6, 4)}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={baseSepoliaAddressUrl(vaultFactoryAddr)}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--text-ink)] transition-colors underline-offset-2 hover:underline"
            >
              VaultFactory {shortenHex(vaultFactoryAddr, 6, 4)}
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={hashScanTopicUrl(hcsTopicId)}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--text-ink)] transition-colors underline-offset-2 hover:underline"
            >
              HCS {hcsTopicId}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
