/**
 * Adversarial Pre-Trade Skeptic Auditor (`skeptic.livery.eth`).
 *
 * Enforces 3 deterministic constitution invariants BEFORE any SaucerSwap swap executes:
 *  1. `numbersMatchLiveFeed`: verifies the Scout's quoted prices match the Skeptic's
 *     independent reference snapshot within `DEFAULT_CONSTITUTION.maxMetricDriftBps` (10 bps).
 *  2. `slippageWithinConstitution`: verifies `observedSlippageBps <= appliedMaxSlippageBps`
 *     (read dynamically from the Scout/Desk's live Sepolia ENSv2 constitution).
 *     Supports `{ simulateSlippageStress: true }` (injects 480 bps shock) so judges can
 *     verify the deterministic `HOLD_WHBAR` circuit breaker on demand.
 *  3. `feedFreshUnder120s`: verifies the snapshot timestamp is fresh (< 120 seconds old).
 */

import {
  DEFAULT_CONSTITUTION,
  type LiveMarketSnapshot,
  type ScoutProposal,
  type SkepticAuditVerdict,
  type SkepticReasonCode,
} from '@livery/shared';
import { generateGroundedSkepticCritique } from './llm-router.js';

export const SLIPPAGE_STRESS_TEST_BPS = 480;

function bpsDrift(a: number, b: number): number {
  if (a <= 0 || b <= 0) return 10_000;
  return (Math.abs(a - b) / b) * 10_000;
}

export function evaluateSkepticInvariants(params: {
  proposal: ScoutProposal;
  referenceSnapshot: LiveMarketSnapshot;
  appliedMaxSlippageBps: number;
  simulateSlippageStress?: boolean;
  nowMs?: number;
}): {
  decision: 'APPROVED' | 'VETOED';
  reasonCode: SkepticReasonCode;
  checks: {
    numbersMatchLiveFeed: boolean;
    slippageWithinConstitution: boolean;
    feedFreshUnder120s: boolean;
  };
  observedSlippageBps: number;
  deterministicFallback: string;
} {
  const { proposal, referenceSnapshot, appliedMaxSlippageBps, simulateSlippageStress } = params;
  const nowMs = params.nowMs ?? Date.now();

  const hbarDrift = bpsDrift(proposal.snapshot.hbarUsd, referenceSnapshot.hbarUsd);
  const sauceDrift = bpsDrift(proposal.snapshot.sauceUsd, referenceSnapshot.sauceUsd);
  const numbersMatchLiveFeed =
    hbarDrift <= DEFAULT_CONSTITUTION.maxMetricDriftBps &&
    sauceDrift <= DEFAULT_CONSTITUTION.maxMetricDriftBps;

  const observedSlippageBps = simulateSlippageStress
    ? SLIPPAGE_STRESS_TEST_BPS
    : proposal.snapshot.estimatedSlippageBps;
  const slippageWithinConstitution = observedSlippageBps <= appliedMaxSlippageBps;

  const fetchedMs = new Date(proposal.snapshot.fetchedAtIso).getTime();
  const ageSec = Number.isFinite(fetchedMs) ? Math.max(0, (nowMs - fetchedMs) / 1_000) : 999;
  const feedFreshUnder120s =
    ageSec <= DEFAULT_CONSTITUTION.maxFeedAgeSeconds && !proposal.snapshot.isCachedFallback;

  let reasonCode: SkepticReasonCode = 'ALL_CHECKS_PASSED';
  if (!numbersMatchLiveFeed) {
    reasonCode = 'HALLUCINATED_METRIC';
  } else if (!slippageWithinConstitution) {
    reasonCode = 'SLIPPAGE_EXCEEDS_CONSTITUTION';
  } else if (!feedFreshUnder120s) {
    reasonCode = 'ORACLE_STALE_OR_DIVERGENT';
  }

  const decision = reasonCode === 'ALL_CHECKS_PASSED' ? 'APPROVED' : 'VETOED';

  const deterministicFallback =
    decision === 'APPROVED'
      ? `All three pre-trade constitution invariants passed for ${proposal.scoutEns}: SaucerSwap spot drift is ${Math.max(hbarDrift, sauceDrift).toFixed(1)} bps (<= 10 bps) and pool slippage is ${observedSlippageBps} bps (<= ${appliedMaxSlippageBps} bps cap). Stamping APPROVED verdict onto Hedera Consensus Service for ${proposal.action}.`
      : reasonCode === 'SLIPPAGE_EXCEEDS_CONSTITUTION'
        ? `VETOED ${proposal.scoutEns} (${simulateSlippageStress ? 'slippage stress simulation' : 'live pool shock'}): observed execution slippage of ${observedSlippageBps} bps breaches the ${appliedMaxSlippageBps} bps ENSv2 constitution ceiling. Circuit breaker engaged — suppressing swap to preserve HBAR capital (HOLD_WHBAR) and withholding winner bounty.`
        : reasonCode === 'HALLUCINATED_METRIC'
          ? `VETOED ${proposal.scoutEns}: proposal spot prices diverged by ${Math.max(hbarDrift, sauceDrift).toFixed(1)} bps from the independent SaucerSwap reference feed (> 10 bps tolerance). Swap blocked and winner bounty withheld.`
          : `VETOED ${proposal.scoutEns}: market snapshot age (${Math.round(ageSec)}s) exceeded the 120s freshness floor or relied on a stale cache. Preserving HBAR capital until fresh oracle ticks resume.`;

  return {
    decision,
    reasonCode,
    checks: {
      numbersMatchLiveFeed,
      slippageWithinConstitution,
      feedFreshUnder120s,
    },
    observedSlippageBps,
    deterministicFallback,
  };
}

