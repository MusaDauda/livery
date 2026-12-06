/**
 * Livery (*.livery.eth) Autonomous Guild Engine — Fastify v5 HTTP, x402 v2 & SSE Server (:4020)
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 */

import dotenv from 'dotenv';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import {
  GUILD_ECONOMICS_TINYBARS,
  HEDERA_COMPLIANCE_DESCRIPTION,
  HEDERA_TESTNET,
  parseEnvConfig,
  type AgentLiveryCard,
  type LiveMarketSnapshot,
  type RoundMode,
  type ScoutProposal,
} from '@livery/shared';
import { ENV_PATH, getAgentHederaEnvKeys, loadManifest } from './lib/manifest.js';
import { sseHub } from './lib/sse.js';
import { createHederaEcdsaClient } from './hedera/client.js';
import {
  appendHcsJsonEnvelope,
  createGuildAgentKitGovernance,
} from './hedera/hcs-ledger.js';
import { fetchVerifiedMarketSnapshot, getMarketHistory } from './hedera/market-feeds.js';
import {
  enforceX402Payment,
  getCachedFacilitatorFeePayer,
  getFacilitatorUrl,
  getInitializedX402ResourceServer,
  payAndFetchJson,
} from './hedera/x402.js';
import { resolveLiveEnsRoster } from './ens/resolver.js';
import {
  previewPruningCandidate,
  stripLiveryAndSpawnReplacement,
} from './ens/evolution.js';
import {
  executeAllowedSettlement,
  getStrongroomStatus,
  simulateRogueDrainAttack,
} from './vault/bloxchain.js';
import { probeUniswapV4Standby } from './vault/uniswap-backup.js';
import { buildScoutProposal } from './agents/scouts.js';
import { runSkepticAudit } from './agents/skeptic.js';
import { GuildOrchestrator } from './agents/orchestrator.js';

// Load root .env whether started from repo root or apps/api workspace
dotenv.config({ path: ENV_PATH });

const PORT = Number(process.env.PORT ?? 4020);
const HOST = process.env.HOST ?? '0.0.0.0';

