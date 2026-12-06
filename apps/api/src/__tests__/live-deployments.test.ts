import { describe, expect, it } from 'vitest';
import { createPublicClient, defineChain, http } from 'viem';
import { BASE_SEPOLIA, HEDERA_TESTNET } from '@livery/shared';
import { loadManifest } from '../lib/manifest.js';
import { getMirrorAccountInfo } from '../hedera/client.js';
import { fetchVerifiedMarketSnapshot } from '../hedera/market-feeds.js';
import { resolveLiveEnsRoster } from '../ens/resolver.js';

/**
 * Zero-mock live integration checks against our deployed testnet entities in
 * `deployments/testnet-manifest.json` across Hedera (296), Ethereum Sepolia (11155111),
 * and Base Sepolia (84532).
 */
describe('Zero-mock live multi-chain deployment verification', () => {
  it('resolves live livery.eth subtree and ERC-8004 IDs from Sepolia UniversalResolverProxy', async () => {
    const manifest = loadManifest();
    expect(manifest.status).toBe('READY');
    expect(manifest.ens.parentDomain).toBeTruthy();

    const roster = await resolveLiveEnsRoster({ forceRefresh: true });
    expect(roster.parentDomain).toBe(manifest.ens.parentDomain);
    expect(BigInt(roster.resolvedAtBlock)).toBeGreaterThan(0n);
    expect(roster.cards.length).toBeGreaterThanOrEqual(4);

    for (const label of ['desk', 'alpha', 'beta', 'skeptic']) {
      const card = roster.cards.find((c) => c.label === label);
      expect(card).toBeDefined();
      expect(card!.ensName).toBe(`${label}.${manifest.ens.parentDomain}`);
      expect(BigInt(card!.erc8004AgentId)).toBeGreaterThan(0n);
      expect(card!.ensip26Context.length).toBeGreaterThan(20);
      expect(card!.ensip31PaymentPref.length).toBeGreaterThan(20);
      if (card!.status === 'ACTIVE_LIVERY') {
        expect(card!.ensip26Endpoint).toContain('/api/x402/');
      }
    }
  });

  it('reads live SaucerSwap REST, Supra push oracle, and on-chain V1/V2 pool quotes on Hedera (296)', async () => {
    const snap = await fetchVerifiedMarketSnapshot({ forceRefresh: true });
    expect(snap.isCachedFallback).toBe(false);
    expect(snap.hbarUsd).toBeGreaterThan(0);
    expect(snap.sauceUsd).toBeGreaterThan(0);
    expect(snap.supraContractVerified).toBe(true);
    expect(snap.supraPriceUsdt).toBeGreaterThan(0);
    expect(snap.quotedSauceOutForDefaultSwap).toBeGreaterThan(0);
    expect(snap.estimatedSlippageBps).toBeGreaterThanOrEqual(25);
    expect(snap.estimatedSlippageBps).toBeLessThan(150);
  });

  it('verifies deployed Desk Hedera account balance and SAUCE/WHBAR associations on Mirror Node', async () => {
    const manifest = loadManifest();
    const deskId = manifest.hedera.accounts.desk?.accountId;
    expect(deskId).toBeTruthy();

    const info = await getMirrorAccountInfo(deskId!);
    expect(info.balanceTinybars).toBeGreaterThan(0n);
    const tokenIds = new Set(info.tokens.map((t) => t.tokenId));
    expect(tokenIds.has(HEDERA_TESTNET.tokens.SAUCE.entityId)).toBe(true);
    expect(tokenIds.has(HEDERA_TESTNET.tokens.WHBAR.entityId)).toBe(true);
  });

  it('verifies both ALLOWED (success) and BLOCKED ROGUE (reverted) Bloxchain txs on Base Sepolia (84532)', async () => {
    const manifest = loadManifest();
    const allowedHash = manifest.vault.latestAllowedVaultTx?.txHash;
    const rogueHash = manifest.vault.latestBlockedRogueTx?.txHash;
    expect(allowedHash).toBeTruthy();
    expect(rogueHash).toBeTruthy();

    const baseSepolia = defineChain({
      id: BASE_SEPOLIA.chainId,
      name: 'Base Sepolia',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [BASE_SEPOLIA.rpcUrl] } },
      testnet: true,
    });
    const client = createPublicClient({
      chain: baseSepolia,
      transport: http(BASE_SEPOLIA.rpcUrl, { timeout: 10_000 }),
    });

    const [allowedReceipt, rogueReceipt] = await Promise.all([
      client.getTransactionReceipt({ hash: allowedHash! }),
      client.getTransactionReceipt({ hash: rogueHash! }),
    ]);

    expect(allowedReceipt.status).toBe('success');
    expect(rogueReceipt.status).toBe('reverted');
    expect(rogueReceipt.to?.toLowerCase()).toBe(
      manifest.vault.governedAccountAddress?.toLowerCase(),
    );
  });
});
