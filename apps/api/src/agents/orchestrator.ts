/**
 * House Master 6-Stage Autonomous Orchestrator (`desk.livery.eth`).
 *
 * Strictly separates:
 *  - `AUDITED_EXTERNAL` rounds (paid by genuine external counterparties to `DESK_HEDERA_ACCOUNT_ID`,
 *    stamped onto `AUDITED_HCS_LEDGER_TOPIC_ID` & `AUDITED_HCS_DEBATE_TOPIC_ID`)
 *  - `JUDGE_SANDBOX` rounds (paid by `SANDBOX_CALLER` -> `SANDBOX_DESK` via real `Blocky402` x402,
 *    stamped exclusively onto `SANDBOX_HCS_TOPIC_ID`, NEVER touching the audited Desk account)
 *
 * Also handles startup rehydration from `deployments/testnet-manifest.json` + HCS Mirror Node,
 * single-flight sandbox request attachment, surge pricing tracking, and per-agent P&L aggregation.
 */

import {
  GUILD_ECONOMICS_TINYBARS,
  SURGE_WINDOW_MS,
  computeAdaptivePricing,
  computeRoundCashflow,
  formatHbar,
  hashScanTopicUrl,
  hbarToTinybars,
  tinybarsToHbarNumber,
  type AdaptivePricingQuote,
  type AgentLiveryCard,
  type LiveMarketSnapshot,
  type RoundAuditBundle,
  type RoundMode,
  type ScoutProposal,
  type SkepticAuditVerdict,
  type VaultGuardrailReceipt,
  type X402HandshakeWire,
} from '@livery/shared';
import { getAgentHederaEnvKeys, loadManifest, saveManifest } from '../lib/manifest.js';
import { sseHub } from '../lib/sse.js';
import { createHederaEcdsaClient, getMirrorBalanceTinybars } from '../hedera/client.js';
import {
  appendHcsJsonEnvelope,
  fetchMergedHcsTopicRecords,
  type HcsLedgerRecord,
} from '../hedera/hcs-ledger.js';
import { fetchVerifiedMarketSnapshot } from '../hedera/market-feeds.js';
import { executeSaucerSwapWhbarToSauce } from '../hedera/saucerswap.js';
import { payAndFetchJson } from '../hedera/x402.js';
import { resolveLiveEnsRoster, type AgentPnlSnapshot } from '../ens/resolver.js';
import { submitPositiveErc8004Feedback } from '../ens/evolution.js';
import { executeAllowedSettlement } from '../vault/bloxchain.js';
import { selectWinningProposal } from './scouts.js';

const MAX_CACHED_ROUNDS = 40;
const MAX_MANIFEST_ROUNDS = 10;

export class GuildOrchestrator {
  private rounds: RoundAuditBundle[] = [];
  private externalCallTimestampsMs: number[] = [];
  private inFlightStandardSandbox: Promise<RoundAuditBundle> | null = null;
  private inFlightStressSandbox: Promise<RoundAuditBundle> | null = null;
  private internalPort: number;

  constructor(port = 4020) {
    this.internalPort = port;
  }

  setInternalPort(port: number): void {
    this.internalPort = port;
  }

  getLoopbackBaseUrl(): string {
    return `http://127.0.0.1:${this.internalPort}`;
  }

  /** Rehydrate cached RoundAuditBundles from manifest and warm HCS Mirror Node buffers on boot. */
  async rehydrateOnStartup(): Promise<{
    restoredRounds: number;
    auditedHcsCount: number;
    sandboxHcsCount: number;
  }> {
    const manifest = loadManifest();
    this.rounds = [...(manifest.latestRounds ?? [])].sort(
      (a, b) => new Date(b.completedAtIso).getTime() - new Date(a.completedAtIso).getTime(),
    );

    const auditedTopic = manifest.hedera.topics.auditedLedger;
    const debateTopic = manifest.hedera.topics.auditedDebate;
    const sandboxTopic = manifest.hedera.topics.sandbox;

    const [auditedRows, , sandboxRows] = await Promise.all([
      auditedTopic ? fetchMergedHcsTopicRecords(auditedTopic, 50) : Promise.resolve([]),
      debateTopic ? fetchMergedHcsTopicRecords(debateTopic, 50) : Promise.resolve([]),
      sandboxTopic ? fetchMergedHcsTopicRecords(sandboxTopic, 50) : Promise.resolve([]),
    ]);

    return {
      restoredRounds: this.rounds.length,
      auditedHcsCount: auditedRows.length,
      sandboxHcsCount: sandboxRows.length,
    };
  }

