import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAddress } from 'viem';
import {
  BASE_SEPOLIA,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  GUILD_ECONOMICS_TINYBARS,
  HEDERA_COMPLIANCE_DESCRIPTION,
  HEDERA_TESTNET,
  RoundAuditBundleSchema,
  TestnetManifestSchema,
  baseSepoliaAddressUrl,
  baseSepoliaTxUrl,
  computeAdaptivePricing,
  computeRoundCashflow,
  evaluateScoutInsolvency,
  formatHbar,
  formatTokenAmount,
  hashScanAccountUrl,
  hashScanTopicUrl,
  hashScanTxUrl,
  hbarToTinybars,
  parseEnvConfig,
  sepoliaAddressUrl,
  sepoliaTxUrl,
  shortenHex,
} from '../index.js';

describe('@livery/shared verified address book', () => {
  it('contains valid 20-byte EVM addresses for all configured contracts', () => {
    const addresses = [
      HEDERA_TESTNET.contracts.saucerSwapV2Router.evmAddress,
      HEDERA_TESTNET.contracts.saucerSwapV1Router.evmAddress,
      HEDERA_TESTNET.contracts.whbarSauceV2Pool.evmAddress,
      HEDERA_TESTNET.contracts.supraStorage,
      HEDERA_TESTNET.contracts.supraPull,
      HEDERA_TESTNET.tokens.WHBAR.evmAddress,
      HEDERA_TESTNET.tokens.SAUCE.evmAddress,
      ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
      ETHEREUM_SEPOLIA.ensv2.universalResolverV2,
      ETHEREUM_SEPOLIA.ensv2.rootRegistry,
      ETHEREUM_SEPOLIA.ensv2.ethRegistry,
      ETHEREUM_SEPOLIA.ensv2.ethRegistrar,
      ETHEREUM_SEPOLIA.ensv2.permissionedResolverImpl,
      ETHEREUM_SEPOLIA.ensv2.verifiableFactory,
      ETHEREUM_SEPOLIA.ensv2.userRegistryImpl,
      ETHEREUM_SEPOLIA.ensv2.mockUsdc,
      ERC8004_TESTNET.identityRegistry,
      ERC8004_TESTNET.reputationRegistry,
      BASE_SEPOLIA.bloxchain.basicFactory,
      BASE_SEPOLIA.bloxchain.basicAccountImpl,
      BASE_SEPOLIA.bloxchain.createX,
      BASE_SEPOLIA.rogueSinkAddress,
    ];
    for (const addr of addresses) {
      expect(isAddress(addr)).toBe(true);
    }
  });

  it('uses official Hedera hashgraph terminology and excludes broken RPCs', () => {
    expect(HEDERA_COMPLIANCE_DESCRIPTION.toLowerCase()).toContain('hashgraph consensus');
    expect(HEDERA_COMPLIANCE_DESCRIPTION.toLowerCase()).not.toContain('blockchain');
    expect(ETHEREUM_SEPOLIA.fallbackRpcUrls.join(',')).not.toContain('sepolia.drpc.org');
  });
});

