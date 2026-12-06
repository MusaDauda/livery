/**
 * Rival Scout quantitative strategy engines (Momentum vs. Mean-Reversion)
 * paired with TokenRouter dual-provider thesis enrichment.
 */

import {
  formatTokenAmount,
  type AgentLiveryCard,
  type LiveMarketSnapshot,
  type ScoutProposal,
  type TradeAction,
} from '@livery/shared';
import { parseZScoreThresholdFromCard } from '../ens/resolver.js';
import { generateGroundedScoutRationale } from './llm-router.js';

export async function buildScoutProposal(params: {
  card: AgentLiveryCard;
  snapshot: LiveMarketSnapshot;
  baseRfpTxId: string;
  dataFeedCostTxId: string;
}): Promise<ScoutProposal> {
  const { card, snapshot, baseRfpTxId, dataFeedCostTxId } = params;
  const isMomentum = card.role === 'SCOUT_MOMENTUM';
  const zScoreThreshold = parseZScoreThresholdFromCard(card);
  const quotedOut = snapshot.quotedSauceOutForDefaultSwap ?? 0;

  let action: TradeAction;
  let confidenceBps: number;
  let deterministicFallback: string;

  if (isMomentum) {
    const mom = snapshot.rollingMomentumBps;
    const positiveSignal = mom >= 5 || (quotedOut > 0 && snapshot.estimatedSlippageBps < card.maxSlippageBps);
    action = positiveSignal ? 'SWAP_WHBAR_TO_SAUCE' : 'HOLD_WHBAR';
    const rawConf = 7_900 + Math.round(Math.min(1_200, Math.max(-400, mom * 18)));
    confidenceBps = Math.max(5_800, Math.min(9_200, rawConf));
    deterministicFallback =
      action === 'SWAP_WHBAR_TO_SAUCE'
        ? `Rolling WHBAR/SAUCE momentum reads ${mom >= 0 ? '+' : ''}${mom} bps with Supra ${snapshot.supraPairLabel ?? 'HBAR/USDT'} at $${(snapshot.supraPriceUsdt ?? snapshot.hbarUsd).toFixed(4)} and on-chain quote ${formatTokenAmount(quotedOut)} SAUCE for 0.2000 HBAR. Estimated pool slippage of ${snapshot.estimatedSlippageBps} bps sits inside the ${card.maxSlippageBps} bps ENSv2 constitution ceiling, favoring SWAP_WHBAR_TO_SAUCE.`
        : `Rolling momentum softened to ${mom} bps while slippage sits at ${snapshot.estimatedSlippageBps} bps against a ${card.maxSlippageBps} bps limit. Recommending defensive HOLD_WHBAR until directional follow-through recovers.`;
  } else {
    const zAbs = Math.abs(snapshot.zScoreDeviation);
    const generation = card.lineage?.generation ?? 1;
    action = zAbs >= zScoreThreshold ? 'SWAP_WHBAR_TO_SAUCE' : 'HOLD_WHBAR';
    const baseConf = generation > 1 ? 6_900 : 6_350;
    const rawConf = baseConf + Math.round(Math.min(1_100, zAbs * 420));
    confidenceBps = Math.max(5_200, Math.min(7_800, rawConf));
    deterministicFallback =
      action === 'SWAP_WHBAR_TO_SAUCE'
        ? `WHBAR/SAUCE z-score reached ${snapshot.zScoreDeviation.toFixed(2)} (above the ${zScoreThreshold.toFixed(1)} gen-${generation} threshold) with ${formatTokenAmount(quotedOut)} SAUCE quoted for 0.2000 HBAR at ${snapshot.estimatedSlippageBps} bps slippage. Recommending mean-reversion entry SWAP_WHBAR_TO_SAUCE under the ${card.maxSlippageBps} bps cap.`
        : `WHBAR/SAUCE z-score deviation is ${snapshot.zScoreDeviation.toFixed(2)}, strictly below the ${zScoreThreshold.toFixed(1)} gen-${generation} mean-reversion entry threshold (Supra $${(snapshot.supraPriceUsdt ?? snapshot.hbarUsd).toFixed(4)}). Recommending HOLD_WHBAR rather than chasing a ${snapshot.rollingMomentumBps} bps tick.`;
  }

  const effectiveRankScore = Number(((confidenceBps * card.reputationScore) / 100).toFixed(2));
  const recommendedAmountHbar = action === 'SWAP_WHBAR_TO_SAUCE' ? 0.2 : 0;

  const { rationale, thesisSource } = await generateGroundedScoutRationale({
    role: isMomentum ? 'SCOUT_MOMENTUM' : 'SCOUT_MEAN_REV',
    ensName: card.ensName,
    action,
    confidenceBps,
    maxSlippageBps: card.maxSlippageBps,
    zScoreThreshold,
    snapshot,
    deterministicFallback,
  });

  return {
    scoutEns: card.ensName,
    strategy: isMomentum ? 'MOMENTUM' : 'MEAN_REVERSION',
    action,
    recommendedAmountHbar,
    confidenceBps,
    reputationScore: card.reputationScore,
    effectiveRankScore,
    snapshot,
    rationale,
    thesisSource,
    baseRfpTxId,
    winnerBountyTxId: null,
    dataFeedCostTxId,
  };
}

export function selectWinningProposal(proposals: readonly ScoutProposal[]): ScoutProposal {
  if (proposals.length === 0) {
    throw new Error('Cannot select a winning proposal from an empty proposal list.');
  }
  const sorted = [...proposals].sort((a, b) => {
    if (b.effectiveRankScore !== a.effectiveRankScore) {
      return b.effectiveRankScore - a.effectiveRankScore;
    }
    return b.confidenceBps - a.confidenceBps;
  });
  return sorted[0]!;
}
