/**
 * Bounded Dual-Provider LLM Enricher via TokenRouter (https://api.tokenrouter.com/v1).
 *
 * - Momentum Scout (`SCOUT_MOMENTUM`) -> OpenAI (`openai/gpt-5.4-mini`)
 * - Mean-Reversion Scout (`SCOUT_MEAN_REV`) -> Anthropic (`anthropic/claude-haiku-4.5`)
 * - Skeptic Auditor (`SKEPTIC_AUDITOR`) -> Anthropic (`anthropic/claude-haiku-4.5`)
 *
 * Strictly enforces a 3,500ms hard AbortSignal timeout and Hedera terminology guardrails,
 * falling back deterministically to `DETERMINISTIC_QUANT_FALLBACK` on any error or timeout.
 */

import { parseEnvConfig, type AgentRole, type LiveMarketSnapshot, type TradeAction } from '@livery/shared';

export type ThesisSource =
  | 'TOKENROUTER_OPENAI'
  | 'TOKENROUTER_ANTHROPIC'
  | 'OPENAI'
  | 'ANTHROPIC'
  | 'DETERMINISTIC_QUANT_FALLBACK';

const LLM_TIMEOUT_MS = 3_500;

function sanitizeHederaTerminology(raw: string): string {
  return raw
    .replace(/\bHBARs\b/gi, 'HBAR')
    .replace(/\bblockchain\b/gi, 'hashgraph distributed ledger')
    .replace(/\s+/g, ' ')
    .trim();
}

async function callTokenRouterChat(params: {
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string | null> {
  const cfg = parseEnvConfig();
  if (!cfg.tokenRouterApiKey) return null;

  const res = await fetch(`${cfg.tokenRouterBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.tokenRouterApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      max_tokens: 140,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') return null;
  const cleaned = sanitizeHederaTerminology(content);
  if (cleaned.length < 18 || cleaned.length > 480) return null;
  return cleaned;
}

export async function generateGroundedScoutRationale(params: {
  role: Extract<AgentRole, 'SCOUT_MOMENTUM' | 'SCOUT_MEAN_REV'>;
  ensName: string;
  action: TradeAction;
  confidenceBps: number;
  maxSlippageBps: number;
  zScoreThreshold: number;
  snapshot: LiveMarketSnapshot;
  deterministicFallback: string;
}): Promise<{ rationale: string; thesisSource: ThesisSource; modelUsed: string | null }> {
  const cfg = parseEnvConfig();
  const isMomentum = params.role === 'SCOUT_MOMENTUM';
  const model = isMomentum ? cfg.tokenRouterOpenAiModel : cfg.tokenRouterAnthropicModel;
  const expectedSource: ThesisSource = isMomentum
    ? 'TOKENROUTER_OPENAI'
    : 'TOKENROUTER_ANTHROPIC';

  const systemPrompt = [
    `You are ${params.ensName}, a disciplined quantitative DeFi analyst inside the Livery trading guild on Hedera (a proof-of-stake distributed ledger using hashgraph consensus).`,
    'Write EXACTLY 2 concise, grounded sentences explaining your trade decision using ONLY the numeric values supplied in JSON.',
    'Rules: Always write HBAR uppercase singular (never HBARs). Never write the word blockchain. Do not invent prices or percentages outside the input JSON. No markdown, bullets, or headers.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    agent: params.ensName,
    strategy: isMomentum ? 'MOMENTUM' : 'MEAN_REVERSION',
    decision: params.action,
    confidenceBps: params.confidenceBps,
    constitutionMaxSlippageBps: params.maxSlippageBps,
    zScoreThreshold: params.zScoreThreshold,
    hbarUsd: params.snapshot.hbarUsd,
    supraPair: params.snapshot.supraPairLabel ?? 'HBAR/USDT',
    supraPriceUsdt: params.snapshot.supraPriceUsdt ?? null,
    quotedSauceOutFor0_2Hbar: params.snapshot.quotedSauceOutForDefaultSwap ?? null,
    quotedRouter: params.snapshot.quotedRouterUsed ?? 'SAUCERSWAP_V2',
    rollingMomentumBps: params.snapshot.rollingMomentumBps,
    zScoreDeviation: params.snapshot.zScoreDeviation,
    estimatedSlippageBps: params.snapshot.estimatedSlippageBps,
  });

  try {
    const text = await callTokenRouterChat({ model, systemPrompt, userPrompt });
    if (text) {
      return { rationale: text, thesisSource: expectedSource, modelUsed: model };
    }
  } catch {
    // Graceful bounded fallback
  }

  return {
    rationale: params.deterministicFallback,
    thesisSource: 'DETERMINISTIC_QUANT_FALLBACK',
    modelUsed: null,
  };
}

export async function generateGroundedSkepticCritique(params: {
  skepticEns: string;
  winningScoutEns: string;
  decision: 'APPROVED' | 'VETOED';
  reasonCode: string;
  appliedMaxSlippageBps: number;
  observedSlippageBps: number;
  snapshot: LiveMarketSnapshot;
  deterministicFallback: string;
}): Promise<{ critique: string; thesisSource: ThesisSource; modelUsed: string | null }> {
  const cfg = parseEnvConfig();
  const model = cfg.tokenRouterAnthropicModel;

  const systemPrompt = [
    `You are ${params.skepticEns}, the adversarial pre-trade risk auditor for the Livery guild on Hedera (a proof-of-stake distributed ledger using hashgraph consensus).`,
    'Write EXACTLY 2 sharp, institutional sentences announcing your audit verdict using ONLY the provided JSON invariants.',
    'Rules: Always write HBAR uppercase singular (never HBARs). Never write the word blockchain. No markdown or bullet points.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    auditor: params.skepticEns,
    auditedScout: params.winningScoutEns,
    verdict: params.decision,
    reasonCode: params.reasonCode,
    appliedMaxSlippageBps: params.appliedMaxSlippageBps,
    observedSlippageBps: params.observedSlippageBps,
    hbarUsd: params.snapshot.hbarUsd,
    supraPriceUsdt: params.snapshot.supraPriceUsdt ?? null,
    quotedSauceOut: params.snapshot.quotedSauceOutForDefaultSwap ?? null,
  });

  try {
    const text = await callTokenRouterChat({ model, systemPrompt, userPrompt });
    if (text) {
      return { critique: text, thesisSource: 'TOKENROUTER_ANTHROPIC', modelUsed: model };
    }
  } catch {
    // Graceful bounded fallback
  }

  return {
    critique: params.deterministicFallback,
    thesisSource: 'DETERMINISTIC_QUANT_FALLBACK',
    modelUsed: null,
  };
}
