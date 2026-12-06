/**
 * Standby Partner Slot #3 Fallback Module — Uniswap v4 PoolManager verifier
 * (activated only if `PARTNER_SLOT_3=UNISWAP`; default active partner is `BLOXCHAIN`).
 *
 * See `specs/06-BLOXCHAIN_VAULT_AND_UNISWAP_FALLBACK.md`.
 */

import { createPublicClient, http } from 'viem';
import { BASE_SEPOLIA, UNISWAP_V4_BACKUP, parseEnvConfig, type EvmAddress } from '@livery/shared';

export interface UniswapV4StandbyProbe {
  active: boolean;
  configuredPartnerSlot3: 'BLOXCHAIN' | 'UNISWAP';
  unichainSepolia: {
    chainId: number;
    poolManager: EvmAddress;
    bytecodePresent: boolean;
    explorerUrl: string;
  };
  baseSepolia: {
    chainId: number;
    poolManager: EvmAddress;
    bytecodePresent: boolean;
    explorerUrl: string;
  };
  checkedAtIso: string;
}

export async function probeUniswapV4Standby(): Promise<UniswapV4StandbyProbe> {
  const cfg = parseEnvConfig();
  const uniClient = createPublicClient({
    transport: http(UNISWAP_V4_BACKUP.unichainSepolia.rpcUrl, { timeout: 6_000 }),
  });
  const baseClient = createPublicClient({
    transport: http(cfg.baseSepoliaRpcUrl || BASE_SEPOLIA.rpcUrl, { timeout: 6_000 }),
  });

  const [uniCode, baseCode] = await Promise.all([
    uniClient
      .getCode({ address: UNISWAP_V4_BACKUP.unichainSepolia.poolManager })
      .catch(() => undefined),
    baseClient.getCode({ address: UNISWAP_V4_BACKUP.baseSepoliaPoolManager }).catch(() => undefined),
  ]);

  return {
    active: cfg.partnerSlot3 === 'UNISWAP',
    configuredPartnerSlot3: cfg.partnerSlot3,
    unichainSepolia: {
      chainId: UNISWAP_V4_BACKUP.unichainSepolia.chainId,
      poolManager: UNISWAP_V4_BACKUP.unichainSepolia.poolManager,
      bytecodePresent: Boolean(uniCode && uniCode !== '0x'),
      explorerUrl: `${UNISWAP_V4_BACKUP.unichainSepolia.explorerUrl}/address/${UNISWAP_V4_BACKUP.unichainSepolia.poolManager}`,
    },
    baseSepolia: {
      chainId: BASE_SEPOLIA.chainId,
      poolManager: UNISWAP_V4_BACKUP.baseSepoliaPoolManager,
      bytecodePresent: Boolean(baseCode && baseCode !== '0x'),
      explorerUrl: `${BASE_SEPOLIA.explorerUrl}/address/${UNISWAP_V4_BACKUP.baseSepoliaPoolManager}`,
    },
    checkedAtIso: new Date().toISOString(),
  };
}
