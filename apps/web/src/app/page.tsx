'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AgentLiveryCard,
  LiveMarketSnapshot,
  RoundAuditBundle,
  SseEvent,
  TestnetManifest,
} from '@livery/shared/browser';
import {
  apiClient,
  subscribeToGuildEvents,
  type EvolutionPreviewResponse,
  type LedgerSummaryResponse,
  type MarketHistoryPoint,
  type Raw402ProbeResult,
  type StrongroomStatusResponse,
} from '../lib/api-client';
import { resolveGuildDirectlyFromSepolia } from '../lib/ens-live';
import { SidebarNav, type ObservatoryView } from '../components/SidebarNav';
import { TopHeaderBar } from '../components/TopHeaderBar';
import { OverviewView } from '../components/OverviewView';
import { TradingFloorView } from '../components/TradingFloorView';
import { CountingHouseView } from '../components/CountingHouseView';
import { WireInspectorDrawer } from '../components/WireInspectorDrawer';
import { LiveryRollView } from '../components/LiveryRollView';
import { EnsRecordSheet } from '../components/EnsRecordSheet';
import { StrongroomView } from '../components/StrongroomView';
import { ExternalBuyerModal } from '../components/ExternalBuyerModal';

const STAGE_LABELS: Record<number, string> = {
  1: '1/6 Settling x402 toll via Blocky402...',
  2: '2/6 Resolving Sepolia ENSv2 roster...',
  3: '3/6 Hired rival Scouts via x402...',
  4: '4/6 Skeptic auditing & stamping HCS...',
  5: '5/6 Executing SaucerSwap swap...',
  6: '6/6 Recording HCS & Bloxchain vault...',
};

