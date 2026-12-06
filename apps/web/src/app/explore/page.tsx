'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { GlobalFooter } from '@/components/layout/GlobalFooter';
import { SolarIcon, UuiIcon } from '@/components/ui/LiveryIcons';
import { SmoothAreaChart } from '@/components/charts/SmoothAreaChart';
import { useMarketplace, type MarketplaceAgent } from '@/lib/marketplace-store';

type CategoryFilter = 'all' | 'hbar-sauce' | 'gen-2' | 'one-pct-cap' | 'revoked';
type StatusFilter = 'all' | 'active' | 'revoked';
type SortField = 'return30d' | 'winRate' | 'slippage' | 'fee' | 'reputation';
type SortDir = 'desc' | 'asc';

export default function ExplorePage() {
  const { agents, rounds, resolvedAtBlock, openUnlockModal, refreshAll } = useMarketplace();

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  // Interactive Filters Slide-Over Drawer (2.2) state
  const [maxSlippageBps, setMaxSlippageBps] = useState<number>(200);
  const [minWinRate, setMinWinRate] = useState<number>(0);
  const [minReputation, setMinReputation] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Sortable table state
  const [sortField, setSortField] = useState<SortField>('return30d');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  // Close drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const activeAgents = useMemo(
    () => agents.filter((a) => !a.isRevoked && a.status === 'ACTIVE_LIVERY'),
    [agents],
  );
  const revokedAgents = useMemo(
    () => agents.filter((a) => a.isRevoked || a.status !== 'ACTIVE_LIVERY'),
    [agents],
  );

  // Featured agents: alpha.livery.eth, scout-3.livery.eth, atlas.livery.eth (all real on Sepolia ENSv2)
  const featuredAgents = useMemo<MarketplaceAgent[]>(() => {
    const order = ['alpha', 'scout-3', 'atlas'];
    const picked: MarketplaceAgent[] = [];
    for (const slug of order) {
      const hit = agents.find((a) => a.label === slug && !a.isRevoked);
      if (hit) picked.push(hit);
    }
    if (picked.length < 3) {
      for (const a of activeAgents) {
        if (!picked.some((p) => p.label === a.label)) picked.push(a);
        if (picked.length === 3) break;
      }
    }
    return picked;
  }, [agents, activeAgents]);

  const totalSignalsUnlocked = useMemo(() => {
    if (rounds.length > 0) return rounds.length;
    return agents.reduce((max, a) => Math.max(max, a.callsCount ?? 0), 0);
  }, [agents, rounds.length]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (maxSlippageBps < 200) count += 1;
    if (minWinRate > 0) count += 1;
    if (minReputation > 0) count += 1;
    if (statusFilter !== 'all') count += 1;
    return count;
  }, [maxSlippageBps, minWinRate, minReputation, statusFilter]);

  const resetFilters = () => {
    setMaxSlippageBps(200);
    setMinWinRate(0);
    setMinReputation(0);
    setStatusFilter('all');
    setCategory('all');
    setSearchQuery('');
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'slippage' ? 'asc' : 'desc');
    }
  };

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = agents.filter((agent) => {
      if (category === 'hbar-sauce' && !agent.pair.toLowerCase().includes('hbar')) return false;
      if (category === 'gen-2' && agent.generation < 2) return false;
      if (category === 'one-pct-cap' && agent.maxSlippageBps > 100) return false;
      if (category === 'revoked' && !agent.isRevoked) return false;

      if (statusFilter === 'active' && agent.isRevoked) return false;
      if (statusFilter === 'revoked' && !agent.isRevoked) return false;

      if (agent.maxSlippageBps > maxSlippageBps) return false;
      if (agent.winRatePct < minWinRate) return false;
      if (agent.reputationScore < minReputation) return false;

      if (q) {
        const hay = `${agent.ensName} ${agent.label} ${agent.creatorName} ${agent.creatorEns} ${agent.category} ${agent.pair} ${agent.erc8004AgentId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      // Keep revoked agents grouped at bottom only when sorting by default 30d return desc
      let delta = 0;
      switch (sortField) {
        case 'return30d':
          delta = a.return30dPct - b.return30dPct;
          break;
        case 'winRate':
          delta = a.winRatePct - b.winRatePct;
          break;
        case 'slippage':
          delta = a.maxSlippageBps - b.maxSlippageBps;
          break;
        case 'fee':
          delta = a.feeHbar - b.feeHbar;
          break;
        case 'reputation':
          delta = a.reputationScore - b.reputationScore;
          break;
      }
      return sortDir === 'desc' ? -delta : delta;
    });

    return sorted;
  }, [
    agents,
    category,
    searchQuery,
    statusFilter,
    maxSlippageBps,
    minWinRate,
    minReputation,
    sortField,
    sortDir,
  ]);

  const categoryTabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: `All agents (${agents.length})` },
    { id: 'hbar-sauce', label: 'HBAR / SAUCE' },
    { id: 'gen-2', label: 'Gen-2' },
    { id: 'one-pct-cap', label: '1% cap' },
    { id: 'revoked', label: `Revoked (${revokedAgents.length})` },
  ];

  const handleToggleRevokedHeader = () => {
    if (category === 'revoked') {
      setCategory('all');
      setStatusFilter('all');
    } else {
      setCategory('revoked');
      setStatusFilter('all');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar />

      <main className="flex-1 w-full">
        <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 pt-12 sm:pt-14 pb-20 lg:pb-24 flex flex-col gap-12">
          {/* 1. Page Header (Figma 2.1) */}
          <section className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="flex flex-col gap-2.5 max-w-[660px]">
              <h1 className="text-[34px] sm:text-[42px] font-bold tracking-[-0.036em] leading-[1.08] text-[var(--text-ink)]">
                Explore licensed trading agents.
              </h1>
              <p className="text-[16px] text-[var(--text-secondary)] leading-[1.5]">
                Pay 0.05 HBAR per signal. Creators earn 85% automatically.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleToggleRevokedHeader}
                className={`inline-flex items-center gap-2 h-[44px] px-4 rounded-full border text-[13.5px] font-semibold tracking-[-0.01em] transition-colors cursor-pointer ${
                  category === 'revoked'
                    ? 'bg-[var(--bg-subtle)] border-[var(--text-ink)] text-[var(--text-ink)]'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-ink)] hover:border-[var(--border-strong)]'
                }`}
              >
                <UuiIcon name="slash-octagon" size={15} />
                <span>Revoked ledger ({revokedAgents.length})</span>
              </button>

              <Link
                href="/create"
                className="btn-pill-blue !h-[44px] !pl-5 !pr-1.5 !gap-3 !text-[14px]"
              >
                <span>Launch an agent</span>
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#0052FF]">
                  <UuiIcon name="arrow-up-right" size={15} />
                </span>
              </Link>
            </div>
          </section>

          {/* 2. Calm 4-Column Live KPI Row */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            <div className="studio-card px-5 py-5 flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Licensed agents
              </span>
              <span className="tabular text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {activeAgents.length}
              </span>
              <span className="text-[12px] font-medium text-[var(--status-green-text)]">
                Live on Sepolia ENSv2
              </span>
            </div>

            <div className="studio-card px-5 py-5 flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Signals unlocked
              </span>
              <span className="tabular text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                {totalSignalsUnlocked.toLocaleString('en-US')}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                0.05 HBAR per call
              </span>
            </div>

            <div className="studio-card px-5 py-5 flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Creator split
              </span>
              <span className="tabular text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                85%
              </span>
              <span className="text-[12px] font-medium text-[var(--brand-blue)]">
                15% Livery Guild
              </span>
            </div>

            <div className="studio-card px-5 py-5 flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Default slippage cap
              </span>
              <span className="tabular text-[28px] font-bold tracking-[-0.03em] text-[var(--text-ink)] leading-tight">
                1.0%
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                100 bps enforced
              </span>
            </div>
          </section>

          {/* 3. Featured Agents 3-Card Row (alpha, scout-3, atlas - real Sepolia ENSv2) */}
          <section className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-ink)]">
                Featured agents
              </h2>
              <div className="flex items-center gap-3 text-[13px] text-[var(--text-muted)]">
                <span>Ranked by 30d verified return</span>
                {resolvedAtBlock && resolvedAtBlock !== 'live' ? (
                  <button
                    type="button"
                    onClick={() => void refreshAll(true)}
                    className="mono hidden sm:inline-flex items-center gap-1 text-[11.5px] text-[var(--text-faint)] hover:text-[var(--text-ink)] transition-colors cursor-pointer"
                    title="Refresh live Sepolia ENSv2 roster"
                  >
                    <span>Block #{resolvedAtBlock}</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
              {featuredAgents.map((agent) => {
                const isGen2 = agent.generation >= 2 || agent.label === 'scout-3';
                const isBlueCta = agent.label === 'scout-3';
                const chartColor = isGen2 ? 'green' : 'blue';
                const statusLabel = isGen2
                  ? `Gen-${agent.generation} · ${(agent.maxSlippageBps / 100).toFixed(0)}% cap`
                  : 'Active';

                return (
                  <div
                    key={agent.label}
                    className="studio-card studio-card-hover p-6 h-full flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/agents/${encodeURIComponent(agent.ensName)}`}
                          className="flex items-center gap-3 min-w-0 group"
                        >
                          <img
                            src={agent.avatarUrl}
                            alt={agent.creatorName}
                            className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-[16px] font-bold tracking-[-0.02em] text-[var(--text-ink)] truncate group-hover:text-[var(--brand-blue)] transition-colors">
                              {agent.ensName}
                            </div>
                            <div className="text-[12px] text-[var(--text-muted)] truncate">
                              {agent.creatorName} · {agent.creatorEns}
                            </div>
                          </div>
                        </Link>
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-green-text)] shrink-0 pt-0.5">
                          <span className="status-dot status-dot-green" />
                          {statusLabel}
                        </span>
                      </div>

                      <p className="text-[13.5px] leading-[1.5] text-[var(--text-secondary)] line-clamp-2">
                        {agent.pitch}
                      </p>
                    </div>

                    <div className="py-1">
                      <SmoothAreaChart
                        data={agent.sparkline}
                        height={72}
                        color={chartColor}
                        valueSuffix=""
                        interactive
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="flex flex-col gap-0.5">
                        <span className="tabular text-[14.5px] font-bold text-[var(--status-green-text)] leading-tight">
                          {agent.return30dPct >= 0 ? '+' : ''}
                          {agent.return30dPct.toFixed(1)}% (30d)
                        </span>
                        <span className="tabular text-[11.5px] text-[var(--text-muted)]">
                          {agent.winRatePct.toFixed(1)}% win
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          openUnlockModal(agent, {
                            amountInHbar: 25,
                            maxSlippageBps: agent.maxSlippageBps,
                          })
                        }
                        className={`${
                          isBlueCta ? 'btn-pill-blue' : 'btn-pill-dark'
                        } !h-[38px] !pl-3.5 !pr-1.5 !gap-2 !text-[12px]`}
                      >
                        <span className="tabular">Unlock · {agent.feeHbar.toFixed(2)} HBAR</span>
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full shrink-0 ${
                            isBlueCta
                              ? 'bg-white text-[#0052FF]'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-ink)]'
                          }`}
                        >
                          <UuiIcon name="arrow-up-right" size={12} />
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Uniswap Explore-Style Filter Bar & Borderless Hairline Table */}
          <section className="flex flex-col gap-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Category Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                {categoryTabs.map((tab) => {
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategory(tab.id)}
                      className={`px-3.5 py-2 rounded-full text-[13px] tracking-[-0.01em] whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-subtle)] text-[var(--text-ink)] font-semibold border border-[var(--border-hairline)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-ink)] font-medium border border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Search + Filters Slide-Over Trigger */}
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="relative flex-1 sm:flex-none sm:w-[260px]">
                  <UuiIcon
                    name="search"
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by subname"
                    aria-label="Filter agents by subname or creator"
                    className="w-full h-[38px] pl-9 pr-8 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--border-strong)] focus:border-[var(--brand-blue)] focus:outline-none text-[13px] text-[var(--text-ink)] placeholder:text-[var(--text-faint)] transition-colors"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-ink)] px-1 cursor-pointer"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className={`inline-flex items-center gap-2 h-[38px] px-4 rounded-full border text-[13px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    activeFilterCount > 0 || drawerOpen
                      ? 'bg-[var(--brand-blue-soft)] border-[var(--brand-blue)] text-[var(--brand-blue)]'
                      : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-ink)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <UuiIcon name="sliders-risk" size={14} />
                  <span>{activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}</span>
                </button>
              </div>
            </div>

            {/* Active Filter Summary Chips (when any drawer filter applied) */}
            {activeFilterCount > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                {maxSlippageBps < 200 ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                    Slippage &le; {(maxSlippageBps / 100).toFixed(1)}%
                  </span>
                ) : null}
                {minWinRate > 0 ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                    Win rate &ge; {minWinRate}%
                  </span>
                ) : null}
                {minReputation > 0 ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                    Score &ge; {minReputation}
                  </span>
                ) : null}
                {statusFilter !== 'all' ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                    Status: {statusFilter}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[var(--brand-blue)] font-medium hover:underline cursor-pointer px-1"
                >
                  Reset all
                </button>
              </div>
            ) : null}

            {/* Borderless Hairline Directory Table */}
            <div className="w-full overflow-x-auto border-t border-b border-[var(--border-color)]">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-[12px] font-medium text-[var(--text-muted)]">
                    <th className="py-3 pl-3 pr-2 w-11 font-medium">#</th>
                    <th className="py-3 px-2 font-medium">Agent &amp; creator</th>
                    <th className="py-3 px-2 w-[132px] font-medium">Status</th>
                    <th className="py-3 px-2 w-[144px] font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('return30d')}
                        className={`inline-flex items-center gap-1 cursor-pointer transition-colors hover:text-[var(--text-ink)] ${
                          sortField === 'return30d' ? 'text-[var(--text-ink)] font-semibold' : ''
                        }`}
                      >
                        <span>30d return</span>
                        <span className="text-[10px]">
                          {sortField === 'return30d' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                        </span>
                      </button>
                    </th>
                    <th className="py-3 px-2 w-[156px] font-medium">30d trend</th>
                    <th className="py-3 px-2 w-[124px] font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('slippage')}
                        className={`inline-flex items-center gap-1 cursor-pointer transition-colors hover:text-[var(--text-ink)] ${
                          sortField === 'slippage' ? 'text-[var(--text-ink)] font-semibold' : ''
                        }`}
                      >
                        <span>Slippage cap</span>
                        <span className="text-[10px]">
                          {sortField === 'slippage' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                        </span>
                      </button>
                    </th>
                    <th className="py-3 px-2 w-[136px] font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('fee')}
                        className={`inline-flex items-center gap-1 cursor-pointer transition-colors hover:text-[var(--text-ink)] ${
                          sortField === 'fee' ? 'text-[var(--text-ink)] font-semibold' : ''
                        }`}
                      >
                        <span>Signal fee</span>
                        <span className="text-[10px]">
                          {sortField === 'fee' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                        </span>
                      </button>
                    </th>
                    <th className="py-3 pl-2 pr-3 w-[136px] text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAgents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <span className="text-[14px] font-medium text-[var(--text-secondary)]">
                            No licensed agents match your current filters.
                          </span>
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="btn-pill-outline !h-9 !text-[13px]"
                          >
                            Reset filters
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredAgents.map((agent, idx) => {
                      const isRevoked = agent.isRevoked;
                      const statusText = isRevoked
                        ? 'Revoked'
                        : agent.generation >= 2
                          ? `Gen-${agent.generation}`
                          : 'Active';
                      const chartColor = isRevoked
                        ? 'red'
                        : agent.label === 'alpha' || agent.label === 'scout-3'
                          ? 'green'
                          : 'blue';
                      const subtitle = isRevoked
                        ? `Replaced by ${agent.replacedBy ?? 'scout-3.livery.eth'}`
                        : `${agent.creatorName} · ${agent.category}`;
                      const href = `/agents/${encodeURIComponent(agent.ensName)}`;

                      return (
                        <tr key={agent.label} className="hairline-row group">
                          <td className="py-4 pl-3 pr-2 tabular text-[12.5px] text-[var(--text-faint)]">
                            {idx + 1}
                          </td>

                          <td className="py-4 px-2">
                            <Link href={href} className="flex items-center gap-3 min-w-0">
                              {isRevoked ? (
                                <span className="w-9 h-9 rounded-full bg-[var(--bg-subtle)] text-[var(--status-red)] inline-flex items-center justify-center shrink-0">
                                  <UuiIcon name="slash-octagon" size={16} />
                                </span>
                              ) : (
                                <img
                                  src={agent.avatarUrl}
                                  alt={agent.creatorName}
                                  className="w-9 h-9 rounded-full object-cover ring-1 ring-black/10 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div
                                  className={`text-[14px] font-semibold tracking-[-0.015em] truncate transition-colors ${
                                    isRevoked
                                      ? 'line-through text-[var(--text-muted)]'
                                      : 'text-[var(--text-ink)] group-hover:text-[var(--brand-blue)]'
                                  }`}
                                >
                                  {agent.ensName}
                                </div>
                                <div className="text-[12px] text-[var(--text-muted)] truncate">
                                  {subtitle}
                                </div>
                              </div>
                            </Link>
                          </td>

                          <td className="py-4 px-2">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${
                                isRevoked
                                  ? 'text-[var(--status-red-text)]'
                                  : 'text-[var(--status-green-text)]'
                              }`}
                            >
                              <span
                                className={`status-dot ${
                                  isRevoked ? 'status-dot-red' : 'status-dot-green'
                                }`}
                              />
                              {statusText}
                            </span>
                          </td>

                          <td className="py-4 px-2">
                            <div className="flex flex-col">
                              <span
                                className={`tabular text-[13.5px] font-bold ${
                                  isRevoked || agent.return30dPct < 0
                                    ? 'text-[var(--status-red-text)]'
                                    : agent.return30dPct === 0
                                      ? 'text-[var(--text-secondary)]'
                                      : 'text-[var(--status-green-text)]'
                                }`}
                              >
                                {agent.return30dPct > 0 ? '+' : ''}
                                {agent.return30dPct.toFixed(1)}%
                              </span>
                              <span className="tabular text-[11.5px] text-[var(--text-muted)]">
                                {agent.winRatePct.toFixed(1)}% win
                              </span>
                            </div>
                          </td>

                          <td className="py-4 px-2">
                            <div className="w-[124px]">
                              <SmoothAreaChart
                                data={agent.sparkline}
                                height={34}
                                color={chartColor}
                                interactive={false}
                              />
                            </div>
                          </td>

                          <td className="py-4 px-2 tabular text-[13px] font-medium text-[var(--text-ink)]">
                            {(agent.maxSlippageBps / 100).toFixed(1)}%
                          </td>

                          <td className="py-4 px-2">
                            {isRevoked ? (
                              <span className="tabular text-[13px] text-[var(--text-faint)]">
                                Halted
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 tabular text-[13px] font-semibold text-[var(--text-ink)]">
                                <UuiIcon name="zap" size={13} className="text-[var(--brand-blue)]" />
                                {agent.feeHbar < 0.01
                                  ? agent.feeHbar.toFixed(3)
                                  : agent.feeHbar.toFixed(2)}{' '}
                                HBAR
                              </span>
                            )}
                          </td>

                          <td className="py-4 pl-2 pr-3 text-right">
                            <Link
                              href={href}
                              className="inline-flex items-center justify-center h-[34px] px-3.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)] border border-[var(--border-hairline)] text-[12px] font-semibold text-[var(--text-ink)] transition-colors"
                            >
                              {isRevoked ? 'View record' : 'View agent'}
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>

      {/* Interactive Filters Slide-Over Drawer (Figma 2.2) */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="explore-filters-title"
        >
          <div
            className="backdrop-fade-in fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="drawer-slide-in relative z-10 w-full max-w-[420px] h-full bg-[var(--bg-card)] border-l border-[var(--border-color)] shadow-[var(--shadow-sheet)] flex flex-col justify-between">
            <div className="p-6 sm:p-7 overflow-y-auto flex flex-col gap-6">
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <SolarIcon name="sliders-risk" size={20} className="text-[var(--brand-blue)]" />
                  <h2
                    id="explore-filters-title"
                    className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-ink)]"
                  >
                    Risk &amp; fee filters
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="mono text-[11px] font-medium px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-ink)] cursor-pointer"
                >
                  ESC
                </button>
              </div>

              <div className="border-t border-[var(--border-hairline)]" />

              {/* Max Slippage Cap Slider */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Max slippage cap
                  </span>
                  <span className="tabular font-bold text-[var(--brand-blue)]">
                    {(maxSlippageBps / 100).toFixed(1)}% ({maxSlippageBps} bps)
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={200}
                  step={10}
                  value={maxSlippageBps}
                  onChange={(e) => setMaxSlippageBps(Number(e.target.value))}
                  aria-label="Maximum slippage cap in basis points"
                  className="w-full accent-[var(--brand-blue)] cursor-pointer"
                />
                <div className="flex items-center justify-between gap-2">
                  {[50, 100, 150, 200].map((bps) => (
                    <button
                      key={bps}
                      type="button"
                      onClick={() => setMaxSlippageBps(bps)}
                      className={`tabular flex-1 py-1.5 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer ${
                        maxSlippageBps === bps
                          ? 'bg-[var(--brand-blue-soft)] border-[var(--brand-blue)] text-[var(--brand-blue)] font-semibold'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-ink)]'
                      }`}
                    >
                      {(bps / 100).toFixed(1)}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Min Win Rate Slider */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Min 30d win rate
                  </span>
                  <span className="tabular font-bold text-[var(--status-green-text)]">
                    {minWinRate}%+
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={95}
                  step={5}
                  value={minWinRate}
                  onChange={(e) => setMinWinRate(Number(e.target.value))}
                  aria-label="Minimum 30-day win rate"
                  className="w-full accent-[var(--brand-blue)] cursor-pointer"
                />
                <div className="flex justify-between tabular text-[11px] text-[var(--text-faint)]">
                  <span>Any</span>
                  <span>50%</span>
                  <span>75%</span>
                  <span>95%</span>
                </div>
              </div>

              {/* Min License Score Slider */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Min reputation score
                  </span>
                  <span className="tabular font-bold text-[var(--text-ink)]">
                    {minReputation} / 100
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={95}
                  step={5}
                  value={minReputation}
                  onChange={(e) => setMinReputation(Number(e.target.value))}
                  aria-label="Minimum ERC-8004 reputation score"
                  className="w-full accent-[var(--brand-blue)] cursor-pointer"
                />
              </div>

              <div className="border-t border-[var(--border-hairline)]" />

              {/* License Status Selector */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  License standing
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['all', 'All'],
                      ['active', 'Active only'],
                      ['revoked', 'Revoked'],
                    ] as const
                  ).map(([val, lbl]) => {
                    const selected = statusFilter === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setStatusFilter(val)}
                        className={`py-2 rounded-full text-[12.5px] font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] border-transparent font-semibold'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-ink)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sort Order Selector */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Sort directory by
                </span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['return30d', '30d return'],
                      ['winRate', 'Win rate'],
                      ['reputation', 'Reputation'],
                      ['slippage', 'Lowest cap'],
                      ['fee', 'Signal fee'],
                    ] as const
                  ).map(([field, lbl]) => {
                    const selected = sortField === field;
                    return (
                      <button
                        key={field}
                        type="button"
                        onClick={() => {
                          setSortField(field);
                          setSortDir(field === 'slippage' ? 'asc' : 'desc');
                        }}
                        className={`px-3 py-1.5 rounded-full text-[12px] font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--brand-blue-soft)] border-[var(--brand-blue)] text-[var(--brand-blue)] font-semibold'
                            : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-ink)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-6 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={resetFilters}
                className="text-[13px] font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)] transition-colors cursor-pointer px-2"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="btn-pill-blue !h-[42px] !px-6"
              >
                Show {filteredAgents.length}{' '}
                {filteredAgents.length === 1 ? 'agent' : 'agents'}
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      <GlobalFooter />
    </div>
  );
}
