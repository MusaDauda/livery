/**
 * Exact integer tinybars unit economics and adaptive formatting helpers.
 *
 * Payment model: Base RFP + Winner Execution Bounty
 * - Desk charges external buyers 0.0500 HBAR (5,000,000 tinybars; 0.0600 HBAR in surge mode).
 * - Desk pays each active Scout a 0.0020 HBAR base RFP fee via internal x402.
 * - Only the winning Scout whose proposal passes Skeptic verification earns the 0.0160 HBAR bounty.
 *   Total 2-Scout spend remains 0.0200 HBAR (identical to the blueprint Desk cashflow).
 * - Desk pays Skeptic 0.0050 HBAR to audit & stamp HCS consensus receipts.
 * - Each Scout spends 0.0040 HBAR via internal x402 for live SaucerSwap + Supra market snapshots.
 *   -> Winning Scout nets +0.0140 HBAR/round; losing Scout nets -0.0020 HBAR/round
 *      (-0.0060 HBAR authentic on-chain insolvency after 3 consecutive losses).
 */

export const TINYBAR_PER_HBAR = 100_000_000n;

export const GUILD_ECONOMICS_TINYBARS = {
  /** Standard external tollbooth price: 0.0500 HBAR */
  externalCallStandard: 5_000_000n,
  /** Surge (+20%) external tollbooth price when >= 5 calls arrive in 10 minutes: 0.0600 HBAR */
  externalCallSurge: 6_000_000n,
  /** Base RFP quote fee paid to each hired Scout: 0.0020 HBAR */
  scoutBaseRfp: 200_000n,
  /** Execution bounty paid solely to the winning approved Scout: 0.0160 HBAR */
  scoutWinnerBounty: 1_600_000n,
  /** Low-balance survival mode single-scout total payout: 0.0100 HBAR */
  scoutSurvivalTotal: 1_000_000n,
  /** Adversarial Skeptic audit fee: 0.0050 HBAR */
  skepticAuditFee: 500_000n,
  /** Live SaucerSwap + Supra snapshot relay fee paid by each active Scout: 0.0040 HBAR */
  scoutDataRelayFee: 400_000n,
  /** Default estimated Hedera network fee (HCS submit + micro-swap gas): ~0.0020 HBAR */
  estimatedNetworkFee: 200_000n,
  /** Default micro-swap input amount: 0.2000 HBAR */
  defaultMicroSwapAmount: 20_000_000n,
  /** Healthy Desk reserve threshold: 5.0000 HBAR */
  healthyReserveThreshold: 500_000_000n,
  /** Low-balance survival mode threshold: 2.0000 HBAR */
  survivalModeThreshold: 200_000_000n,
} as const;

export const DEFAULT_CONSTITUTION = {
  maxSlippageBps: 150,
  heirMaxSlippageBps: 100,
  maxSpendTinybars: 1_000_000,
  minReputationFloor: 40,
  minSkepticApprovalPct: 40,
  zScoreEntryThreshold: 1.5,
  heirZScoreEntryThreshold: 2.2,
  maxFeedAgeSeconds: 120,
  maxMetricDriftBps: 10,
} as const;

export const SURGE_WINDOW_MS = 10 * 60 * 1000;
export const SURGE_CALL_THRESHOLD = 5;

export type PricingRegime = 'HEALTHY_STANDARD' | 'HIGH_DEMAND_SURGE' | 'LOW_BALANCE_SURVIVAL';

export interface AdaptivePricingQuote {
  regime: PricingRegime;
  externalPriceTinybars: bigint;
  maxScoutsToHire: 1 | 2;
  scoutBaseRfpTinybars: bigint;
  scoutWinnerBountyTinybars: bigint;
  skepticAuditFeeTinybars: bigint;
}