export default function ObservatoryPage() {
  const [activeView, setActiveView] = useState<ObservatoryView>('overview');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [manifest, setManifest] = useState<TestnetManifest | null>(null);
  const [ledger, setLedger] = useState<LedgerSummaryResponse | null>(null);
  const [rounds, setRounds] = useState<RoundAuditBundle[]>([]);
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<LiveMarketSnapshot | null>(null);
  const [history, setHistory] = useState<MarketHistoryPoint[]>([]);
  const [vault, setVault] = useState<StrongroomStatusResponse | null>(null);
  const [evolutionPreview, setEvolutionPreview] = useState<EvolutionPreviewResponse | null>(null);

  const [cards, setCards] = useState<AgentLiveryCard[]>([]);
  const [sepoliaBlock, setSepoliaBlock] = useState<string | null>(null);
  const [browserDirectLatencyMs, setBrowserDirectLatencyMs] = useState<number | null>(null);
  const [ensSource, setEnsSource] = useState<
    'BROWSER_DIRECT_SEPOLIA' | 'API_RESOLVER' | 'LOADING'
  >('LOADING');

  const [apiOnline, setApiOnline] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [runningRound, setRunningRound] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const [refreshingEns, setRefreshingEns] = useState(false);
  const [pruning, setPruning] = useState(false);
  const [runningAllowedVault, setRunningAllowedVault] = useState(false);
  const [runningRogueVault, setRunningRogueVault] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [wireDrawerOpen, setWireDrawerOpen] = useState(false);
  const [wireRound, setWireRound] = useState<RoundAuditBundle | null>(null);
  const [probeResult, setProbeResult] = useState<Raw402ProbeResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [selectedEnsCard, setSelectedEnsCard] = useState<AgentLiveryCard | null>(null);
  const [buyerModalOpen, setBuyerModalOpen] = useState(false);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 5500);
  }, []);

  // Theme init from localStorage
  useEffect(() => {
    const saved = window.localStorage.getItem('livery-theme');
    if (saved === 'light' || saved === 'dark') {
      setTheme(saved);
      document.documentElement.dataset.theme = saved;
    } else {
      document.documentElement.dataset.theme = 'dark';
    }
  }, []);

  const handleToggleTheme = useCallback((next: 'dark' | 'light') => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem('livery-theme', next);
  }, []);

  // 0ms keyboard view shortcuts (1..5)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey) {
        return;
      }
      if (e.key === 'Escape') {
        setWireDrawerOpen(false);
        setSelectedEnsCard(null);
        setBuyerModalOpen(false);
        setMobileNavOpen(false);
        return;
      }
      const map: Record<string, ObservatoryView> = {
        '1': 'overview',
        '2': 'trading',
        '3': 'counting',
        '4': 'roster',
        '5': 'strongroom',
      };
      const target = map[e.key];
      if (target) setActiveView(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Overlay per-agent P&L computed by API onto browser-resolved Sepolia ENSv2 cards
  const refreshBrowserEns = useCallback(
    async (domain: string, fallbackLabels: readonly string[], apiCards?: AgentLiveryCard[]) => {
      setRefreshingEns(true);
      try {
        const direct = await resolveGuildDirectlyFromSepolia({
          parentDomain: domain,
          fallbackLabels,
        });
        const pnlMap = new Map(
          (apiCards ?? []).map((c) => [
            c.ensName.toLowerCase(),
            {
              earnedHbar: c.earnedHbar,
              spentHbar: c.spentHbar,
              netPnlHbar: c.netPnlHbar,
              skepticApprovalPct: c.skepticApprovalPct,
            },
          ]),
        );
        setCards(
          direct.cards.map((c) => {
            const p = pnlMap.get(c.ensName.toLowerCase());
            return p ? { ...c, ...p } : c;
          }),
        );
        setSepoliaBlock(direct.resolvedAtBlock);
        setBrowserDirectLatencyMs(direct.latencyMs);
        setEnsSource('BROWSER_DIRECT_SEPOLIA');
      } catch {
        if (apiCards && apiCards.length > 0) {
          setCards(apiCards);
          setEnsSource('API_RESOLVER');
        }
      } finally {
        setRefreshingEns(false);
      }
    },
    [],
  );

  const hydrateAll = useCallback(async () => {
    try {
      const m = await apiClient.getManifest();
      setManifest(m);
      setApiOnline(true);

      if (m.latestRounds.length > 0) {
        setRounds(m.latestRounds);
        setSelectedRoundId((cur) => cur ?? m.latestRounds[0]?.roundId ?? null);
      }

      const [ledgerRes, roundsRes, marketRes, vaultRes, rosterRes, evoRes] =
        await Promise.allSettled([
          apiClient.getLedger(),
          apiClient.getRounds(),
          apiClient.getMarketSnapshot(),
          apiClient.getVaultStatus(),
          apiClient.getRoster(),
          apiClient.getEvolutionPreview(),
        ]);

      if (ledgerRes.status === 'fulfilled') setLedger(ledgerRes.value);
      if (roundsRes.status === 'fulfilled' && roundsRes.value.rounds.length > 0) {
        setRounds(roundsRes.value.rounds);
        setSelectedRoundId((cur) => cur ?? roundsRes.value.rounds[0]?.roundId ?? null);
      }
      if (marketRes.status === 'fulfilled') {
        setSnapshot(marketRes.value.snapshot);
        setHistory(marketRes.value.history);
      }
      if (vaultRes.status === 'fulfilled') setVault(vaultRes.value);
      if (evoRes.status === 'fulfilled') setEvolutionPreview(evoRes.value);

      const apiCards = rosterRes.status === 'fulfilled' ? rosterRes.value.cards : undefined;
      if (apiCards && apiCards.length > 0 && rosterRes.status === 'fulfilled') {
        const apiBlock = rosterRes.value.resolvedAtBlock;
        setCards((prev) => (prev.length === 0 ? apiCards : prev));
        setSepoliaBlock((prev) => prev ?? apiBlock);
      }

      const domain = m.ens.parentDomain || process.env.NEXT_PUBLIC_ENS_PARENT_DOMAIN;
      if (domain) {
        void refreshBrowserEns(domain, m.ens.roster, apiCards);
      }
    } catch {
      setApiOnline(false);
    }
  }, [refreshBrowserEns]);

  useEffect(() => {
    void hydrateAll();
  }, [hydrateAll]);

  // Live SSE subscription
  useEffect(() => {
    const unsub = subscribeToGuildEvents(
      (evt: SseEvent) => {
        if (evt.stage) setActiveStage(evt.stage);
        if (evt.type === 'ROUND_COMPLETED' || evt.type === 'LIVERY_EVOLUTION' || evt.type === 'VAULT_GUARDRAIL') {
          void hydrateAll();
        }
      },
      (connected) => setSseConnected(connected),
    );
    return unsub;
  }, [hydrateAll]);

  const handleRunSandboxRound = useCallback(
    async (simulateSlippageStress = false) => {
      if (runningRound) return;
      setRunningRound(true);
      setActiveStage(1);
      try {
        const bundle = await apiClient.runSandboxRound(simulateSlippageStress);
        setSelectedRoundId(bundle.roundId);
        await hydrateAll();
        showToast(
          'ok',
          simulateSlippageStress
            ? `Round #${bundle.roundNumber} VETOED (${bundle.skepticVerdict.reasonCode}) — capital preserved.`
            : `Round #${bundle.roundNumber} settled live on Hedera & Base Sepolia!`,
        );
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Sandbox round failed');
      } finally {
        setRunningRound(false);
        setActiveStage(0);
      }
    },
    [runningRound, hydrateAll, showToast],
  );

  const handleProbeLive402 = useCallback(async () => {
    setProbing(true);
    try {
      const res = await apiClient.probeLive402Challenge();
      setProbeResult(res);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Live 402 probe failed');
    } finally {
      setProbing(false);
    }
  }, [showToast]);

  const handleTestAllowedVault = useCallback(async () => {
    setRunningAllowedVault(true);
    try {
      const proof = await apiClient.testAllowedVault();
      await hydrateAll();
      showToast('ok', `Approved settlement executed on Base Sepolia (${proof.txHash.slice(0, 12)}...)`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Allowed settlement failed');
    } finally {
      setRunningAllowedVault(false);
    }
  }, [hydrateAll, showToast]);

  const handleTestRogueVault = useCallback(async () => {
    setRunningRogueVault(true);
    try {
      const proof = await apiClient.testRogueVault();
      await hydrateAll();
      showToast(
        'ok',
        `Rogue 0.5000 ETH drain blocked on-chain (${proof.decodedRevertReason ?? 'reverted'})!`,
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Rogue drain test failed');
    } finally {
      setRunningRogueVault(false);
    }
  }, [hydrateAll, showToast]);

  const handleTriggerPrune = useCallback(async () => {
    setPruning(true);
    try {
      const receipt = await apiClient.triggerEvolutionPrune(true);
      await hydrateAll();
      showToast(
        'ok',
        `Revoked ${receipt.firedScoutEns} and spawned ${receipt.spawnedHeirEns} on Sepolia ENSv2!`,
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Evolution pruning failed');
    } finally {
      setPruning(false);
    }
  }, [hydrateAll, showToast]);

  const parentDomain = manifest?.ens.parentDomain ?? null;

  return (
    <div className="livery-app-shell">
      <SidebarNav
        activeView={activeView}
        onSelectView={setActiveView}
        parentDomain={parentDomain}
        sepoliaBlock={sepoliaBlock}
        sseConnected={sseConnected}
        apiOnline={apiOnline}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="livery-main">
        <TopHeaderBar
          activeView={activeView}
          snapshot={snapshot}
          pricingRegime={ledger?.pricing.regime ?? 'HEALTHY_STANDARD'}
          runningRound={runningRound}
          runningStageLabel={STAGE_LABELS[activeStage] ?? null}
          onRunSandboxRound={() => void handleRunSandboxRound(false)}
          onOpenBuyerModal={() => setBuyerModalOpen(true)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="livery-content">
          {toast && (
            <div
              className="px-4 py-2.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-3"
              style={{
                backgroundColor:
                  toast.kind === 'ok' ? 'var(--positive-soft)' : 'var(--negative-soft)',
                color: toast.kind === 'ok' ? 'var(--positive)' : 'var(--negative)',
                border: `1px solid ${toast.kind === 'ok' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
              }}
              role="status"
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-[12px] underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeView === 'overview' && (
            <OverviewView
              ledger={ledger}
              rounds={rounds}
              cards={cards}
              vault={vault}
              activeStage={activeStage}
              runningRound={runningRound}
              onNavigate={setActiveView}
              onInspectRound={(r) => setSelectedRoundId(r.roundId)}
              onInspectWire={(r) => {
                setWireRound(r);
                setWireDrawerOpen(true);
              }}
            />
          )}

          {activeView === 'trading' && (
            <TradingFloorView
              snapshot={snapshot}
              history={history}
              rounds={rounds}
              selectedRoundId={selectedRoundId}
              onSelectRoundId={setSelectedRoundId}
              runningRound={runningRound}
              onRunSlippageStress={() => void handleRunSandboxRound(true)}
            />
          )}

          {activeView === 'counting' && (
            <CountingHouseView
              ledger={ledger}
              onInspectWire={(r) => {
                setWireRound(r);
                setWireDrawerOpen(true);
              }}
              onProbeLive402={() => {
                setWireRound(rounds[0] ?? null);
                setWireDrawerOpen(true);
                void handleProbeLive402();
              }}
            />
          )}

          {activeView === 'roster' && (
            <LiveryRollView
              parentDomain={parentDomain}
              cards={cards}
              sepoliaBlock={sepoliaBlock}
              browserDirectLatencyMs={browserDirectLatencyMs}
              ensSource={ensSource}
              evolutionPreview={evolutionPreview}
              evolutionHistory={evolutionPreview?.history ?? manifest?.evolutionHistory ?? []}
              refreshingEns={refreshingEns}
              pruning={pruning}
              onRefreshEns={() => {
                if (parentDomain) {
                  void apiClient
                    .getRoster(true)
                    .then((r) => refreshBrowserEns(parentDomain, r.rosterLabels, r.cards))
                    .catch(() => refreshBrowserEns(parentDomain, manifest?.ens.roster ?? []));
                }
              }}
              onSelectCard={setSelectedEnsCard}
              onTriggerPrune={() => void handleTriggerPrune()}
            />
          )}

          {activeView === 'strongroom' && (
            <StrongroomView
              vault={vault}
              runningAllowed={runningAllowedVault}
              runningRogue={runningRogueVault}
              onTestAllowed={() => void handleTestAllowedVault()}
              onTestRogue={() => void handleTestRogueVault()}
            />
          )}
        </main>
      </div>

      <WireInspectorDrawer
        open={wireDrawerOpen}
        round={wireRound}
        probeResult={probeResult}
        probing={probing}
        onProbeLive402={() => void handleProbeLive402()}
        onClose={() => setWireDrawerOpen(false)}
      />

      <EnsRecordSheet card={selectedEnsCard} onClose={() => setSelectedEnsCard(null)} />

      <ExternalBuyerModal
        open={buyerModalOpen}
        onClose={() => setBuyerModalOpen(false)}
        deskAccountId={ledger?.audited.deskAccountId ?? manifest?.hedera.accounts.desk?.accountId ?? null}
        externalPriceHbar={ledger?.pricing.externalPriceHbar ?? '0.0500 HBAR'}
        probeResult={probeResult}
        probing={probing}
        runningRound={runningRound}
        onProbeLive402={() => void handleProbeLive402()}
        onRunSandboxRound={() => void handleRunSandboxRound(false)}
      />
    </div>
  );
}