describe('@livery/shared guild unit economics (Base RFP + Winner Bounty)', () => {
  it('preserves Desk 50.0% gross / 46.0% net margin on standard approved rounds', () => {
    const flow = computeRoundCashflow({
      revenueTinybars: GUILD_ECONOMICS_TINYBARS.externalCallStandard,
      hiredScoutCount: 2,
      approvedBySkeptic: true,
    });

    expect(flow.grossRevenueTinybars).toBe(5_000_000n);
    expect(flow.scoutBasePayoutsTinybars).toBe(400_000n);
    expect(flow.scoutWinnerBountyTinybars).toBe(1_600_000n);
    expect(flow.totalScoutPayoutsTinybars).toBe(2_000_000n);
    expect(flow.skepticFeeTinybars).toBe(500_000n);
    expect(flow.totalSubcontractCostTinybars).toBe(2_500_000n);
    expect(flow.grossOperatingProfitTinybars).toBe(2_500_000n);
    expect(flow.grossMarginPct).toBe(50);
    expect(flow.netOperatingProfitTinybars).toBe(2_300_000n);
    expect(flow.netMarginPct).toBe(46);
  });

  it('produces authentic on-chain insolvency (-0.0060 HBAR after 3 losses) for losing Scouts', () => {
    const flow = computeRoundCashflow({
      revenueTinybars: GUILD_ECONOMICS_TINYBARS.externalCallStandard,
      hiredScoutCount: 2,
      approvedBySkeptic: true,
    });

    // Winner: +0.0020 RFP + 0.0160 bounty - 0.0040 data relay = +0.0140 HBAR
    expect(flow.winningScoutNetTinybars).toBe(1_400_000n);
    // Loser: +0.0020 RFP - 0.0040 data relay = -0.0020 HBAR/round
    expect(flow.losingScoutNetTinybars).toBe(-200_000n);
    const threeLossTotal = flow.losingScoutNetTinybars * 3n;
    expect(threeLossTotal).toBe(-600_000n);
    expect(formatHbar(threeLossTotal, { signed: true })).toBe('-0.0060 HBAR');

    const audit = evaluateScoutInsolvency({
      netPnlTinybars: threeLossTotal,
      reputationScore: 32,
      skepticApprovalPct: 25,
    });
    expect(audit.qualifiesForPruning).toBe(true);
    expect(audit.reasons).toHaveLength(3);
  });

  it('withholds winner bounty on Skeptic veto (defensive HOLD_WHBAR)', () => {
    const flow = computeRoundCashflow({
      revenueTinybars: GUILD_ECONOMICS_TINYBARS.externalCallStandard,
      hiredScoutCount: 2,
      approvedBySkeptic: false,
    });

    expect(flow.scoutWinnerBountyTinybars).toBe(0n);
    expect(flow.winningScoutNetTinybars).toBeNull();
    expect(flow.grossOperatingProfitTinybars).toBe(4_100_000n);
  });

  it('switches pricing across healthy, surge (+20%), and low-balance survival modes', () => {
    const healthy = computeAdaptivePricing({
      deskBalanceTinybars: 800_000_000n,
      recentCallsIn10Min: 2,
    });
    expect(healthy.regime).toBe('HEALTHY_STANDARD');
    expect(healthy.externalPriceTinybars).toBe(5_000_000n);
    expect(healthy.maxScoutsToHire).toBe(2);

    const surge = computeAdaptivePricing({
      deskBalanceTinybars: 800_000_000n,
      recentCallsIn10Min: 5,
    });
    expect(surge.regime).toBe('HIGH_DEMAND_SURGE');
    expect(surge.externalPriceTinybars).toBe(6_000_000n);
    expect(surge.maxScoutsToHire).toBe(2);

    const survival = computeAdaptivePricing({
      deskBalanceTinybars: 150_000_000n,
      recentCallsIn10Min: 1,
    });
    expect(survival.regime).toBe('LOW_BALANCE_SURVIVAL');
    expect(survival.maxScoutsToHire).toBe(1);
    const survivalFlow = computeRoundCashflow({
      revenueTinybars: survival.externalPriceTinybars,
      hiredScoutCount: 1,
      approvedBySkeptic: true,
      pricing: survival,
    });
    expect(survivalFlow.grossMarginPct).toBe(70);
  });
});

describe('@livery/shared formatting & precision helpers', () => {
  it('converts HBAR decimal strings into exact tinybars without float error', () => {
    expect(hbarToTinybars('0.05')).toBe(5_000_000n);
    expect(hbarToTinybars('1.5')).toBe(150_000_000n);
    expect(hbarToTinybars('-0.006')).toBe(-600_000n);
    expect(() => hbarToTinybars('0.123456789')).toThrow();
    expect(() => hbarToTinybars('not-a-number')).toThrow();
  });

  it('always prints HBAR uppercase singular and preserves 6-decimal precision for sub-unit SAUCE', () => {
    expect(formatHbar(5_000_000n)).toBe('0.0500 HBAR');
    expect(formatHbar(2_500_000n, { signed: true })).toBe('+0.0250 HBAR');
    expect(formatHbar(2_500_000n)).not.toMatch(/HBARs/i);
    // Testnet SAUCE trades around $2.66 -> 0.2 WHBAR yields ~0.003389 SAUCE
    expect(formatTokenAmount(0.00338912)).toBe('0.003389');
    expect(formatTokenAmount(26.241)).toBe('26.2410');
  });
});