  getRecentExternalCallCount(): number {
    const cutoff = Date.now() - SURGE_WINDOW_MS;
    this.externalCallTimestampsMs = this.externalCallTimestampsMs.filter((t) => t >= cutoff);
    return this.externalCallTimestampsMs.length;
  }

  async getCurrentAdaptivePricing(): Promise<{
    pricing: AdaptivePricingQuote;
    deskBalanceTinybars: bigint;
    recentCallsIn10Min: number;
  }> {
    const manifest = loadManifest();
    const deskId =
      process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId;
    let deskBalanceTinybars = 800_000_000n;
    if (deskId) {
      deskBalanceTinybars = await getMirrorBalanceTinybars(deskId).catch(() => 800_000_000n);
    }
    const recentCallsIn10Min = this.getRecentExternalCallCount();
    return {
      pricing: computeAdaptivePricing({ deskBalanceTinybars, recentCallsIn10Min }),
      deskBalanceTinybars,
      recentCallsIn10Min,
    };
  }

  getRounds(mode?: RoundMode): RoundAuditBundle[] {
    if (!mode) return [...this.rounds];
    return this.rounds.filter((r) => r.mode === mode);
  }

  getRoundById(roundId: string): RoundAuditBundle | undefined {
    return this.rounds.find((r) => r.roundId === roundId);
  }

  /** Aggregate exact per-agent earned/spent/approval metrics from executed rounds. */
  computePerAgentPnl(mode?: RoundMode): Map<string, AgentPnlSnapshot> {
    const map = new Map<string, AgentPnlSnapshot>();
    const ensure = (key: string): AgentPnlSnapshot => {
      const norm = key.toLowerCase();
      let entry = map.get(norm);
      if (!entry) {
        entry = { earnedTinybars: 0n, spentTinybars: 0n, approvedRounds: 0, auditedRounds: 0 };
        map.set(norm, entry);
      }
      return entry;
    };

    const source = mode ? this.rounds.filter((r) => r.mode === mode) : this.rounds;
    for (const round of source) {
      const deskKey = `desk.${round.ensParentDomain}`;
      const desk = ensure(deskKey);
      desk.earnedTinybars += BigInt(round.cashflow.grossRevenueTinybars);
      desk.spentTinybars +=
        BigInt(round.cashflow.totalScoutPayoutsTinybars) +
        BigInt(round.cashflow.skepticFeeTinybars) +
        BigInt(round.cashflow.networkFeeTinybars);

      const skeptic = ensure(round.skepticVerdict.skepticEns);
      skeptic.earnedTinybars += BigInt(round.cashflow.skepticFeeTinybars);
      skeptic.auditedRounds += 1;
      if (round.skepticVerdict.decision === 'APPROVED') skeptic.approvedRounds += 1;

      const isSingle = round.proposals.length === 1;
      const bounty = isSingle
        ? GUILD_ECONOMICS_TINYBARS.scoutSurvivalTotal - GUILD_ECONOMICS_TINYBARS.scoutBaseRfp
        : GUILD_ECONOMICS_TINYBARS.scoutWinnerBounty;

      for (const prop of round.proposals) {
        const scout = ensure(prop.scoutEns);
        scout.earnedTinybars += GUILD_ECONOMICS_TINYBARS.scoutBaseRfp;
        scout.spentTinybars += GUILD_ECONOMICS_TINYBARS.scoutDataRelayFee;
        if (prop.scoutEns.toLowerCase() === round.skepticVerdict.winningScoutEns.toLowerCase()) {
          scout.auditedRounds += 1;
          if (round.skepticVerdict.decision === 'APPROVED') {
            scout.approvedRounds += 1;
            scout.earnedTinybars += bounty;
          }
        }
      }
    }

    return map;
  }