export async function runSkepticAudit(params: {
  skepticEns: string;
  proposal: ScoutProposal;
  referenceSnapshot: LiveMarketSnapshot;
  appliedMaxSlippageBps: number;
  x402AuditFeeTxId: string;
  hcsStamp: {
    topicId: string;
    sequenceNumber: number;
    consensusStatus: 'CONSENSUS_FINALIZED' | 'MIRROR_INDEXED';
    hashScanTopicUrl: string;
    hashScanTxUrl: string;
  };
  simulateSlippageStress?: boolean;
}): Promise<SkepticAuditVerdict> {
  const evalResult = evaluateSkepticInvariants({
    proposal: params.proposal,
    referenceSnapshot: params.referenceSnapshot,
    appliedMaxSlippageBps: params.appliedMaxSlippageBps,
    simulateSlippageStress: params.simulateSlippageStress,
  });

  const { critique } = await generateGroundedSkepticCritique({
    skepticEns: params.skepticEns,
    winningScoutEns: params.proposal.scoutEns,
    decision: evalResult.decision,
    reasonCode: evalResult.reasonCode,
    appliedMaxSlippageBps: params.appliedMaxSlippageBps,
    observedSlippageBps: evalResult.observedSlippageBps,
    snapshot: params.referenceSnapshot,
    deterministicFallback: evalResult.deterministicFallback,
  });

  return {
    skepticEns: params.skepticEns,
    winningScoutEns: params.proposal.scoutEns,
    decision: evalResult.decision,
    reasonCode: evalResult.reasonCode,
    checks: evalResult.checks,
    appliedMaxSlippageBps: params.appliedMaxSlippageBps,
    observedSlippageBps: evalResult.observedSlippageBps,
    critique,
    x402AuditFeeTxId: params.x402AuditFeeTxId,
    hcsTopicId: params.hcsStamp.topicId,
    hcsSequenceNumber: params.hcsStamp.sequenceNumber,
    consensusStatus: params.hcsStamp.consensusStatus,
    hashScanTopicUrl: params.hcsStamp.hashScanTopicUrl,
    hashScanTxUrl: params.hcsStamp.hashScanTxUrl,
  };
}
