import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { checkSelfPaymentFirewall } from '../hedera/x402.js';
import { computeV2SlippageAndQuote } from '../hedera/market-feeds.js';
import {
  TinybarTransferCapPolicy,
  mergeOptimisticAndMirrorRecords,
  type HcsLedgerRecord,
} from '../hedera/hcs-ledger.js';

describe('@livery/api Hedera x402 anti-self-payment firewall', () => {
  it('blocks internal, operator, sandbox, and spawned accounts before settlement', () => {
    const blocked = new Set([
      '0.0.11756362',
      '0.0.11758393',
      '0.0.11758394',
      '0.0.11758397',
    ]);

    expect(checkSelfPaymentFirewall(['0.0.11756362'], blocked)).toEqual({
      allowed: false,
      matchedAccountId: '0.0.11756362',
    });
    expect(checkSelfPaymentFirewall(['0.0.9999999', '0.0.11758397'], blocked)).toEqual({
      allowed: false,
      matchedAccountId: '0.0.11758397',
    });
    expect(checkSelfPaymentFirewall(['0.0.8881234'], blocked)).toEqual({
      allowed: true,
      matchedAccountId: null,
    });
  });
});

describe('@livery/api SaucerSwap V2 pool slippage math', () => {
  it('computes realistic pool slippage (~30-35 bps) from live slot0/liquidity snapshot', () => {
    const res = computeV2SlippageAndQuote({
      amountInTinybars: 20_000_000n, // 0.2000 HBAR
      sqrtPriceX96: 56613035003382523001170445070n,
      liquidity: 2674364575720n,
      feePpm: 3000,
      token0IsWhbar: true,
    });

    expect(res.midSaucePerWhbar).toBeGreaterThan(45);
    expect(res.midSaucePerWhbar).toBeLessThan(60);
    expect(res.slippageBps).toBeGreaterThanOrEqual(30);
    expect(res.slippageBps).toBeLessThan(60);
    expect(Number(res.estimatedOutRaw) / 1e6).toBeGreaterThan(9.5);
  });
});

describe('@livery/api HCS optimistic-vs-mirror deduplication & Agent Kit v4 policy', () => {
  it('deduplicates sequence numbers cleanly without losing txId links', () => {
    const optimistic: HcsLedgerRecord[] = [
      {
        topicId: '0.0.11758400',
        sequenceNumber: 2,
        transactionId: '0.0.11758393@1796542000.000000001',
        consensusStatus: 'CONSENSUS_FINALIZED',
        hashScanTopicUrl: 'https://hashscan.io/testnet/topic/0.0.11758400',
        hashScanTxUrl: 'https://hashscan.io/testnet/transaction/0.0.11758393%401796542000.000000001',
        envelope: { roundId: 'round_2' },
      },
      {
        topicId: '0.0.11758400',
        sequenceNumber: 1,
        transactionId: '0.0.11758393@1796541990.000000001',
        consensusStatus: 'CONSENSUS_FINALIZED',
        hashScanTopicUrl: 'https://hashscan.io/testnet/topic/0.0.11758400',
        hashScanTxUrl: 'https://hashscan.io/testnet/transaction/0.0.11758393%401796541990.000000001',
        envelope: { roundId: 'round_1' },
      },
    ];
    const mirror: HcsLedgerRecord[] = [
      {
        topicId: '0.0.11758400',
        sequenceNumber: 1,
        consensusTimestamp: '1796541990.000000002',
        consensusStatus: 'MIRROR_INDEXED',
        hashScanTopicUrl: 'https://hashscan.io/testnet/topic/0.0.11758400',
        envelope: { roundId: 'round_1' },
      },
    ];

    const merged = mergeOptimisticAndMirrorRecords(optimistic, mirror);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.sequenceNumber).toBe(2);
    expect(merged[0]?.consensusStatus).toBe('CONSENSUS_FINALIZED');
    expect(merged[1]?.sequenceNumber).toBe(1);
    expect(merged[1]?.consensusStatus).toBe('MIRROR_INDEXED');
    expect(merged[1]?.transactionId).toBe('0.0.11758393@1796541990.000000001');
  });

  it('constructs TinybarTransferCapPolicy with configured transfer cap', () => {
    const policy = new TinybarTransferCapPolicy(40_000_000n);
    expect(policy.name).toContain('Tinybar Transfer Cap');
    expect(policy.maxTinybars).toBe(40_000_000n);
    expect(policy.relevantTools).toContain('transfer_hbar_tool');
  });

  it('passes node --check on standalone scripts/external-buyer.mjs', () => {
    const buyerPath = path.resolve(process.cwd(), 'scripts/external-buyer.mjs');
    expect(() => execFileSync(process.execPath, ['--check', buyerPath])).not.toThrow();
  });
});