  /**
   * Build the full Counting House ledger summary strictly separating
   * Audited External P&L from Isolated Judge Sandbox P&L.
   */
  async getLedgerSummary(): Promise<{
    audited: {
      deskAccountId: string;
      deskBalanceHbar: number;
      hcsLedgerTopicId: string;
      hcsDebateTopicId: string;
      roundCount: number;
      uniqueExternalBuyers: number;
      grossRevenueTinybars: string;
      totalSubcontractCostTinybars: string;
      networkFeeTinybars: string;
      grossProfitTinybars: string;
      netProfitTinybars: string;
      grossMarginPct: number;
      netMarginPct: number;
      hcsMessages: HcsLedgerRecord[];
      rounds: RoundAuditBundle[];
    };
    sandbox: {
      sandboxCallerAccountId: string;
      sandboxDeskAccountId: string;
      sandboxDeskBalanceHbar: number;
      hcsTopicId: string;
      roundCount: number;
      grossRevenueTinybars: string;
      totalSubcontractCostTinybars: string;
      networkFeeTinybars: string;
      netProfitTinybars: string;
      netMarginPct: number;
      hcsMessages: HcsLedgerRecord[];
      rounds: RoundAuditBundle[];
    };
    pricing: {
      regime: AdaptivePricingQuote['regime'];
      externalPriceHbar: string;
      externalPriceTinybars: string;
      recentCallsIn10Min: number;
    };
    updatedAtIso: string;
  }> {
    const manifest = loadManifest();
    const deskId =
      process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId || '';
    const sandboxCallerId =
      process.env.SANDBOX_CALLER_HEDERA_ACCOUNT_ID?.trim() ||
      manifest.hedera.accounts.sandboxCaller?.accountId ||
      '';
    const sandboxDeskId =
      process.env.SANDBOX_DESK_HEDERA_ACCOUNT_ID?.trim() ||
      manifest.hedera.accounts.sandboxDesk?.accountId ||
      '';
    const auditedTopic = manifest.hedera.topics.auditedLedger ?? '';
    const debateTopic = manifest.hedera.topics.auditedDebate ?? '';
    const sandboxTopic = manifest.hedera.topics.sandbox ?? '';

    const [deskBal, sandboxDeskBal, auditedMsgs, sandboxMsgs, pricingInfo] = await Promise.all([
      deskId ? getMirrorBalanceTinybars(deskId).catch(() => 0n) : Promise.resolve(0n),
      sandboxDeskId ? getMirrorBalanceTinybars(sandboxDeskId).catch(() => 0n) : Promise.resolve(0n),
      auditedTopic ? fetchMergedHcsTopicRecords(auditedTopic, 40) : Promise.resolve([]),
      sandboxTopic ? fetchMergedHcsTopicRecords(sandboxTopic, 40) : Promise.resolve([]),
      this.getCurrentAdaptivePricing(),
    ]);

    const summarize = (list: RoundAuditBundle[]) => {
      let rev = 0n;
      let sub = 0n;
      let netFee = 0n;
      let gross = 0n;
      let net = 0n;
      const buyers = new Set<string>();
      for (const r of list) {
        rev += BigInt(r.cashflow.grossRevenueTinybars);
        sub +=
          BigInt(r.cashflow.totalScoutPayoutsTinybars) +
          BigInt(r.cashflow.skepticFeeTinybars);
        netFee += BigInt(r.cashflow.networkFeeTinybars);
        gross += BigInt(r.cashflow.grossOperatingProfitTinybars);
        net += BigInt(r.cashflow.netOperatingProfitTinybars);
        buyers.add(r.x402Handshake.payerAccountId);
      }
      const grossMarginPct = rev > 0n ? Number(((Number(gross) / Number(rev)) * 100).toFixed(2)) : 0;
      const netMarginPct = rev > 0n ? Number(((Number(net) / Number(rev)) * 100).toFixed(2)) : 0;
      return { rev, sub, netFee, gross, net, grossMarginPct, netMarginPct, buyersCount: buyers.size };
    };

    const auditedRounds = this.getRounds('AUDITED_EXTERNAL');
    const sandboxRounds = this.getRounds('JUDGE_SANDBOX');
    const a = summarize(auditedRounds);
    const s = summarize(sandboxRounds);

    return {
      audited: {
        deskAccountId: deskId,
        deskBalanceHbar: Number(tinybarsToHbarNumber(deskBal).toFixed(4)),
        hcsLedgerTopicId: auditedTopic,
        hcsDebateTopicId: debateTopic,
        roundCount: auditedRounds.length,
        uniqueExternalBuyers: a.buyersCount,
        grossRevenueTinybars: a.rev.toString(),
        totalSubcontractCostTinybars: a.sub.toString(),
        networkFeeTinybars: a.netFee.toString(),
        grossProfitTinybars: a.gross.toString(),
        netProfitTinybars: a.net.toString(),
        grossMarginPct: a.grossMarginPct,
        netMarginPct: a.netMarginPct,
        hcsMessages: auditedMsgs,
        rounds: auditedRounds,
      },
      sandbox: {
        sandboxCallerAccountId: sandboxCallerId,
        sandboxDeskAccountId: sandboxDeskId,
        sandboxDeskBalanceHbar: Number(tinybarsToHbarNumber(sandboxDeskBal).toFixed(4)),
        hcsTopicId: sandboxTopic,
        roundCount: sandboxRounds.length,
        grossRevenueTinybars: s.rev.toString(),
        totalSubcontractCostTinybars: s.sub.toString(),
        networkFeeTinybars: s.netFee.toString(),
        netProfitTinybars: s.net.toString(),
        netMarginPct: s.netMarginPct,
        hcsMessages: sandboxMsgs,
        rounds: sandboxRounds,
      },
      pricing: {
        regime: pricingInfo.pricing.regime,
        externalPriceHbar: formatHbar(pricingInfo.pricing.externalPriceTinybars),
        externalPriceTinybars: pricingInfo.pricing.externalPriceTinybars.toString(),
        recentCallsIn10Min: pricingInfo.recentCallsIn10Min,
      },
      updatedAtIso: new Date().toISOString(),
    };
  }

