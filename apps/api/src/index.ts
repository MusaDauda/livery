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
  hashScanAccountUrl,
  hbarToTinybars,
  parseEnvConfig,
  sepoliaAddressUrl,
  sepoliaTxUrl,
  tinybarsToHbarNumber,
  type AgentLiveryCard,
  type LiveMarketSnapshot,
  type RoundMode,
  type ScoutProposal,
} from '@livery/shared';
import { ENV_PATH, getAgentHederaEnvKeys, loadManifest } from './lib/manifest.js';
import { sseHub } from './lib/sse.js';
import { createHederaEcdsaClient, getMirrorBalanceTinybars } from './hedera/client.js';
import {
  appendHcsJsonEnvelope,
  createGuildAgentKitGovernance,
} from './hedera/hcs-ledger.js';
import {
  fetchVerifiedMarketSnapshot,
  getMarketHistory,
  readLivePoolQuotes,
} from './hedera/market-feeds.js';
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
  CreatorApiError,
  checkEnsSubnameAvailability,
  mintCreatorAgentLive,
  readEnsCreatorTextRecords,
  type MintCreatorAgentInput,
} from './ens/creator.js';
import {
  executeAllowedSettlement,
  getStrongroomStatus,
  simulateRogueDrainAttack,
} from './vault/bloxchain.js';
import {
  MarketplaceApiError,
  addSpreadAlert,
  enrichAgentCardWithProfile,
  executeLiveVaultOperation,
  getLivePortfolio,
  getLiveVaultCatalog,
  listSpreadAlerts,
  loadMarketplaceState,
} from './vault/marketplace-state.js';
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

  // --- Live Consumer Market Quote & 6-Stage Signal Execution Routes ---
  app.get('/api/market/quote', async (req, reply) => {
    const query = req.query as { amountHbar?: string; maxSlippageBps?: string };
    const parsedAmount = query.amountHbar !== undefined ? Number(query.amountHbar) : 25;
    const parsedSlip = query.maxSlippageBps !== undefined ? Number(query.maxSlippageBps) : 100;
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 1_000_000) {
      return reply.code(400).send({
        error: 'InvalidAmount',
        message: 'amountHbar must be a positive number up to 1,000,000.',
      });
    }
    const maxSlippageBps =
      Number.isFinite(parsedSlip) && parsedSlip >= 1 ? Math.min(5000, Math.round(parsedSlip)) : 100;

    const amountInHbar = Number(parsedAmount.toFixed(6));
    const amountInTinybars = hbarToTinybars(amountInHbar.toFixed(8));
    const [snapshot, poolQuote] = await Promise.all([
      fetchVerifiedMarketSnapshot(),
      readLivePoolQuotes(amountInTinybars),
    ]);

    const fallbackPoolUnit =
      snapshot.quotedSauceOutForDefaultSwap && snapshot.quotedSauceOutForDefaultSwap > 0
        ? snapshot.quotedSauceOutForDefaultSwap / 0.2
        : 54.87;
    const unitRate =
      poolQuote.bestOutSauce > 0 ? poolQuote.bestOutSauce / amountInHbar : fallbackPoolUnit;
    const unitSaucePerHbar = Number(unitRate.toFixed(6));

    const estimatedOutSauce =
      poolQuote.bestOutSauce > 0
        ? Number(poolQuote.bestOutSauce.toFixed(6))
        : Number((amountInHbar * unitRate).toFixed(6));
    const amountInUsd = Number((amountInHbar * snapshot.hbarUsd).toFixed(4));
    const estimatedSlippageBps = poolQuote.estimatedSlippageBps;
    const impliedSauceUsd = unitRate > 0 ? snapshot.hbarUsd / unitRate : snapshot.sauceUsd;
    const isSkewedSauceUsd =
      snapshot.sauceUsd <= 0 ||
      snapshot.sauceUsd > impliedSauceUsd * 2 ||
      snapshot.sauceUsd < impliedSauceUsd * 0.5;
    const estimatedOutUsd = isSkewedSauceUsd
      ? Number(
          (estimatedOutSauce * impliedSauceUsd * (1 - estimatedSlippageBps / 10_000)).toFixed(4),
        )
      : Number((estimatedOutSauce * snapshot.sauceUsd).toFixed(4));

    return {
      amountInHbar,
      estimatedOutSauce,
      unitSaucePerHbar,
      hbarUsd: snapshot.hbarUsd,
      sauceUsd: snapshot.sauceUsd,
      hbarSauceRatio: snapshot.hbarSauceRatio,
      amountInUsd,
      estimatedOutUsd,
      routerUsed: poolQuote.bestRouter,
      estimatedSlippageBps,
      maxSlippageBps,
      withinSlippageCap: estimatedSlippageBps <= maxSlippageBps,
      supraPriceUsdt: snapshot.supraPriceUsdt ?? null,
      supraPairLabel: snapshot.supraPairLabel ?? null,
      poolAddress: HEDERA_TESTNET.contracts.whbarSauceV2Pool.evmAddress,
      fetchedAtIso: new Date().toISOString(),
    };
  });

  app.post('/api/market/execute-signal', async (req, reply) => {
    const body = (req.body ?? {}) as {
      scoutLabel?: string;
      amountInHbar?: number;
      maxSlippageBps?: number;
      simulateSlippageStress?: boolean;
      signalOnly?: boolean;
      skipSwap?: boolean;
      externalBuyerAccountId?: string;
      externalBuyerPrivateKey?: string;
    };

    const preferredScoutLabel = typeof body.scoutLabel === 'string' ? body.scoutLabel : undefined;
    const swapAmountHbar =
      body.amountInHbar !== undefined && Number.isFinite(Number(body.amountInHbar))
        ? Number(body.amountInHbar)
        : undefined;
    const customMaxSlippageBps =
      body.maxSlippageBps !== undefined && Number.isFinite(Number(body.maxSlippageBps))
        ? Number(body.maxSlippageBps)
        : undefined;
    const simulateSlippageStress = Boolean(body.simulateSlippageStress);
    const signalOnly = Boolean(body.signalOnly || body.skipSwap);

    const extId =
      typeof body.externalBuyerAccountId === 'string' ? body.externalBuyerAccountId.trim() : '';
    const extPk =
      typeof body.externalBuyerPrivateKey === 'string' ? body.externalBuyerPrivateKey.trim() : '';

    try {
      if (extId || extPk) {
        if (!/^\d+\.\d+\.\d+$/.test(extId) || extPk.length < 64) {
          return reply.code(400).send({
            error: 'InvalidExternalBuyerCredentials',
            message:
              'externalBuyerAccountId (0.0.xxxxx) and a 32-byte ECDSA private key are both required for AUDITED_EXTERNAL execution.',
          });
        }

        const paid = await payAndFetchJson<import('@livery/shared').RoundAuditBundle>({
          accountId: extId,
          privateKeyHex: extPk,
          url: `${orchestrator.getLoopbackBaseUrl()}/api/x402/market-call`,
          method: 'POST',
          body: {
            scoutLabel: preferredScoutLabel,
            amountInHbar: swapAmountHbar,
            maxSlippageBps: customMaxSlippageBps,
            simulateSlippageStress,
            signalOnly,
          },
          maxTinybarsPerCall: 15_000_000n,
          timeoutMs: 45_000,
        });
        return reply
          .code(200)
          .header('X-Livery-Single-Flight', 'AUDITED_EXTERNAL')
          .send(paid.data);
      }

      const { bundle, attachedToInFlight } = await orchestrator.runIsolatedSandboxRound({
        preferredScoutLabel,
        swapAmountHbar,
        customMaxSlippageBps,
        simulateSlippageStress,
        signalOnly,
      });
      return reply
        .code(200)
        .header('X-Livery-Single-Flight', attachedToInFlight ? 'ATTACHED' : 'FRESH')
        .send(bundle);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('HTTP 403') || msg.includes('SelfPaymentForbidden')) {
        return reply.code(403).send({
          error: 'SelfPaymentForbidden',
          message: msg,
        });
      }
      return reply.code(500).send({
        error: 'SignalExecutionFailed',
        message: msg,
      });
    }
  });

  // --- Marketplace Agent Profiles, Handle Check, Creator Mint & Detail Routes ---
  app.get('/api/agents/profiles', async (req) => {
    const query = req.query as { refresh?: string };
    const forceRefresh = query.refresh === '1' || query.refresh === 'true';
    const roster = await resolveLiveEnsRoster({
      forceRefresh,
      pnlByEns: orchestrator.computePerAgentPnl(),
    });
    const rounds = orchestrator.getRounds();
    const state = loadMarketplaceState();

    const cards = await Promise.all(
      roster.cards.map(async (card) => {
        const hasStored = Boolean(state.agentProfiles[card.label.toLowerCase()]);
        const ensMeta = hasStored ? undefined : await readEnsCreatorTextRecords(card.ensName);
        return enrichAgentCardWithProfile(card, rounds, ensMeta);
      }),
    );

    return {
      parentDomain: roster.parentDomain,
      resolvedAtBlock: roster.resolvedAtBlock,
      universalResolver: roster.universalResolver,
      cards,
      fetchedAtIso: new Date().toISOString(),
    };
  });

  app.get('/api/agents/check-handle', async (req, reply) => {
    const query = req.query as { label?: string };
    try {
      const result = await checkEnsSubnameAvailability(query.label ?? '');
      return reply.code(200).send(result);
    } catch (err) {
      return reply.code(500).send({
        error: 'HandleCheckFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/agents/create', async (req, reply) => {
    try {
      const result = await mintCreatorAgentLive((req.body ?? {}) as MintCreatorAgentInput);
      return reply.code(201).send(result);
    } catch (err) {
      if (err instanceof CreatorApiError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      return reply.code(500).send({
        error: 'AgentMintFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get('/api/agents/:ensOrLabel', async (req, reply) => {
    const { ensOrLabel } = req.params as { ensOrLabel: string };
    const norm = decodeURIComponent(ensOrLabel).trim().toLowerCase();
    const shortLabel = norm.split('.')[0] ?? norm;

    const roster = await resolveLiveEnsRoster({ pnlByEns: orchestrator.computePerAgentPnl() });
    const card = roster.cards.find(
      (c) =>
        c.label.toLowerCase() === norm ||
        c.ensName.toLowerCase() === norm ||
        c.label.toLowerCase() === shortLabel,
    );
    if (!card) {
      return reply.code(404).send({ error: 'AgentNotFound', identifier: ensOrLabel });
    }

    const allRounds = orchestrator.getRounds();
    const agentRounds = allRounds.filter(
      (r) =>
        card.role === 'DESK_MASTER' ||
        card.role === 'SKEPTIC_AUDITOR' ||
        r.skepticVerdict.winningScoutEns.toLowerCase() === card.ensName.toLowerCase() ||
        r.proposals.some((p) => p.scoutEns.toLowerCase() === card.ensName.toLowerCase()),
    );

    const state = loadMarketplaceState();
    const [ensMeta, balanceTiny] = await Promise.all([
      state.agentProfiles[card.label.toLowerCase()]
        ? Promise.resolve(undefined)
        : readEnsCreatorTextRecords(card.ensName),
      card.hederaAccountId && card.hederaAccountId !== '0.0.0'
        ? getMirrorBalanceTinybars(card.hederaAccountId).catch(() => 0n)
        : Promise.resolve(0n),
    ]);

    const manifest = loadManifest();
    const mEntry = manifest.ens.agents[card.label];
    const agent = enrichAgentCardWithProfile(card, allRounds, ensMeta);

    return {
      agent,
      rounds: agentRounds,
      hederaBalanceHbar: Number(tinybarsToHbarNumber(balanceTiny).toFixed(4)),
      explorerUrls: {
        hederaAccount: hashScanAccountUrl(card.hederaAccountId),
        evmAddress: sepoliaAddressUrl(card.evmAddress),
        subnameTx: mEntry?.subnameTxHash ? sepoliaTxUrl(mEntry.subnameTxHash) : undefined,
        erc8004MintTx: mEntry?.erc8004MintTxHash ? sepoliaTxUrl(mEntry.erc8004MintTxHash) : undefined,
        recordsTx: mEntry?.recordsTxHash ? sepoliaTxUrl(mEntry.recordsTxHash) : undefined,
      },
    };
  });

  // --- Governed Strategy Vaults, Portfolio & Spread Alerts Routes ---
  app.get('/api/vaults', async () => {
    return getLiveVaultCatalog();
  });

  app.post('/api/vaults/deposit', async (req, reply) => {
    const body = (req.body ?? {}) as {
      vaultId?: string;
      amount?: number;
      asset?: 'ETH' | 'HBAR' | 'SAUCE' | 'USDC';
      userAddress?: string;
      walletTxHash?: string;
    };
    try {
      const result = await executeLiveVaultOperation({
        type: 'DEPOSIT',
        vaultId: body.vaultId ?? '',
        amount: Number(body.amount),
        asset: body.asset,
        userAddress: body.userAddress,
        walletTxHash: body.walletTxHash,
      });
      return reply.code(200).send(result);
    } catch (err) {
      if (err instanceof MarketplaceApiError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      return reply.code(500).send({
        error: 'VaultDepositFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/vaults/withdraw', async (req, reply) => {
    const body = (req.body ?? {}) as {
      vaultId?: string;
      amount?: number;
      asset?: 'ETH' | 'HBAR' | 'SAUCE' | 'USDC';
      userAddress?: string;
      walletTxHash?: string;
    };
    try {
      const result = await executeLiveVaultOperation({
        type: 'WITHDRAW',
        vaultId: body.vaultId ?? '',
        amount: Number(body.amount),
        asset: body.asset,
        userAddress: body.userAddress,
        walletTxHash: body.walletTxHash,
      });
      return reply.code(200).send(result);
    } catch (err) {
      if (err instanceof MarketplaceApiError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      return reply.code(500).send({
        error: 'VaultWithdrawFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get('/api/portfolio', async (req) => {
    const query = req.query as { evmAddress?: string; hederaAccountId?: string };
    return getLivePortfolio(
      {
        evmAddress: query.evmAddress,
        hederaAccountId: query.hederaAccountId,
      },
      orchestrator,
    );
  });

  app.get('/api/alerts/spread', async () => {
    const alerts = listSpreadAlerts();
    return { alerts, total: alerts.length };
  });

  app.post('/api/alerts/spread', async (req, reply) => {
    try {
      const alert = addSpreadAlert(req.body);
      return reply.code(201).send({ ok: true, alert });
    } catch (err) {
      if (err instanceof MarketplaceApiError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      return reply.code(500).send({
        error: 'CreateAlertFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // --- Production Safety Verification Routes (Bloxchain Base Sepolia) ---
  app.post('/api/safety/verify-allowed', async (req, reply) => {
    const body = (req.body ?? {}) as { roundId?: string; netProfitTinybars?: string };
    try {
      const roundId = body.roundId?.trim() || `safety_allowed_${Date.now().toString(36)}`;
      const profit = body.netProfitTinybars ? BigInt(body.netProfitTinybars) : 2_300_000n;
      const proof = await executeAllowedSettlement(roundId, profit);
      return reply.code(200).send(proof);
    } catch (err) {
      return reply.code(500).send({
        error: 'SafetyAllowedCheckFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/safety/verify-rogue', async (_req, reply) => {
    try {
      const proof = await simulateRogueDrainAttack();
      return reply.code(200).send(proof);
    } catch (err) {
      return reply.code(500).send({
        error: 'SafetyRogueCheckFailed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // --- Embeddable Licensed Agent Widget Script ---
  app.get('/embed/:label.js', async (req, reply) => {
    const { label } = req.params as { label: string };
    const norm = label.trim().toLowerCase();
    if (!/^[a-z0-9-]{2,24}$/.test(norm)) {
      return reply
        .code(400)
        .type('application/javascript; charset=utf-8')
        .send('/* Invalid Livery agent handle */');
    }

    const hostHeader = req.headers.host;
    const proto =
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0]?.trim() || 'http'
        : 'http';
    const apiOrigin = hostHeader ? `${proto}://${hostHeader}` : cfg.publicApiBaseUrl;
    const webOrigin = (process.env.PUBLIC_WEB_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const manifest = loadManifest();
    const parentDomain = manifest.ens.parentDomain ?? 'livery.eth';

    const script = `(function(){
  var label=${JSON.stringify(norm)};
  var api=${JSON.stringify(apiOrigin)};
  var web=${JSON.stringify(webOrigin)};
  var fallbackEns=${JSON.stringify(`${norm}.${parentDomain}`)};
  var currentScript=document.currentScript;
  var host=document.createElement('div');
  host.setAttribute('data-livery-agent',label);
  if(currentScript&&currentScript.parentNode){currentScript.parentNode.insertBefore(host,currentScript.nextSibling);}else{document.body.appendChild(host);}
  var root=host.attachShadow?host.attachShadow({mode:'open'}):host;
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(m){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m];});}
  function render(d){
    var a=d&&d.agent?d.agent:null;
    var ens=a?a.ensName:fallbackEns;
    var active=!a||a.status==='ACTIVE_LIVERY';
    var ret=a?(a.return30dPct>=0?'+':'')+Number(a.return30dPct).toFixed(1)+'%':'Live';
    var slip=a?(a.maxSlippageBps/100).toFixed(2)+'%':'1.00%';
    var fee=a&&active?Number(a.feeHbar).toFixed(2)+' HBAR':'Revoked';
    var creator=a?a.creatorName+' · '+a.creatorHandle:'Licensed AI Agent';
    var pitch=a?a.pitch:'Verified AI trading signals settled per call via x402 on Hedera Hashgraph.';
    var ercId=a&&a.erc8004AgentId?'ERC-8004 #'+a.erc8004AgentId:'ERC-8004';
    var dot=active?'#16A34A':'#DC2626';
    var statusTxt=active?'Active':'Revoked';
    var href=web+'/agents/'+encodeURIComponent(label);
    root.innerHTML='<style>.lv{font-family:Inter,system-ui,-apple-system,sans-serif;max-width:340px;background:#fff;color:#0A0B0D;border:1px solid #E5E7EB;border-radius:16px;padding:18px;box-sizing:border-box;box-shadow:0 1px 3px rgba(10,11,13,.06)}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.st{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:#475467}.dot{width:6px;height:6px;border-radius:999px;background:'+dot+'}.id{font-family:ui-monospace,SFMono-Regular,monospace;font-size:11px;color:#667085}.ens{font-size:16px;font-weight:700;letter-spacing:-0.02em;margin:0 0 2px}.cr{font-size:12px;color:#667085;margin:0 0 10px}.pt{font-size:13px;line-height:1.45;color:#475467;margin:0 0 14px}.row{display:flex;justify-content:space-between;border-top:1px solid #F1F3F5;padding-top:12px;margin-bottom:14px}.k{font-size:11px;color:#667085}.v{font-family:ui-monospace,SFMono-Regular,monospace;font-size:13px;font-weight:700;color:#0A0B0D}.btn{display:block;text-align:center;text-decoration:none;background:'+(active?'#0052FF':'#E5E7EB')+';color:'+(active?'#fff':'#667085')+';font-size:13px;font-weight:600;padding:10px 14px;border-radius:999px}</style>'
      +'<div class="lv"><div class="top"><span class="st"><span class="dot"></span>'+esc(statusTxt)+'</span><span class="id">'+esc(ercId)+'</span></div>'
      +'<p class="ens">'+esc(ens)+'</p><p class="cr">'+esc(creator)+'</p><p class="pt">'+esc(pitch)+'</p>'
      +'<div class="row"><div><div class="k">30d return</div><div class="v">'+esc(ret)+'</div></div><div><div class="k">Max cap</div><div class="v">'+esc(slip)+'</div></div><div><div class="k">x402 fee</div><div class="v">'+esc(fee)+'</div></div></div>'
      +'<a class="btn" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+(active?'Unlock signal · '+esc(fee):'View revoked record')+'</a></div>';
  }
  render(null);
  fetch(api+'/api/agents/'+encodeURIComponent(label),{headers:{Accept:'application/json'}})
    .then(function(r){return r.ok?r.json():null;})
    .then(function(d){if(d)render(d);})
    .catch(function(){});
})();
`;

    return reply
      .code(200)
      .header('Cache-Control', 'public, max-age=60')
      .type('application/javascript; charset=utf-8')
      .send(script);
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

    const marketBody = (req.body ?? {}) as {
      scoutLabel?: string;
      amountInHbar?: number;
      maxSlippageBps?: number;
      simulateSlippageStress?: boolean;
      signalOnly?: boolean;
      skipSwap?: boolean;
    };
    const bundle = await orchestrator.executeSixStageRound({
      mode: 'AUDITED_EXTERNAL',
      x402Wire: settled.wire,
      revenueTinybars: pricing.externalPriceTinybars,
      pricing,
      preferredScoutLabel:
        typeof marketBody.scoutLabel === 'string' ? marketBody.scoutLabel : undefined,
      swapAmountHbar:
        marketBody.amountInHbar !== undefined && Number.isFinite(Number(marketBody.amountInHbar))
          ? Number(marketBody.amountInHbar)
          : undefined,
      customMaxSlippageBps:
        marketBody.maxSlippageBps !== undefined &&
        Number.isFinite(Number(marketBody.maxSlippageBps))
          ? Number(marketBody.maxSlippageBps)
          : undefined,
      simulateSlippageStress: Boolean(marketBody.simulateSlippageStress),
      signalOnly: Boolean(marketBody.signalOnly || marketBody.skipSwap),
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
  app.get('/api/events/stream', async (req, reply) => {
    reply.hijack();
    sseHub.addClient(reply.raw, req.raw);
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