export async function buildApiServer() {
  const cfg = parseEnvConfig();
  const app = Fastify({ logger: false });
  const orchestrator = new GuildOrchestrator(PORT);

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Accept',
      'PAYMENT-SIGNATURE',
      'X-PAYMENT',
      'Authorization',
    ],
    exposedHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE', 'X-PAYMENT-RESPONSE'],
  });

  // Wire @hashgraph/hedera-agent-kit@4.2.0 HcsAuditTrailHook + TinybarTransferCapPolicy handle
  let agentKitStatus: {
    initialized: boolean;
    hookName?: string;
    policyName?: string;
    maxTinybars?: string;
    hcsTopicId?: string;
  } = { initialized: false };

  const bootManifest = loadManifest();
  const deskIdBoot =
    process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || bootManifest.hedera.accounts.desk?.accountId;
  const deskPkBoot = process.env.DESK_HEDERA_PRIVATE_KEY?.trim();
  const debateTopicBoot = bootManifest.hedera.topics.auditedDebate;
  let governanceClient: ReturnType<typeof createHederaEcdsaClient> | null = null;

  if (deskIdBoot && deskPkBoot && debateTopicBoot) {
    try {
      governanceClient = createHederaEcdsaClient(deskIdBoot, deskPkBoot);
      const gov = createGuildAgentKitGovernance(governanceClient, debateTopicBoot);
      agentKitStatus = {
        initialized: true,
        hookName: gov.auditHook.name,
        policyName: gov.spendPolicy.name,
        maxTinybars: gov.spendPolicy.maxTinybars.toString(),
        hcsTopicId: gov.hcsTopicId,
      };
    } catch {
      agentKitStatus = { initialized: false };
    }
  }

  // Initialize Blocky402 /supported cache + rehydrate rounds from manifest/HCS non-fatally
  await getInitializedX402ResourceServer().catch((err) => {
    console.warn('[api] Blocky402 init deferred:', err instanceof Error ? err.message : err);
  });
  const rehydrated = await orchestrator.rehydrateOnStartup().catch(() => ({
    restoredRounds: 0,
    auditedHcsCount: 0,
    sandboxHcsCount: 0,
  }));

  sseHub.startHeartbeat(15_000);

  // --- Public Discovery & Health Routes ---
  app.get('/api/health', async () => {
    const manifest = loadManifest();
    const { pricing, recentCallsIn10Min } = await orchestrator.getCurrentAdaptivePricing();
    return {
      status: 'ok',
      service: 'livery-guild-api',
      manifestStatus: manifest.status,
      ensParentDomain: manifest.ens.parentDomain ?? null,
      partnerSlot3: cfg.partnerSlot3,
      hederaNetwork: HEDERA_TESTNET.x402Network,
      hederaCompliance: HEDERA_COMPLIANCE_DESCRIPTION,
      facilitator: {
        url: getFacilitatorUrl(),
        feePayer: getCachedFacilitatorFeePayer(),
      },
      llmRouter: {
        provider: cfg.tokenRouterApiKey ? 'TOKENROUTER_DUAL' : 'DETERMINISTIC_QUANT_FALLBACK',
        baseUrl: cfg.tokenRouterBaseUrl,
        momentumModel: cfg.tokenRouterOpenAiModel,
        meanRevAndSkepticModel: cfg.tokenRouterAnthropicModel,
      },
      agentKitV4: agentKitStatus,
      pricing: {
        regime: pricing.regime,
        externalPriceTinybars: pricing.externalPriceTinybars.toString(),
        recentCallsIn10Min,
      },
      rehydrated,
      sseClients: sseHub.getClientCount(),
      timestampIso: new Date().toISOString(),
    };
  });

  app.get('/api/manifest', async () => {
    return loadManifest();
  });

  app.get('/api/roster', async (req) => {
    const query = req.query as { refresh?: string };
    const forceRefresh = query.refresh === '1' || query.refresh === 'true';
    const pnlByEns = orchestrator.computePerAgentPnl();
    return resolveLiveEnsRoster({ forceRefresh, pnlByEns });
  });

  app.get('/api/market/snapshot', async (req) => {
    const query = req.query as { refresh?: string };
    const forceRefresh = query.refresh === '1' || query.refresh === 'true';
    const snapshot = await fetchVerifiedMarketSnapshot({ forceRefresh });
    return {
      snapshot,
      history: getMarketHistory(),
    };
  });

  app.get('/api/ledger/audited', async () => {
    return orchestrator.getLedgerSummary();
  });

  app.get('/api/rounds', async (req) => {
    const query = req.query as { mode?: string };
    const mode: RoundMode | undefined =
      query.mode === 'AUDITED_EXTERNAL' || query.mode === 'JUDGE_SANDBOX'
        ? query.mode
        : undefined;
    return {
      rounds: orchestrator.getRounds(mode),
      total: orchestrator.getRounds(mode).length,
    };
  });

  app.get('/api/rounds/:roundId/audit-bundle', async (req, reply) => {
    const { roundId } = req.params as { roundId: string };
    const bundle = orchestrator.getRoundById(roundId);
    if (!bundle) {
      return reply.code(404).send({ error: 'RoundNotFound', roundId });
    }
    return reply
      .header('Content-Disposition', `inline; filename="${roundId}.audit-bundle.json"`)
      .send(bundle);
  });

  // --- Primary Audited External x402 Endpoint (Strict Anti-Self-Payment Firewall!) ---
  app.post('/api/x402/market-call', async (req, reply) => {
    const manifest = loadManifest();
    const deskId =
      process.env.DESK_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.desk?.accountId;
    if (!deskId) {
      return reply.code(503).send({ error: 'DeskNotBootstrapped' });
    }

    const { pricing } = await orchestrator.getCurrentAdaptivePricing();
    const settled = await enforceX402Payment(req, reply, {
      payTo: deskId,
      amountTinybars: pricing.externalPriceTinybars,
      resourceUrl: `${cfg.publicApiBaseUrl}/api/x402/market-call`,
      description: `Livery audited WHBAR/SAUCE market call (${manifest.ens.parentDomain ?? 'livery.eth'})`,
      enforceExternalFirewall: true,
      onChallenge: ({ paymentRequired, paymentRequiredHeader, payTo, amountTinybars }) => {
        sseHub.broadcast(
          'X402_CHALLENGE',
          {
            route: '/api/x402/market-call',
            mode: 'AUDITED_EXTERNAL',
            payTo,
            amountTinybars: amountTinybars.toString(),
            x402Version: paymentRequired.x402Version,
            facilitatorFeePayer: getCachedFacilitatorFeePayer(),
            headerPreview: paymentRequiredHeader.slice(0, 96),
          },
          { mode: 'AUDITED_EXTERNAL', stage: 1 },
        );
      },
    });
    if (!settled) return;

    const bundle = await orchestrator.executeSixStageRound({
      mode: 'AUDITED_EXTERNAL',
      x402Wire: settled.wire,
      revenueTinybars: pricing.externalPriceTinybars,
      pricing,
    });
    return reply.code(200).send(bundle);
  });

  // --- Isolated Sandbox Entry & Internal Agent-to-Agent x402 Routes ---
  app.post('/api/x402/sandbox/market-entry', async (req, reply) => {
    const manifest = loadManifest();
    const sandboxDeskId =
      process.env.SANDBOX_DESK_HEDERA_ACCOUNT_ID?.trim() ||
      manifest.hedera.accounts.sandboxDesk?.accountId;
    if (!sandboxDeskId) {
      return reply.code(503).send({ error: 'SandboxDeskNotBootstrapped' });
    }

    const settled = await enforceX402Payment(req, reply, {
      payTo: sandboxDeskId,
      amountTinybars: GUILD_ECONOMICS_TINYBARS.externalCallStandard,
      resourceUrl: `${cfg.publicApiBaseUrl}/api/x402/sandbox/market-entry`,
      description: 'Livery isolated judge sandbox market call entry',
      enforceExternalFirewall: false,
      onChallenge: ({ payTo, amountTinybars }) => {
        sseHub.broadcast(
          'X402_CHALLENGE',
          {
            route: '/api/x402/sandbox/market-entry',
            mode: 'JUDGE_SANDBOX',
            payTo,
            amountTinybars: amountTinybars.toString(),
            facilitatorFeePayer: getCachedFacilitatorFeePayer(),
          },
          { mode: 'JUDGE_SANDBOX', stage: 1 },
        );
      },
    });
    if (!settled) return;

    return reply.code(200).send({ wire: settled.wire });
  });

  app.get('/api/x402/internal/market-snapshot', async (req, reply) => {
    const manifest = loadManifest();
    const relayAccountId =
      process.env.HEDERA_OPERATOR_ACCOUNT_ID?.trim() || manifest.hedera.operatorAccountId;
    if (!relayAccountId) {
      return reply.code(503).send({ error: 'DataRelayNotConfigured' });
    }

    const settled = await enforceX402Payment(req, reply, {
      payTo: relayAccountId,
      amountTinybars: GUILD_ECONOMICS_TINYBARS.scoutDataRelayFee,
      resourceUrl: `${cfg.publicApiBaseUrl}/api/x402/internal/market-snapshot`,
      description: 'Live SaucerSwap + Supra oracle snapshot relay (0.0040 HBAR)',
      enforceExternalFirewall: false,
    });
    if (!settled) return;

    const snapshot = await fetchVerifiedMarketSnapshot();
    return reply.code(200).send({
      snapshot,
      dataFeedCostTxId: settled.settlementTxId,
    });
  });

  app.post('/api/x402/scout/:label', async (req, reply) => {
    const { label } = req.params as { label: string };
    const normLabel = label.trim().toLowerCase();
    const manifest = loadManifest();
    const envKeys = getAgentHederaEnvKeys(normLabel);
    const scoutAccountId =
      process.env[envKeys.idKey]?.trim() || manifest.hedera.accounts[normLabel]?.accountId;
    const scoutPrivateKey = process.env[envKeys.pkKey]?.trim();

    if (!scoutAccountId || !scoutPrivateKey) {
      return reply.code(404).send({ error: 'ScoutNotFound', label: normLabel });
    }

    const settled = await enforceX402Payment(req, reply, {
      payTo: scoutAccountId,
      amountTinybars: GUILD_ECONOMICS_TINYBARS.scoutBaseRfp,
      resourceUrl: `${cfg.publicApiBaseUrl}/api/x402/scout/${normLabel}`,
      description: `Base RFP fee for ${normLabel} scout (0.0020 HBAR)`,
      enforceExternalFirewall: false,
    });
    if (!settled) return;

    const body = (req.body ?? {}) as { card?: AgentLiveryCard };
    let card = body.card;
    if (!card) {
      const roster = await resolveLiveEnsRoster();
      card = roster.cards.find((c) => c.label.toLowerCase() === normLabel);
    }
    if (!card) {
      return reply.code(404).send({ error: 'ScoutEnsCardMissing', label: normLabel });
    }

    // Scout autonomously pays 0.0040 HBAR via internal x402 for live market data!
    const dataRes = await payAndFetchJson<{
      snapshot: LiveMarketSnapshot;
      dataFeedCostTxId: string;
    }>({
      accountId: scoutAccountId,
      privateKeyHex: scoutPrivateKey,
      url: `${orchestrator.getLoopbackBaseUrl()}/api/x402/internal/market-snapshot`,
      method: 'GET',
      maxTinybarsPerCall: 2_000_000n,
      timeoutMs: 30_000,
    });

    const proposal = await buildScoutProposal({
      card,
      snapshot: dataRes.data.snapshot,
      baseRfpTxId: settled.settlementTxId,
      dataFeedCostTxId: dataRes.settlementTxId || dataRes.data.dataFeedCostTxId,
    });

    return reply.code(200).send({ proposal });
  });

  app.post('/api/x402/scout/:label/bounty', async (req, reply) => {
    const { label } = req.params as { label: string };
    const query = req.query as { scouts?: string };
    const normLabel = label.trim().toLowerCase();
    const manifest = loadManifest();
    const envKeys = getAgentHederaEnvKeys(normLabel);
    const scoutAccountId =
      process.env[envKeys.idKey]?.trim() || manifest.hedera.accounts[normLabel]?.accountId;
    if (!scoutAccountId) {
      return reply.code(404).send({ error: 'ScoutNotFound', label: normLabel });
    }

    const isSurvivalSingle = query.scouts === '1';
    const bountyAmount = isSurvivalSingle
      ? GUILD_ECONOMICS_TINYBARS.scoutSurvivalTotal - GUILD_ECONOMICS_TINYBARS.scoutBaseRfp
      : GUILD_ECONOMICS_TINYBARS.scoutWinnerBounty;

    const settled = await enforceX402Payment(req, reply, {
      payTo: scoutAccountId,
      amountTinybars: bountyAmount,
      resourceUrl: `${cfg.publicApiBaseUrl}/api/x402/scout/${normLabel}/bounty`,
      description: `Winner execution bounty for approved scout ${normLabel}`,
      enforceExternalFirewall: false,
    });
    if (!settled) return;

    return reply.code(200).send({ ok: true, txId: settled.settlementTxId });
  });

  app.post('/api/x402/skeptic/audit', async (req, reply) => {
    const manifest = loadManifest();
    const skepticId =
      process.env.SKEPTIC_HEDERA_ACCOUNT_ID?.trim() || manifest.hedera.accounts.skeptic?.accountId;
    const skepticPk = process.env.SKEPTIC_HEDERA_PRIVATE_KEY?.trim();
    if (!skepticId || !skepticPk) {
      return reply.code(503).send({ error: 'SkepticNotBootstrapped' });
    }

    const settled = await enforceX402Payment(req, reply, {
      payTo: skepticId,
      amountTinybars: GUILD_ECONOMICS_TINYBARS.skepticAuditFee,
      resourceUrl: `${cfg.publicApiBaseUrl}/api/x402/skeptic/audit`,
      description: 'Adversarial Skeptic audit + HCS debate stamp (0.0050 HBAR)',
      enforceExternalFirewall: false,
    });
    if (!settled) return;

    const body = (req.body ?? {}) as {
      roundId: string;
      mode: RoundMode;
      skepticEns: string;
      proposal: ScoutProposal;
      referenceSnapshot?: LiveMarketSnapshot;
      appliedMaxSlippageBps?: number;
      hcsTopicId?: string;
      simulateSlippageStress?: boolean;
    };

    const refSnap = body.referenceSnapshot ?? (await fetchVerifiedMarketSnapshot());
    const maxSlip = body.appliedMaxSlippageBps ?? 150;
    const topicId =
      body.hcsTopicId ||
      (body.mode === 'AUDITED_EXTERNAL'
        ? manifest.hedera.topics.auditedDebate
        : manifest.hedera.topics.sandbox);
    if (!topicId) {
      return reply.code(503).send({ error: 'HcsDebateTopicMissing' });
    }

    // Stamp adversarial debate verdict directly from Skeptic's own ECDSA account onto HCS!
    const skepticClient = createHederaEcdsaClient(skepticId, skepticPk);
    let hcsStamp;
    try {
      const observedSlip = body.simulateSlippageStress
        ? 480
        : body.proposal.snapshot.estimatedSlippageBps;
      hcsStamp = await appendHcsJsonEnvelope(skepticClient, topicId, {
        event: 'SKEPTIC_AUDIT_VERDICT',
        roundId: body.roundId,
        mode: body.mode,
        skeptic: body.skepticEns,
        scout: body.proposal.scoutEns,
        strategy: body.proposal.strategy,
        action: body.proposal.action,
        thesisSource: body.proposal.thesisSource,
        maxSlipBps: maxSlip,
        obsSlipBps: observedSlip,
        stressTest: Boolean(body.simulateSlippageStress),
        decision: observedSlip <= maxSlip ? 'APPROVED' : 'VETOED',
        auditFeeTx: settled.settlementTxId,
      });
    } finally {
      skepticClient.close();
    }

    const verdict = await runSkepticAudit({
      skepticEns: body.skepticEns,
      proposal: body.proposal,
      referenceSnapshot: refSnap,
      appliedMaxSlippageBps: maxSlip,
      x402AuditFeeTxId: settled.settlementTxId,
      hcsStamp,
      simulateSlippageStress: body.simulateSlippageStress,
    });

    return reply.code(200).send({ verdict });
  });

  // --- 1-Click Strictly Isolated Judge Sandbox Trigger ---
  app.post('/api/sandbox/demo-round', async (req, reply) => {
    const body = (req.body ?? {}) as { simulateSlippageStress?: boolean };
    try {
      const { bundle, attachedToInFlight } = await orchestrator.runIsolatedSandboxRound({
        simulateSlippageStress: Boolean(body.simulateSlippageStress),
      });
      return reply
        .code(200)
        .header('X-Livery-Single-Flight', attachedToInFlight ? 'ATTACHED' : 'FRESH')
        .send(bundle);
    } catch (err) {
      return reply.code(500).send({
        error: 'SandboxRoundFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // --- Base Sepolia Bloxchain Strongroom Vault Endpoints ---
  app.get('/api/vault/status', async () => {
    const [status, uniswapStandby] = await Promise.all([
      getStrongroomStatus(),
      cfg.partnerSlot3 === 'UNISWAP' ? probeUniswapV4Standby() : Promise.resolve(null),
    ]);
    return {
      ...status,
      uniswapStandby,
    };
  });

  app.post('/api/vault/test-allowed', async (req, reply) => {
    const body = (req.body ?? {}) as { roundId?: string; netProfitTinybars?: string };
    try {
      const roundId = body.roundId?.trim() || `manual_allowed_${Date.now().toString(36)}`;
      const profit = body.netProfitTinybars ? BigInt(body.netProfitTinybars) : 2_300_000n;
      const proof = await executeAllowedSettlement(roundId, profit);
      return reply.code(200).send(proof);
    } catch (err) {
      return reply.code(500).send({
        error: 'AllowedVaultTxFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/vault/test-rogue', async (_req, reply) => {
    try {
      const proof = await simulateRogueDrainAttack();
      return reply.code(200).send(proof);
    } catch (err) {
      return reply.code(500).send({
        error: 'RogueVaultTestFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // --- Sepolia ENSv2 + ERC-8004 Evolutionary Referee Endpoints ---
  app.get('/api/evolution/preview', async () => {
    const manifest = loadManifest();
    const preview = await previewPruningCandidate(orchestrator.computePerAgentPnl());
    return {
      ...preview,
      history: manifest.evolutionHistory,
    };
  });

  app.post('/api/evolution/prune', async (req, reply) => {
    const body = (req.body ?? {}) as { forceEvaluate?: boolean };
    try {
      const receipt = await stripLiveryAndSpawnReplacement({
        forceEvaluate: body.forceEvaluate !== false,
        pnlByEns: orchestrator.computePerAgentPnl(),
      });
      return reply.code(200).send(receipt);
    } catch (err) {
      return reply.code(500).send({
        error: 'EvolutionPruneFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // --- Real-Time SSE Event Stream ---
  app.get('/api/events/stream', async (_req, reply) => {
    reply.hijack();
    sseHub.addClient(reply.raw);
  });

  // --- ENSIP-26 Agent Discovery Endpoints (A2A + MCP metadata) ---
  app.get('/.well-known/agent-:label.json', async (req, reply) => {
    const { label } = req.params as { label: string };
    const roster = await resolveLiveEnsRoster({ pnlByEns: orchestrator.computePerAgentPnl() });
    const card = roster.cards.find((c) => c.label.toLowerCase() === label.toLowerCase());
    if (!card) return reply.code(404).send({ error: 'AgentNotFound', label });
    return {
      schema: 'a2a.agent-card.v1',
      name: card.ensName,
      role: card.role,
      status: card.status,
      erc8004AgentId: card.erc8004AgentId,
      hederaAccountId: card.hederaAccountId,
      evmAddress: card.evmAddress,
      endpoint: card.ensip26Endpoint,
      payment: {
        protocol: 'x402',
        version: 2,
        network: HEDERA_TESTNET.x402Network,
        asset: '0.0.0',
        symbol: 'HBAR',
        facilitator: getFacilitatorUrl(),
      },
      resolvedAtBlock: card.resolvedAtBlock,
    };
  });

  app.get('/mcp/agents/:label', async (req, reply) => {
    const { label } = req.params as { label: string };
    const roster = await resolveLiveEnsRoster({ pnlByEns: orchestrator.computePerAgentPnl() });
    const card = roster.cards.find((c) => c.label.toLowerCase() === label.toLowerCase());
    if (!card) return reply.code(404).send({ error: 'AgentNotFound', label });
    return {
      protocol: 'mcp-agent-descriptor.v1',
      ensName: card.ensName,
      status: card.status,
      role: card.role,
      tools:
        card.role === 'DESK_MASTER'
          ? ['POST /api/x402/market-call', 'POST /api/sandbox/demo-round']
          : card.role === 'SKEPTIC_AUDITOR'
            ? ['POST /api/x402/skeptic/audit']
            : [`POST /api/x402/scout/${card.label}`],
      resolvedAtBlock: card.resolvedAtBlock,
    };
  });

  app.addHook('onClose', async () => {
    sseHub.stop();
    governanceClient?.close();
  });

  return { app, orchestrator };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]).toLowerCase().endsWith(path.join('src', 'index.ts').toLowerCase());

if (isDirectEntry) {
  buildApiServer()
    .then(async ({ app, orchestrator }) => {
      const address = await app.listen({ port: PORT, host: HOST });
      const parsedPort =
        typeof app.server.address() === 'object' && app.server.address()
          ? (app.server.address() as { port: number }).port
          : PORT;
      orchestrator.setInternalPort(parsedPort);
      console.log(`[livery-api] Listening at ${address} (PORT=${parsedPort})`);
    })
    .catch((err) => {
      console.error('[livery-api] Fatal startup error:', err);
      process.exit(1);
    });
}