  /**
   * Single-flight wrapper for `POST /api/sandbox/demo-round`.
   * Executes a real Blocky402 x402 handshake from `SANDBOX_CALLER -> SANDBOX_DESK`
   * followed by the complete 6-stage autonomous loop using `SANDBOX_HCS_TOPIC_ID`.
   */
  async runIsolatedSandboxRound(options?: {
    simulateSlippageStress?: boolean;
    preferredScoutLabel?: string;
    customMaxSlippageBps?: number;
    swapAmountHbar?: number;
    signalOnly?: boolean;
    skipSwap?: boolean;
  }): Promise<{ bundle: RoundAuditBundle; attachedToInFlight: boolean }> {
    const isStress = Boolean(options?.simulateSlippageStress);
    const skipStage5Swap = Boolean(options?.signalOnly || options?.skipSwap);
    const hasCustomParams = Boolean(
      options?.preferredScoutLabel ||
        options?.customMaxSlippageBps !== undefined ||
        options?.swapAmountHbar !== undefined ||
        skipStage5Swap,
    );
    const existing = hasCustomParams
      ? null
      : isStress
        ? this.inFlightStressSandbox
        : this.inFlightStandardSandbox;
    if (existing) {
      return { bundle: await existing, attachedToInFlight: true };
    }

    const promise = (async () => {
      const manifest = loadManifest();
      const callerId =
        process.env.SANDBOX_CALLER_HEDERA_ACCOUNT_ID?.trim() ||
        manifest.hedera.accounts.sandboxCaller?.accountId;
      const callerPk = process.env.SANDBOX_CALLER_HEDERA_PRIVATE_KEY?.trim();
      if (!callerId || !callerPk) {
        throw new Error(
          'Missing caller Hedera account credentials in .env; run `npm run bootstrap:hedera`.',
        );
      }

      const entryUrl = `${this.getLoopbackBaseUrl()}/api/x402/sandbox/market-entry`;
      const paid = await payAndFetchJson<{ wire: X402HandshakeWire }>({
        accountId: callerId,
        privateKeyHex: callerPk,
        url: entryUrl,
        method: 'POST',
        body: { simulateSlippageStress: isStress },
        maxTinybarsPerCall: 10_000_000n,
        timeoutMs: 35_000,
      });

      return this.executeSixStageRound({
        mode: 'JUDGE_SANDBOX',
        x402Wire: paid.data.wire,
        revenueTinybars: BigInt(paid.data.wire.settledTinybars),
        simulateSlippageStress: isStress,
        preferredScoutLabel: options?.preferredScoutLabel,
        customMaxSlippageBps: options?.customMaxSlippageBps,
        swapAmountHbar: options?.swapAmountHbar,
        signalOnly: skipStage5Swap,
      });
    })();

    if (!hasCustomParams) {
      if (isStress) {
        this.inFlightStressSandbox = promise;
      } else {
        this.inFlightStandardSandbox = promise;
      }
    }

    try {
      const bundle = await promise;
      return { bundle, attachedToInFlight: false };
    } finally {
      if (!hasCustomParams) {
        if (isStress) {
          this.inFlightStressSandbox = null;
        } else {
          this.inFlightStandardSandbox = null;
        }
      }
    }
  }