export function computeAdaptivePricing(params: {
  deskBalanceTinybars: bigint;
  recentCallsIn10Min: number;
}): AdaptivePricingQuote {
  const { deskBalanceTinybars, recentCallsIn10Min } = params;

  if (deskBalanceTinybars < GUILD_ECONOMICS_TINYBARS.survivalModeThreshold) {
    return {
      regime: 'LOW_BALANCE_SURVIVAL',
      externalPriceTinybars:
        recentCallsIn10Min >= SURGE_CALL_THRESHOLD
          ? GUILD_ECONOMICS_TINYBARS.externalCallSurge
          : GUILD_ECONOMICS_TINYBARS.externalCallStandard,
      maxScoutsToHire: 1,
      scoutBaseRfpTinybars: GUILD_ECONOMICS_TINYBARS.scoutBaseRfp,
      scoutWinnerBountyTinybars:
        GUILD_ECONOMICS_TINYBARS.scoutSurvivalTotal - GUILD_ECONOMICS_TINYBARS.scoutBaseRfp,
      skepticAuditFeeTinybars: GUILD_ECONOMICS_TINYBARS.skepticAuditFee,
    };
  }

  if (recentCallsIn10Min >= SURGE_CALL_THRESHOLD) {
    return {
      regime: 'HIGH_DEMAND_SURGE',
      externalPriceTinybars: GUILD_ECONOMICS_TINYBARS.externalCallSurge,
      maxScoutsToHire: 2,
      scoutBaseRfpTinybars: GUILD_ECONOMICS_TINYBARS.scoutBaseRfp,
      scoutWinnerBountyTinybars: GUILD_ECONOMICS_TINYBARS.scoutWinnerBounty,
      skepticAuditFeeTinybars: GUILD_ECONOMICS_TINYBARS.skepticAuditFee,
    };
  }

  return {
    regime: 'HEALTHY_STANDARD',
    externalPriceTinybars: GUILD_ECONOMICS_TINYBARS.externalCallStandard,
    maxScoutsToHire: 2,
    scoutBaseRfpTinybars: GUILD_ECONOMICS_TINYBARS.scoutBaseRfp,
    scoutWinnerBountyTinybars: GUILD_ECONOMICS_TINYBARS.scoutWinnerBounty,
    skepticAuditFeeTinybars: GUILD_ECONOMICS_TINYBARS.skepticAuditFee,
  };
}

export interface RoundCashflowBreakdown {
  grossRevenueTinybars: bigint;
  scoutBasePayoutsTinybars: bigint;
  scoutWinnerBountyTinybars: bigint;
  totalScoutPayoutsTinybars: bigint;
  skepticFeeTinybars: bigint;
  totalSubcontractCostTinybars: bigint;
  grossOperatingProfitTinybars: bigint;
  grossMarginPct: number;
  networkFeeTinybars: bigint;
  netOperatingProfitTinybars: bigint;
  netMarginPct: number;
  winningScoutNetTinybars: bigint | null;
  losingScoutNetTinybars: bigint;
}

export function computeRoundCashflow(params: {
  revenueTinybars: bigint;
  hiredScoutCount: 1 | 2;
  approvedBySkeptic: boolean;
  pricing?: AdaptivePricingQuote;
  networkFeeTinybars?: bigint;
}): RoundCashflowBreakdown {
  const {
    revenueTinybars,
    hiredScoutCount,
    approvedBySkeptic,
    pricing,
    networkFeeTinybars = GUILD_ECONOMICS_TINYBARS.estimatedNetworkFee,
  } = params;

  const baseRfp = pricing?.scoutBaseRfpTinybars ?? GUILD_ECONOMICS_TINYBARS.scoutBaseRfp;
  const bounty = approvedBySkeptic
    ? (pricing?.scoutWinnerBountyTinybars ??
        (hiredScoutCount === 1
          ? GUILD_ECONOMICS_TINYBARS.scoutSurvivalTotal - baseRfp
          : GUILD_ECONOMICS_TINYBARS.scoutWinnerBounty))
    : 0n;
  const skepticFee = pricing?.skepticAuditFeeTinybars ?? GUILD_ECONOMICS_TINYBARS.skepticAuditFee;

  const scoutBasePayoutsTinybars = baseRfp * BigInt(hiredScoutCount);
  const totalScoutPayoutsTinybars = scoutBasePayoutsTinybars + bounty;
  const totalSubcontractCostTinybars = totalScoutPayoutsTinybars + skepticFee;
  const grossOperatingProfitTinybars = revenueTinybars - totalSubcontractCostTinybars;
  const netOperatingProfitTinybars = grossOperatingProfitTinybars - networkFeeTinybars;

  const revNum = Number(revenueTinybars);
  const grossMarginPct =
    revNum > 0 ? Number(((Number(grossOperatingProfitTinybars) / revNum) * 100).toFixed(2)) : 0;
  const netMarginPct =
    revNum > 0 ? Number(((Number(netOperatingProfitTinybars) / revNum) * 100).toFixed(2)) : 0;

  const dataCost = GUILD_ECONOMICS_TINYBARS.scoutDataRelayFee;
  const winningScoutNetTinybars = approvedBySkeptic ? baseRfp + bounty - dataCost : null;
  const losingScoutNetTinybars = baseRfp - dataCost;

  return {
    grossRevenueTinybars: revenueTinybars,
    scoutBasePayoutsTinybars,
    scoutWinnerBountyTinybars: bounty,
    totalScoutPayoutsTinybars,
    skepticFeeTinybars: skepticFee,
    totalSubcontractCostTinybars,
    grossOperatingProfitTinybars,
    grossMarginPct,
    networkFeeTinybars,
    netOperatingProfitTinybars,
    netMarginPct,
    winningScoutNetTinybars,
    losingScoutNetTinybars,
  };
}