describe('@livery/shared schemas, env parsing, and explorer links', () => {
  it('validates the committed deployments/testnet-manifest.json template', () => {
    const manifestPath = path.resolve(process.cwd(), 'deployments/testnet-manifest.json');
    const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown;
    const parsed = TestnetManifestSchema.parse(raw);
    expect(parsed.schema).toBe('livery.testnet-manifest.v1');
    expect(parsed.hedera.chainId).toBe(296);
    expect(parsed.ens.chainId).toBe(11155111);
  });

  it('validates a complete RoundAuditBundle (livery.audit-bundle.v1)', () => {
    const sampleHash = `0x${'a'.repeat(64)}` as `0x${string}`;
    const iso = '2026-12-06T04:40:00.000Z';
    const bundle = RoundAuditBundleSchema.parse({
      schema: 'livery.audit-bundle.v1',
      roundId: 'round_001',
      roundNumber: 1,
      mode: 'AUDITED_EXTERNAL',
      startedAtIso: iso,
      completedAtIso: iso,
      ensParentDomain: 'livery.eth',
      sepoliaResolvedAtBlock: '7842910',
      x402Handshake: {
        challengeStatus: 402,
        x402Version: 2,
        network: 'hedera:testnet',
        scheme: 'exact',
        asset: '0.0.0',
        payerAccountId: '0.0.7819204',
        payToAccountId: '0.0.7800100',
        settledTinybars: '5000000',
        facilitatorUrl: HEDERA_TESTNET.blocky402FacilitatorUrl,
        facilitatorFeePayer: HEDERA_TESTNET.defaultBlocky402FeePayer,
        selfPaymentFirewallStatus: 'PASSED_EXTERNAL',
        settlementTxId: '0.0.7819204@1765000000.000000001',
        hashScanSettlementUrl: hashScanTxUrl('0.0.7819204@1765000000.000000001'),
      },
      snapshot: {
        fetchedAtIso: iso,
        hbarUsd: 0.045163,
        sauceUsd: 2.663767,
        hbarSauceRatio: 0.016955,
        supraContractVerified: true,
        rollingMomentumBps: 42,
        zScoreDeviation: -0.7,
        estimatedSlippageBps: 68,
        sourceUrl: HEDERA_TESTNET.saucerswapTokensApiUrl,
        isCachedFallback: false,
      },
      proposals: [
        {
          scoutEns: 'alpha.livery.eth',
          strategy: 'MOMENTUM',
          action: 'SWAP_WHBAR_TO_SAUCE',
          recommendedAmountHbar: 0.2,
          confidenceBps: 8400,
          reputationScore: 91,
          effectiveRankScore: 7644,
          snapshot: {
            fetchedAtIso: iso,
            hbarUsd: 0.045163,
            sauceUsd: 2.663767,
            hbarSauceRatio: 0.016955,
            supraContractVerified: true,
            rollingMomentumBps: 42,
            zScoreDeviation: -0.7,
            estimatedSlippageBps: 68,
            sourceUrl: HEDERA_TESTNET.saucerswapTokensApiUrl,
            isCachedFallback: false,
          },
          rationale: 'Momentum rose +42 bps with slippage 68 bps under the 150 bps limit.',
          thesisSource: 'DETERMINISTIC_QUANT_FALLBACK',
          baseRfpTxId: '0.0.7800100@1765000001.000000001',
          winnerBountyTxId: '0.0.7800100@1765000004.000000001',
          dataFeedCostTxId: '0.0.7800101@1765000002.000000001',
        },
      ],
      skepticVerdict: {
        skepticEns: 'skeptic.livery.eth',
        winningScoutEns: 'alpha.livery.eth',
        decision: 'APPROVED',
        reasonCode: 'ALL_CHECKS_PASSED',
        checks: {
          numbersMatchLiveFeed: true,
          slippageWithinConstitution: true,
          feedFreshUnder120s: true,
        },
        appliedMaxSlippageBps: 150,
        observedSlippageBps: 68,
        critique: 'All three pre-trade constitution invariants passed.',
        x402AuditFeeTxId: '0.0.7800100@1765000003.000000001',
        hcsTopicId: '0.0.7800201',
        hcsSequenceNumber: 1,
        consensusStatus: 'CONSENSUS_FINALIZED',
        hashScanTopicUrl: hashScanTopicUrl('0.0.7800201'),
      },
      cashflow: {
        grossRevenueTinybars: '5000000',
        totalScoutPayoutsTinybars: '2000000',
        skepticFeeTinybars: '500000',
        grossOperatingProfitTinybars: '2500000',
        grossMarginPct: 50,
        networkFeeTinybars: '200000',
        netOperatingProfitTinybars: '2300000',
        netMarginPct: 46,
      },
      execution: {
        finalAction: 'SWAP_WHBAR_TO_SAUCE',
        routerUsed: 'SAUCERSWAP_V2',
        amountInHbar: 0.2,
        amountOutSauce: 0.003389,
        swapTxId: '0.0.7800100@1765000005.000000001',
        saucerSwapTxUrl: hashScanTxUrl('0.0.7800100@1765000005.000000001'),
        hcsLedgerTopicId: '0.0.7800200',
        hcsLedgerSeq: 1,
        hcsLedgerUrl: hashScanTopicUrl('0.0.7800200'),
        bloxchainVaultTxHash: sampleHash,
        erc8004FeedbackTxHash: sampleHash,
      },
    });
    expect(bundle.roundNumber).toBe(1);
    expect(bundle.execution.amountOutSauce).toBeCloseTo(0.003389, 6);
  });

  it('treats placeholder env strings as null and accepts documented alias keys', () => {
    const empty = parseEnvConfig({
      HEDERA_OPERATOR_ACCOUNT_ID: '0.0.XXXXXX',
      HEDERA_OPERATOR_ECDSA_PRIVATE_KEY: '0xYOUR_HEDERA_PORTAL_ECDSA_HEX_KEY',
      EVM_DEPLOYER_PRIVATE_KEY: '0xYOUR_SEPOLIA_AND_BASE_SEPOLIA_TESTNET_PRIVATE_KEY',
    });
    expect(empty.hederaOperatorAccountId).toBeNull();
    expect(empty.hederaOperatorPrivateKey).toBeNull();
    expect(empty.evmDeployerPrivateKey).toBeNull();

    const syntheticKey = `0x${'1'.repeat(64)}`;
    const aliased = parseEnvConfig({
      HEDERA_OPERATOR_ACCOUNT_ID: '0.0.999999',
      HEDERA_OPERATOR_KEY: syntheticKey,
      EVM_DEPLOYER_PRIVATE_KEY: '2'.repeat(64),
      SANDBOX_HEDERA_ACCOUNT_ID: '0.0.888888',
    });
    expect(aliased.hederaOperatorAccountId).toBe('0.0.999999');
    expect(aliased.hederaOperatorPrivateKey).toBe(syntheticKey);
    expect(aliased.evmDeployerPrivateKey).toBe(`0x${'2'.repeat(64)}`);
    expect(aliased.sandboxCallerAccountId).toBe('0.0.888888');
  });

  it('resolves TokenRouter dual OpenAI + Anthropic configuration with defaults', () => {
    const defaults = parseEnvConfig({});
    expect(defaults.tokenRouterApiKey).toBeNull();
    expect(defaults.tokenRouterBaseUrl).toBe('https://api.tokenrouter.com/v1');
    expect(defaults.tokenRouterOpenAiModel).toBe('openai/gpt-5.4-mini');
    expect(defaults.tokenRouterAnthropicModel).toBe('anthropic/claude-haiku-4.5');

    const configured = parseEnvConfig({
      TOKENROUTER_API_KEY: 'sk_synthetic_unit_test_value',
      TOKENROUTER_BASE_URL: 'https://api.tokenrouter.com/v1/',
      TOKENROUTER_OPENAI_MODEL: 'openai/gpt-5.4-mini',
      TOKENROUTER_ANTHROPIC_MODEL: 'anthropic/claude-haiku-4.5',
    });
    expect(configured.tokenRouterApiKey).toBe('sk_synthetic_unit_test_value');
    expect(configured.tokenRouterBaseUrl).toBe('https://api.tokenrouter.com/v1');
    expect(configured.tokenRouterOpenAiModel).toBe('openai/gpt-5.4-mini');
    expect(configured.tokenRouterAnthropicModel).toBe('anthropic/claude-haiku-4.5');
  });

  it('builds explorer deep links accurately', () => {
    const hash = `0x${'b'.repeat(64)}` as `0x${string}`;
    const addr = `0x${'c'.repeat(40)}` as `0x${string}`;
    expect(hashScanAccountUrl('0.0.12345')).toBe('https://hashscan.io/testnet/account/0.0.12345');
    expect(sepoliaTxUrl(hash)).toBe(`https://sepolia.etherscan.io/tx/${hash}`);
    expect(sepoliaAddressUrl(addr)).toBe(`https://sepolia.etherscan.io/address/${addr}`);
    expect(baseSepoliaTxUrl(hash)).toBe(`https://sepolia.basescan.org/tx/${hash}`);
    expect(baseSepoliaAddressUrl(addr)).toBe(`https://sepolia.basescan.org/address/${addr}`);
    expect(shortenHex(addr)).toBe('0xcccc...cccc');
  });
});
