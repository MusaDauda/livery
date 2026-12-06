import { parseAbi } from 'viem';

/**
 * Supra S-Value Push Oracle Storage ABI for Hedera testnet (Chain ID 296).
 * Contract: 0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917
 *
 * IMPORTANT (per official Hedera supra-push-oracle guidance):
 * - Timestamps > 10_000_000_000 are in milliseconds; divide by 1_000 to obtain unix seconds.
 * - Hedera feeds include USDT-quoted pairs; preserve exact quote labels (`HBAR/USDT` vs `HBAR/USD`).
 */

export const SUPRA_HEDERA_PAIRS = {
  HBAR_USDT: { id: 75n, label: 'HBAR/USDT' },
  HBAR_USD: { id: 432n, label: 'HBAR/USD' },
} as const;

export const SUPRA_SVALUE_STORAGE_ABI = parseAbi([
  'function getSvalue(uint256 _pairIndex) view returns ((bytes32 round, uint256 decimals, uint256 time, uint256 price))',
]);

/** Convert Supra timestamp (milliseconds on Hedera) to unix seconds. */
export function normalizeSupraTimestampSec(rawTime: bigint): number {
  const sec = rawTime > 10_000_000_000n ? rawTime / 1_000n : rawTime;
  return Number(sec);
}

/** Normalize Supra price integer + decimals to a floating-point USD/USDT quote. */
export function normalizeSupraPrice(rawPrice: bigint, decimals: bigint): number {
  const dec = Number(decimals);
  if (rawPrice <= 0n || !Number.isInteger(dec) || dec < 0 || dec > 36) {
    throw new Error(`Invalid Supra price feed data: price=${rawPrice} decimals=${decimals}`);
  }
  return Number(rawPrice) / 10 ** dec;
}