/** Parse a decimal HBAR string into exact integer tinybars without floating-point drift. */
export function hbarToTinybars(hbar: string): bigint {
  const trimmed = hbar.trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid HBAR decimal string: "${hbar}"`);
  }
  const negative = trimmed.startsWith('-');
  const unsigned = trimmed.replace(/^[+-]/, '');
  const [whole = '0', fraction = ''] = unsigned.split('.');
  if (fraction.length > 8) {
    throw new Error(`HBAR supports at most 8 decimal places (received "${hbar}")`);
  }
  const magnitude = BigInt(whole) * TINYBAR_PER_HBAR + BigInt(fraction.padEnd(8, '0'));
  return negative ? -magnitude : magnitude;
}

/** Convert integer tinybars to a JavaScript number of HBAR (for charts/display summaries). */
export function tinybarsToHbarNumber(tinybars: bigint): number {
  return Number(tinybars) / Number(TINYBAR_PER_HBAR);
}

/**
 * Format tinybars or HBAR number with strict Hedera terminology:
 * ALWAYS uppercase singular `HBAR` (never pluralized).
 */
export function formatHbar(
  value: bigint | number,
  options: { decimals?: number; signed?: boolean; includeUnit?: boolean } = {},
): string {
  const { decimals = 4, signed = false, includeUnit = true } = options;
  const hbarNum = typeof value === 'bigint' ? tinybarsToHbarNumber(value) : value;
  const isNeg = hbarNum < 0;
  const absFormatted = Math.abs(hbarNum).toFixed(decimals);
  const sign = isNeg ? '-' : signed && hbarNum > 0 ? '+' : '';
  return includeUnit ? `${sign}${absFormatted} HBAR` : `${sign}${absFormatted}`;
}

/**
 * Adaptive token amount formatter preventing sub-unit testnet outputs
 * (e.g. 0.003389 SAUCE when testnet SAUCE trades above $2) from rounding to 0.00.
 */
export function formatTokenAmount(amount: number, maxDecimals = 6): string {
  if (!Number.isFinite(amount)) return '0.0000';
  const abs = Math.abs(amount);
  if (abs === 0) return '0.0000';
  if (abs < 0.0001) return amount.toFixed(Math.min(8, Math.max(maxDecimals, 6)));
  if (abs < 1) return amount.toFixed(Math.min(maxDecimals, 6));
  if (abs < 1000) return amount.toFixed(4);
  return amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Check whether a Scout qualifies for evolutionary badge revocation ("Strip the Livery"). */
export function evaluateScoutInsolvency(params: {
  netPnlTinybars: bigint;
  reputationScore: number;
  skepticApprovalPct: number;
  minReputationFloor?: number;
  minSkepticApprovalPct?: number;
}): {
  qualifiesForPruning: boolean;
  reasons: string[];
} {
  const minRep = params.minReputationFloor ?? DEFAULT_CONSTITUTION.minReputationFloor;
  const minApproval = params.minSkepticApprovalPct ?? DEFAULT_CONSTITUTION.minSkepticApprovalPct;
  const reasons: string[] = [];

  if (params.netPnlTinybars < 0n) {
    reasons.push(`Net deficit ${formatHbar(params.netPnlTinybars, { signed: true })} over rolling window`);
  }
  if (params.reputationScore < minRep) {
    reasons.push(`ERC-8004 reputation ${params.reputationScore}/100 below floor ${minRep}`);
  }
  if (params.skepticApprovalPct < minApproval) {
    reasons.push(`Skeptic approval rate ${params.skepticApprovalPct.toFixed(0)}% below ${minApproval}%`);
  }

  return {
    qualifiesForPruning: reasons.length > 0,
    reasons,
  };
}