  /**
   * Core 6-stage Guild Market Loop invoked by BOTH:
   *  - `POST /api/x402/market-call` (`AUDITED_EXTERNAL` after Blocky402 settlement & 403 firewall),
   *  - `POST /api/market/execute-signal` (consumer signal unlock & protected swap), and
   *  - `POST /api/sandbox/demo-round` (isolated `JUDGE_SANDBOX` settlement).
   */
  async executeSixStageRound(params: {
    mode: RoundMode;
    x402Wire: X402HandshakeWire;
    revenueTinybars: bigint;
    pricing?: AdaptivePricingQuote;
    simulateSlippageStress?: boolean;
    preferredScoutLabel?: string;
    customMaxSlippageBps?: number;
    swapAmountHbar?: number;
    signalOnly?: boolean;
    skipSwap?: boolean;
  }): Promise<RoundAuditBundle> {
    const {
      mode,
      x402Wire,
      revenueTinybars,
      simulateSlippageStress = false,
      preferredScoutLabel,
      customMaxSlippageBps,
      swapAmountHbar,
      signalOnly = false,
      skipSwap = false,
    } = params;
    const isSignalOnly = Boolean(signalOnly || skipSwap);
    const manifest = loadManifest();

    const roundNumber =
      this.rounds.reduce((max, r) => Math.max(max, r.roundNumber), 0) + 1;
    const roundId = `rnd_${String(roundNumber).padStart(3, '0')}_${Date.now().toString(36)}`;
    const startedAtIso = new Date().toISOString();
    const stageTimestamps: Record<string, string> = {
      stage1_x402Settled: startedAtIso,
    };

    if (mode === 'AUDITED_EXTERNAL') {
      this.externalCallTimestampsMs.push(Date.now());
    }

    sseHub.broadcast('X402_SETTLED', x402Wire, { roundId, mode, stage: 1 });

    // Choose executing Desk credentials & HCS topics strictly by isolation mode
    const deskAccountId =
      mode === 'AUDITED_EXTERNAL'
        ? process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId
        : process.env.SANDBOX_DESK_HEDERA_ACCOUNT_ID?.trim() ||
          manifest.hedera.accounts.sandboxDesk?.accountId;
    const deskPrivateKey =
      mode === 'AUDITED_EXTERNAL'
        ? process.env.DESK_HEDERA_PRIVATE_KEY?.trim()
        : process.env.SANDBOX_DESK_HEDERA_PRIVATE_KEY?.trim();

    if (!deskAccountId || !deskPrivateKey) {
      throw new Error(`Missing executing Desk credentials for mode ${mode}`);
    }

    const hcsLedgerTopicId =
      mode === 'AUDITED_EXTERNAL'
        ? manifest.hedera.topics.auditedLedger
        : manifest.hedera.topics.sandbox;
    const hcsDebateTopicId =
      mode === 'AUDITED_EXTERNAL'
        ? manifest.hedera.topics.auditedDebate
        : manifest.hedera.topics.sandbox;
    if (!hcsLedgerTopicId || !hcsDebateTopicId) {
      throw new Error(`Missing HCS topic IDs for mode ${mode}; run npm run bootstrap:hedera`);
    }

    // Stage 2: Resolve live ENSv2 guild roster & constitution from Ethereum Sepolia
    const pnlOverlay = this.computePerAgentPnl();
    const roster = await resolveLiveEnsRoster({ pnlByEns: pnlOverlay });
    stageTimestamps.stage2_ensResolved = new Date().toISOString();
    sseHub.broadcast(
      'ENS_ROSTER_RESOLVED',
      {
        parentDomain: roster.parentDomain,
        resolvedAtBlock: roster.resolvedAtBlock,
        activeCount: roster.cards.filter((c) => c.status === 'ACTIVE_LIVERY').length,
      },
      { roundId, mode, stage: 2 },
    );

    const activeScoutsAll = roster.cards.filter(
      (c) =>
        c.status === 'ACTIVE_LIVERY' &&
        (c.role === 'SCOUT_MOMENTUM' || c.role === 'SCOUT_MEAN_REV') &&
        Boolean(process.env[getAgentHederaEnvKeys(c.label).pkKey]?.trim()),
    );
    const deskCard = roster.cards.find((c) => c.role === 'DESK_MASTER');
    const skepticCard = roster.cards.find((c) => c.role === 'SKEPTIC_AUDITOR');
    if (activeScoutsAll.length === 0) {
      throw new Error('No active ENSv2 Scouts with configured Hedera ECDSA keys available.');
    }

    const pricing =
      params.pricing ??
      computeAdaptivePricing({
        deskBalanceTinybars: await getMirrorBalanceTinybars(deskAccountId).catch(
          () => 500_000_000n,
        ),
        recentCallsIn10Min: this.getRecentExternalCallCount(),
      });

    const normalizedPreferredLabel = preferredScoutLabel
      ? preferredScoutLabel.trim().toLowerCase().split('.')[0]
      : undefined;
    const preferredCard =
      normalizedPreferredLabel && normalizedPreferredLabel !== 'desk'
        ? activeScoutsAll.find((c) => c.label.toLowerCase() === normalizedPreferredLabel)
        : undefined;

    // Prioritize explicitly requested active Scout first, then pair with complementary role
    const selectedScouts: AgentLiveryCard[] = [];
    if (preferredCard) selectedScouts.push(preferredCard);

    const momentum = activeScoutsAll.find(
      (c) => c.role === 'SCOUT_MOMENTUM' && !selectedScouts.some((x) => x.label === c.label),
    );
    const meanRev = activeScoutsAll.find(
      (c) => c.role === 'SCOUT_MEAN_REV' && !selectedScouts.some((x) => x.label === c.label),
    );
    if (selectedScouts.length < pricing.maxScoutsToHire) {
      if (preferredCard?.role === 'SCOUT_MOMENTUM' && meanRev) {
        selectedScouts.push(meanRev);
      } else if (preferredCard?.role === 'SCOUT_MEAN_REV' && momentum) {
        selectedScouts.push(momentum);
      } else {
        if (momentum) selectedScouts.push(momentum);
        if (selectedScouts.length < pricing.maxScoutsToHire && meanRev) {
          selectedScouts.push(meanRev);
        }
      }
    }
    for (const s of activeScoutsAll) {
      if (selectedScouts.length >= pricing.maxScoutsToHire) break;
      if (!selectedScouts.some((x) => x.label === s.label)) selectedScouts.push(s);
    }

    // Stage 3: Desk hires each active Scout via internal x402 (0.0020 HBAR base RFP each).
    // Each Scout internally pays 0.0040 HBAR via x402 to the Data Snapshot Relay.
    const base = this.getLoopbackBaseUrl();
    const proposals: ScoutProposal[] = [];
    for (const scout of selectedScouts) {
      const res = await payAndFetchJson<{ proposal: ScoutProposal }>({
        accountId: deskAccountId,
        privateKeyHex: deskPrivateKey,
        url: `${base}/api/x402/scout/${encodeURIComponent(scout.label)}`,
        method: 'POST',
        body: { roundId, mode, card: scout },
        maxTinybarsPerCall: 5_000_000n,
        timeoutMs: 40_000,
      });
      const proposal = res.data.proposal;
      proposals.push(proposal);
      sseHub.broadcast('SCOUT_PROPOSAL', proposal, { roundId, mode, stage: 3 });
    }
    stageTimestamps.stage3_scoutsCompleted = new Date().toISOString();

    const preferredProposal = preferredCard
      ? proposals.find((p) => p.scoutEns.toLowerCase() === preferredCard.ensName.toLowerCase())
      : undefined;
    const winningProposal = preferredProposal ?? selectWinningProposal(proposals);
    const winningScoutCard =
      selectedScouts.find((c) => c.ensName === winningProposal.scoutEns) ?? selectedScouts[0]!;
    const constitutionMaxSlippageBps = Math.min(
      deskCard?.maxSlippageBps ?? 150,
      winningScoutCard.maxSlippageBps,
    );
    const sanitizedCustomCap =
      customMaxSlippageBps !== undefined &&
      Number.isFinite(customMaxSlippageBps) &&
      customMaxSlippageBps > 0
        ? Math.max(10, Math.round(customMaxSlippageBps))
        : undefined;
    const appliedMaxSlippageBps =
      sanitizedCustomCap !== undefined
        ? Math.min(constitutionMaxSlippageBps, sanitizedCustomCap)
        : constitutionMaxSlippageBps;

    // Stage 4: Desk hires Skeptic Auditor via internal x402 (0.0050 HBAR) -> stamps HCS Debate topic
    const referenceSnapshot: LiveMarketSnapshot = await fetchVerifiedMarketSnapshot();
    const auditRes = await payAndFetchJson<{ verdict: SkepticAuditVerdict }>({
      accountId: deskAccountId,
      privateKeyHex: deskPrivateKey,
      url: `${base}/api/x402/skeptic/audit`,
      method: 'POST',
      body: {
        roundId,
        mode,
        skepticEns: skepticCard?.ensName ?? `skeptic.${roster.parentDomain}`,
        proposal: winningProposal,
        referenceSnapshot,
        appliedMaxSlippageBps,
        hcsTopicId: hcsDebateTopicId,
        simulateSlippageStress,
      },
      maxTinybarsPerCall: 5_000_000n,
      timeoutMs: 40_000,
    });
    const skepticVerdict = auditRes.data.verdict;
    stageTimestamps.stage4_skepticAudited = new Date().toISOString();
    sseHub.broadcast('SKEPTIC_VERDICT', skepticVerdict, { roundId, mode, stage: 4 });

    const approved = skepticVerdict.decision === 'APPROVED';

    // Pay winner execution bounty (0.0160 HBAR) ONLY if Skeptic approved!
    if (approved) {
      const bountyRes = await payAndFetchJson<{ ok: boolean; txId: string }>({
        accountId: deskAccountId,
        privateKeyHex: deskPrivateKey,
        url: `${base}/api/x402/scout/${encodeURIComponent(winningScoutCard.label)}/bounty?scouts=${selectedScouts.length}`,
        method: 'POST',
        body: { roundId, mode, winnerEns: winningScoutCard.ensName },
        maxTinybarsPerCall: 5_000_000n,
        timeoutMs: 35_000,
      });
      winningProposal.winnerBountyTxId = bountyRes.settlementTxId || bountyRes.data.txId || null;
    }

    // Stage 5: Execute real SaucerSwap WHBAR -> SAUCE swap if approved & SWAP action
    let finalAction: 'SWAP_WHBAR_TO_SAUCE' | 'HOLD_WHBAR' = 'HOLD_WHBAR';
    let routerUsed: 'SAUCERSWAP_V2' | 'SAUCERSWAP_V1' | 'NONE_CIRCUIT_BREAKER' =
      'NONE_CIRCUIT_BREAKER';
    let amountInHbar = 0;
    let amountOutSauce = 0;
    let swapTxId: string | null = null;
    let saucerSwapTxUrl: string | null = null;

    let amountInTinybarsToSwap: bigint = GUILD_ECONOMICS_TINYBARS.defaultMicroSwapAmount;
    if (swapAmountHbar !== undefined && Number.isFinite(swapAmountHbar) && swapAmountHbar > 0) {
      const requestedTiny = hbarToTinybars(Math.min(swapAmountHbar, 2.0).toFixed(8));
      if (requestedTiny >= 5_000_000n) {
        const liveDeskBal = await getMirrorBalanceTinybars(deskAccountId).catch(() => 0n);
        const gasReserve = 100_000_000n; // 1.0 HBAR minimum gas/x402 reserve
        if (liveDeskBal > gasReserve + requestedTiny) {
          amountInTinybarsToSwap = requestedTiny;
        }
      }
    }

    if (approved && !isSignalOnly && winningProposal.action === 'SWAP_WHBAR_TO_SAUCE') {
      const swap = await executeSaucerSwapWhbarToSauce({
        accountId: deskAccountId,
        privateKeyHex: deskPrivateKey,
        amountInTinybars: amountInTinybarsToSwap,
        maxSlippageBps: appliedMaxSlippageBps,
      });
      finalAction = 'SWAP_WHBAR_TO_SAUCE';
      routerUsed = swap.routerUsed;
      amountInHbar = swap.amountInHbar;
      amountOutSauce = swap.amountOutSauce;
      swapTxId = swap.txId;
      saucerSwapTxUrl = swap.hashScanUrl;
      sseHub.broadcast('SAUCERSWAP_EXECUTED', swap, { roundId, mode, stage: 5 });
    } else {
      sseHub.broadcast(
        'CIRCUIT_BREAKER_HOLD',
        {
          reasonCode: skepticVerdict.reasonCode,
          observedSlippageBps: skepticVerdict.observedSlippageBps,
          appliedMaxSlippageBps,
          capitalPreservedHbar: isSignalOnly
            ? 0
            : Number((Number(amountInTinybarsToSwap) / 1e8).toFixed(4)),
          signalOnly: isSignalOnly,
        },
        { roundId, mode, stage: 5 },
      );
    }
    stageTimestamps.stage5_executionDone = new Date().toISOString();

    // Compute exact integer tinybar cashflow breakdown
    const hiredCount: 1 | 2 = selectedScouts.length === 1 ? 1 : 2;
    const flow = computeRoundCashflow({
      revenueTinybars,
      hiredScoutCount: hiredCount,
      approvedBySkeptic: approved,
      pricing,
    });

    // Stage 6: In parallel, stamp HCS P&L ledger receipt + record Bloxchain Strongroom settlement
    const deskClient = createHederaEcdsaClient(deskAccountId, deskPrivateKey);
    const hcsPromise = appendHcsJsonEnvelope(deskClient, hcsLedgerTopicId, {
      event: 'ROUND_PNL_RECEIPT',
      roundId,
      roundNumber,
      mode,
      payer: x402Wire.payerAccountId,
      payTo: x402Wire.payToAccountId,
      x402TxId: x402Wire.settlementTxId,
      winner: winningProposal.scoutEns,
      verdict: skepticVerdict.decision,
      reason: skepticVerdict.reasonCode,
      action: finalAction,
      router: routerUsed,
      swapTxId,
      revTiny: flow.grossRevenueTinybars.toString(),
      costTiny: flow.totalSubcontractCostTinybars.toString(),
      netTiny: flow.netOperatingProfitTinybars.toString(),
      marginPct: flow.netMarginPct,
    }).finally(() => deskClient.close());

    const vaultPromise: Promise<VaultGuardrailReceipt | null> = approved
      ? executeAllowedSettlement(roundId, flow.netOperatingProfitTinybars).catch(() => null)
      : Promise.resolve(null);

    const [hcsLedgerStamp, vaultReceipt] = await Promise.all([hcsPromise, vaultPromise]);
    stageTimestamps.stage6_ledgerAndVaultDone = new Date().toISOString();

    sseHub.broadcast('HCS_LEDGER_STAMPED', hcsLedgerStamp, { roundId, mode, stage: 6 });

    const completedAtIso = new Date().toISOString();
    const bundle: RoundAuditBundle = {
      schema: 'livery.audit-bundle.v1',
      roundId,
      roundNumber,
      mode,
      startedAtIso,
      completedAtIso,
      ensParentDomain: roster.parentDomain,
      sepoliaResolvedAtBlock: roster.resolvedAtBlock,
      x402Handshake: x402Wire,
      snapshot: winningProposal.snapshot,
      proposals,
      skepticVerdict,
      cashflow: {
        grossRevenueTinybars: flow.grossRevenueTinybars.toString(),
        totalScoutPayoutsTinybars: flow.totalScoutPayoutsTinybars.toString(),
        skepticFeeTinybars: flow.skepticFeeTinybars.toString(),
        grossOperatingProfitTinybars: flow.grossOperatingProfitTinybars.toString(),
        grossMarginPct: flow.grossMarginPct,
        networkFeeTinybars: flow.networkFeeTinybars.toString(),
        netOperatingProfitTinybars: flow.netOperatingProfitTinybars.toString(),
        netMarginPct: flow.netMarginPct,
      },
      execution: {
        finalAction,
        routerUsed,
        amountInHbar,
        amountOutSauce,
        swapTxId,
        saucerSwapTxUrl,
        hcsLedgerTopicId: hcsLedgerStamp.topicId,
        hcsLedgerSeq: hcsLedgerStamp.sequenceNumber,
        hcsLedgerUrl: hashScanTopicUrl(hcsLedgerStamp.topicId),
        bloxchainVaultTxHash: approved ? (vaultReceipt?.txHash ?? null) : null,
        erc8004FeedbackTxHash: null,
      },
      vaultReceipt: approved ? vaultReceipt : null,
      stageTimestamps,
    };

    this.recordCompletedBundle(bundle);
    sseHub.broadcast('ROUND_COMPLETED', bundle, { roundId, mode, stage: 6 });

    // Non-blocking ERC-8004 positive reputation feedback on Ethereum Sepolia for approved rounds
    if (approved && winningScoutCard.erc8004AgentId) {
      void submitPositiveErc8004Feedback({
        agentId: winningScoutCard.erc8004AgentId,
        endpoint: winningScoutCard.ensip26Endpoint,
        roundId,
      })
        .then((fbHash) => {
          if (!fbHash) return;
          bundle.execution.erc8004FeedbackTxHash = fbHash;
          this.persistLatestRoundsToManifest();
          sseHub.broadcast(
            'ERC8004_CONFIRMED',
            { roundId, scoutEns: winningScoutCard.ensName, txHash: fbHash },
            { roundId, mode, stage: 6 },
          );
        })
        .catch(() => {
          // Non-fatal background Sepolia feedback
        });
    }

    return bundle;
  }

  private recordCompletedBundle(bundle: RoundAuditBundle): void {
    this.rounds.unshift(bundle);
    if (this.rounds.length > MAX_CACHED_ROUNDS) {
      this.rounds.length = MAX_CACHED_ROUNDS;
    }
    this.persistLatestRoundsToManifest();
  }

  private persistLatestRoundsToManifest(): void {
    try {
      const latest = loadManifest();
      latest.latestRounds = this.rounds.slice(0, MAX_MANIFEST_ROUNDS);
      saveManifest(latest);
    } catch {
      // Non-fatal if filesystem is read-only
    }
  }
}
