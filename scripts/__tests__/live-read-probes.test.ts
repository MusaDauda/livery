import { describe, expect, it } from 'vitest';
import { createPublicClient, defineChain, http } from 'viem';
import { sepolia } from 'viem/chains';
import { BasicFactory } from '@bloxchain/sdk';
import {
  BASE_SEPOLIA,
  ENSV2_ETH_REGISTRAR_ABI,
  ENSV2_MOCK_USDC_ABI,
  ENSV2_UNIVERSAL_RESOLVER_ABI,
  ERC8004_REPUTATION_REGISTRY_ABI,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  HEDERA_TESTNET,
  SAUCERSWAP_V1_ROUTER_ABI,
  SAUCERSWAP_V2_DEFAULT_FEE,
  SAUCERSWAP_V2_POOL_ABI,
  SUPRA_HEDERA_PAIRS,
  SUPRA_SVALUE_STORAGE_ABI,
  compileLiverySettlementVault,
  normalizeSupraPrice,
  normalizeSupraTimestampSec,
} from '@livery/shared';

describe('Keyless live multi-chain & compiler read probes (M2)', () => {
  it('compiles contracts/LiverySettlementVault.sol via solc@0.8.39 with zero errors', () => {
    const artifact = compileLiverySettlementVault();
    expect(artifact.contractName).toBe('LiverySettlementVault');
    expect(artifact.bytecode.startsWith('0x')).toBe(true);
    expect(artifact.bytecode.length).toBeGreaterThan(200);
    const hasRecordFn = artifact.abi.some(
      (item) => item.type === 'function' && item.name === 'recordVerifiedTrade',
    );
    expect(hasRecordFn).toBe(true);
  });

  it('verifies Hedera testnet (296) Blocky402 facilitator, SaucerSwap feeds/routers, and Supra oracle', async () => {
    // 1. Blocky402 /supported
    const blockyRes = await fetch(`${HEDERA_TESTNET.blocky402FacilitatorUrl}/supported`, {
      signal: AbortSignal.timeout(8_000),
    });
    expect(blockyRes.ok).toBe(true);
    const blockyJson = (await blockyRes.json()) as {
      kinds?: Array<{ network: string; extra?: { feePayer?: string } }>;
    };
    const hederaKind = blockyJson.kinds?.find((k) => k.network === 'hedera:testnet');
    expect(hederaKind?.extra?.feePayer).toBe(HEDERA_TESTNET.defaultBlocky402FeePayer);

    // 2. SaucerSwap open REST API
    const tokensRes = await fetch(HEDERA_TESTNET.saucerswapTokensApiUrl, {
      signal: AbortSignal.timeout(8_000),
    });
    expect(tokensRes.ok).toBe(true);
    const tokens = (await tokensRes.json()) as Array<{ id: string; priceUsd?: number }>;
    const whbar = tokens.find((t) => t.id === HEDERA_TESTNET.tokens.WHBAR.entityId);
    const sauce = tokens.find((t) => t.id === HEDERA_TESTNET.tokens.SAUCE.entityId);
    expect(Number(whbar?.priceUsd)).toBeGreaterThan(0);
    expect(Number(sauce?.priceUsd)).toBeGreaterThan(0);

    // 3. On-chain Hedera testnet reads (SaucerSwap V1/V2 + Supra push oracle)
    const hederaClient = createPublicClient({
      transport: http(HEDERA_TESTNET.rpcUrl, { timeout: 8_000 }),
    });

    const [v1Amounts, v2Fee, supraFeed] = await Promise.all([
      hederaClient.readContract({
        address: HEDERA_TESTNET.contracts.saucerSwapV1Router.evmAddress,
        abi: SAUCERSWAP_V1_ROUTER_ABI,
        functionName: 'getAmountsOut',
        args: [
          20_000_000n,
          [HEDERA_TESTNET.tokens.WHBAR.evmAddress, HEDERA_TESTNET.tokens.SAUCE.evmAddress],
        ],
      }),
      hederaClient.readContract({
        address: HEDERA_TESTNET.contracts.whbarSauceV2Pool.evmAddress,
        abi: SAUCERSWAP_V2_POOL_ABI,
        functionName: 'fee',
      }),
      hederaClient.readContract({
        address: HEDERA_TESTNET.contracts.supraStorage,
        abi: SUPRA_SVALUE_STORAGE_ABI,
        functionName: 'getSvalue',
        args: [SUPRA_HEDERA_PAIRS.HBAR_USDT.id],
      }),
    ]);

    expect(v1Amounts[1]).toBeDefined();
    expect(v1Amounts[1]! > 0n).toBe(true);
    expect(v2Fee).toBe(SAUCERSWAP_V2_DEFAULT_FEE);

    const hbarUsdt = normalizeSupraPrice(supraFeed.price, supraFeed.decimals);
    const updatedAtSec = normalizeSupraTimestampSec(supraFeed.time);
    expect(hbarUsdt).toBeGreaterThan(0);
    expect(updatedAtSec).toBeGreaterThan(1_700_000_000);
  });

  it('verifies Ethereum Sepolia (11155111) ENSv2 contracts and canonical ERC-8004 registries', async () => {
    const sepoliaClient = createPublicClient({
      chain: sepolia,
      transport: http(ETHEREUM_SEPOLIA.rpcUrl, { timeout: 8_000 }),
    });

    const [isV2, liveryAvail, usdcDecimals, linkedIdentity] = await Promise.all([
      sepoliaClient.readContract({
        address: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
        abi: ENSV2_UNIVERSAL_RESOLVER_ABI,
        functionName: 'isENSv2',
      }),
      sepoliaClient.readContract({
        address: ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
        abi: ENSV2_ETH_REGISTRAR_ABI,
        functionName: 'isAvailable',
        args: ['livery'],
      }),
      sepoliaClient.readContract({
        address: ETHEREUM_SEPOLIA.ensv2.mockUsdc,
        abi: ENSV2_MOCK_USDC_ABI,
        functionName: 'decimals',
      }),
      sepoliaClient.readContract({
        address: ERC8004_TESTNET.reputationRegistry,
        abi: ERC8004_REPUTATION_REGISTRY_ABI,
        functionName: 'getIdentityRegistry',
      }),
    ]);

    expect(isV2).toBe(true);
    expect(typeof liveryAvail).toBe('boolean');
    expect(usdcDecimals).toBe(6);
    expect(linkedIdentity.toLowerCase()).toBe(ERC8004_TESTNET.identityRegistry.toLowerCase());
  });

  it('verifies Base Sepolia (84532) official Bloxchain BasicFactory deployment', async () => {
    const baseSepolia = defineChain({
      id: BASE_SEPOLIA.chainId,
      name: 'Base Sepolia',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [BASE_SEPOLIA.rpcUrl] } },
      testnet: true,
    });
    const baseClient = createPublicClient({
      chain: baseSepolia,
      transport: http(BASE_SEPOLIA.rpcUrl, { timeout: 8_000 }),
    });

    const factory = new BasicFactory(
      baseClient,
      undefined,
      BASE_SEPOLIA.bloxchain.basicFactory,
      baseSepolia,
      BASE_SEPOLIA.txGasLimitCap,
    );
    const impl = await factory.implementation();
    expect(impl.toLowerCase()).toBe(BASE_SEPOLIA.bloxchain.basicAccountImpl.toLowerCase());
  });
});
